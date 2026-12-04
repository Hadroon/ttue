import { describe, expect, test } from "bun:test";
import { challengePath, challengeSlug, parseChallengePath } from "./challenge-url";

// Same list as frontend/src/app/shared/utils/challenge-url.spec.ts; both sides must slug identically
const SLUG_EXAMPLES: [string, string][] = [
  ["Fertiliser runoff is polluting our river", "fertiliser-runoff-is-polluting-our-river"],
  ["  Hello,   World!  ", "hello-world"],
  ["Árvíztűrő tükörfúrógép", "arvizturo-tukorfurogep"],
  ["Crème brûlée & Ça va?", "creme-brulee-ca-va"],
  ["Straße", "straße"],
  ["Ｆｕｌｌｗｉｄｔｈ ＡＢＣ １２３", "fullwidth-abc-123"],
  ["ﬁnance", "finance"],
  ["Привет, мир", "привет-мир"],
  ["水を守ろう", "水を守ろう"],
  ["COVID-19: 2nd wave", "covid-19-2nd-wave"],
  ["x² + ½", "x2-1-2"],
  ["İstanbul", "istanbul"],
  ["Ölçüm ve Şeffaflık", "olcum-ve-seffaflık"],
  ["Ελλάδα", "ελλαδα"],
  ["Tab\tand\nnewline", "tab-and-newline"],
  ["under_score", "under-score"],
  ["Ⅻ century", "xii-century"],
  ["emoji 🌍 test", "emoji-test"],
  ["---a---", "a"],
  ["!!!", ""],
  ["", ""],
  ["a".repeat(70), "a".repeat(60)],
  ["a".repeat(59) + " b", "a".repeat(59)],
  ["𠀀".repeat(61), "𠀀".repeat(60)],
];

describe("challengeSlug", () => {
  test.each(SLUG_EXAMPLES)("%j -> %j", (title, slug) => {
    expect(challengeSlug(title)).toBe(slug);
  });

  test("treats a missing title as empty", () => {
    expect(challengeSlug(undefined)).toBe("");
    expect(challengeSlug(null)).toBe("");
  });
});

describe("challengePath", () => {
  test("joins the id and the slug", () => {
    expect(challengePath(12, "Fertiliser runoff is polluting our river")).toBe("/c/12-fertiliser-runoff-is-polluting-our-river");
  });

  test("is just the id without a usable title", () => {
    expect(challengePath(12)).toBe("/c/12");
    expect(challengePath(12, "!!!")).toBe("/c/12");
  });

  test("percent-encodes non-ASCII slugs", () => {
    expect(challengePath(5, "Привет, мир")).toBe(`/c/5-${encodeURIComponent("привет-мир")}`);
  });
});

describe("parseChallengePath", () => {
  test("reads the leading digits and ignores the slug", () => {
    expect(parseChallengePath("/c/12-fertiliser-runoff")).toBe(12);
    expect(parseChallengePath("/c/12")).toBe(12);
    expect(parseChallengePath("/c/12-anything")).toBe(12);
    expect(parseChallengePath(`/c/5-${encodeURIComponent("привет")}`)).toBe(5);
  });

  test("rejects other paths and invalid ids", () => {
    for (const path of ["/c/", "/c/abc", "/c/-12", "/c/0", "/c/12/extra", "/challenges", "/article-workbench", "/c/99999999999999999999"]) {
      expect(parseChallengePath(path)).toBeNull();
    }
  });
});
