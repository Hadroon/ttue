import { eq } from "drizzle-orm";
import { db } from "../db";
import { challenges } from "../db/schema";
import { challengePath } from "./challenge-url";

type FindChallengeTitle = (id: number) => Promise<string | null>;

async function findChallengeTitle(id: number): Promise<string | null> {
  const [challenge] = await db
    .select({ title: challenges.title })
    .from(challenges)
    .where(eq(challenges.id, id))
    .limit(1);
  return challenge ? challenge.title : null;
}

// Old shared links and search results point at /article-workbench?challengeId=N[&section=x]; they move permanently
// to /c/<id>-<slug>. Anything without an existing challenge returns null so the SPA is served as before.
export async function redirectLegacyChallengeUrl(
  req: Request,
  url: URL,
  findTitle: FindChallengeTitle = findChallengeTitle,
): Promise<Response | null> {
  if (url.pathname !== "/article-workbench" || (req.method !== "GET" && req.method !== "HEAD")) {
    return null;
  }
  const rawId = url.searchParams.get("challengeId") ?? "";
  const id = /^\d+$/.test(rawId) ? Number(rawId) : NaN;
  if (!Number.isSafeInteger(id) || id <= 0) {
    return null;
  }

  let title: string | null;
  try {
    title = await findTitle(id);
  } catch (error) {
    console.error("Legacy challenge redirect lookup failed:", error);
    return null;
  }
  if (title === null) {
    return null;
  }

  const section = url.searchParams.get("section");
  const location = challengePath(id, title) + (section ? `?section=${encodeURIComponent(section)}` : "");
  return new Response(null, { status: 301, headers: { Location: location } });
}
