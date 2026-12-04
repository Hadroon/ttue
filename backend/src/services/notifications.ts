// Email notifications about replies, ideas, comments and draft changes. Each notify* function takes
// plain ids, returns immediately and does its work in the background; errors are logged, never thrown.
import { eq, inArray } from "drizzle-orm";
import { db } from "../db";
import { challengeDraftProposals, challengeDrafts, challengeFollows, challenges, comments, ideas, users } from "../db/schema";
import { config } from "../config/app.config";
import { sendEmail } from "../utils/email";
import {
  allowNotification,
  buildNotificationEmail,
  displayName,
  selectRecipients,
  signUnsubscribeToken,
  type NotificationCandidate,
  type NotificationContext,
  type NotificationUser,
} from "./notifications-core";

// Resend accepts about 2 requests per second; emails go out one at a time with this gap
const SEND_GAP_MS = 600;

const contactColumns = {
  id: users.id,
  email: users.email,
  username: users.username,
  displayName: users.displayName,
  authProvider: users.authProvider,
  emailNotifications: users.emailNotifications,
  language: users.language,
};

let sendQueue: Promise<void> = Promise.resolve();

function debug(message: string): void {
  if (config.logging.level === "debug") console.debug(message);
}

function runInBackground(label: string, task: () => Promise<void>): void {
  void task().catch((error) => console.error(`Notification (${label}) failed:`, error));
}

function enqueueSend(send: () => Promise<void>): void {
  sendQueue = sendQueue
    .then(send)
    .catch((error) => console.error("Notification email error:", error))
    .then(() => Bun.sleep(SEND_GAP_MS));
}

async function loadUsers(ids: number[]): Promise<Map<number, NotificationUser>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Map();
  const rows = await db.select(contactColumns).from(users).where(inArray(users.id, unique));
  return new Map(rows.map((row) => [row.id, row]));
}

async function loadFollowers(challengeId: number): Promise<NotificationUser[]> {
  return db
    .select(contactColumns)
    .from(challengeFollows)
    .innerJoin(users, eq(users.id, challengeFollows.userId))
    .where(eq(challengeFollows.challengeId, challengeId));
}

async function loadChallenge(challengeId: number | null): Promise<{ id: number; title: string } | undefined> {
  if (!challengeId) return undefined;
  const [challenge] = await db
    .select({ id: challenges.id, title: challenges.title })
    .from(challenges)
    .where(eq(challenges.id, challengeId))
    .limit(1);
  return challenge;
}

function asCandidates(list: (NotificationUser | undefined)[], reason: NotificationCandidate["reason"]): NotificationCandidate[] {
  return list.filter((user): user is NotificationUser => !!user).map((user) => ({ user, reason }));
}

function dispatch(context: NotificationContext, candidates: NotificationCandidate[]): void {
  const secret = config.security.jwtSecret;
  if (!secret) {
    console.error("JWT_SECRET is not set; notification emails are disabled");
    return;
  }

  for (const recipient of selectRecipients(candidates, context.actorId)) {
    if (!allowNotification(recipient.user.id, context.challenge.id, recipient.reason)) {
      debug(`Notification for user ${recipient.user.id} on challenge ${context.challenge.id} skipped (throttled)`);
      continue;
    }
    const token = encodeURIComponent(signUnsubscribeToken(recipient.user.id, secret));
    const message = buildNotificationEmail(context, recipient, {
      appUrl: config.appUrl,
      unsubscribeUrl: `${config.appUrl}/unsubscribe?token=${token}`,
    });
    const to = recipient.user.email!;
    enqueueSend(async () => {
      const sent = await sendEmail({
        to,
        ...message,
        headers: {
          "List-Unsubscribe": `<${config.appUrl}/api/notifications/unsubscribe?token=${token}>`,
          "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
        },
      });
      if (!sent) console.error(`Notification email to user ${recipient.user.id} could not be sent`);
    });
  }
}

