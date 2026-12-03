import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatDialogRef, MatDialogModule } from '@angular/material/dialog';
import { ApiService } from '../../services/api.service';
import { AuthService } from '../../services/auth.service';

@Component({
  selector: 'app-feedback-modal',
  standalone: true,
  imports: [FormsModule, MatDialogModule],
  templateUrl: './feedback-modal.html',
  styleUrl: './feedback-modal.css'
})
export class FeedbackModalComponent {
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
      this.error.set('Please write a message (at least 5 characters).');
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
        this.error.set(err?.error?.error || 'Failed to send feedback. Please try again.');
      }
    });
  }

  close() {
    this.dialogRef.close({ sent: this.sent() });
  }
}
