import { and, desc, eq } from "drizzle-orm";
import { db } from "../db";
import { challengeDrafts, challenges, ideas, users } from "../db/schema";
import { challengePath, parseChallengePath } from "./challenge-url";
import { escapeHtml, toPlainText } from "./html-text";
import { injectSnapshot, renderChallengeListSnapshot, renderChallengeSnapshot, renderHomeSnapshot } from "./page-snapshot";

const SITE_NAME = "Time to Unite Earth";
const DEFAULT_DESCRIPTION = "Turn real-world problems into shared solutions: discuss challenges, propose ideas and draft bills together.";
const MAX_DESCRIPTION = 200;
const HOME_CHALLENGES = 20;
const LIST_CHALLENGES = 50;
const SNAPSHOT_IDEAS = 10;

interface SocialMeta {
  title: string;
  description: string;
  type: "website" | "article" | "profile";
}

interface PageInfo {
  meta: SocialMeta;
  canonicalPath: string;
  snapshot: string | null;
}

// "/c/<id>-<slug>", or the legacy "/article-workbench?challengeId=<id>" when it was not redirected
function challengeIdOf(url: URL): number | null {
  if (url.pathname === "/article-workbench") {
    const id = Number(url.searchParams.get("challengeId"));
    return Number.isInteger(id) && id > 0 ? id : null;
  }
  return parseChallengePath(url.pathname);
}

async function resolveChallengePage(url: URL, page: PageInfo): Promise<void> {
  const id = challengeIdOf(url);
  if (id === null) {
    return;
  }
  page.canonicalPath = challengePath(id);

  const [challenge] = await db
    .select({
      title: challenges.title,
      description: challenges.description,
      type: challenges.type,
      tags: challenges.tags,
      isMarked: challenges.isMarked,
      countryCode: challenges.countryCode,
      place: challenges.place,
      language: challenges.language,
      creatorUsername: users.username,
    })
    .from(challenges)
    .leftJoin(users, eq(challenges.creatorId, users.id))
    .where(eq(challenges.id, id))
    .limit(1);
  if (!challenge) {
    return;
  }

  const isDraft = url.searchParams.get("section") === "draft";
  page.canonicalPath = challengePath(id, challenge.title);
  page.meta = {
    title: `${isDraft ? "Draft bill: " : ""}${challenge.title} | ${SITE_NAME}`,
    description: toPlainText(challenge.description, MAX_DESCRIPTION) || DEFAULT_DESCRIPTION,
    type: "article",
  };
  if (challenge.isMarked) {
    return;
  }

  const [topIdeas, [draft]] = await Promise.all([
    db
      .select({ title: ideas.title, content: ideas.content, authorUsername: users.username })
      .from(ideas)
      .leftJoin(users, eq(ideas.authorId, users.id))
      .where(and(eq(ideas.challengeId, id), eq(ideas.isMarked, false)))
      .orderBy(desc(ideas.score), desc(ideas.createdAt))
      .limit(SNAPSHOT_IDEAS),
    db
      .select({ content: challengeDrafts.content })
      .from(challengeDrafts)
      .where(eq(challengeDrafts.challengeId, id))
      .limit(1),
  ]);
  page.snapshot = renderChallengeSnapshot({ id, ...challenge }, topIdeas, draft?.content ?? null);
}

// Crawlers and social previews do not run JavaScript, so the page must carry its metadata and text in the HTML itself
async function resolvePage(url: URL): Promise<PageInfo> {
  const page: PageInfo = {
    meta: { title: SITE_NAME, description: DEFAULT_DESCRIPTION, type: "website" },
    canonicalPath: url.pathname,
    snapshot: null,
  };

  try {
    if (url.pathname === "/") {
      const top = await db
        .select({ id: challenges.id, title: challenges.title })
        .from(challenges)
        .where(eq(challenges.isMarked, false))
        .orderBy(desc(challenges.votes), desc(challenges.createdAt))
        .limit(HOME_CHALLENGES);
      page.snapshot = renderHomeSnapshot(SITE_NAME, DEFAULT_DESCRIPTION, top);
      return page;
    }

    if (url.pathname === "/challenges") {
      const list = await db
        .select({ id: challenges.id, title: challenges.title, description: challenges.description })
        .from(challenges)
        .where(eq(challenges.isMarked, false))
        .orderBy(desc(challenges.votes), desc(challenges.createdAt))
        .limit(LIST_CHALLENGES);
      page.snapshot = renderChallengeListSnapshot(list);
      return page;
    }

    if (url.pathname === "/article-workbench" || url.pathname.startsWith("/c/")) {
      await resolveChallengePage(url, page);
      return page;
    }

    const profileMatch = url.pathname.match(/^\/profile\/([^/]+)$/);
    if (profileMatch) {
      const [user] = await db
        .select({ username: users.username, displayName: users.displayName, bio: users.bio })
        .from(users)
        .where(eq(users.username, decodeURIComponent(profileMatch[1])))
        .limit(1);
      if (user) {
        page.meta = {
          title: `${user.displayName || user.username} on ${SITE_NAME}`,
          description: toPlainText(user.bio ?? "", MAX_DESCRIPTION) || `Civic profile of @${user.username}.`,
          type: "profile",
        };
      }
    }
  } catch (error) {
    console.error("Could not resolve page metadata:", error);
  }

  return page;
}

export function publicOrigin(req: Request, url: URL): string {
  // DOMAIN is the app's public URL (also used for Stripe return URLs)
  const configured = process.env.DOMAIN?.trim().replace(/\/+$/, "");
  if (configured) {
    return configured;
  }
  const proto = req.headers.get("x-forwarded-proto")?.split(",")[0].trim();
  const host = req.headers.get("x-forwarded-host")?.split(",")[0].trim();
  if ((proto === "http" || proto === "https") && host) {
    return `${proto}://${host}`;
  }
  return url.origin;
}

export async function injectSocialMeta(html: string, req: Request, url: URL): Promise<string> {
  const { meta, canonicalPath, snapshot } = await resolvePage(url);
  const origin = publicOrigin(req, url);
  const pageUrl = `${origin}${url.pathname}${url.search}`;
  const image = `${origin}/og-image.png`;

  const tags = [
    ["description", meta.description],
    ["og:type", meta.type],
    ["og:site_name", SITE_NAME],
    ["og:title", meta.title],
    ["og:description", meta.description],
    ["og:url", pageUrl],
    ["og:image", image],
    ["og:image:width", "1200"],
    ["og:image:height", "630"],
    ["twitter:card", "summary_large_image"],
    ["twitter:title", meta.title],
    ["twitter:description", meta.description],
    ["twitter:image", image],
  ].map(([name, content]) => {
    const attr = name.startsWith("og:") ? "property" : "name";
    return `  <meta ${attr}="${name}" content="${escapeHtml(content)}">`;
  });
  tags.push(`  <link rel="canonical" href="${escapeHtml(origin + canonicalPath)}">`);

  const withMeta = html
    .replace(/<title>[\s\S]*?<\/title>/i, () => `<title>${escapeHtml(meta.title)}</title>`)
    .replace(/<\/head>/i, () => `${tags.join("\n")}\n</head>`);
  return snapshot ? injectSnapshot(withMeta, snapshot) : withMeta;
}
