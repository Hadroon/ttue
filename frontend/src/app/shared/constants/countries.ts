// ISO 3166-1 alpha-2 codes (all 249 officially assigned). Mirrors COUNTRY_CODES in backend/src/utils/locales.ts;
// both sides pin the list in a test so they cannot drift silently.
export const COUNTRY_CODES: readonly string[] = [
  'AD', 'AE', 'AF', 'AG', 'AI', 'AL', 'AM', 'AO', 'AQ', 'AR', 'AS', 'AT', 'AU', 'AW', 'AX', 'AZ',
  'BA', 'BB', 'BD', 'BE', 'BF', 'BG', 'BH', 'BI', 'BJ', 'BL', 'BM', 'BN', 'BO', 'BQ', 'BR', 'BS', 'BT', 'BV', 'BW', 'BY', 'BZ',
  'CA', 'CC', 'CD', 'CF', 'CG', 'CH', 'CI', 'CK', 'CL', 'CM', 'CN', 'CO', 'CR', 'CU', 'CV', 'CW', 'CX', 'CY', 'CZ',
  'DE', 'DJ', 'DK', 'DM', 'DO', 'DZ',
  'EC', 'EE', 'EG', 'EH', 'ER', 'ES', 'ET',
  'FI', 'FJ', 'FK', 'FM', 'FO', 'FR',
  'GA', 'GB', 'GD', 'GE', 'GF', 'GG', 'GH', 'GI', 'GL', 'GM', 'GN', 'GP', 'GQ', 'GR', 'GS', 'GT', 'GU', 'GW', 'GY',
  'HK', 'HM', 'HN', 'HR', 'HT', 'HU',
  'ID', 'IE', 'IL', 'IM', 'IN', 'IO', 'IQ', 'IR', 'IS', 'IT',
  'JE', 'JM', 'JO', 'JP',
  'KE', 'KG', 'KH', 'KI', 'KM', 'KN', 'KP', 'KR', 'KW', 'KY', 'KZ',
  'LA', 'LB', 'LC', 'LI', 'LK', 'LR', 'LS', 'LT', 'LU', 'LV', 'LY',
  'MA', 'MC', 'MD', 'ME', 'MF', 'MG', 'MH', 'MK', 'ML', 'MM', 'MN', 'MO', 'MP', 'MQ', 'MR', 'MS', 'MT', 'MU', 'MV', 'MW', 'MX', 'MY', 'MZ',
  'NA', 'NC', 'NE', 'NF', 'NG', 'NI', 'NL', 'NO', 'NP', 'NR', 'NU', 'NZ',
  'OM',
  'PA', 'PE', 'PF', 'PG', 'PH', 'PK', 'PL', 'PM', 'PN', 'PR', 'PS', 'PT', 'PW', 'PY',
  'QA',
  'RE', 'RO', 'RS', 'RU', 'RW',
  'SA', 'SB', 'SC', 'SD', 'SE', 'SG', 'SH', 'SI', 'SJ', 'SK', 'SL', 'SM', 'SN', 'SO', 'SR', 'SS', 'ST', 'SV', 'SX', 'SY', 'SZ',
  'TC', 'TD', 'TF', 'TG', 'TH', 'TJ', 'TK', 'TL', 'TM', 'TN', 'TO', 'TR', 'TT', 'TV', 'TW', 'TZ',
  'UA', 'UG', 'UM', 'US', 'UY', 'UZ',
  'VA', 'VC', 'VE', 'VG', 'VI', 'VN', 'VU',
  'WF', 'WS',
  'YE', 'YT',
  'ZA', 'ZM', 'ZW'
];

export interface CountryOption {
  code: string;
  name: string;
}

const regionNamesByLocale = new Map<string, Intl.DisplayNames>();

/** Display name of a country code in the given interface language, falling back to the code itself. */
export function countryName(code: string, locale = 'en'): string {
  try {
    let names = regionNamesByLocale.get(locale);
    if (!names) {
      names = new Intl.DisplayNames([locale], { type: 'region' });
      regionNamesByLocale.set(locale, names);
    }
    return names.of(code) ?? code;
  } catch {
    return code;
  }
}

const optionsByLocale = new Map<string, readonly CountryOption[]>();

/** Every country, named and sorted in the given interface language, for pickers. */
export function countryOptions(locale = 'en'): readonly CountryOption[] {
  let options = optionsByLocale.get(locale);
  if (!options) {
    options = COUNTRY_CODES
      .map(code => ({ code, name: countryName(code, locale) }))
      .sort((a, b) => a.name.localeCompare(b.name, locale));
    optionsByLocale.set(locale, options);
  }
  return options;
}

// Sorted by English display name
export const COUNTRY_OPTIONS: readonly CountryOption[] = countryOptions('en');

/** Case-insensitive substring match on the display name, or an exact match on the code. */
export function filterCountries(query: string, options: readonly CountryOption[] = COUNTRY_OPTIONS): CountryOption[] {
  const term = query.trim().toLowerCase();
  if (!term) return [...options];
  return options.filter(option => option.name.toLowerCase().includes(term) || option.code.toLowerCase() === term);
}

/** The option whose display name equals the text (case-insensitive), if any. */
export function findCountry(text: string, options: readonly CountryOption[] = COUNTRY_OPTIONS): CountryOption | undefined {
  const term = text.trim().toLowerCase();
  return options.find(option => option.name.toLowerCase() === term);
}

/** "Budapest, Hungary", "Hungary", or null for a worldwide challenge. */
export function formatLocation(countryCode: string | null | undefined, place?: string | null, locale = 'en'): string | null {
  if (!countryCode) return null;
  return [place?.trim(), countryName(countryCode, locale)].filter(Boolean).join(', ');
}
