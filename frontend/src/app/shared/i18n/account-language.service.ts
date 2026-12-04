import { Injectable, PLATFORM_ID, inject } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { ApiService } from '../services/api.service';
import { AuthService } from '../services/auth.service';
import { UiLanguage, isUiLanguage } from './ui-language';
import { UiLanguageService } from './ui-language.service';

/**
 * Keeps the interface language and the signed-in account's saved language in step, so the site
 * follows the person across devices and the backend sends their emails in the same language.
 */
@Injectable({ providedIn: 'root' })
export class AccountLanguageService {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);
  private readonly uiLanguage = inject(UiLanguageService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  /** Called once at startup, after the first language is applied. */
  start(): void {
    if (!this.isBrowser) return;
    // Already signed in from an earlier visit: the page was rendered in the cookie's language, which
    // stays; an account that has no language yet takes it.
    const user = this.auth.currentUser();
    if (user && !isUiLanguage(user.language)) this.save(this.uiLanguage.current());

    this.auth.loginSuccess$.subscribe(signedIn => {
      if (isUiLanguage(signedIn.language)) {
        if (signedIn.language !== this.uiLanguage.current()) void this.uiLanguage.use(signedIn.language);
      } else {
        this.save(this.uiLanguage.current());
      }
    });
  }

  /** The language switcher: changes the interface and, when signed in, the account's language. */
  async choose(lang: UiLanguage): Promise<void> {
    await this.uiLanguage.use(lang);
    if (this.auth.isLoggedIn() && this.auth.currentUser()?.language !== lang) this.save(lang);
  }

  private save(lang: UiLanguage): void {
    this.api.updateLanguage(lang).subscribe({
      next: () => this.auth.patchCurrentUser({ language: lang }),
      // Not worth bothering the person about; the next sign-in or switch tries again
      error: () => undefined,
    });
  }
}
