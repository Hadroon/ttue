import { Component, signal, inject, OnInit, computed, linkedSignal, DestroyRef, Injector, effect } from '@angular/core';
import { toSignal, toObservable, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { map, debounceTime, distinctUntilChanged, switchMap, tap, catchError, of } from 'rxjs';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatIconModule } from '@angular/material/icon';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { DateAdapter, MatNativeDateModule } from '@angular/material/core';
import { MatChipsModule } from '@angular/material/chips';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MatSelectModule } from '@angular/material/select';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { Header, Footer, ChallengeItem } from '../shared/components';
import { ApiService, ChallengeSort, ChallengeType, FeaturedChallenge } from '../shared/services/api.service';
import { CivicDomain } from '../shared/models/civic-profile';
import { Idea, Comment as BaseComment } from '../shared/models/baseModels';
import { AuthGuardService } from '../shared/services/auth-guard.service';
import { AuthService } from '../shared/services/auth.service';
import { CHALLENGE_CATEGORIES } from '../shared/constants/challenge-categories';
import { CountryOption, countryName, countryOptions, filterCountries } from '../shared/constants/countries';
import { CategoryLabelPipe, translateCategory } from '../shared/i18n/display-pipes';
import { UiLanguageService } from '../shared/i18n/ui-language.service';
import { LANGUAGES } from '../shared/constants/languages';

import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
const WORLDWIDE = 'global';

@Component({
  selector: 'app-challenges',
  imports: [TranslocoDirective, CategoryLabelPipe, Header, Footer, ChallengeItem, RouterLink, MatToolbarModule, MatFormFieldModule, MatInputModule, MatIconModule, MatDatepickerModule, MatNativeDateModule, MatChipsModule, MatAutocompleteModule, MatButtonModule, MatSelectModule, MatPaginatorModule, MatProgressBarModule, MatProgressSpinnerModule],
  templateUrl: './challenges.html',
  styleUrl: './challenges.css'
})
export class Challenges implements OnInit {
  private readonly transloco = inject(TranslocoService);
  private readonly uiLanguage = inject(UiLanguageService);
  private readonly dateAdapter = inject(DateAdapter);
  // The date-range picker follows the interface language
  private readonly dateLocale = effect(() => this.dateAdapter.setLocale(this.uiLanguage.current()));
  private apiService = inject(ApiService);
  private authGuard = inject(AuthGuardService);
  private authService = inject(AuthService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);
  private injector = inject(Injector);
  
  // State management with signals
  challengesData = signal<FeaturedChallenge[]>([]);
  isLoading = signal(false);
  loadError = signal<string | null>(null);
  total = signal(0);
  searchTerm = signal('');
  fromDate = signal<Date | null>(null);
  toDate = signal<Date | null>(null);
  // '' means "All types"; mat-select doesn't display an option whose value is null
  typeFilter = signal<ChallengeType | ''>('');
  // '' means "All topics"
  categoryFilter = signal('');
  readonly categories = CHALLENGE_CATEGORIES;
  // '' means "All civic domains"
  domainFilter = signal('');
  readonly domains = toSignal(
    this.apiService.getDomains().pipe(map(r => r.domains), catchError(() => of([]))),
    { initialValue: [] as CivicDomain[] }
  );
  // '' means "All countries", 'global' means challenges without a country
  countryFilter = signal('');
  countrySearch = signal('');
  readonly countryOptions = computed<CountryOption[]>(() => {
    const term = this.countrySearch().trim().toLowerCase();
    const lang = this.uiLanguage.current();
    const worldwideLabel = this.transloco.translate('challenges.worldwideOnly', {}, lang);
    const worldwide = !term || worldwideLabel.toLowerCase().includes(term) ? [{ code: WORLDWIDE, name: worldwideLabel }] : [];
    return [...worldwide, ...filterCountries(term, countryOptions(lang))];
  });
  readonly countryLabel = (code: string | null): string => !code ? '' : code === WORLDWIDE
    ? this.transloco.translate('challenges.worldwideOnly')
    : countryName(code, this.uiLanguage.current());
  // '' means "All languages"
  languageFilter = signal('');
  languageSearch = signal('');
  readonly languageOptions = computed(() => {
    const term = this.languageSearch().trim().toLowerCase();
    return term
      ? LANGUAGES.filter(l => l.name.toLowerCase().includes(term) || l.code === term)
      : LANGUAGES;
  });
  readonly languageLabel = (code: string | null): string => (code && LANGUAGES.find(l => l.code === code)?.name) || '';
  readonly languages = LANGUAGES;
  sortOrder = signal<ChallengeSort>('top');
  selectedTags = toSignal(
    this.route.queryParamMap.pipe(
      map(params => params.getAll('tag')),
      distinctUntilChanged((a, b) => a.join('\u0000') === b.join('\u0000'))
    ),
    { initialValue: [] as string[] }
  );
  tagSearch = signal('');
  allTags = signal<string[]>([]);

