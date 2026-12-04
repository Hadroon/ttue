import { provideZonelessChangeDetection, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { ApiService } from '../shared/services/api.service';
import { AuthService } from '../shared/services/auth.service';
import { translocoTesting } from '../shared/i18n/transloco-testing';
import { Unsubscribe } from './unsubscribe';

describe('Unsubscribe', () => {
  let apiService: jasmine.SpyObj<ApiService>;

  async function createPage(query: Record<string, string>): Promise<ComponentFixture<Unsubscribe>> {
    apiService = jasmine.createSpyObj<ApiService>('ApiService', ['unsubscribeFromEmails']);
    apiService.unsubscribeFromEmails.and.returnValue(of({ emailNotifications: false }));

    await TestBed.configureTestingModule({
      imports: [Unsubscribe, translocoTesting()],
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([]),
        { provide: ApiService, useValue: apiService },
        { provide: AuthService, useValue: { currentUser: signal(null), isLoggedIn: signal(false), isAdmin: signal(false), logout: jasmine.createSpy('logout') } },
        { provide: MatDialog, useValue: { open: jasmine.createSpy('open') } },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(query) } } }
      ]
    }).compileComponents();

    const fixture = TestBed.createComponent(Unsubscribe);
    fixture.detectChanges();
    await fixture.whenStable();
    return fixture;
  }

  function confirmButton(fixture: ComponentFixture<Unsubscribe>): HTMLButtonElement | null {
    return (fixture.nativeElement as HTMLElement).querySelector('button.btn.primary');
  }

  it('does not call the API on load and unsubscribes on click', async () => {
    const fixture = await createPage({ token: 'abc.def' });
    expect(apiService.unsubscribeFromEmails).not.toHaveBeenCalled();

    confirmButton(fixture)!.click();
    fixture.detectChanges();

    expect(apiService.unsubscribeFromEmails).toHaveBeenCalledOnceWith('abc.def');
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('no longer receive notification emails');
    expect(text).toContain('switch them back on');
  });

  it('shows an invalid link message without a token', async () => {
    const fixture = await createPage({});

    expect(confirmButton(fixture)).toBeNull();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('invalid or incomplete');
    expect(apiService.unsubscribeFromEmails).not.toHaveBeenCalled();
  });
});
