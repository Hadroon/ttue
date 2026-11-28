import { COUNTRY_CODES, COUNTRY_OPTIONS, countryName, filterCountries, findCountry, formatLocation } from './countries';

describe('countries', () => {
  // Pinned here and in backend/src/utils/challenge-fields.test.ts so the two lists cannot drift apart
  it('holds all 249 ISO 3166-1 alpha-2 codes, sorted and unique', () => {
    expect(COUNTRY_CODES.length).toBe(249);
    expect(new Set(COUNTRY_CODES).size).toBe(249);
    expect([...COUNTRY_CODES].sort()).toEqual([...COUNTRY_CODES]);
    for (const code of ['AD', 'DE', 'GB', 'HU', 'SS', 'US', 'ZW']) expect(COUNTRY_CODES).toContain(code);
    for (const code of ['UK', 'EU', 'XK', 'ZZ']) expect(COUNTRY_CODES).not.toContain(code);
  });

  it('offers every country once, sorted by English name with unique names', () => {
    expect(COUNTRY_OPTIONS.length).toBe(249);
    expect(new Set(COUNTRY_OPTIONS.map(option => option.name)).size).toBe(249);
    const names = COUNTRY_OPTIONS.map(option => option.name);
    expect([...names].sort((a, b) => a.localeCompare(b, 'en'))).toEqual(names);
    expect(countryName('HU')).toBe('Hungary');
  });

  it('filters by name or exact code and finds exact matches', () => {
    expect(filterCountries('hung').map(option => option.code)).toEqual(['HU']);
    expect(filterCountries('de').map(option => option.code)).toContain('DE');
    expect(filterCountries('  ').length).toBe(249);
    expect(findCountry(' hungary ')?.code).toBe('HU');
    expect(findCountry('hu')).toBeUndefined();
    expect(findCountry('Hungar')).toBeUndefined();
  });

  it('formats a location with an optional place', () => {
    expect(formatLocation('HU', ' Budapest ')).toBe('Budapest, Hungary');
    expect(formatLocation('HU', null)).toBe('Hungary');
    expect(formatLocation(null, 'Budapest')).toBeNull();
  });
});
