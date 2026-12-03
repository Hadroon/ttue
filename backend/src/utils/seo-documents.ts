import { challengePath } from "./challenge-url";
import { escapeHtml } from "./html-text";

export const SITEMAP_MAX_URLS = 50_000;
export const STATIC_PAGES = ["/", "/challenges", "/how-it-works", "/support", "/terms", "/privacy"];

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