  tagOptions = computed(() => {
    const term = this.tagSearch().trim().toLowerCase();
    const selected = this.selectedTags();
    return this.allTags().filter(tag => !selected.includes(tag) && tag.toLowerCase().includes(term));
  });

  readonly pageSizeOptions = [10, 20, 50, 100];
  pageSize = signal(20);

  private debouncedSearch = toSignal(
    toObservable(this.searchTerm).pipe(debounceTime(300), map(s => s.trim()), distinctUntilChanged()),
    { initialValue: '' }
  );

  private filters = computed(() => {
    const to = this.toDate();
    return {
      q: this.debouncedSearch(),
      from: this.fromDate(),
      // Server treats `to` as exclusive, so send the start of the next day
      to: to ? new Date(to.getFullYear(), to.getMonth(), to.getDate() + 1) : null,
      tags: this.selectedTags(),
      type: this.typeFilter() || null,
      category: this.categoryFilter() || null,
      domain: this.domainFilter() || null,
      country: this.countryFilter() || null,
      language: this.languageFilter() || null,
      sort: this.sortOrder()
    };
  });

  // One removable chip per active filter (tags have their own chips)
  readonly activeFilterChips = computed(() => {
    const chips: { key: string; label: string; remove: () => void }[] = [];
    const lang = this.uiLanguage.current();
    const tr = (key: string, params: Record<string, unknown> = {}) => this.transloco.translate(key, params, lang);
    const search = this.searchTerm().trim();
    if (search) chips.push({ key: 'q', label: tr('challenges.chipSearch', { value: search }), remove: () => this.searchTerm.set('') });
    const from = this.fromDate();
    const to = this.toDate();
    if (from || to) {
      const fmt = (d: Date) => d.toLocaleDateString(lang);
      chips.push({
        key: 'dates',
        label: from && to ? `${fmt(from)} – ${fmt(to)}` : from ? tr('challenges.chipFrom', { date: fmt(from) }) : tr('challenges.chipUntil', { date: fmt(to!) }),
        remove: () => { this.fromDate.set(null); this.toDate.set(null); }
      });
    }
    const type = this.typeFilter();
    if (type) chips.push({ key: 'type', label: tr(type === 'proposal' ? 'challenges.typeProposals' : 'challenges.typeChallenges'), remove: () => this.typeFilter.set('') });
    const category = this.categoryFilter();
    if (category) chips.push({ key: 'category', label: tr('challenges.chipTopic', { value: translateCategory(this.transloco, category, lang) }), remove: () => this.removeUrlFilter('category', () => this.categoryFilter.set('')) });
    const domain = this.domainFilter();
    if (domain) {
      const name = this.domains().find(d => d.slug === domain)?.name ?? domain;
      chips.push({ key: 'domain', label: tr('challenges.chipDomain', { value: name }), remove: () => this.removeUrlFilter('domain', () => this.domainFilter.set('')) });
    }
    const country = this.countryFilter();
    if (country) chips.push({ key: 'country', label: tr('challenges.chipCountry', { value: this.countryLabel(country) }), remove: () => this.removeUrlFilter('country', () => this.clearCountryFilter()) });
    const language = this.languageFilter();
    if (language) chips.push({ key: 'language', label: tr('challenges.chipLanguage', { value: this.languageLabel(language) }), remove: () => this.removeUrlFilter('language', () => this.clearLanguageFilter()) });
    return chips;
  });

  // Also drops the URL param, so picking the same value again later still registers as a change
  private removeUrlFilter(key: string, clear: () => void) {
    clear();
    if (this.route.snapshot.queryParamMap.has(key)) {
      this.router.navigate([], { relativeTo: this.route, queryParams: { [key]: null }, queryParamsHandling: 'merge' });
    }
  }

