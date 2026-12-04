import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { Header, Footer } from '../shared/components';
import { DonationModalComponent, DonationModalResult } from '../shared/components/donation-modal/donation-modal';
import { FeedbackModalComponent } from '../shared/components/feedback-modal/feedback-modal';

import { TranslocoDirective } from '@jsverse/transloco';
@Component({
  selector: 'app-support',
  imports: [TranslocoDirective, RouterLink, Header, Footer],
  templateUrl: './support.html',
  styleUrl: './support.css'
})
export class Support {
  private dialog = inject(MatDialog);

  readonly presets = [5, 10, 25, 50];
  readonly selected = signal<number | null>(10);
  readonly thanked = signal(false);

  select(amount: number | null) {
    this.selected.set(amount);
  }

  donate() {
    this.dialog
      .open<DonationModalComponent, unknown, DonationModalResult>(DonationModalComponent, {
        width: '520px',
        maxWidth: '90vw',
        data: this.selected() ? { amount: this.selected() } : {}
      })
      .afterClosed()
      .subscribe(result => {
        if (result?.paid) this.thanked.set(true);
      });
  }

  openFeedback() {
    this.dialog.open(FeedbackModalComponent, { width: '560px', maxWidth: '90vw' });
  }
}
