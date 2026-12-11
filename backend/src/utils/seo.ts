import { desc, eq } from "drizzle-orm";
import { db } from "../db";
import { challenges } from "../db/schema";
import { buildLlmsTxt, buildRobotsTxt, buildSitemapXml, SITEMAP_MAX_URLS, STATIC_PAGES } from "./seo-documents";
import { publicOrigin } from "./social-meta";

const CACHE_CONTROL = "public, max-age=3600";

// GET /robots.txt
export function handleRobotsTxt(req: Request): Response {
  return new Response(buildRobotsTxt(publicOrigin(req, new URL(req.url))), {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": CACHE_CONTROL },
  });
}

// GET /llms.txt
export function handleLlmsTxt(req: Request): Response {
  return new Response(buildLlmsTxt(publicOrigin(req, new URL(req.url))), {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": CACHE_CONTROL },
  });
}

// GET /sitemap.xml (moderator-marked challenges are left out)
export async function handleSitemapXml(req: Request): Promise<Response> {
  try {
    const rows = await db
      .select({ id: challenges.id, title: challenges.title, updatedAt: challenges.updatedAt })
      .from(challenges)
      .where(eq(challenges.isMarked, false))
      .orderBy(desc(challenges.updatedAt))
      .limit(SITEMAP_MAX_URLS - STATIC_PAGES.length);
    return new Response(buildSitemapXml(publicOrigin(req, new URL(req.url)), rows), {
      headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": CACHE_CONTROL },
    });
  } catch (error) {
    console.error("Sitemap error:", error);
    return new Response("Sitemap temporarily unavailable", {
      status: 503,
      headers: { "Content-Type": "text/plain", "Retry-After": "300" },
    });
  }
}
