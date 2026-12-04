import { desc, sql, type SQL } from "drizzle-orm";
import { challenges, ideas, comments, challengeDrafts } from "../db/schema";

export const CHALLENGE_SORTS = ["top", "new", "active"] as const;
export type ChallengeSort = (typeof CHALLENGE_SORTS)[number];

export function parseChallengeSort(value: string | null | undefined): ChallengeSort {
  return (CHALLENGE_SORTS as readonly string[]).includes(value ?? "") ? (value as ChallengeSort) : "top";
}

// Latest of the challenge's own update, its newest idea, its newest comment (on the challenge, its ideas or its draft)
// and its draft's last update; each subquery is a lookup on an existing *_challenge_idx / *_idea_idx / *_draft_idx index.
// GREATEST ignores NULLs, so challenges without ideas, comments or a draft fall back to updated_at.
export const challengeActivity = sql`GREATEST(
  ${challenges.updatedAt},
  (SELECT max(${ideas.createdAt}) FROM ${ideas} WHERE ${ideas.challengeId} = ${challenges.id}),
  (SELECT max(${comments.createdAt}) FROM ${comments} WHERE ${comments.challengeId} = ${challenges.id}),
  (SELECT max(${comments.createdAt}) FROM ${comments} INNER JOIN ${ideas} ON ${comments.ideaId} = ${ideas.id} WHERE ${ideas.challengeId} = ${challenges.id}),
  (SELECT GREATEST(${challengeDrafts.updatedAt}, (SELECT max(${comments.createdAt}) FROM ${comments} WHERE ${comments.draftId} = ${challengeDrafts.id}))
     FROM ${challengeDrafts} WHERE ${challengeDrafts.challengeId} = ${challenges.id})
)`;

export function challengeOrderBy(sort: ChallengeSort): SQL[] {
  const tieBreak = [desc(challenges.createdAt), desc(challenges.id)];
  switch (sort) {
    case "new":
      return tieBreak;
    case "active":
      return [sql`${challengeActivity} DESC`, ...tieBreak];
    default:
      return [desc(challenges.votes), ...tieBreak];
  }
}
