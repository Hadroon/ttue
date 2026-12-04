import { inject } from '@angular/core';
import { ActivatedRouteSnapshot, Router } from '@angular/router';
import { challengeLink, parseChallengeId } from '../utils/challenge-url';

// Old /article-workbench?challengeId=N links move to /c/N; the page then adds the slug.
// Redirecting from a guard replaces the old URL instead of adding a history entry.
export const legacyChallengeGuard = (route: ActivatedRouteSnapshot) => {
  const raw = route.queryParamMap.get('challengeId');
  const id = raw && /^\d+$/.test(raw) ? parseChallengeId(raw) : null;
  if (id === null) {
    return true;
  }
  const { challengeId: _, ...queryParams } = route.queryParams;
  return inject(Router).createUrlTree(challengeLink(id), { queryParams, fragment: route.fragment ?? undefined });
};
