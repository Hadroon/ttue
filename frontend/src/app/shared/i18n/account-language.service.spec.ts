import { TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection, signal } from '@angular/core';
import { Subject, of } from 'rxjs';
import { ApiService, User } from '../services/api.service';
import { AuthService } from '../services/auth.service';
import { UiLanguageService } from './ui-language.service';
import { AccountLanguageService } from './account-language.service';

describe('AccountLanguageService', () => {
  const loginSuccess = new Subject<User>();
  let currentUser: ReturnType<typeof signal<User | null>>;
  let api: { updateLanguage: jasmine.Spy };
  let auth: { currentUser: () => User | null; isLoggedIn: () => boolean; loginSuccess$: Subject<User>; patchCurrentUser: jasmine.Spy };
  let ui: { current: ReturnType<typeof signal<'en' | 'hu'>>; use: jasmine.Spy };

  const user = (language?: string | null): User => ({ id: 1, username: 'bori', reputation: 0, language });

  function setup(signedIn: User | null) {
    currentUser = signal(signedIn);
    api = { updateLanguage: jasmine.createSpy('updateLanguage').and.returnValue(of({ user: user('hu') })) };
    auth = {
      currentUser: () => currentUser(),
      isLoggedIn: () => currentUser() !== null,
      loginSuccess$: loginSuccess,
      patchCurrentUser: jasmine.createSpy('patchCurrentUser'),
    };
    ui = { current: signal<'en' | 'hu'>('hu'), use: jasmine.createSpy('use').and.resolveTo() };
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        { provide: ApiService, useValue: api },
        { provide: AuthService, useValue: auth },
        { provide: UiLanguageService, useValue: ui },
      ],
    });
    const service = TestBed.inject(AccountLanguageService);
    service.start();
    return service;
  }

  it('saves the current language for a signed-in account that has none', () => {
    setup(user(null));
    expect(api.updateLanguage).toHaveBeenCalledOnceWith('hu');
    expect(auth.patchCurrentUser).toHaveBeenCalledWith({ language: 'hu' });
  });

  it('switches the interface to the language of the account that signs in', () => {
    setup(null);
    loginSuccess.next(user('en'));
    expect(ui.use).toHaveBeenCalledOnceWith('en');
    expect(api.updateLanguage).not.toHaveBeenCalled();
  });

  it('saves a choice from the switcher only when signed in', async () => {
    const service = setup(null);
    await service.choose('en');
    expect(ui.use).toHaveBeenCalledWith('en');
    expect(api.updateLanguage).not.toHaveBeenCalled();

    currentUser.set(user('hu'));
    await service.choose('en');
    expect(api.updateLanguage).toHaveBeenCalledOnceWith('en');
  });
});
