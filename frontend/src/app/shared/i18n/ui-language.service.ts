import { DOCUMENT, Injectable, PLATFORM_ID, REQUEST, TransferState, inject, makeStateKey, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { TranslocoService } from '@jsverse/transloco';
import { firstValueFrom } from 'rxjs';
import {
  DEFAULT_UI_LANGUAGE,
  UI_LANGUAGE_COOKIE,
  UiLanguage,
  isUiLanguage,
  parseAcceptLanguage,
  pickUiLanguage,
  readCookie,
} from './ui-language';

const RENDERED_LANGUAGE = makeStateKey<string>('uiLanguage');
const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60;

/** Chooses, loads and remembers the interface language. */
@Injectable({ providedIn: 'root' })
export class UiLanguageService {
  private readonly transloco = inject(TranslocoService);
  private readonly document = inject(DOCUMENT);
  private readonly request = inject(REQUEST, { optional: true });
  private readonly transferState = inject(TransferState);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  readonly current = signal<UiLanguage>(DEFAULT_UI_LANGUAGE);

  /** Runs before the first render, so server and browser render the same language. */
  async init(): Promise<void> {
    const lang = this.detect();
    if (!this.isBrowser) this.transferState.set(RENDERED_LANGUAGE, lang);
    await this.apply(lang);
  }

  /** Switches the interface language and remembers the choice in a cookie. */
  async use(lang: UiLanguage): Promise<void> {
    await this.apply(lang);
    if (this.isBrowser) {
      const secure = this.document.location?.protocol === 'https:' ? '; Secure' : '';
      this.document.cookie =
        `${UI_LANGUAGE_COOKIE}=${lang}; Path=/; Max-Age=${ONE_YEAR_SECONDS}; SameSite=Lax${secure}`;
    }
  }

  private detect(): UiLanguage {
    if (this.isBrowser) {
      // Keep whatever the server rendered so hydration does not see different text
      const rendered = this.transferState.get(RENDERED_LANGUAGE, null);
      if (isUiLanguage(rendered)) return rendered;
      const nav = this.document.defaultView?.navigator;
      return pickUiLanguage(readCookie(this.document.cookie, UI_LANGUAGE_COOKIE), nav?.languages ?? [nav?.language ?? '']);
    }
    const headers = this.request?.headers;
    return pickUiLanguage(
      readCookie(headers?.get('cookie'), UI_LANGUAGE_COOKIE),
      parseAcceptLanguage(headers?.get('accept-language')),
    );
  }

  private async apply(lang: UiLanguage): Promise<void> {
    await firstValueFrom(this.transloco.load(lang));
    this.transloco.setActiveLang(lang);
    this.document.documentElement.lang = lang;
    this.current.set(lang);
  }
}
