import { describe, expect, test } from "bun:test";
import { WRITE_LIMITS, limitWrite, rateLimit, resetRateLimit } from "./rate-limit";

describe("rateLimit", () => {
  test("allows up to max attempts per window, then blocks until the window resets", () => {
    const key = `test:${Math.random()}`;
    expect([1, 2, 3].map(() => rateLimit(key, 3, 1000, 0))).toEqual([true, true, true]);
    expect(rateLimit(key, 3, 1000, 500)).toBe(false);
    expect(rateLimit(key, 3, 1000, 1000)).toBe(true);
  });

  test("resetRateLimit clears the counter", () => {
    const key = `test:${Math.random()}`;
    rateLimit(key, 1, 1000, 0);
    expect(rateLimit(key, 1, 1000, 0)).toBe(false);
    resetRateLimit(key);
    expect(rateLimit(key, 1, 1000, 0)).toBe(true);
  });
});

describe("limitWrite", () => {
  const uniqueUser = () => Math.floor(Math.random() * 1e9) + 1e9;

  test("allows up to the limit, then answers 429 with the seconds left in the window", async () => {
    const user = uniqueUser();
    const { max, windowMs } = WRITE_LIMITS.challenge;
    for (let i = 0; i < max; i++) expect(limitWrite(user, "challenge", 0)).toBeNull();

    const res = limitWrite(user, "challenge", windowMs - 90_500);
    expect(res?.status).toBe(429);
    expect(res?.headers.get("Retry-After")).toBe("91");
    expect((await res!.json()).error).toContain("2 minutes");
  });

  test("keeps separate buckets per user and per action", () => {
    const [a, b] = [uniqueUser(), uniqueUser()];
    const { max } = WRITE_LIMITS.challenge;
    for (let i = 0; i < max; i++) limitWrite(a, "challenge", 0);
    expect(limitWrite(a, "challenge", 0)).not.toBeNull();
    expect(limitWrite(b, "challenge", 0)).toBeNull();
    expect(limitWrite(a, "idea", 0)).toBeNull();
  });

  test("allows writes again once the window has passed", () => {
    const user = uniqueUser();
    const { max, windowMs } = WRITE_LIMITS.vote;
    for (let i = 0; i < max; i++) limitWrite(user, "vote", 0);
    expect(limitWrite(user, "vote", windowMs - 1)?.headers.get("Retry-After")).toBe("1");
    expect(limitWrite(user, "vote", windowMs)).toBeNull();
  });
});
