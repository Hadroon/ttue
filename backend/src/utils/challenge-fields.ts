import { COUNTRY_CODE_SET, DEFAULT_LANGUAGE, LANGUAGE_CODE_SET } from "./locales";
import { TEXT_LIMITS } from "./text-limits";

// Mirrors CHALLENGE_CATEGORIES in frontend/src/app/shared/constants/challenge-categories.ts; keep both in sync.
export const CHALLENGE_CATEGORIES: readonly string[] = [
  "Economy",
  "Education",
  "Environment",
  "Health",
  "Housing",
  "Infrastructure",
  "Technology",
  "Other",
];

// Value of the list's `country` filter that selects challenges without a country
export const WORLDWIDE_COUNTRY_FILTER = "global";

export type FieldResult<T> = { ok: true; value: T } | { ok: false; error: string };

export interface ChallengeLocation {
  countryCode: string | null;
  place: string | null;
  language: string;
}

const ok = <T>(value: T): FieldResult<T> => ({ ok: true, value });
const fail = <T>(error: string): FieldResult<T> => ({ ok: false, error });

/** Canonical spelling of a known category (case-insensitive), or null if unknown. */
export function canonicalCategory(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const wanted = value.trim().toLowerCase();
  return CHALLENGE_CATEGORIES.find(category => category.toLowerCase() === wanted) ?? null;
}

/** Validates optional text input; empty strings and null mean "not set". */
function optionalTrimmed(value: unknown, label: string): FieldResult<string | null> {
  if (value === undefined || value === null) return ok(null);
  if (typeof value !== "string") return fail(`${label} must be text`);
  return ok(value.trim() || null);
}

export function parseCountryCode(value: unknown): FieldResult<string | null> {
  const text = optionalTrimmed(value, "Country");
  if (!text.ok || text.value === null) return text;
  const code = text.value.toUpperCase();
  return COUNTRY_CODE_SET.has(code)
    ? ok(code)
    : fail("Unknown country. Use a two-letter ISO 3166-1 country code such as \"HU\", or leave it empty for a worldwide challenge");
}

export function parseLanguage(value: unknown): FieldResult<string> {
  const text = optionalTrimmed(value, "Language");
  if (!text.ok) return text;
  if (text.value === null) return ok(DEFAULT_LANGUAGE);
  const code = text.value.toLowerCase();
  return LANGUAGE_CODE_SET.has(code) ? ok(code) : fail("Unsupported language. Use one of the listed two-letter language codes such as \"en\"");
}

/** Validates and normalises the country, region/city and language of a new challenge. */
export function parseChallengeLocation(input: { countryCode?: unknown; place?: unknown; language?: unknown }): FieldResult<ChallengeLocation> {
  const countryCode = parseCountryCode(input.countryCode);
  if (!countryCode.ok) return countryCode;
  const place = optionalTrimmed(input.place, "Region or city");
  if (!place.ok) return place;
  if (place.value !== null && place.value.length > TEXT_LIMITS.place) {
    return fail(`Region or city must be at most ${TEXT_LIMITS.place} characters`);
  }
  if (place.value !== null && countryCode.value === null) {
    return fail("A region or city can only be set together with a country");
  }
  const language = parseLanguage(input.language);
  if (!language.ok) return language;
  return ok({ countryCode: countryCode.value, place: place.value, language: language.value });
}

/**
 * List filter: null for no filter, WORLDWIDE_COUNTRY_FILTER for challenges without a country,
 * otherwise the upper-cased value. Like `category`, an unknown code is not rejected and simply matches nothing.
 */
export function parseCountryFilter(value: string | null): string | null {
  const text = value?.trim();
  if (!text) return null;
  return text.toLowerCase() === WORLDWIDE_COUNTRY_FILTER ? WORLDWIDE_COUNTRY_FILTER : text.toUpperCase();
}

/** List filter: null for no filter, otherwise the lower-cased value; an unknown code simply matches nothing. */
export function parseLanguageFilter(value: string | null): string | null {
  return value?.trim().toLowerCase() || null;
}
