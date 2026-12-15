import { challengePath } from "./challenge-url";
import { escapeHtml } from "./html-text";

export const SITEMAP_MAX_URLS = 50_000;
export const STATIC_PAGES = ["/", "/challenges", "/how-it-works", "/about", "/support", "/terms", "/privacy"];

// "/profile$" and "/profile?" block only the private own-profile page; public /profile/<username> pages stay crawlable
const DISALLOWED_PATHS = ["/api/", "/admin", "/profile$", "/profile?", "/reset-password", "/complete-registration", "/add-challenge", "/add-idea", "/unsubscribe"];

export interface SitemapChallenge {
  id: number;
  title: string;
  updatedAt: Date;
}

export function buildRobotsTxt(origin: string): string {
  return [
    "User-agent: *",
    "Allow: /",
    ...DISALLOWED_PATHS.map(path => `Disallow: ${path}`),
    "",
    `Sitemap: ${origin}/sitemap.xml`,
    "",
  ].join("\n");
}

// llms.txt (https://llmstxt.org): a plain summary for AI assistants that a user points at this site
export function buildLlmsTxt(origin: string): string {
  return [
    "# Time to unite Earth",
    "",
    "> An open-source, nonpartisan civic platform. People describe real-world problems (challenges) or put forward concrete proposals, add and vote on ideas, write a shared draft through change requests, back or oppose the draft, and choose actions to push the change into the real world.",
    "",
    "Every challenge page contains the challenge, its top ideas and the current draft as plain HTML, so it can be read without running JavaScript. Content is written by users and is not verified by the platform. One account has one vote; reputation is earned per civic domain from upvotes.",
    "",
    "## Pages",
    "",
    `- [Challenges](${origin}/challenges): browse all challenges and proposals`,
    `- [How it works](${origin}/how-it-works): the five steps and common questions`,
    `- [About](${origin}/about): who runs the platform, how it is funded, what works today`,
    `- [Sitemap](${origin}/sitemap.xml): every public challenge page`,
    "",
    "## Optional",
    "",
    `- [Terms](${origin}/terms)`,
    `- [Privacy](${origin}/privacy)`,
    "",
  ].join("\n");
}

export function buildSitemapXml(origin: string, challenges: SitemapChallenge[]): string {
  const entries = [
    ...STATIC_PAGES.map(path => ({ loc: `${origin}${path}`, lastmod: null as string | null })),
    ...challenges.map(challenge => ({
      loc: `${origin}${challengePath(challenge.id, challenge.title)}`,
      lastmod: challenge.updatedAt.toISOString(),
    })),
  ].slice(0, SITEMAP_MAX_URLS);

  const urls = entries.map(({ loc, lastmod }) =>
    `  <url><loc>${escapeHtml(loc)}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ""}</url>`
  );
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls,
    "</urlset>",
    "",
  ].join("\n");
}
