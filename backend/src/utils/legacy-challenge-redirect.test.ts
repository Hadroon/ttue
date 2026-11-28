import { describe, expect, test } from "bun:test";
import { redirectLegacyChallengeUrl } from "./legacy-challenge-redirect";

const titles: Record<number, string> = { 12: "Fertiliser runoff is polluting our river" };
const findTitle = async (id: number) => titles[id] ?? null;

function redirect(path: string, method = "GET", lookup = findTitle) {
  const url = new URL(`https://forum.example${path}`);
  return redirectLegacyChallengeUrl(new Request(url, { method }), url, lookup);
}

describe("redirectLegacyChallengeUrl", () => {
  test("moves an existing challenge permanently to its readable URL, keeping only the section", async () => {
    const res = await redirect("/article-workbench?challengeId=12&section=draft&utm_source=x");
    expect(res?.status).toBe(301);
    expect(res?.headers.get("Location")).toBe("/c/12-fertiliser-runoff-is-polluting-our-river?section=draft");

    const head = await redirect("/article-workbench?challengeId=12", "HEAD");
    expect(head?.status).toBe(301);
    expect(head?.headers.get("Location")).toBe("/c/12-fertiliser-runoff-is-polluting-our-river");
  });

  test("leaves missing, invalid and unknown ids, other methods and other paths to the SPA", async () => {
    for (const path of [
      "/article-workbench",
      "/article-workbench?challengeId=",
      "/article-workbench?challengeId=abc",
      "/article-workbench?challengeId=12abc",
      "/article-workbench?challengeId=0",
      "/article-workbench?challengeId=999",
      "/challenges?challengeId=12",
    ]) {
      expect(await redirect(path)).toBeNull();
    }
    expect(await redirect("/article-workbench?challengeId=12", "POST")).toBeNull();
  });

  test("serves the SPA when the lookup fails", async () => {
    const failing = async () => { throw new Error("db down"); };
    expect(await redirect("/article-workbench?challengeId=12", "GET", failing)).toBeNull();
  });
});
