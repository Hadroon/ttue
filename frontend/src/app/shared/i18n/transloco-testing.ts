import { TranslocoTestingModule } from '@jsverse/transloco';
import en from '../../../i18n/en.json';
import { DEFAULT_UI_LANGUAGE, UI_LANGUAGES } from './ui-language';

/** Add to a spec's TestBed imports when the component (or a child) uses translations; renders English text. */
export function translocoTesting() {
  return TranslocoTestingModule.forRoot({
    langs: { en },
    translocoConfig: {
      availableLangs: UI_LANGUAGES.map(language => language.code),
      defaultLang: DEFAULT_UI_LANGUAGE,
    },
    preloadLangs: true,
  });
}
