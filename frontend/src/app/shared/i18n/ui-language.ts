// Languages the interface itself is translated into (fixed texts only, never user content).
// Each one needs a src/i18n/<code>.json file with the same keys as en.json (pinned by i18n-files.spec.ts).
export const UI_LANGUAGES = [
  { code: 'en', name: 'English' },
  { code: 'hu', name: 'Magyar' },
  { code: 'de', name: 'Deutsch' },
  { code: 'it', name: 'Italiano' },
  { code: 'fr', name: 'Français' },
  { code: 'es', name: 'Español' },
] as const;

export type UiLanguage = (typeof UI_LANGUAGES)[number]['code'];

export const DEFAULT_UI_LANGUAGE: UiLanguage = 'en';
export const UI_LANGUAGE_COOKIE = 'ui_lang';

export function isUiLanguage(value: unknown): value is UiLanguage {
  return UI_LANGUAGES.some(language => language.code === value);
}

/** Value of one cookie from a Cookie header or document.cookie string. */
export function readCookie(cookies: string | null | undefined, name: string): string | null {
  for (const part of (cookies ?? '').split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

/** Language tags of an Accept-Language header, most preferred first ("hu-HU,hu;q=0.9,en;q=0.8"). */
export function parseAcceptLanguage(header: string | null | undefined): string[] {
  return (header ?? '')
    .split(',')
    .map((entry, index) => {
      const [tag, ...params] = entry.trim().split(';');
      const q = params.map(p => p.trim()).find(p => p.startsWith('q='));
      const weight = q ? Number(q.slice(2)) : 1;
      return { tag: tag.trim(), weight: Number.isFinite(weight) ? weight : 0, index };
    })
    .filter(entry => entry.tag && entry.tag !== '*' && entry.weight > 0)
    .sort((a, b) => b.weight - a.weight || a.index - b.index)
    .map(entry => entry.tag);
}

/** A saved choice wins; otherwise the first supported language the browser prefers; otherwise English. */
export function pickUiLanguage(saved: string | null | undefined, preferred: readonly string[]): UiLanguage {
  if (isUiLanguage(saved)) return saved;
  for (const tag of preferred) {
    const primary = tag.split('-')[0].toLowerCase();
    if (isUiLanguage(primary)) return primary;
  }
  return DEFAULT_UI_LANGUAGE;
}
