import { describe, expect, test } from "bun:test";
import jwt from "jsonwebtoken";
import {
  HOURLY_CAP,
  allowNotification,
  buildNotificationEmail,
  selectRecipients,
  signPurposeToken,
  signUnsubscribeToken,
  verifyUnsubscribeToken,
  type NotificationCandidate,
  type NotificationContext,
  type NotificationUser,
} from "./notifications-core";

const SECRET = "test-secret";
const APP_URL = "https://timetounite.earth";

function user(id: number, overrides: Partial<NotificationUser> = {}): NotificationUser {
  return {
    id,
    email: `user${id}@example.org`,
    username: `user${id}`,
    displayName: null,
    authProvider: "local",
    emailNotifications: true,
    ...overrides,
  };
}

const uniqueId = () => Math.floor(Math.random() * 1e9) + 1e9;

describe("selectRecipients", () => {
  test("skips the actor, mock accounts, opted-out users and users without an email", () => {
    const candidates: NotificationCandidate[] = [
      { user: user(1), reason: "follower" },
      { user: user(2, { authProvider: "dev" }), reason: "follower" },
      { user: user(3, { emailNotifications: false }), reason: "follower" },
      { user: user(4, { email: "  " }), reason: "follower" },
      { user: user(5, { email: null }), reason: "follower" },
      { user: user(6, { authProvider: "google" }), reason: "follower" },
    ];
    expect(selectRecipients(candidates, 1).map((c) => c.user.id)).toEqual([6]);
  });

  test("keeps one entry per user with the most specific reason", () => {
    const candidates: NotificationCandidate[] = [
      { user: user(7), reason: "follower" },
      { user: user(8), reason: "follower" },
      { user: user(7), reason: "idea_author" },
      { user: user(8), reason: "follower" },
      { user: user(9), reason: "proposer" },
      { user: user(9), reason: "follower" },
    ];
    expect(selectRecipients(candidates, 1).map((c) => [c.user.id, c.reason])).toEqual([
      [7, "idea_author"],
      [8, "follower"],
      [9, "proposer"],
    ]);
  });
});

describe("allowNotification", () => {
  test("follower-type notifications: one per recipient per challenge per 10 minutes", () => {
    const id = uniqueId();
    expect(allowNotification(id, 1, "follower", 0)).toBe(true);
    expect(allowNotification(id, 1, "idea_author", 60_000)).toBe(false);
    expect(allowNotification(id, 2, "follower", 60_000)).toBe(true);
    expect(allowNotification(id, 1, "follower", 10 * 60_000)).toBe(true);
  });

  test("direct notifications bypass the per-challenge throttle", () => {
    const id = uniqueId();
    expect(allowNotification(id, 1, "follower", 0)).toBe(true);
    expect(allowNotification(id, 1, "reply", 1)).toBe(true);
    expect(allowNotification(id, 1, "draft_creator", 2)).toBe(true);
    expect(allowNotification(id, 1, "proposer", 3)).toBe(true);
  });

  test("caps every recipient at 20 emails per hour", () => {
    const id = uniqueId();
    const results = Array.from({ length: HOURLY_CAP + 1 }, (_, i) => allowNotification(id, 1, "reply", i));
    expect(results.filter(Boolean).length).toBe(HOURLY_CAP);
    expect(results.at(-1)).toBe(false);
    expect(allowNotification(id, 99, "follower", 1000)).toBe(false);
    expect(allowNotification(id, 1, "reply", 60 * 60_000)).toBe(true);
  });
});

