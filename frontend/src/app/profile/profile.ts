import { DatePipe } from '@angular/common';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { of, switchMap, tap } from 'rxjs';
import { Header, ShareButton } from '../shared/components';
import {
  CivicActivity,
  CivicProfile,
  FollowedChallenge,
  FollowingUpdate,
  ReputationEntry,
  UpdateCivicProfile
} from '../shared/models/civic-profile';
import { ApiService } from '../shared/services/api.service';
import { AuthService } from '../shared/services/auth.service';
import { challengePath } from '../shared/utils/challenge-url';

import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
type ProfileTab = 'activity' | 'contributions' | 'reputation' | 'following';
const PROFILE_TABS: ProfileTab[] = ['activity', 'contributions', 'reputation', 'following']; // CHANGE: valid :tab URL values

@Component({
  selector: 'app-profile',
  imports: [TranslocoDirective, DatePipe, FormsModule, Header, RouterLink, ShareButton],
  templateUrl: './profile.html',
  styleUrl: './profile.css'
})
export class Profile {
  private readonly transloco = inject(TranslocoService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router); // CHANGE
  private readonly apiService = inject(ApiService);
  private readonly authService = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);

  readonly profile = signal<CivicProfile | null>(null);
  readonly requestedUsername = signal('');
  readonly loading = signal(true);
  readonly loadingMore = signal(false);
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);
  readonly notFound = signal(false);
  readonly activeTab = signal<ProfileTab>('activity');
  readonly activityItems = signal<CivicActivity[]>([]);
  readonly reputationEntries = signal<ReputationEntry[]>([]);
  readonly activityHasMore = signal(false);
  readonly reputationHasMore = signal(false);
  readonly editing = signal(false);
  readonly isLoggedIn = this.authService.isLoggedIn;
  readonly followerCount = signal(0);
  readonly followingCount = signal(0);
  readonly isFollowing = signal(false);
  readonly followBusy = signal(false);
  readonly followingUpdates = signal<FollowingUpdate[]>([]);
  readonly followedChallenges = signal<FollowedChallenge[]>([]); // CHANGE
  readonly followingUpdatesSince = signal<string | null>(null);
  readonly followingUpdatesLoaded = signal(false);

  editForm: UpdateCivicProfile = {
    displayName: null,
    bio: null,
    location: null,
    websiteUrl: null
  };
  editEmailNotifications = true;

  readonly initial = computed(() => {
    const identity = this.profile()?.identity;
    return (identity?.displayName || identity?.username || '?').charAt(0).toUpperCase();
  });

  readonly maxDomainMagnitude = computed(() => {
    const scores = this.profile()?.reputationBreakdown.map(domain => Math.abs(domain.score)) ?? [];
    return Math.max(1, ...scores);
  });

  constructor() {
    this.route.paramMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(params => {
        const username = params.get('username') || this.authService.currentUser()?.username;
        if (!username) {
          this.loading.set(false);
          this.error.set(this.transloco.translate('profile.signInToView'));
          return;
        }

        // CHANGE: the tab comes from the URL (/profile/:username/:tab)
        const tab = params.get('tab');
        this.activeTab.set(PROFILE_TABS.includes(tab as ProfileTab) ? (tab as ProfileTab) : 'activity');

        // Switching tabs only changes the URL; reload the profile just when the user changes
        if (username === this.requestedUsername()) return;
        this.requestedUsername.set(username);
        this.loadProfile();
      });
  }

  loadProfile(): void {
    const username = this.requestedUsername();
    if (!username) return;

    this.loading.set(true);
    this.error.set(null);
    this.notFound.set(false);

    this.apiService.getCivicProfile(username).subscribe({
      next: profile => {
        this.profile.set(profile);
        this.activityItems.set(profile.activity.items ?? []);
        this.reputationEntries.set(profile.reputationHistory.rows ?? []);
        this.activityHasMore.set(profile.activity.hasMore);
        this.reputationHasMore.set(profile.reputationHistory.hasMore);
        this.followerCount.set(profile.followerCount);
        this.followingCount.set(profile.followingCount);
        this.isFollowing.set(profile.isFollowing);
        this.followingUpdates.set([]);
        this.followingUpdatesLoaded.set(false);
        this.loading.set(false);
        if (profile.isOwner) {
          this.loadFollowingUpdates();
        }
      },
      error: response => {
        this.notFound.set(response.status === 404);
        this.error.set(this.transloco.translate(response.status === 404 ? 'profile.notExist' : 'profile.loadFailed'));
        this.loading.set(false);
      }
    });
  }

  // CHANGE: selecting a tab updates the URL, which in turn sets activeTab
  selectTab(tab: ProfileTab): void {
    const username = this.requestedUsername();
    if (!username) {
      this.activeTab.set(tab);
      return;
    }
    void this.router.navigate(tab === 'activity' ? ['/profile', username] : ['/profile', username, tab]);
  }

  loadFollowingUpdates(): void {
    this.apiService.getFollowingUpdates().subscribe({
      next: ({ since, items, challenges }) => {
        this.followingUpdates.set(items);
        this.followedChallenges.set(challenges ?? []); // CHANGE
        this.followingUpdatesSince.set(since);
        this.followingUpdatesLoaded.set(true);
      },
      error: () => {
        this.error.set(this.transloco.translate('profile.updatesFailed'));
        this.followingUpdatesLoaded.set(true);
      }
    });
  }

  toggleFollow(): void {
    const profile = this.profile();
    if (!profile || this.followBusy()) return;

    const username = profile.identity.username;
    const request = this.isFollowing() ? this.apiService.unfollowUser(username) : this.apiService.followUser(username);
    this.followBusy.set(true);
    this.error.set(null);
    request.subscribe({
      next: state => {
        this.isFollowing.set(state.isFollowing);
        this.followerCount.set(state.followerCount);
        this.followBusy.set(false);
      },
      error: response => {
        this.error.set(response.error?.error || this.transloco.translate('profile.followFailed'));
        this.followBusy.set(false);
      }
    });
  }

  domainBarWidth(score: number): number {
    return Math.max(score === 0 ? 0 : 8, Math.round(Math.abs(score) / this.maxDomainMagnitude() * 100));
  }

  activityLabel(kind: CivicActivity['kind']): string {
    return this.transloco.translate(`profile.activity.${kind}`);
  }

  // Only a challenge item carries the challenge's own title; the others link by id and the page adds the slug
  activityChallengePath(item: CivicActivity): string {
    return challengePath(item.challengeId ?? '', item.kind === 'challenge' ? item.title : null);
  }

  // CHANGE: link to a followed challenge
  followedChallengePath(challenge: FollowedChallenge): string {
    return challengePath(challenge.id, challenge.title);
  }

  reputationLabel(entry: ReputationEntry): string {
    const type = this.transloco.translate(`profile.contentType.${entry.contentType}`);
    return this.transloco.translate(entry.amount > 0 ? 'profile.supportReceived' : 'profile.voteAdjustment', { type, id: entry.contentId });
  }

  loadMoreActivity(): void {
    const profile = this.profile();
    if (!profile || this.loadingMore() || !this.activityHasMore()) return;

    this.loadingMore.set(true);
    this.apiService.getCivicActivity(profile.identity.username, 'all', 20, this.activityItems().length).subscribe({
      next: page => {
        this.activityItems.update(items => [...items, ...(page.items ?? [])]);
        this.activityHasMore.set(page.hasMore);
        this.loadingMore.set(false);
      },
      error: () => {
        this.error.set(this.transloco.translate('profile.moreActivityFailed'));
        this.loadingMore.set(false);
      }
    });
  }

  loadMoreReputation(): void {
    const profile = this.profile();
    if (!profile || this.loadingMore() || !this.reputationHasMore()) return;

    this.loadingMore.set(true);
    this.apiService.getReputationHistory(profile.identity.username, 20, this.reputationEntries().length).subscribe({
      next: page => {
        this.reputationEntries.update(entries => [...entries, ...(page.rows ?? [])]);
        this.reputationHasMore.set(page.hasMore);
        this.loadingMore.set(false);
      },
      error: () => {
        this.error.set(this.transloco.translate('profile.moreReputationFailed'));
        this.loadingMore.set(false);
      }
    });
  }

  startEditing(): void {
    const identity = this.profile()?.identity;
    if (!identity) return;

    this.editForm = {
      displayName: identity.displayName,
      bio: identity.bio,
      location: identity.location,
      websiteUrl: identity.websiteUrl
    };
    this.editEmailNotifications = identity.emailNotifications ?? true;
    this.editing.set(true);
  }

  cancelEditing(): void {
    this.editing.set(false);
  }

  saveProfile(): void {
    const profile = this.profile();
    if (!profile?.isOwner || this.saving()) return;

    const emailNotifications = this.editEmailNotifications;
    const notificationsChanged = profile.identity.emailNotifications !== undefined
      && emailNotifications !== profile.identity.emailNotifications;
    let failedStep = this.transloco.translate('profile.saveFailed');

    this.saving.set(true);
    this.error.set(null);
    this.apiService.updateCivicProfile(this.editForm).pipe(
      tap(({ user }) => this.profile.update(current => current ? {
        ...current,
        identity: { ...current.identity, ...user }
      } : current)),
      switchMap(() => {
        if (!notificationsChanged) return of(null);
        failedStep = this.transloco.translate('profile.notificationSaveFailed');
        return this.apiService.updateNotificationSettings(emailNotifications).pipe(
          tap(settings => this.profile.update(current => current ? {
            ...current,
            identity: { ...current.identity, emailNotifications: settings.emailNotifications }
          } : current))
        );
      })
    ).subscribe({
      next: () => {
        this.editing.set(false);
        this.saving.set(false);
      },
      error: response => {
        this.error.set(response.error?.error || failedStep);
        this.saving.set(false);
      }
    });
  }
}