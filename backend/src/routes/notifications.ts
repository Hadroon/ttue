import { and, eq, sql } from "drizzle-orm";
import { db } from "../db";
import { challengeFollows, challenges, users } from "../db/schema";
import { config } from "../config/app.config";
import { authenticate, optionalAuth } from "../middleware/auth";
import { clientIp, limitWrite, rateLimit, tooManyRequests } from "../utils/rate-limit";
import { verifyUnsubscribeToken } from "../services/notifications-core";

const FIFTEEN_MINUTES = 15 * 60 * 1000;

async function challengeExists(challengeId: number): Promise<boolean> {
  const [row] = await db.select({ id: challenges.id }).from(challenges).where(eq(challenges.id, challengeId)).limit(1);
  return !!row;
}

async function followState(challengeId: number, userId: number | null) {
  const [{ followers }] = await db
    .select({ followers: sql<number>`count(*)::int` })
    .from(challengeFollows)
    .where(eq(challengeFollows.challengeId, challengeId));
  let following = false;
  if (userId !== null) {
    const [row] = await db
      .select({ userId: challengeFollows.userId })
      .from(challengeFollows)
      .where(and(eq(challengeFollows.challengeId, challengeId), eq(challengeFollows.userId, userId)))
      .limit(1);
    following = !!row;
  }
  return { following, followers };
}

export async function handleGetChallengeFollow(req: Request, challengeId: number): Promise<Response> {
  try {
    const { user } = await optionalAuth(req);
    if (!(await challengeExists(challengeId))) {
      return Response.json({ error: "Challenge not found" }, { status: 404 });
    }
    return Response.json(await followState(challengeId, user?.userId ?? null));
  } catch (error) {
    console.error("Get challenge follow error:", error);
    return Response.json({ error: "Failed to get follow status" }, { status: 500 });
  }
}

async function changeChallengeFollow(req: Request, challengeId: number, follow: boolean): Promise<Response> {
  const authResult = await authenticate(req);
  if (authResult instanceof Response) return authResult;
  // Unfollowing stays unlimited, like other removals
  if (follow) {
    const limited = limitWrite(authResult.user.userId, "follow");
    if (limited) return limited;
  }

  try {
    if (!(await challengeExists(challengeId))) {
      return Response.json({ error: "Challenge not found" }, { status: 404 });
    }
    const userId = authResult.user.userId;
    if (follow) {
      await db.insert(challengeFollows).values({ userId, challengeId }).onConflictDoNothing();
    } else {
      await db
        .delete(challengeFollows)
        .where(and(eq(challengeFollows.challengeId, challengeId), eq(challengeFollows.userId, userId)));
    }
    return Response.json(await followState(challengeId, userId));
  } catch (error) {
    console.error("Change challenge follow error:", error);
    return Response.json({ error: "Failed to update follow" }, { status: 500 });
  }
}

export function handleFollowChallenge(req: Request, challengeId: number): Promise<Response> {
  return changeChallengeFollow(req, challengeId, true);
}

export function handleUnfollowChallenge(req: Request, challengeId: number): Promise<Response> {
  return changeChallengeFollow(req, challengeId, false);
}

export async function handleGetNotificationSettings(req: Request): Promise<Response> {
  const authResult = await authenticate(req);
  if (authResult instanceof Response) return authResult;

  try {
    const [row] = await db
      .select({ emailNotifications: users.emailNotifications })
      .from(users)
      .where(eq(users.id, authResult.user.userId))
      .limit(1);
    if (!row) return Response.json({ error: "User not found" }, { status: 404 });
    return Response.json(row);
  } catch (error) {
    console.error("Get notification settings error:", error);
    return Response.json({ error: "Failed to get notification settings" }, { status: 500 });
  }
}

export async function handleUpdateNotificationSettings(req: Request): Promise<Response> {
  const authResult = await authenticate(req);
  if (authResult instanceof Response) return authResult;
  const limited = limitWrite(authResult.user.userId, "edit");
  if (limited) return limited;

  try {
    const { emailNotifications } = await req.json().catch(() => ({}));
    if (typeof emailNotifications !== "boolean") {
      return Response.json({ error: "emailNotifications must be true or false" }, { status: 400 });
    }
    const [row] = await db
      .update(users)
      .set({ emailNotifications, updatedAt: new Date() })
      .where(eq(users.id, authResult.user.userId))
      .returning({ emailNotifications: users.emailNotifications });
    if (!row) return Response.json({ error: "User not found" }, { status: 404 });
    return Response.json(row);
  } catch (error) {
    console.error("Update notification settings error:", error);
    return Response.json({ error: "Failed to update notification settings" }, { status: 500 });
  }
}

/**
 * Switches email notifications off for the user named by a signed unsubscribe token, without sign-in.
 * The token comes from the JSON body (unsubscribe page) or the query string (List-Unsubscribe one-click POST).
 */
export async function handleUnsubscribe(req: Request): Promise<Response> {
  if (!rateLimit(`unsubscribe:${clientIp(req)}`, 30, FIFTEEN_MINUTES)) return tooManyRequests();

  try {
    let token: unknown = new URL(req.url).searchParams.get("token");
    if (!token && req.headers.get("content-type")?.includes("application/json")) {
      token = (await req.json().catch(() => ({})))?.token;
    }
    const userId = verifyUnsubscribeToken(token, config.security.jwtSecret);
    if (userId === null) {
      return Response.json({ error: "This unsubscribe link is invalid." }, { status: 400 });
    }
    await db.update(users).set({ emailNotifications: false, updatedAt: new Date() }).where(eq(users.id, userId));
    return Response.json({ emailNotifications: false });
  } catch (error) {
    console.error("Unsubscribe error:", error);
    return Response.json({ error: "Could not unsubscribe. Please try again." }, { status: 500 });
  }
}
