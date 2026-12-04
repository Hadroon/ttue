import { Component, inject } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { ConsentService } from '../../services/consent.service';

@Component({
  selector: 'app-cookie-banner',
  imports: [TranslocoDirective],
  templateUrl: './cookie-banner.html',
  styleUrl: './cookie-banner.css'
})
export class CookieBanner {
  protected readonly consent = inject(ConsentService);
}
