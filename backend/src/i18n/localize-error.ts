import { ERROR_MESSAGES, FIELD_LABELS, ITEM_KINDS, type ErrorCode } from "./error-messages";
import { format, requestLanguage, type Language, type TranslatedLanguage } from "./language";

// Routes keep returning English messages; this turns them into the requester's language on the way out
// and adds a stable `code`, so clients can react to an error without comparing English text.

interface Pattern {
  code: ErrorCode;
  regex: RegExp;
  params: string[];
}

const exact = new Map<string, ErrorCode>();
const patterns: Pattern[] = [];

for (const [code, { en }] of Object.entries(ERROR_MESSAGES) as [ErrorCode, { en: string }][]) {
  const params = [...en.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
  if (params.length === 0) {
    exact.set(en, code);
    continue;
  }
  const source = en
    .split(/\{\w+\}/)
    .map((literal) => literal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("(.+?)");
  patterns.push({ code, regex: new RegExp(`^${source}$`, "s"), params });
}
// Templates with more fixed text are more specific, so they are tried first
patterns.sort((a, b) => b.regex.source.length - a.regex.source.length);

/** The code and placeholder values of an English API error message, or null for an unknown one. */
export function findError(message: string): { code: ErrorCode; params: Record<string, string> } | null {
  const code = exact.get(message);
  if (code) return { code, params: {} };
  for (const pattern of patterns) {
    const match = pattern.regex.exec(message);
    if (match) {
      const params = Object.fromEntries(pattern.params.map((name, i) => [name, match[i + 1]]));
      return { code: pattern.code, params };
    }
  }
  return null;
}

const WAIT = /^(\d+) (second|minute)s?$/;
// Unit names after a number: [one, many]
const WAIT_UNITS: Record<TranslatedLanguage, Record<"second" | "minute", [string, string]>> = {
  hu: { second: ["másodperc", "másodperc"], minute: ["perc", "perc"] },
  de: { second: ["Sekunde", "Sekunden"], minute: ["Minute", "Minuten"] },
  it: { second: ["secondo", "secondi"], minute: ["minuto", "minuti"] },
  fr: { second: ["seconde", "secondes"], minute: ["minute", "minutes"] },
  es: { second: ["segundo", "segundos"], minute: ["minuto", "minutos"] },
};

/** Values spliced into a message that are words themselves (field names, kinds, durations). */
function translateParam(name: string, value: string, lang: Language): string {
  if (lang === "en") return value;
  if (name === "label") return FIELD_LABELS[value]?.[lang] ?? value;
  if (name === "kind") return ITEM_KINDS[value]?.[lang] ?? value;
  if (name === "wait") {
    const match = WAIT.exec(value);
    if (match) {
      const [one, many] = WAIT_UNITS[lang][match[2] as "second" | "minute"];
      return `${match[1]} ${match[1] === "1" ? one : many}`;
    }
  }
  return value;
}

/** An English API error message in `lang`, with its code; null when the message is not in the dictionary. */
export function translateError(message: string, lang: Language): { code: ErrorCode; message: string } | null {
  const found = findError(message);
  if (!found) return null;
  if (lang === "en") return { code: found.code, message };
  const params = Object.fromEntries(
    Object.entries(found.params).map(([name, value]) => [name, translateParam(name, value, lang)]),
  );
  return { code: found.code, message: format(ERROR_MESSAGES[found.code][lang], params) };
}

/** Rewrites a JSON error response ({ error: "..." }, status 400+) into the requester's language. */
export async function localizeErrorResponse(req: Request, res: Response): Promise<Response> {
  if (res.status < 400 || !res.headers.get("content-type")?.includes("application/json")) return res;

  let body: unknown;
  try {
    body = await res.clone().json();
  } catch {
    return res;
  }
  if (!body || typeof body !== "object" || typeof (body as { error?: unknown }).error !== "string") return res;

  const original = body as { error: string; code?: unknown };
  const translated = translateError(original.error, requestLanguage(req));
  if (!translated) return res;

  const headers = new Headers(res.headers);
  headers.delete("content-length");
  return new Response(
    JSON.stringify({ ...original, error: translated.message, code: original.code ?? translated.code }),
    { status: res.status, statusText: res.statusText, headers },
  );
}
