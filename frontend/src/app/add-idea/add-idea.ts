import { Component, inject, OnInit, signal } from '@angular/core';
import { Router, ActivatedRoute } from '@angular/router';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Header } from '../shared/components';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { SigninModalComponent } from '../shared/components/signin-modal/signin-modal';
import { AuthService } from '../shared/services/auth.service';
import { ApiService } from '../shared/services/api.service';
import { AuthGuardService } from '../shared/services/auth-guard.service';
import { challengeLink } from '../shared/utils/challenge-url';

import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
@Component({
  selector: 'app-add-idea',
  imports: [TranslocoDirective, 
    CommonModule,
    FormsModule,
    Header,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule
  ],
  templateUrl: './add-idea.html',
  styleUrl: './add-idea.css'
})
export class AddIdea implements OnInit {
  private readonly transloco = inject(TranslocoService);
  dialog = inject(MatDialog);
  authService = inject(AuthService);
  apiService = inject(ApiService);
  authGuard = inject(AuthGuardService);
  router = inject(Router);
  route = inject(ActivatedRoute);

  readonly isAuthenticated = signal(false);
  readonly submitted = signal(false);
  readonly isSubmitting = signal(false);
  readonly errorMessage = signal('');
  challengeId: number | null = null;

  idea = {
    title: '',
    content: ''
  };

  ngOnInit() {
    this.route.queryParams.subscribe(params => {
      const id = params['challengeId'];
      if (id) {
        this.challengeId = Number(id);
      }
    });
    this.checkAuthentication();
  }

  checkAuthentication() {
    const user = this.authService.currentUser();
    if (!user) {
      this.openSignInModal();
    } else {
      this.isAuthenticated.set(true);
    }
  }

  openSignInModal() {
    const dialogRef = this.dialog.open(SigninModalComponent, {
      width: '400px',
      maxWidth: '90vw',
      disableClose: true
    });

    dialogRef.afterClosed().subscribe(result => {
      if (result && result.success) {
        this.isAuthenticated.set(true);
      } else {
        this.navigateBack();
      }
    });
  }

  onSubmit() {
    if (!this.authGuard.requireAuth('authRequired.submitAnIdea')) {
      return;
    }
    if (!this.idea.title.trim() || !this.idea.content.trim()) {
      this.errorMessage.set(this.transloco.translate('addChallenge.requiredFields'));
      return;
    }

    this.isSubmitting.set(true);
    this.errorMessage.set('');

    const ideaData = {
      title: this.idea.title.trim(),
      content: this.idea.content.trim(),
      ...(this.challengeId != null ? { challengeId: this.challengeId } : {})
    };

    this.apiService.createIdea(ideaData).subscribe({
      next: () => {
        this.isSubmitting.set(false);
        this.submitted.set(true);
      },
      error: (error: any) => {
        this.isSubmitting.set(false);
        this.errorMessage.set(error.error?.error || this.transloco.translate('addIdea.submitFailed'));
      }
    });
  }

  onCancel() {
    this.navigateBack();
  }

  backToChallenges() {
    if (this.challengeId != null) {
      this.router.navigate(challengeLink(this.challengeId), { queryParams: { section: 'challenge' } });
    } else {
      this.router.navigate(['/challenges']);
    }
  }

  backToIdeas() {
    if (this.challengeId != null) {
      this.router.navigate(challengeLink(this.challengeId), { queryParams: { section: 'ideas' } });
    } else {
      this.router.navigate(['/challenges']);
    }
  }

  private navigateBack() {
    if (this.challengeId != null) {
      this.router.navigate(challengeLink(this.challengeId));
    } else {
      this.router.navigate(['/challenges']);
    }
  }
}
