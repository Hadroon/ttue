import { Injectable } from '@angular/core';
import { Translation, TranslocoLoader } from '@jsverse/transloco';
import { UiLanguage, isUiLanguage } from './ui-language';

// The translation files are bundled as lazy chunks rather than fetched over HTTP,
// so server-side rendering needs no absolute URL and the browser no extra request path.
const TRANSLATIONS: Record<UiLanguage, () => Promise<{ default: Translation }>> = {
  en: () => import('../../../i18n/en.json'),
  hu: () => import('../../../i18n/hu.json'),
  de: () => import('../../../i18n/de.json'),
  it: () => import('../../../i18n/it.json'),
  fr: () => import('../../../i18n/fr.json'),
  es: () => import('../../../i18n/es.json'),
};

@Injectable({ providedIn: 'root' })
export class BundledTranslationLoader implements TranslocoLoader {
  async getTranslation(lang: string): Promise<Translation> {
    if (!isUiLanguage(lang)) throw new Error(`No translation file for "${lang}"`);
    return (await TRANSLATIONS[lang]()).default;
  }
}
