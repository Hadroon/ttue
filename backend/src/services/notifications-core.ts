// Pure parts of the email notifications: recipient selection, throttling, email builders and
// unsubscribe tokens. Database access and sending live in services/notifications.ts.
import { createHmac, timingSafeEqual } from "node:crypto";
import { challengePath } from "../utils/challenge-url";
import { escapeHtml } from "../utils/email";
import { toPlainText } from "../utils/html-text";
import { rateLimit } from "../utils/rate-limit";
import { DEFAULT_LANGUAGE, format, isLanguage, type Language } from "../i18n/language";
import { EMAIL_MESSAGES } from "../i18n/email-messages";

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
  /** Interface language; null (not known yet) means English */
  language?: string | null;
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

function wording(context: NotificationContext, reason: NotificationReason, lang: Language): Wording {
  const texts = EMAIL_MESSAGES[lang];
  const t = texts.notification;
  const { event, actorName: actor } = context;
  const title = texts.quote(oneLine(context.challenge.title, SUBJECT_TITLE_LENGTH));
  const fill = (template: string, extra: Record<string, string> = {}) => format(template, { actor, title, ...extra });

  switch (event.type) {
    case "comment": {
      if (event.isReply) {
        const w = t.reply;
        return { subject: fill(w.subject), lead: fill(w.lead), linkLabel: w.linkLabel, why: w.why };
      }
      const idea = texts.quote(oneLine(event.ideaTitle ?? "", SUBJECT_TITLE_LENGTH));
      if (reason === "idea_author") {
        const w = t.ideaAuthor;
        return { subject: fill(w.subject), lead: fill(w.lead, { idea }), linkLabel: w.linkLabel, why: w.why };
      }
      const w = t.comment;
      const lead = event.target === "idea" ? w.leadIdea : event.target === "draft" ? w.leadDraft : w.leadChallenge;
      return { subject: fill(w.subject), lead: fill(lead, { idea }), linkLabel: w.linkLabel, why: t.following };
    }
    case "idea": {
      const w = t.idea;
      const idea = texts.quote(oneLine(event.ideaTitle, SUBJECT_TITLE_LENGTH));
      return { subject: fill(w.subject), lead: fill(w.lead, { idea }), linkLabel: w.linkLabel, why: t.following };
    }
    case "proposal_submitted": {
      const w = t.proposalSubmitted;
      return { subject: fill(w.subject), lead: fill(w.lead), linkLabel: w.linkLabel, why: w.why };
    }
    case "proposal_resolved": {
      if (reason === "proposer") {
        const w = event.accepted ? t.proposalAccepted : t.proposalRejected;
        return { subject: fill(w.subject), lead: fill(w.lead), linkLabel: t.proposalResolved.linkLabel, why: t.proposalResolved.why };
      }
      const w = t.draftUpdated;
      const proposer = oneLine(event.proposerName, 60);
      return { subject: fill(w.subject), lead: fill(w.lead, { proposer }), linkLabel: w.linkLabel, why: t.following };
    }
  }
}

export function buildNotificationEmail(
  context: NotificationContext,
  recipient: NotificationCandidate,
  urls: { appUrl: string; unsubscribeUrl: string },
): NotificationEmail {
  const ctx = { ...context, actorName: oneLine(context.actorName, 60) };
  const lang: Language = isLanguage(recipient.user.language) ? recipient.user.language : DEFAULT_LANGUAGE;
  const texts = EMAIL_MESSAGES[lang];
  const { subject, lead, linkLabel, why } = wording(ctx, recipient.reason, lang);
  const name = oneLine(displayName(recipient.user), 60);
  const excerpt = toPlainText(context.content, EXCERPT_LENGTH);
  const link = notificationUrl(urls.appUrl, context);
  const greeting = format(texts.greeting, { name });
  const footer = format(texts.notification.footer, { why });
  const unsubscribe = format(texts.notification.unsubscribeText, { url: urls.unsubscribeUrl });

  const text =
    `${greeting}\n\n` +
    `${lead}\n\n` +
    (excerpt ? `${excerpt}\n\n` : "") +
    `${linkLabel}: ${link}\n\n` +
    `--\n${footer}\n${unsubscribe}\n`;

  const html =
    `<p>${escapeHtml(greeting)}</p>` +
    `<p>${escapeHtml(lead)}</p>` +
    (excerpt ? `<blockquote style="margin:0 0 1em;padding-left:12px;border-left:3px solid #d1d5db;color:#374151">${escapeHtml(excerpt)}</blockquote>` : "") +
    `<p><a href="${escapeHtml(link)}">${escapeHtml(linkLabel)}</a></p>` +
    `<p style="color:#6b7280;font-size:12px">${escapeHtml(footer)} ` +
    `<a href="${escapeHtml(urls.unsubscribeUrl)}">${escapeHtml(texts.notification.unsubscribeLink)}</a>` +
    `${escapeHtml(texts.notification.unsubscribeAfter)}</p>`;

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
