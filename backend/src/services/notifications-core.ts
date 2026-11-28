// Pure parts of the email notifications: recipient selection, throttling, email builders and
// unsubscribe tokens. Database access and sending live in services/notifications.ts.
import { createHmac, timingSafeEqual } from "node:crypto";
import { challengePath } from "../utils/challenge-url";
import { escapeHtml } from "../utils/email";
import { toPlainText } from "../utils/html-text";
import { rateLimit } from "../utils/rate-limit";

const MINUTE = 60_000;
export const PER_CHALLENGE_WINDOW_MS = 10 * MINUTE;
export const HOURLY_CAP = 20;
const EXCERPT_LENGTH = 300;
const SUBJECT_TITLE_LENGTH = 80;

// Direct reasons outrank following, so someone who qualifies twice gets the more specific email
export type NotificationReason = "reply" | "draft_creator" | "proposer" | "idea_author" | "follower";
const REASON_PRIORITY: NotificationReason[] = ["reply", "draft_creator", "proposer", "idea_author", "follower"];
// Reasons that bypass the per-challenge throttle (the hourly cap still applies)
const DIRECT_REASONS = new Set<NotificationReason>(["reply", "draft_creator", "proposer"]);

export interface NotificationUser {
  id: number;
  email: string | null;
  username: string;
  displayName: string | null;
  authProvider: string;
  emailNotifications: boolean;
}

export interface NotificationCandidate {
  user: NotificationUser;
  reason: NotificationReason;
}

export type ChallengeSection = "challenge" | "ideas" | "draft";

export type NotificationEvent =
  | { type: "comment"; target: "challenge" | "idea" | "draft"; isReply: boolean; commentId: number; ideaId?: number; ideaTitle?: string }
  | { type: "idea"; ideaId: number; ideaTitle: string }
  | { type: "proposal_submitted" }
  | { type: "proposal_resolved"; accepted: boolean; proposerName: string };

export interface NotificationContext {
  event: NotificationEvent;
  actorId: number;
  actorName: string;
  challenge: { id: number; title: string };
  // Rich-text HTML of the new content; reduced to a plain-text excerpt
  content: string;
}

export interface NotificationEmail {
  subject: string;
  text: string;
  html: string;
}

export function displayName(user: { username: string; displayName: string | null }): string {
  return user.displayName?.trim() || user.username;
}

/**
 * Drops the actor, mock ('dev') accounts, users who switched notifications off and users without an
 * address, and keeps one entry per user with its most specific reason.
 */
export function selectRecipients(candidates: NotificationCandidate[], actorId: number): NotificationCandidate[] {
  const byUser = new Map<number, NotificationCandidate>();
  for (const candidate of candidates) {
    const { user } = candidate;
    if (user.id === actorId || user.authProvider === "dev" || !user.emailNotifications || !user.email?.trim()) continue;
    const current = byUser.get(user.id);
    if (!current || REASON_PRIORITY.indexOf(candidate.reason) < REASON_PRIORITY.indexOf(current.reason)) {
      byUser.set(user.id, candidate);
    }
  }
  return [...byUser.values()];
}

/** Counts one notification for the recipient; false means it must be skipped. */
export function allowNotification(userId: number, challengeId: number, reason: NotificationReason, now = Date.now()): boolean {
  if (!DIRECT_REASONS.has(reason) && !rateLimit(`notify:challenge:${userId}:${challengeId}`, 1, PER_CHALLENGE_WINDOW_MS, now)) {
    return false;
  }
  return rateLimit(`notify:hour:${userId}`, HOURLY_CAP, 60 * MINUTE, now);
}

export function sectionFor(event: NotificationEvent): ChallengeSection {
  if (event.type === "idea") return "ideas";
  if (event.type === "comment") return event.target === "idea" ? "ideas" : event.target;
  return "draft";
}

export function notificationUrl(appUrl: string, context: NotificationContext): string {
  const { event, challenge } = context;
  let fragment = "";
  if (event.type === "idea") fragment = `#idea-${event.ideaId}`;
  else if (event.type === "comment") fragment = event.target === "idea" ? `#idea-${event.ideaId}` : `#comment-${event.commentId}`;
  return `${appUrl}${challengePath(challenge.id, challenge.title)}?section=${sectionFor(event)}${fragment}`;
}

// Single line, no control characters, bounded length
function oneLine(value: string, maxLength: number): string {
  const line = value.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
  return line.length > maxLength ? line.slice(0, maxLength - 1).trimEnd() + "…" : line;
}

interface Wording {
  subject: string;
  // Sentence before the excerpt; plain text, escaped for the HTML part
  lead: string;
  linkLabel: string;
  why: string;
}

