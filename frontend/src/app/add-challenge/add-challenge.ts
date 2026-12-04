import { Component, computed, effect, inject, OnInit, signal } from '@angular/core';
import { Router } from '@angular/router';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Header, RichTextEditor } from '../shared/components';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { DateAdapter, MatNativeDateModule } from '@angular/material/core';
import { MatChipsModule } from '@angular/material/chips';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { SigninModalComponent } from '../shared/components/signin-modal/signin-modal';
import { AuthService } from '../shared/services/auth.service';
import { ApiService, ChallengeType } from '../shared/services/api.service';
import { AuthGuardService } from '../shared/services/auth-guard.service';
import { CivicDomain } from '../shared/models/civic-profile';
import { CHALLENGE_CATEGORIES, GENERAL_CIVIC_DOMAIN_SLUG, categoryToDomainSlug } from '../shared/constants/challenge-categories';
import { countryOptions, filterCountries, findCountry } from '../shared/constants/countries';
import { CategoryLabelPipe } from '../shared/i18n/display-pipes';
import { UiLanguageService } from '../shared/i18n/ui-language.service';

import { LANGUAGES, preferredLanguage } from '../shared/constants/languages';

import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
function browserLanguages(): readonly string[] {
  if (typeof navigator === 'undefined') return [];
  return navigator.languages?.length ? navigator.languages : [navigator.language].filter(Boolean);
}

@Component({
  selector: 'app-add-challenge',
  imports: [TranslocoDirective, CategoryLabelPipe, 
    CommonModule,
    FormsModule,
    Header,
    RichTextEditor,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatDatepickerModule,
    MatNativeDateModule,
    MatChipsModule,
    MatAutocompleteModule
  ],
  templateUrl: './add-challenge.html',
  styleUrl: './add-challenge.css'
})
export class AddChallenge implements OnInit {
  private readonly transloco = inject(TranslocoService);
  private readonly uiLanguage = inject(UiLanguageService);
  private readonly dateAdapter = inject(DateAdapter);
  // The deadline picker follows the interface language
  private readonly dateLocale = effect(() => this.dateAdapter.setLocale(this.uiLanguage.current()));
  private readonly earthLabel = computed(() => this.transloco.translate('addChallenge.earth', {}, this.uiLanguage.current()));
  private readonly localCountries = computed(() => countryOptions(this.uiLanguage.current()));
  dialog = inject(MatDialog);
  authService = inject(AuthService);
  apiService = inject(ApiService);
  authGuard = inject(AuthGuardService);
  router = inject(Router);

  readonly isAuthenticated = signal(false);
  isLoading = false;

  // Urgency and reward pool are hidden in the form for now,
  // but the backend still requires urgency, so a sensible default is submitted.
  challenge = {
    type: 'challenge' as ChallengeType,
    category: '',
    domainSlug: '',
    title: '',
    description: '',
    urgency: 'Medium',
    rewardPool: '',
    deadline: null as Date | null,
    tags: [] as string[],
    countryCode: null as string | null,
    place: '',
    language: preferredLanguage(browserLanguages())
  };

  readonly typeOptions: { value: ChallengeType; label: string; icon: string; description: string }[] = [
    { value: 'challenge', label: 'challengeCard.challenge', icon: '🎯', description: 'addChallenge.typeChallengeDesc' },
    { value: 'proposal', label: 'challengeCard.proposal', icon: '💡', description: 'addChallenge.typeProposalDesc' }
  ];

  readonly categories = CHALLENGE_CATEGORIES;
  readonly languages = LANGUAGES;

  // Text typed into the country field; only a picked list entry sets challenge.countryCode
  readonly countryQuery = signal('');
  // "Earth" (first in the list) means worldwide: it is stored as no country
  readonly countryOptions = computed(() => {
    const term = this.countryQuery().trim().toLowerCase();
    const earthLabel = this.earthLabel();
    const earth = !term || earthLabel.toLowerCase().includes(term) ? [{ code: '', name: earthLabel }] : [];
    return [...earth, ...filterCountries(this.countryQuery(), this.localCountries())];
  });
  readonly isEarthSelected = computed(() => this.countryQuery().trim().toLowerCase() === this.earthLabel().toLowerCase());

  urgencyLevels = ['Low', 'Medium', 'High', 'Critical'];
  readonly domains = signal<CivicDomain[]>([]);
  readonly domainsLoading = signal(true);
  // Once the author picks a domain themselves, topic changes no longer overwrite it
  private domainChosenManually = false;

