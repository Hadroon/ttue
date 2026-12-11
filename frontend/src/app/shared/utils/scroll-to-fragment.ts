import { afterNextRender, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';

/**
 * Call from a component constructor: once the page has rendered in the browser, scrolls to the
 * element named by the URL fragment (e.g. /terms#s9) and opens it if it is a <details>.
 */
export function scrollToFragmentOnLoad(): void {
  const route = inject(ActivatedRoute);
  afterNextRender(() => {
    const fragment = route.snapshot.fragment;
    if (!fragment) return;
    const target = document.getElementById(fragment);
    if (target instanceof HTMLDetailsElement) target.open = true;
    target?.scrollIntoView();
  });
}
