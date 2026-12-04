import { beforeEach, describe, expect, mock, test } from "bun:test";

// Each awaited query ends in .limit(); results are handed out in query order
let results: unknown[][] = [];
const chain: Record<string, unknown> = {};
for (const method of ["select", "from", "where", "leftJoin", "orderBy"]) {
  chain[method] = () => chain;
}
chain.limit = async () => results.shift() ?? [];
mock.module("../db", () => ({ db: chain }));

const { injectSocialMeta } = await import("./social-meta");

const html = '<!doctype html><html><head><title>EarthForumApp</title></head><body>\n  <app-root ng-version="20"></app-root>\n</body></html>';

function render(path: string, headers: Record<string, string> = {}) {
  const url = new URL(`https://forum.example${path}`);
  return injectSocialMeta(html, new Request(url, { headers }), url);
}

function appRoot(out: string): string {
  return out.match(/<app-root[^>]*>([\s\S]*)<\/app-root>/)![1];
}

function challengeRow(overrides: Record<string, unknown> = {}) {
  return { title: "Clean water", description: "Text", type: "challenge", tags: [], isMarked: false, creatorUsername: "ada", ...overrides };
}

describe("injectSocialMeta", () => {
  beforeEach(() => {
    results = [];
    delete process.env.DOMAIN;
  });

  test("adds default tags, large share image and canonical for ordinary pages", async () => {
    const out = await render("/terms?ref=x");
    expect(out).toContain("<title>Time to Unite Earth</title>");
    expect(out).toContain('<meta property="og:title" content="Time to Unite Earth">');
    expect(out).toContain('<meta property="og:url" content="https://forum.example/terms?ref=x">');
    expect(out).toContain('<meta property="og:image" content="https://forum.example/og-image.png">');
    expect(out).toContain('<meta property="og:image:width" content="1200">');
    expect(out).toContain('<meta property="og:image:height" content="630">');
    expect(out).toContain('<meta name="twitter:card" content="summary_large_image">');
    expect(out).toContain('<meta name="twitter:image" content="https://forum.example/og-image.png">');
    expect(out).toContain('<link rel="canonical" href="https://forum.example/terms">');
    expect(out.indexOf("og:title")).toBeLessThan(out.indexOf("</head>"));
    expect(appRoot(out)).toBe("");
  });

  test("uses the challenge title, plain-text description and a canonical without section", async () => {
    results = [[challengeRow({ title: 'Clean "water"', description: "<p>Rivers are <b>polluted</b> &amp; dying.</p>" })], [], []];
    const out = await render("/c/7-clean-water?section=ideas");
    expect(out).toContain('<meta property="og:title" content="Clean &quot;water&quot; | Time to Unite Earth">');
    expect(out).toContain('<meta property="og:description" content="Rivers are polluted &amp; dying.">');
    expect(out).toContain('<meta property="og:url" content="https://forum.example/c/7-clean-water?section=ideas">');
    expect(out).toContain('<meta property="og:type" content="article">');
    expect(out).toContain('<link rel="canonical" href="https://forum.example/c/7-clean-water">');
  });

  test("puts a challenge snapshot with ideas and draft inside app-root", async () => {
    results = [
      [challengeRow({ description: "<p>Rivers are dying.</p>", tags: ["water"] })],
      [{ title: "Sand filters", content: "<p>Cheap</p>", authorUsername: "bob" }],
      [{ content: "<p>Every town shall test its water.</p>" }],
    ];
    const snapshot = appRoot(await render("/c/7-clean-water"));
    expect(snapshot).toContain("<h1>Clean water</h1>");
    expect(snapshot).toContain("Challenge · posted by @ada · Tags: water");
    expect(snapshot).toContain("<p>Rivers are dying.</p>");
    expect(snapshot).toContain("<h3>Sand filters</h3>");
    expect(snapshot).toContain("<p>Every town shall test its water.</p>");
    expect(snapshot).toContain('<a href="/challenges">');
  });

  test("labels draft bill links", async () => {
    results = [[challengeRow()]];
    const out = await render("/c/7?section=draft");
    expect(out).toContain('content="Draft bill: Clean water | Time to Unite Earth"');
  });

  test("points the canonical at the correct slug when the request slug is wrong or missing", async () => {
    results = [[challengeRow({ title: "Fertiliser runoff is polluting our river" })]];
    const wrong = await render("/c/12-old-title?section=draft");
    expect(wrong).toContain('<link rel="canonical" href="https://forum.example/c/12-fertiliser-runoff-is-polluting-our-river">');
    expect(wrong).toContain('content="Draft bill: Fertiliser runoff is polluting our river | Time to Unite Earth"');

    results = [[challengeRow()]];
    expect(await render("/c/7")).toContain('<link rel="canonical" href="https://forum.example/c/7-clean-water">');
  });

  test("still resolves a legacy challenge URL", async () => {
    results = [[challengeRow()]];
    const out = await render("/article-workbench?challengeId=7&section=draft");
    expect(out).toContain('content="Draft bill: Clean water | Time to Unite Earth"');
    expect(out).toContain('<link rel="canonical" href="https://forum.example/c/7-clean-water">');
  });

  test("injects no snapshot for a moderator-marked challenge", async () => {
    results = [[challengeRow({ isMarked: true })], [{ title: "Idea", content: "x", authorUsername: "bob" }], [{ content: "draft" }]];
    const out = await render("/c/7-clean-water");
    expect(appRoot(out)).toBe("");
    expect(results).toHaveLength(2);
  });

  test("falls back to defaults for an unknown challenge or invalid id", async () => {
    const unknown = await render("/c/999-gone");
    expect(unknown).toContain('og:title" content="Time to Unite Earth"');
    expect(unknown).toContain('<link rel="canonical" href="https://forum.example/c/999">');
    expect(appRoot(unknown)).toBe("");
    const invalid = await render("/article-workbench?challengeId=abc");
    expect(invalid).toContain('og:title" content="Time to Unite Earth"');
    expect(invalid).toContain('<link rel="canonical" href="https://forum.example/article-workbench">');
  });

  test("lists top challenges on the home and challenges pages", async () => {
    results = [[{ id: 3, title: "Clean water" }]];
    const home = appRoot(await render("/"));
    expect(home).toContain("<h1>Time to Unite Earth</h1>");
    expect(home).toContain('<a href="/c/3-clean-water">Clean water</a>');

    results = [[{ id: 3, title: "Clean water", description: "<p>Rivers</p>" }]];
    const list = appRoot(await render("/challenges?q=water"));
    expect(list).toContain('<a href="/c/3-clean-water">Clean water</a><br>Rivers');
  });

  test("uses the profile bio for profile links", async () => {
    results = [[{ username: "ada", displayName: "Ada L.", bio: "Civic hacker" }]];
    const out = await render("/profile/ada");
    expect(out).toContain('og:title" content="Ada L. on Time to Unite Earth"');
    expect(out).toContain('og:description" content="Civic hacker"');
  });

  test("escapes markup in user content and truncates long descriptions", async () => {
    const hostile = `</title></head><script>alert(1)</script>"><img src=x onerror=alert(2)></app-root> $& ${"a".repeat(500)}`;
    results = [[challengeRow({ title: hostile, description: hostile })], [{ title: hostile, content: hostile, authorUsername: hostile }], [{ content: hostile }]];
    const out = await render("/c/1");
    expect(out).not.toContain("<img");
    expect(out).not.toContain("<script");
    expect(out.match(/<\/head>/g)).toHaveLength(1);
    expect(out.match(/<\/app-root>/g)).toHaveLength(1);
    expect(out).toContain("$&amp;");
    const description = out.match(/property="og:description" content="([^"]*)"/)![1];
    expect(description.length).toBeLessThanOrEqual(260);
  });

  test("respects forwarded headers behind a proxy", async () => {
    const out = await render("/how-it-works", { "x-forwarded-proto": "https", "x-forwarded-host": "earthforum.org" });
    expect(out).toContain('og:url" content="https://earthforum.org/how-it-works"');
    expect(out).toContain('<link rel="canonical" href="https://earthforum.org/how-it-works">');
  });
});