  readonly minDeadline = (() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return today;
  })();

  tagInput = '';
  readonly isSubmitting = signal(false);
  readonly errorMessage = signal('');

  ngOnInit() {
    this.checkAuthentication();
    this.loadDomains();
  }

  private loadDomains() {
    this.apiService.getDomains().subscribe({
      next: ({ domains }) => {
        this.domains.set(domains);
        this.domainsLoading.set(false);
      },
      error: () => {
        this.domains.set([{ id: 0, slug: GENERAL_CIVIC_DOMAIN_SLUG, name: 'General Civic', description: null }]);
        this.challenge.domainSlug = GENERAL_CIVIC_DOMAIN_SLUG;
        this.domainChosenManually = true;
        this.domainsLoading.set(false);
      }
    });
  }

  onCategoryChange(category: string) {
    this.challenge.category = category;
    if (!this.domainChosenManually) {
      this.challenge.domainSlug = category ? categoryToDomainSlug(category) : '';
    }
  }

  onDomainSelected() {
    this.domainChosenManually = true;
  }

  // Typing selects a country only on an exact name match; clearing the field also clears the place
  onCountryInput(text: string) {
    this.countryQuery.set(text);
    this.challenge.countryCode = findCountry(text, this.localCountries())?.code ?? null;
    if (!text.trim()) {
      this.challenge.place = '';
    }
  }

  onCountryBlur() {
    if (this.isEarthSelected()) {
      this.countryQuery.set(this.earthLabel());
      return;
    }
    const match = findCountry(this.countryQuery(), this.localCountries());
    if (match) {
      this.countryQuery.set(match.name);
    }
  }

  checkAuthentication() {
    const user = this.authService.currentUser();
    
    if (!user) {
      this.openSignInModal();
    } else {
      this.isAuthenticated.set(true);
    }
  }

  openSignInModal() {
    const dialogRef = this.dialog.open(SigninModalComponent, {
      width: '400px',
      maxWidth: '90vw',
      disableClose: true
    });

    dialogRef.afterClosed().subscribe(result => {
      if (result && result.success) {
        this.isAuthenticated.set(true);
      } else {
        this.router.navigate(['/challenges']);
      }
    });
  }

  addTag() {
    const tag = this.tagInput.trim();
    if (tag && !this.challenge.tags.includes(tag)) {
      if (this.challenge.tags.length >= 10) {
        this.errorMessage.set(this.transloco.translate('addChallenge.tagLimit', { max: 10 }));
        return;
      }
      this.challenge.tags.push(tag);
      this.tagInput = '';
    }
  }

  removeTag(tag: string) {
    this.challenge.tags = this.challenge.tags.filter(t => t !== tag);
  }

  onSubmit() {
    if (!this.authGuard.requireAuth('authRequired.submitAChallenge')) {
      return;
    }
    if (!this.challenge.title || !this.challenge.description) {
      this.errorMessage.set(this.transloco.translate('addChallenge.requiredFields'));
      return;
    }
    if (this.challenge.deadline && this.challenge.deadline < this.minDeadline) {
      this.errorMessage.set(this.transloco.translate('addChallenge.deadlinePast'));
      return;
    }
    // The description is stored as HTML, so the limit includes formatting markup.
    if (this.challenge.description.length > 5000) {
      this.errorMessage.set(this.transloco.translate('addChallenge.descriptionTooLong'));
      return;
    }
    if (this.countryQuery().trim() && !this.challenge.countryCode && !this.isEarthSelected()) {
      this.errorMessage.set(this.transloco.translate('addChallenge.chooseCountry'));
      return;
    }

    this.isSubmitting.set(true);
    this.errorMessage.set('');

    const challengeData = {
      type: this.challenge.type,
      category: this.challenge.category,
      domainSlug: this.challenge.domainSlug,
      title: this.challenge.title,
      description: this.challenge.description,
      urgency: this.challenge.urgency,
      rewardPool: this.challenge.rewardPool || undefined,
      deadline: this.challenge.deadline?.toISOString(),
      tags: this.challenge.tags,
      countryCode: this.challenge.countryCode,
      place: this.challenge.countryCode ? this.challenge.place.trim() || null : null,
      language: this.challenge.language
    };

    this.apiService.createChallenge(challengeData).subscribe({
      next: (response) => {
        this.router.navigate(['/challenges']);
      },
      error: (error) => {
        this.isSubmitting.set(false);
        this.errorMessage.set(error.error?.error || error.error?.message || this.transloco.translate('addChallenge.createFailed'));
      }
    });
  }

  onCancel() {
    this.router.navigate(['/challenges']);
  }
}
