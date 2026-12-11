import { describe, expect, test } from "bun:test";
import { buildLlmsTxt, buildRobotsTxt, buildSitemapXml, SITEMAP_MAX_URLS } from "./seo-documents";

describe("buildRobotsTxt", () => {
  test("blocks private pages only and points to the sitemap", () => {
    const text = buildRobotsTxt("https://forum.example");
    for (const path of ["/api/", "/admin", "/profile$", "/reset-password", "/complete-registration", "/add-challenge", "/add-idea", "/unsubscribe"]) {
      expect(text).toContain(`Disallow: ${path}\n`);
    }
    expect(text).not.toContain("Disallow: /profile/");
    expect(text).toContain("Sitemap: https://forum.example/sitemap.xml");
  });
});

describe("buildSitemapXml", () => {
  test("lists static pages and escaped challenge URLs with lastmod", () => {
    const xml = buildSitemapXml("https://forum.example", [
      { id: 7, title: "Clean water", updatedAt: new Date("2026-01-02T03:04:05Z") },
    ]);
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(xml).toContain("<url><loc>https://forum.example/</loc></url>");
    expect(xml).toContain("<loc>https://forum.example/how-it-works</loc>");
    expect(xml).toContain("<url><loc>https://forum.example/c/7-clean-water</loc><lastmod>2026-01-02T03:04:05.000Z</lastmod></url>");
  });

  test("escapes ampersands and markup in URLs", () => {
    const xml = buildSitemapXml("https://forum.example/?a=1&b=<2>", []);
    expect(xml).toContain("<loc>https://forum.example/?a=1&amp;b=&lt;2&gt;/</loc>");
  });

  test("caps the number of URLs", () => {
    const rows = Array.from({ length: SITEMAP_MAX_URLS + 10 }, (_, i) => ({ id: i + 1, title: "t", updatedAt: new Date(0) }));
    expect(buildSitemapXml("https://forum.example", rows).match(/<url>/g)!.length).toBe(SITEMAP_MAX_URLS);
  });
});

describe("buildLlmsTxt", () => {
  test("summarises the site and links its main pages", () => {
    const text = buildLlmsTxt("https://timetounite.earth");
    expect(text.startsWith("# Time to unite Earth\n\n> ")).toBe(true);
    expect(text).toContain("- [How it works](https://timetounite.earth/how-it-works)");
    expect(text).toContain("- [Sitemap](https://timetounite.earth/sitemap.xml)");
  });
});