describe("buildNotificationEmail", () => {
  const hostile = `<script>alert("x")</script> & "quotes" 'single'`;
  const urls = { appUrl: APP_URL, unsubscribeUrl: `${APP_URL}/unsubscribe?token=1.abc` };

  function context(event: NotificationContext["event"], overrides: Partial<NotificationContext> = {}): NotificationContext {
    return {
      event,
      actorId: 1,
      actorName: "Ada",
      challenge: { id: 12, title: "Clean water" },
      content: "<p>Hello <b>world</b></p>",
      ...overrides,
    };
  }

  test("escapes hostile titles, names and content in the HTML part and strips tags from the excerpt", () => {
    const email = buildNotificationEmail(
      context(
        { type: "idea", ideaId: 5, ideaTitle: hostile },
        { actorName: hostile, challenge: { id: 12, title: `${hostile}\r\nBcc: x@example.org` }, content: `<p>${"<img src=x onerror=alert(1)>"}Plain &amp; simple</p><script>evil()</script>` },
      ),
      { user: user(2, { displayName: `<b>Bob</b>` }), reason: "follower" },
      urls,
    );
    expect(email.html).not.toContain("<script>");
    expect(email.html).not.toContain("<img");
    expect(email.html).not.toContain("<b>Bob</b>");
    expect(email.html).toContain("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;");
    expect(email.html).toContain("Hi &lt;b&gt;Bob&lt;/b&gt;,");
    expect(email.text).toContain("Plain & simple");
    expect(email.text).not.toContain("evil()");
    expect(email.text).not.toContain("<p>");
    expect(email.subject).not.toMatch(/[\r\n]/);
    expect(email.subject.startsWith("New idea on ")).toBe(true);
  });

  test("caps the excerpt at about 300 characters", () => {
    const email = buildNotificationEmail(
      context({ type: "idea", ideaId: 5, ideaTitle: "Filters" }, { content: `<p>${"word ".repeat(200)}</p>` }),
      { user: user(2), reason: "follower" },
      urls,
    );
    const excerpt = email.text.split("\n\n")[2];
    expect(excerpt.length).toBeLessThanOrEqual(300);
    expect(excerpt.endsWith("…")).toBe(true);
  });

  test("links to the right section and anchor of the challenge page and includes the unsubscribe link", () => {
    const cases: [NotificationContext["event"], NotificationCandidate["reason"], string][] = [
      [{ type: "comment", target: "challenge", isReply: true, commentId: 40 }, "reply", "/c/12-clean-water?section=challenge#comment-40"],
      [{ type: "comment", target: "draft", isReply: false, commentId: 41 }, "follower", "/c/12-clean-water?section=draft#comment-41"],
      [{ type: "comment", target: "idea", isReply: false, commentId: 42, ideaId: 5, ideaTitle: "Filters" }, "idea_author", "/c/12-clean-water?section=ideas#idea-5"],
      [{ type: "idea", ideaId: 6, ideaTitle: "Wells" }, "follower", "/c/12-clean-water?section=ideas#idea-6"],
      [{ type: "proposal_submitted" }, "draft_creator", "/c/12-clean-water?section=draft"],
      [{ type: "proposal_resolved", accepted: true, proposerName: "Bob" }, "follower", "/c/12-clean-water?section=draft"],
    ];
    for (const [event, reason, path] of cases) {
      const email = buildNotificationEmail(context(event), { user: user(2), reason }, urls);
      expect(email.text).toContain(`${APP_URL}${path}\n`);
      expect(email.html).toContain(`href="${APP_URL}${path}"`);
      expect(email.text).toContain(urls.unsubscribeUrl);
      expect(email.html).toContain(`href="${urls.unsubscribeUrl}"`);
    }
  });

  test("wording follows the recipient's reason", () => {
    const resolved = context({ type: "proposal_resolved", accepted: false, proposerName: "Bob" });
    expect(buildNotificationEmail(resolved, { user: user(2), reason: "proposer" }, urls).subject)
      .toBe(`Your change proposal on "Clean water" was rejected`);
    const comment = context({ type: "comment", target: "idea", isReply: false, commentId: 1, ideaId: 5, ideaTitle: "Filters" });
    expect(buildNotificationEmail(comment, { user: user(2), reason: "idea_author" }, urls).text).toContain("because you posted this idea");
    expect(buildNotificationEmail(comment, { user: user(3), reason: "follower" }, urls).text).toContain("because you follow this challenge");
  });

  test("is written in the recipient's language, falling back to English", () => {
    const hungarian = user(2, { displayName: "Bori", language: "hu" });
    const reply = buildNotificationEmail(context({ type: "comment", target: "challenge", isReply: true, commentId: 1 }), { user: hungarian, reason: "reply" }, urls);
    expect(reply.subject).toBe("Ada válaszolt a hozzászólásodra itt: „Clean water”");
    expect(reply.text).toStartWith("Szia Bori!\n\n");
    expect(reply.text).toContain("Azért kapod ezt az e-mailt, mert valaki válaszolt a hozzászólásodra.");
    expect(reply.html).toContain(">Iratkozz le</a> az értesítő e-mailekről.");

    const accepted = context({ type: "proposal_resolved", accepted: true, proposerName: "Bob" });
    expect(buildNotificationEmail(accepted, { user: hungarian, reason: "follower" }, urls).text)
      .toContain("Ada elfogadta Bob módosítását a törvénytervezetben itt: „Clean water”. A szöveg most így kezdődik:");

    const german = buildNotificationEmail(accepted, { user: user(4, { displayName: "Jonas", language: "de" }), reason: "follower" }, urls);
    expect(german.subject).toBe("Der Gesetzentwurf zu „Clean water“ wurde aktualisiert");
    expect(german.text).toStartWith("Hallo Jonas,\n\n");
    expect(german.text).toContain("Du bekommst diese E-Mail, weil du dieser Herausforderung folgst.");

    for (const language of [null, "xx"]) {
      const email = buildNotificationEmail(accepted, { user: user(3, { language }), reason: "follower" }, urls);
      expect(email.subject).toBe(`The draft bill for "Clean water" was updated`);
    }
  });

  test("never includes email addresses", () => {
    const email = buildNotificationEmail(
      context({ type: "comment", target: "challenge", isReply: true, commentId: 1 }),
      { user: user(2), reason: "reply" },
      urls,
    );
    expect(email.text + email.html + email.subject).not.toContain("@example.org");
  });
});

describe("unsubscribe tokens", () => {
  test("round-trips the user id", () => {
    expect(verifyUnsubscribeToken(signUnsubscribeToken(42, SECRET), SECRET)).toBe(42);
  });

  test("rejects tampered tokens, other secrets and missing secrets", () => {
    const token = signUnsubscribeToken(42, SECRET);
    const [, sig] = token.split(".");
    expect(verifyUnsubscribeToken(`43.${sig}`, SECRET)).toBeNull();
    expect(verifyUnsubscribeToken(`042.${sig}`, SECRET)).toBeNull();
    expect(verifyUnsubscribeToken(`42.${sig.slice(0, -1)}${sig.endsWith("A") ? "B" : "A"}`, SECRET)).toBeNull();
    expect(verifyUnsubscribeToken(token, "other-secret")).toBeNull();
    expect(verifyUnsubscribeToken(token, undefined)).toBeNull();
    expect(verifyUnsubscribeToken(`${token}x`, SECRET)).toBeNull();
    expect(verifyUnsubscribeToken(null, SECRET)).toBeNull();
  });

  test("rejects tokens signed for another purpose, including login tokens", () => {
    expect(verifyUnsubscribeToken(signPurposeToken("ttue:other-purpose:v1", 42, SECRET), SECRET)).toBeNull();
    expect(verifyUnsubscribeToken(jwt.sign({ userId: 42, username: "ada" }, SECRET), SECRET)).toBeNull();
  });
});
