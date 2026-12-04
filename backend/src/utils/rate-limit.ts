// Fixed-window in-memory rate limiting. Per-instance only, which is fine for the single app instance.
const buckets = new Map<string, { count: number; resetAt: number }>();

function hit(key: string, max: number, windowMs: number, now: number): { allowed: boolean; resetAt: number } {
  if (buckets.size > 10_000) {
    for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k);
  }
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, resetAt: now + windowMs };
  }
  bucket.count++;
  return { allowed: bucket.count <= max, resetAt: bucket.resetAt };
}

/** Counts one attempt for `key`; returns false once more than `max` attempts happen within `windowMs`. */
export function rateLimit(key: string, max: number, windowMs: number, now = Date.now()): boolean {
  return hit(key, max, windowMs, now).allowed;
}

export function resetRateLimit(key: string): void {
  buckets.delete(key);
}

/** Client IP as reported by the DigitalOcean / reverse proxy in front of the app. */
export function clientIp(req: Request): string {
  return (
    req.headers.get("do-connecting-ip") ||
    req.headers.get("x-forwarded-for")?.split(",")[0].trim() ||
    req.headers.get("x-real-ip") ||
    "unknown"
  );
}

export function tooManyRequests(): Response {
  return new Response(JSON.stringify({ error: "Too many attempts. Please wait a few minutes and try again." }), {
    status: 429,
    headers: { "Content-Type": "application/json", "Retry-After": "900" },
  });
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** Per-user limits for authenticated writes; tune them here. */
export const WRITE_LIMITS = {
  challenge: { max: 5, windowMs: HOUR },
  idea: { max: 20, windowMs: HOUR },
  comment: { max: 20, windowMs: 5 * MINUTE },
  edit: { max: 60, windowMs: HOUR },
  vote: { max: 60, windowMs: MINUTE },
  flag: { max: 20, windowMs: HOUR },
  link: { max: 30, windowMs: HOUR },
  actionItem: { max: 60, windowMs: HOUR },
  draft: { max: 30, windowMs: HOUR },
  follow: { max: 60, windowMs: HOUR },
};

export type WriteAction = keyof typeof WRITE_LIMITS;

const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;

/** Counts one `action` by `userId`; returns null when allowed, otherwise a 429 response to send back. */
export function limitWrite(userId: number, action: WriteAction, now = Date.now()): Response | null {
  const { max, windowMs } = WRITE_LIMITS[action];
  const { allowed, resetAt } = hit(`write:${action}:${userId}`, max, windowMs, now);
  if (allowed) return null;

  const retryAfter = Math.max(1, Math.ceil((resetAt - now) / 1000));
  const wait = retryAfter < 60 ? plural(retryAfter, "second") : plural(Math.ceil(retryAfter / 60), "minute");
  return new Response(
    JSON.stringify({ error: `You're doing this too often. Please try again in ${wait}.` }),
    { status: 429, headers: { "Content-Type": "application/json", "Retry-After": String(retryAfter) } }
  );
}
