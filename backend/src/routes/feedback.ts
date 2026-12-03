import { db } from "../db";
import { feedback } from "../db/schema";
import { optionalAuth } from "../middleware/auth";
import { TEXT_LIMITS, checkTextLimits, lengthError } from "../utils/text-limits";
import { clientIp, rateLimit, tooManyRequests } from "../utils/rate-limit";

const HOUR = 60 * 60_000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

// POST /api/feedback — anyone may send feedback; signed-in users are linked to it
export async function handleCreateFeedback(req: Request): Promise<Response> {
  if (!rateLimit(`feedback:${clientIp(req)}`, 10, HOUR)) return tooManyRequests();

  try {
    const { user } = await optionalAuth(req);
    const body = await req.json().catch(() => ({}));
    const message = typeof body.message === "string" ? body.message.trim() : "";
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const email = typeof body.email === "string" ? body.email.trim() : "";
    const pageUrl = typeof body.pageUrl === "string" ? body.pageUrl.trim() : "";

    if (message.length < 5) return json({ error: "Please write a message (at least 5 characters)" }, 400);

    const tooLong = checkTextLimits({
      Message: [message, TEXT_LIMITS.feedback],
      Name: [name, TEXT_LIMITS.displayName],
      Email: [email, TEXT_LIMITS.email],
      "Page URL": [pageUrl, 500],
    });
    if (tooLong) return lengthError(tooLong);

    if (email && !EMAIL_RE.test(email)) return json({ error: "Please enter a valid email address" }, 400);

    const [row] = await db
      .insert(feedback)
      .values({
        userId: user?.userId ?? null,
        name: name || null,
        email: email || null,
        message,
        pageUrl: pageUrl || null,
      })
      .returning({ id: feedback.id, createdAt: feedback.createdAt });

    return json(row, 201);
  } catch (error) {
    console.error("Create feedback error:", error);
    return json({ error: "Failed to send feedback" }, 500);
  }
}
