import { describe, expect, test } from "bun:test";
import {
  CHALLENGE_CATEGORIES,
  WORLDWIDE_COUNTRY_FILTER,
  canonicalCategory,
  parseChallengeLocation,
  parseCountryFilter,
  parseLanguageFilter,
} from "./challenge-fields";
import { COUNTRY_CODES, LANGUAGES, countryName } from "./locales";

describe("reference lists", () => {
  // Pinned here and in frontend/src/app/shared/constants/countries.spec.ts so the two lists cannot drift apart
  test("country list holds all 249 ISO 3166-1 alpha-2 codes", () => {
    expect(COUNTRY_CODES).toHaveLength(249);
    expect(new Set(COUNTRY_CODES).size).toBe(249);
    expect([...COUNTRY_CODES].sort()).toEqual([...COUNTRY_CODES]);
    for (const code of ["AD", "DE", "GB", "HU", "SS", "US", "ZW"]) expect(COUNTRY_CODES).toContain(code);
    for (const code of ["UK", "EU", "XK", "ZZ"]) expect(COUNTRY_CODES).not.toContain(code);
    expect(countryName("HU")).toBe("Hungary");
  });

  // Pinned here and in frontend/src/app/shared/constants/languages.spec.ts
  test("language list starts with English and has unique ISO 639-1 codes", () => {
    expect(LANGUAGES).toHaveLength(39);
    expect(LANGUAGES[0]).toEqual({ code: "en", name: "English" });
    expect(new Set(LANGUAGES.map(language => language.code)).size).toBe(LANGUAGES.length);
    expect(LANGUAGES.every(language => /^[a-z]{2}$/.test(language.code))).toBe(true);
    expect(LANGUAGES).toContainEqual({ code: "hu", name: "Magyar" });
    expect(LANGUAGES).toContainEqual({ code: "zh", name: "中文" });
  });
});

describe("canonicalCategory", () => {
  test("matches known categories case-insensitively and returns the canonical spelling", () => {
    expect(canonicalCategory(" environment ")).toBe("Environment");
    expect(canonicalCategory("OTHER")).toBe("Other");
    expect(CHALLENGE_CATEGORIES.map(canonicalCategory)).toEqual([...CHALLENGE_CATEGORIES]);
  });

  test("rejects unknown or non-text categories", () => {
    expect(canonicalCategory("Space travel")).toBeNull();
    expect(canonicalCategory("")).toBeNull();
    expect(canonicalCategory(42)).toBeNull();
  });
});

describe("parseChallengeLocation", () => {
  test("defaults to a worldwide English challenge", () => {
    expect(parseChallengeLocation({})).toEqual({ ok: true, value: { countryCode: null, place: null, language: "en" } });
    expect(parseChallengeLocation({ countryCode: "", place: "  ", language: "" })).toEqual({
      ok: true,
      value: { countryCode: null, place: null, language: "en" },
    });
  });

  test("normalises case and trims", () => {
    expect(parseChallengeLocation({ countryCode: " hu ", place: "  Budapest ", language: "HU" })).toEqual({
      ok: true,
      value: { countryCode: "HU", place: "Budapest", language: "hu" },
    });
  });

  test("rejects unknown countries and languages", () => {
    for (const countryCode of ["XX", "UK", "HUN", "Hungary"]) {
      const result = parseChallengeLocation({ countryCode });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toContain("Unknown country");
    }
    for (const language of ["xx", "eng", "en-US", "nb"]) {
      const result = parseChallengeLocation({ language });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toContain("Unsupported language");
    }
  });

  test("rejects a place without a country, an over-long place and non-text values", () => {
    expect(parseChallengeLocation({ place: "Bavaria" })).toEqual({ ok: false, error: "A region or city can only be set together with a country" });
    expect(parseChallengeLocation({ countryCode: "DE", place: "a".repeat(100) }).ok).toBe(true);
    expect(parseChallengeLocation({ countryCode: "DE", place: "a".repeat(101) })).toEqual({ ok: false, error: "Region or city must be at most 100 characters" });
    expect(parseChallengeLocation({ countryCode: 36 })).toEqual({ ok: false, error: "Country must be text" });
    expect(parseChallengeLocation({ language: ["en"] })).toEqual({ ok: false, error: "Language must be text" });
  });
});

describe("list filters", () => {
  test("country filter is case-insensitive and supports worldwide", () => {
    expect(parseCountryFilter(null)).toBeNull();
    expect(parseCountryFilter(" ")).toBeNull();
    expect(parseCountryFilter("hu")).toBe("HU");
    expect(parseCountryFilter("Global")).toBe(WORLDWIDE_COUNTRY_FILTER);
    expect(parseCountryFilter("nowhere")).toBe("NOWHERE");
  });

  test("language filter is lower-cased", () => {
    expect(parseLanguageFilter(null)).toBeNull();
    expect(parseLanguageFilter("")).toBeNull();
    expect(parseLanguageFilter(" HU ")).toBe("hu");
  });
});