  hasActiveFilters = computed(() => {
    const { q, from, to, tags, type, category, domain, country, language } = this.filters();
    return !!(q || from || to || tags.length || type || category || domain || country || language);
  });

  // Resets to the first page whenever filters or page size change
  pageIndex = linkedSignal({
    source: () => [this.filters(), this.pageSize()],
    computation: () => 0
  });

  private reloadTick = signal(0);

  private request = computed(() => {
    this.reloadTick();
    return { ...this.filters(), page: this.pageIndex() + 1, limit: this.pageSize() };
  });

  // Transform API data to match component expectations
  challenges = computed(() => {
    return this.challengesData()
      .map(item => ({
      challenge: item.challenge,
      ideas: item.topIdea ? [this.apiIdeaToIdea(item.topIdea)] : [],
      ideaCount: item.ideaCount,
      comments: item.comments.map(c => this.apiCommentToBaseComment(c, item.challenge.id))
    }));
  });

  addTag(tag: string, input: HTMLInputElement) {
    this.setTags([...this.selectedTags(), tag]);
    input.value = '';
    this.tagSearch.set('');
  }

  removeTag(tag: string) {
    this.setTags(this.selectedTags().filter(t => t !== tag));
  }

  private setTags(tags: string[]) {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { tag: tags.length ? tags : null },
      queryParamsHandling: 'merge'
    });
  }

  // Free text never becomes a filter: only a picked entry does, and editing the text drops it
  onCountrySearch(text: string) {
    this.countrySearch.set(text);
    if (text !== this.countryLabel(this.countryFilter())) {
      this.countryFilter.set('');
    }
  }

  selectCountryFilter(code: string) {
    this.countryFilter.set(code);
    this.countrySearch.set(this.countryLabel(code));
  }

  clearCountryFilter() {
    this.countryFilter.set('');
    this.countrySearch.set('');
  }

  // Like the country filter: only a picked entry becomes a filter, and editing the text drops it
  onLanguageSearch(text: string) {
    this.languageSearch.set(text);
    if (text !== this.languageLabel(this.languageFilter())) {
      this.languageFilter.set('');
    }
  }

  selectLanguageFilter(code: string) {
    this.languageFilter.set(code);
    this.languageSearch.set(this.languageLabel(code));
  }

  clearLanguageFilter() {
    this.languageFilter.set('');
    this.languageSearch.set('');
  }

  clearFilters() {
    this.searchTerm.set('');
    this.fromDate.set(null);
    this.toDate.set(null);
    this.typeFilter.set('');
    this.categoryFilter.set('');
    this.domainFilter.set('');
    this.clearCountryFilter();
    this.clearLanguageFilter();
    // Also drop filters carried in the URL (e.g. from the clickable chips on a challenge page)
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { tag: null, category: null, domain: null, country: null, language: null },
      queryParamsHandling: 'merge'
    });
  }

  private apiIdeaToIdea(idea: any): Idea {
    return {
      id: idea.id.toString(),
      title: idea.title,
      description: idea.content,
      author: idea.authorDisplayName || idea.authorUsername || this.transloco.translate('common.unknown'),
      authorId: idea.authorId,
      authorUsername: idea.authorUsername,
      votes: idea.score,
      voted: idea.voted,
      category: '', // Not available in Idea
      status: 'New', // Default status
      createdAt: new Date(idea.createdAt),
      challengeId: idea.challengeId?.toString()
    };
  }

  private apiCommentToBaseComment(comment: any, challengeId: number): BaseComment {
    return {
      id: comment.id.toString(),
      author: comment.authorDisplayName || comment.authorUsername || this.transloco.translate('common.unknown'),
      authorId: comment.authorId,
      authorUsername: comment.authorUsername,
      authorRole: undefined, // Not available
      content: comment.content,
      createdAt: new Date(comment.createdAt),
      votes: comment.score,
      voted: comment.voted,
      parentId: comment.parentId?.toString(),
      replies: [],
      ideaId: comment.ideaId?.toString(),
      challengeId: comment.challengeId?.toString()
    };
  }

  ngOnInit() {
    // Filters can arrive in the URL (?category=, ?domain=, ?country=, ?language=). Each is applied only when
    // its own value changes, so a stale URL value never overrides what was picked in the toolbar since.
    const fromUrl = (key: string, apply: (value: string) => void) =>
      this.route.queryParamMap.pipe(
        map(params => params.get(key) ?? ''),
        distinctUntilChanged(),
        takeUntilDestroyed(this.destroyRef)
      ).subscribe(apply);
    fromUrl('category', value => this.categoryFilter.set(value));
    fromUrl('domain', value => this.domainFilter.set(value));
    fromUrl('language', value => value ? this.selectLanguageFilter(value) : this.clearLanguageFilter());
    fromUrl('country', value => value ? this.selectCountryFilter(value) : this.clearCountryFilter());

    toObservable(this.request, { injector: this.injector }).pipe(
      tap(() => {
        this.isLoading.set(true);
        this.loadError.set(null);
      }),
      switchMap(req => this.apiService.searchChallenges(req).pipe(
        catchError(error => {
          console.error('Error loading challenges:', error);
          this.loadError.set(this.transloco.translate('challenges.loadFailed'));
          return of(null);
        })
      )),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(result => {
      if (result) {
        this.challengesData.set(result.items);
        this.total.set(result.total);
      }
      this.isLoading.set(false);
    });

    this.apiService.getChallengeTags().subscribe({
      next: tags => this.allTags.set(tags),
      error: error => console.error('Error loading tags:', error)
    });

    // Refetch current page so voted state reflects the logged-in user
    this.authService.loginSuccess$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.retry());
  }

  retry() {
    this.reloadTick.update(n => n + 1);
  }

  onPage(event: PageEvent) {
    this.pageSize.set(event.pageSize);
    this.pageIndex.set(event.pageIndex);
  }

  onVoteChallenge(challengeId: number) {
    if (!this.authGuard.requireAuth('authRequired.voteOnThisChallenge')) {
      return;
    }
    // Optimistically update UI
    const currentChallenges = this.challengesData();
    const challengeIndex = currentChallenges.findIndex(c => c.challenge.id === challengeId);
    
    if (challengeIndex === -1) return;
    
    const challengeData = currentChallenges[challengeIndex];
    const challenge = challengeData.challenge;
    const wasVoted = challenge.voted || false;
    
    // Update local state optimistically
    const updatedChallenges = [...currentChallenges];
    updatedChallenges[challengeIndex] = {
      ...challengeData,
      challenge: {
        ...challenge,
        voted: !wasVoted,
        votes: wasVoted ? challenge.votes - 1 : challenge.votes + 1
      }
    };
    this.challengesData.set(updatedChallenges);

    // Call API
    this.apiService.voteChallenge(challengeId).subscribe({
      next: (response) => {
        // API confirmed, sync with response if needed
        const challenges = this.challengesData();
        const idx = challenges.findIndex(c => c.challenge.id === challengeId);
        if (idx !== -1) {
          const updated = [...challenges];
          updated[idx] = {
            ...updated[idx],
            challenge: { ...updated[idx].challenge, voted: response.voted }
          };
          this.challengesData.set(updated);
        }
      },
      error: (error) => {
        console.error('Error voting on challenge:', error);
        // Revert optimistic update on error
        const challenges = this.challengesData();
        const idx = challenges.findIndex(c => c.challenge.id === challengeId);
        if (idx !== -1) {
          const reverted = [...challenges];
          reverted[idx] = {
            ...reverted[idx],
            challenge: {
              ...reverted[idx].challenge,
              voted: wasVoted,
              votes: wasVoted ? reverted[idx].challenge.votes + 1 : reverted[idx].challenge.votes - 1
            }
          };
          this.challengesData.set(reverted);
        }
      }
    });
  }

  onVoteIdea(ideaId: string) {
    if (!this.authGuard.requireAuth('authRequired.voteOnThisIdea')) {
      return;
    }
    const postId = parseInt(ideaId);
    // Find and update the idea optimistically
    const currentChallenges = this.challengesData();
    const challengeIndex = currentChallenges.findIndex(c => c.topIdea?.id === postId);
    
    if (challengeIndex === -1 || !currentChallenges[challengeIndex].topIdea) return;
    
    const challengeData = currentChallenges[challengeIndex];
    const idea = challengeData.topIdea!;
    const wasVoted = idea.voted || false;
    
    // Update local state optimistically
    const updatedChallenges = [...currentChallenges];
    updatedChallenges[challengeIndex] = {
      ...challengeData,
      topIdea: {
        ...idea,
        voted: !wasVoted,
        score: wasVoted ? idea.score - 1 : idea.score + 1
      }
    };
    this.challengesData.set(updatedChallenges);

    // Call API
    this.apiService.voteIdea(postId).subscribe({
      next: (response: { message: string; score: number; voted: boolean }) => {
        const challenges = this.challengesData();
        const idx = challenges.findIndex(c => c.topIdea?.id === postId);
        if (idx !== -1 && challenges[idx].topIdea) {
          const updated = [...challenges];
          updated[idx] = {
            ...updated[idx],
            topIdea: {
              ...updated[idx].topIdea!,
              voted: response.voted,
              score: response.score
            }
          };
          this.challengesData.set(updated);
        }
      },
      error: (error: any) => {
        console.error('Error voting on idea:', error);
        // Revert on error
        const challenges = this.challengesData();
        const idx = challenges.findIndex(c => c.topIdea?.id === postId);
        if (idx !== -1 && challenges[idx].topIdea) {
          const reverted = [...challenges];
          reverted[idx] = {
            ...reverted[idx],
            topIdea: {
              ...reverted[idx].topIdea!,
              voted: wasVoted,
              score: wasVoted ? reverted[idx].topIdea!.score + 1 : reverted[idx].topIdea!.score - 1
            }
          };
          this.challengesData.set(reverted);
        }
      }
    });
  }

  onVoteComment(commentIdStr: string) {
    if (!this.authGuard.requireAuth('authRequired.voteOnThisComment')) {
      return;
    }
    const commentId = parseInt(commentIdStr);
    // Find and update the comment optimistically
    const currentChallenges = this.challengesData();
    let challengeIndex = -1;
    let commentIndex = -1;
    
    for (let i = 0; i < currentChallenges.length; i++) {
      const idx = currentChallenges[i].comments.findIndex(c => c.id === commentId);
      if (idx !== -1) {
        challengeIndex = i;
        commentIndex = idx;
        break;
      }
    }
    
    if (challengeIndex === -1 || commentIndex === -1) return;
    
    const challengeData = currentChallenges[challengeIndex];
    const comment = challengeData.comments[commentIndex];
    const wasVoted = comment.voted || false;
    
    // Update local state optimistically
    const updatedChallenges = [...currentChallenges];
    const updatedComments = [...challengeData.comments];
    updatedComments[commentIndex] = {
      ...comment,
      voted: !wasVoted,
      score: wasVoted ? comment.score - 1 : comment.score + 1
    };
    updatedChallenges[challengeIndex] = {
      ...challengeData,
      comments: updatedComments
    };
    this.challengesData.set(updatedChallenges);

    // Call API
    this.apiService.voteComment(commentId).subscribe({
      next: (response) => {
        const challenges = this.challengesData();
        let chIdx = -1;
        let cmIdx = -1;
        
        for (let i = 0; i < challenges.length; i++) {
          const idx = challenges[i].comments.findIndex(c => c.id === commentId);
          if (idx !== -1) {
            chIdx = i;
            cmIdx = idx;
            break;
          }
        }
        
        if (chIdx !== -1 && cmIdx !== -1) {
          const updated = [...challenges];
          const updatedComments = [...updated[chIdx].comments];
          updatedComments[cmIdx] = {
            ...updatedComments[cmIdx],
            voted: response.voted,
            score: response.score
          };
          updated[chIdx] = {
            ...updated[chIdx],
            comments: updatedComments
          };
          this.challengesData.set(updated);
        }
      },
      error: (error) => {
        console.error('Error voting on comment:', error);
        // Revert on error
        const challenges = this.challengesData();
        let chIdx = -1;
        let cmIdx = -1;
        
        for (let i = 0; i < challenges.length; i++) {
          const idx = challenges[i].comments.findIndex(c => c.id === commentId);
          if (idx !== -1) {
            chIdx = i;
            cmIdx = idx;
            break;
          }
        }
        
        if (chIdx !== -1 && cmIdx !== -1) {
          const reverted = [...challenges];
          const revertedComments = [...reverted[chIdx].comments];
          revertedComments[cmIdx] = {
            ...revertedComments[cmIdx],
            voted: wasVoted,
            score: wasVoted ? revertedComments[cmIdx].score + 1 : revertedComments[cmIdx].score - 1
          };
          reverted[chIdx] = {
            ...reverted[chIdx],
            comments: revertedComments
          };
          this.challengesData.set(reverted);
        }
      }
    });
  }
}
