import { Routes, UrlSegment } from '@angular/router';
import { adminGuard } from './shared/guards/admin.guard';
import { authGuard } from './shared/guards/auth.guard';
import { legacyChallengeGuard } from './shared/guards/legacy-challenge.guard';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('./home/home').then(({ Home }) => Home)
  },
  {
    path: 'how-it-works',
    loadComponent: () => import('./how-it-works/how-it-works').then(({ HowItWorks }) => HowItWorks)
  },
  {
    path: 'terms',
    loadComponent: () => import('./terms/terms').then(({ Terms }) => Terms)
  },
  {
    path: 'privacy',
    loadComponent: () => import('./privacy/privacy').then(({ Privacy }) => Privacy)
  },
  {
    path: 'about',
    loadComponent: () => import('./about/about').then(({ About }) => About)
  },
  {
    path: 'support',
    loadComponent: () => import('./support/support').then(({ Support }) => Support)
  },
  {
    path: 'reset-password',
    loadComponent: () => import('./reset-password/reset-password').then(({ ResetPassword }) => ResetPassword)
  },
  {
    path: 'unsubscribe',
    loadComponent: () => import('./unsubscribe/unsubscribe').then(({ Unsubscribe }) => Unsubscribe)
  },
  {
    path: 'complete-registration',
    loadComponent: () => import('./complete-registration/complete-registration').then(({ CompleteRegistration }) => CompleteRegistration)
  },
  {
    path: 'article-workbench',
    canActivate: [legacyChallengeGuard],
    loadComponent: () => import('./article-workbench/article-workbench').then(({ ArticleWorkbench }) => ArticleWorkbench)
  },
  {
    path: 'c/:slug',
    loadComponent: () => import('./article-workbench/article-workbench').then(({ ArticleWorkbench }) => ArticleWorkbench)
  },
  {
    path: 'challenges',
    loadComponent: () => import('./challenges/challenges').then(({ Challenges }) => Challenges)
  },
  {
    path: 'add-challenge',
    loadComponent: () => import('./add-challenge/add-challenge').then(({ AddChallenge }) => AddChallenge)
  },
  {
    path: 'add-idea',
    loadComponent: () => import('./add-idea/add-idea').then(({ AddIdea }) => AddIdea)
  },
  {
    path: 'admin',
    loadComponent: () => import('./admin/admin').then(({ Admin }) => Admin),
    canActivate: [adminGuard]
  },
  {
    path: 'profile',
    loadComponent: () => import('./profile/profile').then(({ Profile }) => Profile),
    canActivate: [authGuard]
  },
  {
    // CHANGE: /profile/:username and /profile/:username/:tab (e.g. /profile/gabormuranyi/following) share one
    // route entry so switching tabs reuses the component instead of reloading the profile
    matcher: segments => {
      if (segments[0]?.path !== 'profile' || segments.length < 2 || segments.length > 3) return null;
      const posParams: Record<string, UrlSegment> = { username: segments[1] };
      if (segments[2]) posParams['tab'] = segments[2];
      return { consumed: segments, posParams };
    },
    loadComponent: () => import('./profile/profile').then(({ Profile }) => Profile)
  },
  {
    path: '**',
    loadComponent: () => import('./home/home').then(({ Home }) => Home)
  }
];
