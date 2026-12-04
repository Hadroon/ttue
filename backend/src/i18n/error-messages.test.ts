import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { ERROR_MESSAGES } from "./error-messages";
import { findError, localizeErrorResponse, translateError } from "./localize-error";
import { LANGUAGES, parseAcceptLanguage, pickLanguage, requestLanguage } from "./language";

const SRC = join(import.meta.dir, "..");
const LITERAL = String.raw`("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\`(?:[^\`\\]|\\.)*\`)`;
// Where routes and validators put messages that end up in { error: ... }
const SOURCES = [
  new RegExp(String.raw`[{,]\s*error:\s*` + LITERAL, "g"),
  new RegExp(String.raw`\bfail\(\s*` + LITERAL, "g"),
];
const RETURNED = new RegExp(String.raw`^\s*(?:if \(.*\)\s*)?return\s+` + LITERAL + String.raw`\s*;`, "gm");
const RETURN_FILES = new Set(["utils/auth.ts", "utils/text-limits.ts", "routes/challenge-action-items.ts"]);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "db" || name === "i18n" ? [] : sourceFiles(path);
    return name.endsWith(".ts") && !name.endsWith(".test.ts") ? [path] : [];
  });
}

/** The literal as the route would send it, with any ${...} replaced by a sample value. */
function sample(literal: string): string {
  const body = literal.slice(1, -1).replace(/\\(.)/g, (_, ch: string) => (ch === "n" ? "\n" : ch));
  return literal.startsWith("`") ? body.replace(/\$\{[^}]*\}/g, "7") : body;
}

function routeMessages(): { message: string; file: string }[] {
  const found: { message: string; file: string }[] = [];
  for (const path of sourceFiles(SRC)) {
    const file = relative(SRC, path).replaceAll("\\", "/");
    const source = readFileSync(path, "utf8");
    const patterns = RETURN_FILES.has(file) ? [...SOURCES, RETURNED] : SOURCES;
    for (const pattern of patterns) {
      for (const match of source.matchAll(pattern)) {
        const message = sample(match[1]);
        if (/[A-Za-z]{2}/.test(message)) found.push({ message, file });
      }
    }
  }
  return found;
}

describe("error dictionary", () => {
  test("every error message a route can send has an entry", () => {
    const messages = routeMessages();
    expect(messages.length).toBeGreaterThan(200);
    const missing = messages.filter(({ message }) => !findError(message)).map(({ message, file }) => `${file}: ${message}`);
    expect(missing).toEqual([]);
  });

  test("every translation keeps the English placeholders", () => {
    const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    for (const [code, entry] of Object.entries(ERROR_MESSAGES)) {
      for (const lang of LANGUAGES) {
        expect({ code, lang, params: placeholders(entry[lang]) }).toEqual({ code, lang, params: placeholders(entry.en) });
      }
    }
  });
});

describe("translateError", () => {
  test("translates a fixed message and returns its code", () => {
    expect(translateError("Challenge not found", "hu")).toEqual({ code: "challengeNotFound", message: "A kihívás nem található" });
    expect(translateError("Challenge not found", "en")).toEqual({ code: "challengeNotFound", message: "Challenge not found" });
  });

  test("fills placeholders, translating field names, kinds and durations", () => {
    expect(translateError("Title must be at most 200 characters", "hu")?.message).toBe("A cím legfeljebb 200 karakter lehet");
    expect(translateError("Resolution text is required", "hu")?.message).toBe("Határozati javaslat szövege: kötelező megadni");
    expect(translateError("The task was not found", "hu")?.message).toBe("Nem található: feladat");
    expect(translateError("You're doing this too often. Please try again in 3 minutes.", "hu")?.message)
      .toBe("Túl gyakran próbálkozol. Próbáld újra 3 perc múlva.");
    expect(translateError("You're doing this too often. Please try again in 1 second.", "hu")?.message)
      .toBe("Túl gyakran próbálkozol. Próbáld újra 1 másodperc múlva.");
  });

  test("German uses singular and plural units and translated field names", () => {
    expect(translateError("You're doing this too often. Please try again in 1 minute.", "de")?.message)
      .toBe("Du machst das zu oft. Bitte versuche es in 1 Minute erneut.");
    expect(translateError("You're doing this too often. Please try again in 30 seconds.", "de")?.message)
      .toBe("Du machst das zu oft. Bitte versuche es in 30 Sekunden erneut.");
    expect(translateError("City must be at most 100 characters", "de")?.message).toBe("Stadt: höchstens 100 Zeichen");
    expect(translateError("The task was not found", "de")?.message).toBe("Nicht gefunden: Aufgabe");
  });

  test("Italian uses singular and plural units and translated field names", () => {
    expect(translateError("You're doing this too often. Please try again in 1 minute.", "it")?.message)
      .toBe("Lo stai facendo troppo spesso. Riprova tra 1 minuto.");
    expect(translateError("You're doing this too often. Please try again in 30 seconds.", "it")?.message)
      .toBe("Lo stai facendo troppo spesso. Riprova tra 30 secondi.");
    expect(translateError("City must be at most 100 characters", "it")?.message).toBe("Città: al massimo 100 caratteri");
  });

  test("French uses no-break spaces before its punctuation", () => {
    expect(translateError("You're doing this too often. Please try again in 2 minutes.", "fr")?.message)
      .toBe("Tu fais cela trop souvent. Réessaie dans 2 minutes.");
    expect(translateError("City must be at most 100 characters", "fr")?.message).toBe("Ville : 100 caractères au maximum");
  });

  test("Spanish uses singular and plural units and translated field names", () => {
    expect(translateError("You're doing this too often. Please try again in 1 minute.", "es")?.message)
      .toBe("Estás haciendo esto con demasiada frecuencia. Vuelve a intentarlo en 1 minuto.");
    expect(translateError("City must be at most 100 characters", "es")?.message).toBe("Ciudad: 100 caracteres como máximo");
    expect(translateError("The task was not found", "es")?.message).toBe("No encontrado: tarea");
  });

  test("prefers the more specific template", () => {
    // "{label} must be at most {max} characters" would also match
    expect(translateError("Title must be at most 200 characters", "hu")?.code).toBe("titleMustBeAtMostCharacters");
  });

  test("leaves unknown messages alone", () => {
    expect(translateError("Something new went wrong", "hu")).toBeNull();
  });
});

