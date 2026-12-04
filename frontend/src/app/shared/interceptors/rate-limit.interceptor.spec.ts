import { TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { HttpClient, HttpErrorResponse, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Subject } from 'rxjs';
import { rateLimitInterceptor } from './rate-limit.interceptor';
import { translocoTesting } from '../i18n/transloco-testing';

describe('rateLimitInterceptor', () => {
  let http: HttpClient;
  let httpTesting: HttpTestingController;
  let snackBar: jasmine.SpyObj<MatSnackBar>;
  let dismissed: Subject<void>;

  beforeEach(() => {
    dismissed = new Subject<void>();
    snackBar = jasmine.createSpyObj<MatSnackBar>('MatSnackBar', ['open']);
    snackBar.open.and.returnValue({ afterDismissed: () => dismissed } as any);

    TestBed.configureTestingModule({
      imports: [translocoTesting()],
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(withInterceptors([rateLimitInterceptor])),
        provideHttpClientTesting(),
        { provide: MatSnackBar, useValue: snackBar }
      ]
    });
    http = TestBed.inject(HttpClient);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpTesting.verify());

  function request(url: string, status: number, body: object): HttpErrorResponse | undefined {
    let received: HttpErrorResponse | undefined;
    http.post(url, {}).subscribe({ error: (error: HttpErrorResponse) => (received = error) });
    httpTesting.expectOne(url).flush(body, { status, statusText: 'Error' });
    return received;
  }

  it('shows the server message for a 429 and still passes the error on', () => {
    const message = "You're doing this too often. Please try again in 3 minutes.";
    const error = request('/api/comments', 429, { error: message });

    expect(snackBar.open).toHaveBeenCalledOnceWith(message, 'Close', jasmine.objectContaining({ politeness: 'polite' }));
    expect(error?.status).toBe(429);
    expect(error?.error).toEqual({ error: message });
  });

  it('shows one message for a burst of 429s until it is dismissed', () => {
    request('/api/votes/idea/1', 429, { error: 'Slow down' });
    request('/api/votes/idea/1', 429, { error: 'Slow down' });
    expect(snackBar.open).toHaveBeenCalledTimes(1);

    dismissed.next();
    request('/api/votes/idea/1', 429, {});
    expect(snackBar.open).toHaveBeenCalledTimes(2);
    expect(snackBar.open.calls.mostRecent().args[0]).toBe("You're doing this too often. Please try again in a few minutes.");
  });

  it('leaves auth endpoints to the sign-in dialog', () => {
    const error = request('/api/auth/login', 429, { error: 'Too many attempts.' });

    expect(snackBar.open).not.toHaveBeenCalled();
    expect(error?.status).toBe(429);
  });

  it('ignores other errors', () => {
    const error = request('/api/comments', 500, { error: 'Internal server error' });

    expect(snackBar.open).not.toHaveBeenCalled();
    expect(error?.status).toBe(500);
  });
});
