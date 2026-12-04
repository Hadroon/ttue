import { ApplicationConfig, inject, isDevMode, provideAppInitializer, provideBrowserGlobalErrorListeners, provideZonelessChangeDetection } from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';

import { registerLocaleData } from '@angular/common';
import localeHu from '@angular/common/locales/hu';
import localeDe from '@angular/common/locales/de';
import localeIt from '@angular/common/locales/it';
import localeFr from '@angular/common/locales/fr';
import localeEs from '@angular/common/locales/es';
import { routes } from './app.routes';
import { provideClientHydration, withEventReplay } from '@angular/platform-browser';
import { authInterceptor } from './shared/interceptors/auth.interceptor';
import { rateLimitInterceptor } from './shared/interceptors/rate-limit.interceptor';
import { provideTransloco } from '@jsverse/transloco';
import { BundledTranslationLoader } from './shared/i18n/translation-loader';
import { DEFAULT_UI_LANGUAGE, UI_LANGUAGES } from './shared/i18n/ui-language';
import { UiLanguageService } from './shared/i18n/ui-language.service';
import { AccountLanguageService } from './shared/i18n/account-language.service';
import { MatPaginatorIntl } from '@angular/material/paginator';
import { TranslatedPaginatorIntl } from './shared/i18n/paginator-intl';

// Lets the date pipe format for the interface language: {{ d | date: 'mediumDate' : undefined : lang }}
registerLocaleData(localeHu);
registerLocaleData(localeDe);
registerLocaleData(localeIt);
registerLocaleData(localeFr);
registerLocaleData(localeEs);

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideZonelessChangeDetection(),
    provideRouter(routes),
    provideHttpClient(
      withFetch(),
      withInterceptors([authInterceptor, rateLimitInterceptor])
    ),
    provideClientHydration(withEventReplay()),
    provideTransloco({
      config: {
        availableLangs: UI_LANGUAGES.map(language => language.code),
        defaultLang: DEFAULT_UI_LANGUAGE,
        fallbackLang: DEFAULT_UI_LANGUAGE,
        missingHandler: { useFallbackTranslation: true, logMissingKey: isDevMode() },
        reRenderOnLangChange: true,
        prodMode: !isDevMode()
      },
      loader: BundledTranslationLoader
    }),
    provideAppInitializer(() => {
      // inject() only works before the first await
      const accountLanguage = inject(AccountLanguageService);
      return inject(UiLanguageService).init().then(() => accountLanguage.start());
    }),
    { provide: MatPaginatorIntl, useClass: TranslatedPaginatorIntl }
  ]
};
