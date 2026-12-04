import { Component, Inject, signal, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef, MatDialogModule } from '@angular/material/dialog';
import { ApiService } from '../../services/api.service';

import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
export interface FlagModalData {
  contentType: 'idea' | 'comment' | 'challenge';
  contentId: string | number;
  contentLabel: string;
}

@Component({
  selector: 'app-flag-modal',
  standalone: true,
  imports: [TranslocoDirective, CommonModule, FormsModule, MatDialogModule],
  templateUrl: './flag-modal.html',
  styleUrl: './flag-modal.css'
})
export class FlagModalComponent {
  private readonly transloco = inject(TranslocoService);
  reason = '';
  submitting = signal(false);
  error = signal<string | null>(null);

  constructor(
    private dialogRef: MatDialogRef<FlagModalComponent>,
    @Inject(MAT_DIALOG_DATA) public data: FlagModalData,
    private apiService: ApiService
  ) {}

  submit() {
    if (this.reason.trim().length < 5) {
      this.error.set(this.transloco.translate('flag.tooShort'));
      return;
    }

    this.submitting.set(true);
    this.error.set(null);

    this.apiService.flagContent(this.data.contentType, this.data.contentId, this.reason.trim()).subscribe({
      next: () => {
        this.submitting.set(false);
        this.dialogRef.close({ reported: true });
      },
      error: (err) => {
        this.submitting.set(false);
        // The API sends a stable code next to its (translated) message
        if (err?.error?.code === 'youHaveAlreadyReportedThisContent') {
          this.error.set(this.transloco.translate('flag.alreadyReported'));
        } else {
          this.error.set(this.transloco.translate('flag.failed'));
        }
      }
    });
  }

  cancel() {
    this.dialogRef.close();
  }
}
