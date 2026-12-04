import { LANGUAGES, languageName, preferredLanguage } from './languages';

describe('languages', () => {
  // Pinned here and in backend/src/utils/challenge-fields.test.ts
  it('starts with English and has unique ISO 639-1 codes', () => {
    expect(LANGUAGES.length).toBe(39);
    expect(LANGUAGES[0]).toEqual({ code: 'en', name: 'English' });
    expect(new Set(LANGUAGES.map(language => language.code)).size).toBe(LANGUAGES.length);
    expect(LANGUAGES.every(language => /^[a-z]{2}$/.test(language.code))).toBeTrue();
    expect(languageName('hu')).toBe('Magyar');
    expect(languageName('zh')).toBe('中文');
    expect(languageName('xx')).toBeNull();
  });

  it('preselects the first supported browser language, otherwise English', () => {
    expect(preferredLanguage(['hu-HU', 'en-US'])).toBe('hu');
    expect(preferredLanguage(['gsw', 'DE-ch'])).toBe('de');
    expect(preferredLanguage(['nb-NO'])).toBe('no');
    expect(preferredLanguage(['xx'])).toBe('en');
    expect(preferredLanguage([])).toBe('en');
  });
});
