import { parseAcceptLanguage, pickUiLanguage, readCookie } from './ui-language';

describe('ui-language', () => {
  it('reads one cookie out of a cookie string', () => {
    expect(readCookie('a=1; ui_lang=hu; b=2', 'ui_lang')).toBe('hu');
    expect(readCookie('a=1', 'ui_lang')).toBeNull();
    expect(readCookie(null, 'ui_lang')).toBeNull();
  });

  it('orders Accept-Language tags by weight, then by position', () => {
    expect(parseAcceptLanguage('en;q=0.5, hu-HU, de;q=0.8, *;q=0.1, fr;q=0')).toEqual(['hu-HU', 'de', 'en']);
    expect(parseAcceptLanguage(undefined)).toEqual([]);
  });

  it('prefers a saved choice, then the first supported browser language, then English', () => {
    expect(pickUiLanguage('hu', ['en'])).toBe('hu');
    expect(pickUiLanguage('xx', ['pl-PL', 'hu-HU', 'en'])).toBe('hu');
    expect(pickUiLanguage(null, ['pl', 'de-AT'])).toBe('de');
    expect(pickUiLanguage(null, ['pl', 'it-CH'])).toBe('it');
    expect(pickUiLanguage(null, ['pl', 'sv'])).toBe('en');
    expect(pickUiLanguage(null, ['pl', 'fr-CA'])).toBe('fr');
    expect(pickUiLanguage(null, ['pl', 'es-MX'])).toBe('es');
  });
});
