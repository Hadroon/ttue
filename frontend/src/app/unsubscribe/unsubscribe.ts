import { Component, OnInit, signal, inject } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Header, Footer } from '../shared/components';
import { ApiService } from '../shared/services/api.service';

import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
@Component({
  selector: 'app-unsubscribe',
  imports: [TranslocoDirective, RouterLink, Header, Footer],
  templateUrl: './unsubscribe.html',
  styleUrl: './unsubscribe.css'
})
export class Unsubscribe implements OnInit {
  private readonly transloco = inject(TranslocoService);
  readonly token = signal<string | null>(null);
  readonly busy = signal(false);
  readonly done = signal(false);
  readonly error = signal<string | null>(null);

  constructor(
    private route: ActivatedRoute,
    private apiService: ApiService
  ) {}

  // Only read the token here: mail scanners and link previews open this URL, so nothing changes until the button is pressed
  ngOnInit() {
    this.token.set(this.route.snapshot.queryParamMap.get('token'));
  }

  confirm() {
    const token = this.token();
    if (!token || this.busy()) return;

    this.busy.set(true);
    this.error.set(null);
    this.apiService.unsubscribeFromEmails(token).subscribe({
      next: () => {
        this.busy.set(false);
        this.done.set(true);
      },
      error: (err: HttpErrorResponse) => {
        this.busy.set(false);
        this.error.set(err.error?.error || this.transloco.translate('unsubscribe.failed'));
      }
    });
  }
}