describe("language", () => {
  test("orders Accept-Language by quality", () => {
    expect(parseAcceptLanguage("en;q=0.5, hu-HU, de;q=0.8")).toEqual(["hu-hu", "de", "en"]);
    expect(parseAcceptLanguage(null)).toEqual([]);
  });

  test("picks the first supported language, defaulting to English", () => {
    expect(pickLanguage("pl", "hu-HU", "en")).toBe("hu");
    expect(pickLanguage("pl", "de-AT")).toBe("de");
    expect(pickLanguage("pl", "fr-CA")).toBe("fr");
    expect(pickLanguage("pl", "es-MX")).toBe("es");
    expect(pickLanguage("pl", null)).toBe("en");
  });

  test("the switcher's cookie wins over the browser's preference", () => {
    const req = (headers: Record<string, string>) => new Request("http://x/api", { headers });
    expect(requestLanguage(req({ cookie: "a=1; ui_lang=hu", "accept-language": "en" }))).toBe("hu");
    expect(requestLanguage(req({ cookie: "ui_lang=xx", "accept-language": "hu,en;q=0.5" }))).toBe("hu");
    expect(requestLanguage(req({}))).toBe("en");
  });
});

describe("localizeErrorResponse", () => {
  const hungarian = new Request("http://x/api/challenges/1", { headers: { cookie: "ui_lang=hu" } });
  const json = (body: unknown, status: number, headers: Record<string, string> = {}) =>
    new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });

  test("translates the message, adds the code and keeps status and headers", async () => {
    const res = await localizeErrorResponse(hungarian, json({ error: "Challenge not found" }, 404, { "Retry-After": "5" }));
    expect(res.status).toBe(404);
    expect(res.headers.get("retry-after")).toBe("5");
    expect(await res.json()).toEqual({ error: "A kihívás nem található", code: "challengeNotFound" });
  });

  test("adds the code in English too, and keeps a code the route already set", async () => {
    const english = new Request("http://x/api/auth/login");
    expect(await (await localizeErrorResponse(english, json({ error: "Challenge not found" }, 404))).json())
      .toEqual({ error: "Challenge not found", code: "challengeNotFound" });
    const confirm = "Please confirm your email address first. Use \"Forgot password?\" to get a confirmation link.";
    const body = await (await localizeErrorResponse(hungarian, json({ error: confirm, code: "email_not_verified" }, 403))).json();
    expect(body.code).toBe("email_not_verified");
    expect(body.error).toStartWith("Előbb erősítsd meg");
  });

  test("passes through successes, non-JSON and unknown messages untouched", async () => {
    const ok = json({ error: "Challenge not found" }, 200);
    expect(await localizeErrorResponse(hungarian, ok)).toBe(ok);
    const text = new Response("Challenge not found", { status: 404 });
    expect(await localizeErrorResponse(hungarian, text)).toBe(text);
    const unknown = json({ error: "Something new went wrong" }, 500);
    expect(await localizeErrorResponse(hungarian, unknown)).toBe(unknown);
  });
});
