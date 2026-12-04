import { describe, expect, test } from "bun:test";
import { EMAIL_MESSAGES } from "./email-messages";
import { LANGUAGES } from "./language";
import { buildAlreadyRegisteredEmail, buildVerificationEmail } from "../routes/registration";
import { buildResetEmail } from "../routes/password-reset";

/** Every string in the texts, keyed by its path, with its {placeholders}. */
function placeholders(value: unknown, path = ""): Record<string, string[]> {
  if (typeof value === "string") return { [path]: [...value.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort() };
  if (typeof value === "function") return { [path]: ["fn"] };
  return Object.assign({}, ...Object.entries(value as object).map(([key, child]) => placeholders(child, `${path}.${key}`)));
}

describe("email texts", () => {
  test("every language has the same texts with the same placeholders", () => {
    for (const lang of LANGUAGES) {
      expect(placeholders(EMAIL_MESSAGES[lang])).toEqual(placeholders(EMAIL_MESSAGES.en));
    }
  });

  test("account emails come in the requested language, English by default", () => {
    expect(buildVerificationEmail("https://x/l").subject).toBe("Confirm your email for Time to unite Earth");
    const verification = buildVerificationEmail("https://x/l?a=1&b=2", "hu");
    expect(verification.subject).toBe("Erősítsd meg az e-mail-címed a Time to unite Earth-höz");
    expect(verification.text).toContain("\n\nhttps://x/l?a=1&b=2\n\n");
    expect(verification.html).toContain(`<a href="https://x/l?a=1&amp;b=2">E-mail-cím megerősítése`);

    const already = buildAlreadyRegisteredEmail("https://x", "hu");
    expect(already.text).toContain("Jelentkezz be itt: https://x.");
    expect(already.html).toContain("„Elfelejtett jelszó?”");

    const reset = buildResetEmail("<Bori>", "https://x/r", "hu");
    expect(reset.text).toStartWith("Szia <Bori>!\n\n");
    expect(reset.html).toContain("<p>Szia &lt;Bori&gt;!</p>");
    expect(buildResetEmail("Bori", "https://x/r").text).toStartWith("Hi Bori,\n\n");
  });
});
