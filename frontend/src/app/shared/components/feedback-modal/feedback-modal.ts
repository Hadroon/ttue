import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatDialogRef, MatDialogModule } from '@angular/material/dialog';
import { ApiService } from '../../services/api.service';
import { AuthService } from '../../services/auth.service';

import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
@Component({
  selector: 'app-feedback-modal',
  standalone: true,
  imports: [TranslocoDirective, FormsModule, MatDialogModule],
  templateUrl: './feedback-modal.html',
  styleUrl: './feedback-modal.css'
})
export class FeedbackModalComponent {
  private readonly transloco = inject(TranslocoService);
  private dialogRef = inject(MatDialogRef<FeedbackModalComponent>);
  private apiService = inject(ApiService);
  private authService = inject(AuthService);

  readonly maxLength = 5000;
  readonly user = this.authService.currentUser();

  name = this.user?.displayName || this.user?.username || '';
  email = this.user?.email || '';
  message = '';

  submitting = signal(false);
  sent = signal(false);
  error = signal<string | null>(null);

  submit() {
    if (this.message.trim().length < 5) {
      this.error.set(this.transloco.translate('feedback.tooShort'));
      return;
    }

    this.submitting.set(true);
    this.error.set(null);

    this.apiService.sendFeedback({
      message: this.message.trim(),
      name: this.name.trim() || undefined,
      email: this.email.trim() || undefined,
      pageUrl: typeof window !== 'undefined' ? window.location.href : undefined
    }).subscribe({
      next: () => {
        this.submitting.set(false);
        this.sent.set(true);
      },
      error: (err) => {
        this.submitting.set(false);
        this.error.set(err?.error?.error || this.transloco.translate('feedback.failed'));
      }
    });
  }

  close() {
    this.dialogRef.close({ sent: this.sent() });
  }
}
