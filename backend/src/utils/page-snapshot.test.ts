import { describe, expect, test } from "bun:test";
import { toParagraphs, toPlainText } from "./html-text";
import { injectSnapshot, renderChallengeListSnapshot, renderChallengeSnapshot, renderHomeSnapshot } from "./page-snapshot";

const PAYLOAD = `</app-root><script>alert(1)</script><img src=x onerror="alert(2)"><a href="javascript:alert(3)">x</a> $& $1`;

function challenge(overrides: Record<string, unknown> = {}) {
  return {
    id: 7,
    title: "Clean water",
    description: "<p>Rivers are <b>polluted</b>.</p><p>We need filters &amp; laws.</p>",
    type: "challenge",
    tags: ["water", "health"],
    creatorUsername: "ada",
    ...overrides,
  };
}

// Only markup produced by the renderer itself may appear in the output
function expectInert(html: string) {
  expect(html).not.toContain("<script");
  expect(html).not.toContain("<img");
  expect(html).not.toContain("</app-root>");
  expect(html).not.toMatch(/<[^>]*\son\w+=/i);
  expect(html).not.toContain('href="javascript:');
}

describe("toParagraphs / toPlainText", () => {
  test("keeps paragraph breaks and decodes entities as text", () => {
    expect(toParagraphs("<p>One &amp; <i>two</i></p><p>&lt;b&gt;three&#8217;s</p>", 100)).toEqual(["One & two", "<b>three’s"]);
    expect(toParagraphs("line one\nline two", 100)).toEqual(["line one", "line two"]);
  });

  test("drops script bodies and caps the total length", () => {
    expect(toPlainText("<script>alert(1)</script>Hello", 100)).toBe("Hello");
    const paragraphs = toParagraphs(`<p>${"a".repeat(30)}</p><p>${"b".repeat(30)}</p><p>c</p>`, 40);
    expect(paragraphs).toHaveLength(2);
    expect(paragraphs[1]).toBe(`${"b".repeat(9)}…`);
  });
});

describe("renderChallengeSnapshot", () => {
  test("renders title, type, tags, description, ideas, draft and a link back", () => {
    const html = renderChallengeSnapshot(
      challenge({ type: "proposal" }),
      [{ title: "Sand filters", content: "<p>Cheap &amp; simple</p>", authorUsername: "bob" }],
      "<h2>Section 1</h2><p>Every town shall test its water.</p>",
    );
    expect(html).toContain("<h1>Clean water</h1>");
    expect(html).toContain("Proposal · posted by @ada · Tags: water, health");
    expect(html).toContain("<p>Rivers are polluted.</p><p>We need filters &amp; laws.</p>");
    expect(html).toContain("<h2>Top ideas</h2><section><h3>Sand filters</h3>");
    expect(html).toContain("by @bob");
    expect(html).toContain("<p>Cheap &amp; simple</p>");
    expect(html).toContain("<h2>Draft bill</h2><p>Section 1</p><p>Every town shall test its water.</p>");
    expect(html).toContain('<a href="/challenges">');
    expect(html).toContain('style="max-width:760px;');
  });

  test("omits empty idea and draft sections and caps long text", () => {
    const html = renderChallengeSnapshot(challenge({ description: "x".repeat(6000), tags: null }), [], null);
    expect(html).not.toContain("Top ideas");
    expect(html).not.toContain("Draft bill");
    expect(html).not.toContain("Tags:");
    expect(html).toContain(`${"x".repeat(4999)}…`);
    expect(html).not.toContain("x".repeat(5000));
  });

  test("makes hostile titles, tags, usernames and rich text inert", () => {
    const html = renderChallengeSnapshot(
      challenge({ title: PAYLOAD, description: PAYLOAD, tags: [PAYLOAD], creatorUsername: PAYLOAD }),
      [{ title: PAYLOAD, content: PAYLOAD, authorUsername: PAYLOAD }],
      PAYLOAD,
    );
    expectInert(html);
    expect(html).toContain("&lt;/app-root&gt;&lt;script&gt;alert(1)&lt;/script&gt;");
  });

  test("adds the location and marks the content with the challenge language", () => {
    const html = renderChallengeSnapshot(
      challenge({ countryCode: "HU", place: " Budapest ", language: "hu" }),
      [{ title: "Szűrők", content: "Olcsó", authorUsername: "bob" }],
      "Törvény",
    );
    expect(html).toContain('<article lang="hu"><h1>Clean water</h1>');
    expect(html).toContain('<p style="color:#57606a" lang="en">Location: Budapest, Hungary</p>');
    expect(html).toContain('<h2 lang="en">Top ideas</h2>');
    expect(html).toContain('<h2 lang="en">Draft bill</h2>');
  });

  test("defaults to English, omits a worldwide location and escapes the place", () => {
    const worldwide = renderChallengeSnapshot(challenge({ countryCode: null, place: null, language: "en" }), [], null);
    expect(worldwide).toContain('<article lang="en">');
    expect(worldwide).not.toContain("Location:");
    expect(renderChallengeSnapshot(challenge(), [], null)).toContain('<article lang="en">');
    expect(renderChallengeSnapshot(challenge({ countryCode: "XX", language: '"><script>' }), [], null)).not.toContain("Location:");

    const hostile = renderChallengeSnapshot(challenge({ countryCode: "DE", place: PAYLOAD, language: "zz" }), [], null);
    expectInert(hostile);
    expect(hostile).toContain('<article lang="en">');
    expect(hostile).toContain("Location: &lt;/app-root&gt;&lt;script&gt;");
    expect(hostile).toContain(", Germany</p>");
  });
});

describe("list snapshots", () => {
  test("home links the top challenges and main pages", () => {
    const html = renderHomeSnapshot("Site", "About us", [{ id: 3, title: "Clean water" }, { id: 4, title: PAYLOAD }]);
    expect(html).toContain("<h1>Site</h1><p>About us</p>");
    expect(html).toContain('<li><a href="/c/3-clean-water">Clean water</a></li>');
    expect(html).toContain('<a href="/challenges">');
    expect(html).toContain('<a href="/how-it-works">');
    expectInert(html);
  });

  test("challenge list adds a one-line plain-text summary", () => {
    const html = renderChallengeListSnapshot([{ id: 3, title: "Clean water", description: `<p>Rivers</p><p>${"y".repeat(300)}</p>` }, { id: 4, title: PAYLOAD, description: PAYLOAD }]);
    expect(html).toContain('<a href="/c/3-clean-water">Clean water</a><br>Rivers yyy');
    expect(html).not.toContain("y".repeat(200));
    expectInert(html);
  });
});

describe("injectSnapshot", () => {
  test("fills app-root with attributes and whitespace, keeping $ sequences literal", () => {
    const page = '<body>\n  <app-root ng-version="20" class="x">\n  </app-root >\n<script src="main.js"></script></body>';
    const out = injectSnapshot(page, "<p>$& $1 $$</p>");
    expect(out).toBe('<body>\n  <app-root ng-version="20" class="x"><p>$& $1 $$</p></app-root>\n<script src="main.js"></script></body>');
  });

  test("leaves the page unchanged without an app-root", () => {
    expect(injectSnapshot("<body></body>", "<p>x</p>")).toBe("<body></body>");
  });
});