function wording(context: NotificationContext, reason: NotificationReason): Wording {
  const { event, actorName } = context;
  const title = `"${oneLine(context.challenge.title, SUBJECT_TITLE_LENGTH)}"`;
  const following = "you follow this challenge";

  switch (event.type) {
    case "comment": {
      if (event.isReply) {
        return {
          subject: `${actorName} replied to your comment on ${title}`,
          lead: `${actorName} replied to your comment on ${title}:`,
          linkLabel: "View the reply",
          why: "someone replied to your comment",
        };
      }
      const ideaTitle = `"${oneLine(event.ideaTitle ?? "", SUBJECT_TITLE_LENGTH)}"`;
      if (reason === "idea_author") {
        return {
          subject: `New comment on your idea in ${title}`,
          lead: `${actorName} commented on your idea ${ideaTitle} in ${title}:`,
          linkLabel: "View the comment",
          why: "you posted this idea",
        };
      }
      const where = event.target === "idea" ? `the idea ${ideaTitle} in ${title}`
        : event.target === "draft" ? `the draft bill for ${title}`
        : title;
      return {
        subject: `New comment on ${title}`,
        lead: `${actorName} commented on ${where}:`,
        linkLabel: "View the comment",
        why: following,
      };
    }
    case "idea":
      return {
        subject: `New idea on ${title}`,
        lead: `${actorName} shared a new idea on ${title}: "${oneLine(event.ideaTitle, SUBJECT_TITLE_LENGTH)}"`,
        linkLabel: "Read the idea",
        why: following,
      };
    case "proposal_submitted":
      return {
        subject: `New change proposal for your draft bill on ${title}`,
        lead: `${actorName} proposed a change to your draft bill for ${title}:`,
        linkLabel: "Review the proposal",
        why: "you created this draft bill",
      };
    case "proposal_resolved": {
      const outcome = event.accepted ? "accepted" : "rejected";
      if (reason === "proposer") {
        return {
          subject: `Your change proposal on ${title} was ${outcome}`,
          lead: `${actorName} ${outcome} your proposed change to the draft bill for ${title}. ${event.accepted ? "It now begins:" : "You proposed:"}`,
          linkLabel: "View the draft bill",
          why: "you proposed this change",
        };
      }
      return {
        subject: `The draft bill for ${title} was updated`,
        lead: `${actorName} accepted a change by ${oneLine(event.proposerName, 60)} to the draft bill for ${title}. It now begins:`,
        linkLabel: "Read the draft bill",
        why: following,
      };
    }
  }
}

export function buildNotificationEmail(
  context: NotificationContext,
  recipient: NotificationCandidate,
  urls: { appUrl: string; unsubscribeUrl: string },
): NotificationEmail {
  const ctx = { ...context, actorName: oneLine(context.actorName, 60) };
  const { subject, lead, linkLabel, why } = wording(ctx, recipient.reason);
  const name = oneLine(displayName(recipient.user), 60);
  const excerpt = toPlainText(context.content, EXCERPT_LENGTH);
  const link = notificationUrl(urls.appUrl, context);
  const footer = `You are receiving this because ${why}.`;

  const text =
    `Hi ${name},\n\n` +
    `${lead}\n\n` +
    (excerpt ? `${excerpt}\n\n` : "") +
    `${linkLabel}: ${link}\n\n` +
    `--\n${footer}\nTo stop these emails, unsubscribe here: ${urls.unsubscribeUrl}\n`;

  const html =
    `<p>Hi ${escapeHtml(name)},</p>` +
    `<p>${escapeHtml(lead)}</p>` +
    (excerpt ? `<blockquote style="margin:0 0 1em;padding-left:12px;border-left:3px solid #d1d5db;color:#374151">${escapeHtml(excerpt)}</blockquote>` : "") +
    `<p><a href="${escapeHtml(link)}">${escapeHtml(linkLabel)}</a></p>` +
    `<p style="color:#6b7280;font-size:12px">${escapeHtml(footer)} ` +
    `<a href="${escapeHtml(urls.unsubscribeUrl)}">Unsubscribe</a> from notification emails.</p>`;

  return { subject: oneLine(subject, 200), text, html };
}

// Distinct purpose, so the signature can't be mistaken for (or derived from) a login JWT
const UNSUBSCRIBE_PURPOSE = "ttue:email-unsubscribe:v1";
const TOKEN_FORMAT = /^([1-9]\d{0,9})\.([A-Za-z0-9_-]{43})$/;

function signature(purpose: string, userId: number, secret: string): string {
  return createHmac("sha256", secret).update(`${purpose}:${userId}`).digest("base64url");
}

export function signPurposeToken(purpose: string, userId: number, secret: string): string {
  return `${userId}.${signature(purpose, userId, secret)}`;
}

/** Non-expiring token identifying the user in unsubscribe links. */
export function signUnsubscribeToken(userId: number, secret: string): string {
  return signPurposeToken(UNSUBSCRIBE_PURPOSE, userId, secret);
}

/** Returns the user id of a valid unsubscribe token, otherwise null. */
export function verifyUnsubscribeToken(token: unknown, secret: string | undefined): number | null {
  if (typeof token !== "string" || !secret) return null;
  const match = token.match(TOKEN_FORMAT);
  if (!match) return null;
  const userId = Number(match[1]);
  if (!Number.isSafeInteger(userId) || userId <= 0) return null;
  const expected = Buffer.from(signature(UNSUBSCRIBE_PURPOSE, userId, secret));
  const given = Buffer.from(match[2]);
  return expected.length === given.length && timingSafeEqual(expected, given) ? userId : null;
}
