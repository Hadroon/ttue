import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { scrollToFragmentOnLoad } from '../shared/utils/scroll-to-fragment';
import { Header, Footer } from '../shared/components';
import { HowItWorksDemo } from './demo/demo';

import { TranslocoDirective } from '@jsverse/transloco';

interface Step { id: string; key: string; icon: string; }

@Component({
  selector: 'app-how-it-works',
  imports: [TranslocoDirective, RouterLink, Header, Footer, HowItWorksDemo],
  templateUrl: './how-it-works.html',
  styleUrl: './how-it-works.css'
})
export class HowItWorks {
  // Texts live in i18n under howItWorks.steps.<key> and howItWorks.faq.<key>.
  steps: Step[] = [
    { id: 'step-challenge', key: 'challenge', icon: '💡' },
    { id: 'step-ideas', key: 'ideas', icon: '🗳️' },
    { id: 'step-draft', key: 'draft', icon: '📝' },
    { id: 'step-support', key: 'support', icon: '🤝' },
    { id: 'step-action', key: 'action', icon: '📣' },
  ];

  faqs = ['who', 'fair', 'reputation', 'moderation', 'money', 'experts'];

  constructor() {
    // Links like /how-it-works#faq-reputation open that answer and scroll to it.
    scrollToFragmentOnLoad();
  }

  // Plain "#id" links resolve against <base href="/"> and would leave the page, so scroll in place.
  jumpTo(event: Event, id: string) {
    event.preventDefault();
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
  }
}