/** A new comment: a reply notifies the parent's author; a top-level comment the followers and the idea's author. */
export function notifyCommentCreated(commentId: number): void {
  runInBackground("comment", async () => {
    const [comment] = await db
      .select({
        id: comments.id,
        content: comments.content,
        authorId: comments.authorId,
        parentId: comments.parentId,
        ideaId: comments.ideaId,
        challengeId: comments.challengeId,
        draftId: comments.draftId,
      })
      .from(comments)
      .where(eq(comments.id, commentId))
      .limit(1);
    if (!comment) return;

    let challengeId = comment.challengeId;
    let idea: { id: number; title: string; authorId: number } | undefined;
    if (comment.ideaId) {
      const [row] = await db
        .select({ id: ideas.id, title: ideas.title, authorId: ideas.authorId, challengeId: ideas.challengeId })
        .from(ideas)
        .where(eq(ideas.id, comment.ideaId))
        .limit(1);
      idea = row;
      challengeId = row?.challengeId ?? null;
    } else if (comment.draftId) {
      const [draft] = await db
        .select({ challengeId: challengeDrafts.challengeId })
        .from(challengeDrafts)
        .where(eq(challengeDrafts.id, comment.draftId))
        .limit(1);
      challengeId = draft?.challengeId ?? null;
    }
    const challenge = await loadChallenge(challengeId);
    if (!challenge) return;

    let parentAuthorId: number | undefined;
    if (comment.parentId) {
      const [parent] = await db
        .select({ authorId: comments.authorId })
        .from(comments)
        .where(eq(comments.id, comment.parentId))
        .limit(1);
      parentAuthorId = parent?.authorId;
    }

    const people = await loadUsers([comment.authorId, parentAuthorId ?? 0, idea?.authorId ?? 0].filter(Boolean));
    const candidates = comment.parentId
      ? asCandidates([people.get(parentAuthorId ?? 0)], "reply")
      : [...asCandidates([people.get(idea?.authorId ?? 0)], "idea_author"), ...asCandidates(await loadFollowers(challenge.id), "follower")];

    const actor = people.get(comment.authorId);
    dispatch({
      event: {
        type: "comment",
        target: comment.ideaId ? "idea" : comment.draftId ? "draft" : "challenge",
        isReply: !!comment.parentId,
        commentId: comment.id,
        ideaId: idea?.id,
        ideaTitle: idea?.title,
      },
      actorId: comment.authorId,
      actorName: actor ? displayName(actor) : "Someone",
      challenge,
      content: comment.content,
    }, candidates);
  });
}

/** A new idea on a challenge notifies its followers. */
export function notifyIdeaCreated(ideaId: number): void {
  runInBackground("idea", async () => {
    const [idea] = await db
      .select({ id: ideas.id, title: ideas.title, content: ideas.content, authorId: ideas.authorId, challengeId: ideas.challengeId })
      .from(ideas)
      .where(eq(ideas.id, ideaId))
      .limit(1);
    const challenge = await loadChallenge(idea?.challengeId ?? null);
    if (!idea || !challenge) return;

    const actor = (await loadUsers([idea.authorId])).get(idea.authorId);
    dispatch({
      event: { type: "idea", ideaId: idea.id, ideaTitle: idea.title },
      actorId: idea.authorId,
      actorName: actor ? displayName(actor) : "Someone",
      challenge,
      content: idea.content,
    }, asCandidates(await loadFollowers(challenge.id), "follower"));
  });
}

async function loadProposal(proposalId: number) {
  const [proposal] = await db
    .select({
      id: challengeDraftProposals.id,
      content: challengeDraftProposals.content,
      status: challengeDraftProposals.status,
      proposerId: challengeDraftProposals.proposerId,
      draftCreatorId: challengeDrafts.creatorId,
      draftContent: challengeDrafts.content,
      challengeId: challengeDrafts.challengeId,
    })
    .from(challengeDraftProposals)
    .innerJoin(challengeDrafts, eq(challengeDrafts.id, challengeDraftProposals.draftId))
    .where(eq(challengeDraftProposals.id, proposalId))
    .limit(1);
  return proposal;
}

/** A change proposal on a draft notifies the draft's creator. */
export function notifyProposalSubmitted(proposalId: number): void {
  runInBackground("proposal", async () => {
    const proposal = await loadProposal(proposalId);
    const challenge = await loadChallenge(proposal?.challengeId ?? null);
    if (!proposal || !challenge) return;

    const people = await loadUsers([proposal.proposerId, proposal.draftCreatorId]);
    const actor = people.get(proposal.proposerId);
    dispatch({
      event: { type: "proposal_submitted" },
      actorId: proposal.proposerId,
      actorName: actor ? displayName(actor) : "Someone",
      challenge,
      content: proposal.content,
    }, asCandidates([people.get(proposal.draftCreatorId)], "draft_creator"));
  });
}

/** A resolved proposal notifies the proposer; an accepted one (the draft changed) also the followers. */
export function notifyProposalResolved(proposalId: number): void {
  runInBackground("proposal resolution", async () => {
    const proposal = await loadProposal(proposalId);
    const challenge = await loadChallenge(proposal?.challengeId ?? null);
    if (!proposal || !challenge || proposal.status === "pending") return;

    const accepted = proposal.status === "accepted";
    const people = await loadUsers([proposal.proposerId, proposal.draftCreatorId]);
    const actor = people.get(proposal.draftCreatorId);
    const proposer = people.get(proposal.proposerId);
    const candidates = [
      ...asCandidates([proposer], "proposer"),
      ...(accepted ? asCandidates(await loadFollowers(challenge.id), "follower") : []),
    ];
    dispatch({
      event: { type: "proposal_resolved", accepted, proposerName: proposer ? displayName(proposer) : "a participant" },
      actorId: proposal.draftCreatorId,
      actorName: actor ? displayName(actor) : "The draft's author",
      challenge,
      content: accepted ? proposal.draftContent : proposal.content,
    }, candidates);
  });
}

/** Makes the creator of a new challenge follow it; failures are logged, not thrown. */
export async function autoFollowChallenge(userId: number, challengeId: number): Promise<void> {
  try {
    await db.insert(challengeFollows).values({ userId, challengeId }).onConflictDoNothing();
  } catch (error) {
    console.error(`Auto-follow of challenge ${challengeId} by user ${userId} failed:`, error);
  }
}
