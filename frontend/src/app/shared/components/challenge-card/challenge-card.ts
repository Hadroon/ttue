import { Component, Input, Output, EventEmitter, Signal, computed, input, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { Challenge } from '../../models/baseModels';
import { ContentActionsMenu } from '../content-actions-menu/content-actions-menu';
import { ShareButton } from '../share-button/share-button';
import { challengeLink, challengePath } from '../../utils/challenge-url';
import { isOtherCategory } from '../../constants/challenge-categories';
import { formatLocation } from '../../constants/countries';
import { DEFAULT_LANGUAGE, languageName } from '../../constants/languages';
import { translateCategory } from '../../i18n/display-pipes';
import { UiLanguageService } from '../../i18n/ui-language.service';

import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
@Component({
  selector: 'app-challenge-card',
  standalone: true,
  imports: [TranslocoDirective, CommonModule, RouterLink, ContentActionsMenu, ShareButton],
  templateUrl: './challenge-card.html',
  styleUrl: './challenge-card.css'
})
export class ChallengeCard {
  private readonly transloco = inject(TranslocoService);
  private readonly uiLanguage = inject(UiLanguageService);
  challenge = input.required<Challenge>();
  @Input() ideasCount: number = 0;
  @Output() voteChallenge = new EventEmitter<number>();
  
  // A string keeps the routerLink binding stable between change detection runs
  readonly challengePath = computed(() => challengePath(this.challenge().id, this.challenge().title));

  // Uncategorised ("Other") challenges show no topic chip
  readonly topic = computed(() => {
    const category = this.challenge().category;
    return isOtherCategory(category) ? null : category.trim();
  });
  readonly topicLabel = computed(() => {
    const topic = this.topic();
    return topic ? translateCategory(this.transloco, topic, this.uiLanguage.current()) : null;
  });

  // Worldwide challenges show no location chip
  readonly location = computed(() => formatLocation(this.challenge().countryCode, this.challenge().place, this.uiLanguage.current()));

  // Only non-English challenges show their language
  readonly languageLabel = computed(() => {
    const language = this.challenge().language;
    return language && language !== DEFAULT_LANGUAGE ? languageName(language) : null;
  });

  private router = inject(Router);

  // On /challenges the tag is added to the current filter; elsewhere it starts a new one
  onTagClick(tag: string) {
    const url = this.router.parseUrl(this.router.url);
    const onChallenges = url.root.children['primary']?.segments.map(s => s.path).join('/') === 'challenges';
    const current = onChallenges ? url.queryParamMap.getAll('tag') : [];
    if (current.includes(tag)) return;
    this.router.navigate(['/challenges'], {
      queryParams: { tag: [...current, tag] },
      queryParamsHandling: onChallenges ? 'merge' : ''
    });
  }

  // On /challenges the value replaces that one filter and keeps the others; elsewhere it starts a new filter
  filterBy(filter: Record<string, string>) {
    const onChallenges = this.router.url.split(/[?#]/)[0] === '/challenges';
    this.router.navigate(['/challenges'], { queryParams: filter, queryParamsHandling: onChallenges ? 'merge' : '' });
  }

  getUrgencyClass(urgency: string): string {
    switch (urgency) {
      case 'Critical': return 'urgency-critical';
      case 'High': return 'urgency-high';
      case 'Medium': return 'urgency-medium';
      default: return 'urgency-low';
    }
  }

  formatDeadline(deadline?: Date): string {
    if (!deadline) return '';
    const now = new Date();
    const timeDiff = deadline.getTime() - now.getTime();
    const daysDiff = Math.ceil(timeDiff / (1000 * 3600 * 24));

    if (daysDiff < 0) return 'Deadline passed';
    if (daysDiff === 0) return 'Due today';
    if (daysDiff === 1) return 'Due tomorrow';
    if (daysDiff < 30) return `${daysDiff} days left`;

    const monthsDiff = Math.ceil(daysDiff / 30);
    return `${monthsDiff} month${monthsDiff > 1 ? 's' : ''} left`;
  }

  onVote() {
    this.voteChallenge.emit(this.challenge().id);
  }

  navigateToWorkbench() {
    this.router.navigate(challengeLink(this.challenge().id, this.challenge().title));
  }
}
