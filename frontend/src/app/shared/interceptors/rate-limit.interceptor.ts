import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { PLATFORM_ID, inject } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { MatSnackBar, MatSnackBarRef, TextOnlySnackBar } from '@angular/material/snack-bar';
import { catchError, throwError } from 'rxjs';
import { TranslocoService } from '@jsverse/transloco';

// One open rate-limit notice per snackbar service, so rapid clicking does not keep replacing it
const openNotices = new WeakMap<MatSnackBar, MatSnackBarRef<TextOnlySnackBar>>();

export const rateLimitInterceptor: HttpInterceptorFn = (req, next) => {
  // The sign-in dialog already shows auth 429s inline
  if (!isPlatformBrowser(inject(PLATFORM_ID)) || req.url.includes('/api/auth/')) {
    return next(req);
  }
  const snackBar = inject(MatSnackBar);
  const transloco = inject(TranslocoService);

  return next(req).pipe(
    catchError((error: unknown) => {
      if (error instanceof HttpErrorResponse && error.status === 429 && !openNotices.has(snackBar)) {
        const ref = snackBar.open(rateLimitMessage(error, transloco), transloco.translate('common.close'), { duration: 6000, politeness: 'polite' });
        openNotices.set(snackBar, ref);
        ref.afterDismissed().subscribe(() => openNotices.delete(snackBar));
      }
      return throwError(() => error);
    })
  );
};

function rateLimitMessage(error: HttpErrorResponse, transloco: TranslocoService): string {
  const message: unknown = error.error?.error;
  return typeof message === 'string' && message.trim() ? message : transloco.translate('notices.rateLimited');
}
