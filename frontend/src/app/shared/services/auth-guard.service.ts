import { Injectable, inject } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { SigninModalComponent } from '../components/signin-modal/signin-modal';
import { AuthService } from './auth.service';

import { TranslocoService } from '@jsverse/transloco';
/**
 * Utility function to check auth and show modal if not logged in
 * Returns true if user is authenticated, false if modal was shown
 */
@Injectable({
  providedIn: 'root'
})
export class AuthGuardService {
  private readonly transloco = inject(TranslocoService);
  private dialog = inject(MatDialog);
  private authService = inject(AuthService);

  /**
   * Check if user is authenticated before performing an action
   * If not authenticated, opens sign-in modal
   * @param messageKey - Translation key of the modal message, e.g. 'authRequired.voteOnThisIdea'
   * @returns true if user is authenticated, false if modal was shown
   */
  requireAuth(messageKey: string = 'authRequired.default'): boolean {
    if (this.authService.isAuthenticated()) {
      return true;
    }

    // Open sign-in modal
    this.dialog.open(SigninModalComponent, {
      width: '400px',
      panelClass: 'signin-modal',
      data: {
        title: this.transloco.translate('authRequired.title'),
        message: this.transloco.translate(messageKey)
      }
    });

    return false;
  }
}
