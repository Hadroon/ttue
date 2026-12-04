import { describe, expect, test } from "bun:test";
import { PgDialect } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { challengeOrderBy, parseChallengeSort } from "./challenge-sort";

const render = (sort: Parameters<typeof challengeOrderBy>[0]) =>
  new PgDialect().sqlToQuery(sql.join(challengeOrderBy(sort), sql`, `)).sql;

describe("parseChallengeSort", () => {
  test("accepts the known sort modes", () => {
    expect(parseChallengeSort("top")).toBe("top");
    expect(parseChallengeSort("new")).toBe("new");
    expect(parseChallengeSort("active")).toBe("active");
  });

  test("falls back to top when missing or invalid", () => {
    expect(parseChallengeSort(null)).toBe("top");
    expect(parseChallengeSort("")).toBe("top");
    expect(parseChallengeSort("garbage")).toBe("top");
    expect(parseChallengeSort("NEW")).toBe("top");
    expect(parseChallengeSort("toString")).toBe("top");
  });
});

describe("challengeOrderBy", () => {
  const tieBreak = `"challenges"."created_at" desc, "challenges"."id" desc`;

  test("top orders by votes, then newest, then id", () => {
    expect(render("top")).toBe(`"challenges"."votes" desc, ${tieBreak}`);
  });

  test("new orders by newest, then id", () => {
    expect(render("new")).toBe(tieBreak);
  });

  test("active orders by latest activity across ideas, comments and the draft", () => {
    const query = render("active");
    expect(query.startsWith("GREATEST(")).toBe(true);
    expect(query.endsWith(`DESC, ${tieBreak}`)).toBe(true);
    for (const ref of [`"comments"."challenge_id"`, `"comments"."idea_id"`, `"comments"."draft_id"`, `"challenge_drafts"."updated_at"`, `"ideas"."created_at"`]) {
      expect(query).toContain(ref);
    }
  });
});
