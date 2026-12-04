// Interface languages the backend can answer in. Keep in step with the frontend's UI_LANGUAGES.
export const LANGUAGES = ["en", "hu", "de", "it", "fr", "es"] as const;
export type Language = (typeof LANGUAGES)[number];
/** Languages that need a translation of the English source text */
export type TranslatedLanguage = Exclude<Language, "en">;
export const DEFAULT_LANGUAGE: Language = "en";

/** Cookie the frontend's language switcher sets; sent along with every API request. */
export const LANGUAGE_COOKIE = "ui_lang";

export function isLanguage(value: unknown): value is Language {
  return typeof value === "string" && (LANGUAGES as readonly string[]).includes(value);
}

export function readCookie(header: string | null | undefined, name: string): string | null {
  for (const part of header?.split(";") ?? []) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return null;
}

/** Language tags from an Accept-Language header, most preferred first. */
export function parseAcceptLanguage(header: string | null | undefined): string[] {
  return (header ?? "")
    .split(",")
    .map((part, index) => {
      const [tag, ...params] = part.trim().split(";");
      const q = Number(params.find((p) => p.trim().startsWith("q="))?.trim().slice(2) ?? 1);
      return { tag: tag.trim().toLowerCase(), q: Number.isFinite(q) ? q : 0, index };
    })
    .filter((entry) => entry.tag && entry.tag !== "*" && entry.q > 0)
    .sort((a, b) => b.q - a.q || a.index - b.index)
    .map((entry) => entry.tag);
}

/** The first supported language among tags like "hu-HU" or "en". */
export function pickLanguage(...candidates: (string | null | undefined)[]): Language {
  for (const candidate of candidates) {
    const base = candidate?.trim().toLowerCase().split("-")[0];
    if (isLanguage(base)) return base;
  }
  return DEFAULT_LANGUAGE;
}

/** Language of the person making the request: the switcher's cookie, then the browser's preference. */
export function requestLanguage(req: Request): Language {
  return pickLanguage(
    readCookie(req.headers.get("cookie"), LANGUAGE_COOKIE),
    ...parseAcceptLanguage(req.headers.get("accept-language")),
  );
}

/** Fills {name} placeholders; unknown ones are left as they are. */
export function format(template: string, params: Record<string, string | number> = {}): string {
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => (name in params ? String(params[name]) : whole));
}
