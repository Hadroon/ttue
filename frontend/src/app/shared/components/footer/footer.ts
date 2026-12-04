import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { UI_LANGUAGES, isUiLanguage } from '../../i18n/ui-language';
import { UiLanguageService } from '../../i18n/ui-language.service';
import { AccountLanguageService } from '../../i18n/account-language.service';

@Component({
  selector: 'app-footer',
  imports: [RouterLink, TranslocoDirective],
  templateUrl: './footer.html'
})
export class Footer {
  readonly uiLanguage = inject(UiLanguageService);
  readonly languages = UI_LANGUAGES;
  private readonly accountLanguage = inject(AccountLanguageService);

  changeLanguage(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    if (isUiLanguage(value)) void this.accountLanguage.choose(value);
  }
}
