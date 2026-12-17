import { Component, Input, Output, EventEmitter, OnInit, PLATFORM_ID, inject, signal } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Idea } from '../../models/baseModels';
import { MatIconModule } from "@angular/material/icon";
import { ContentActionsMenu } from '../content-actions-menu/content-actions-menu';
import { Comments } from '../comments/comments';
import { ShareButton } from '../share-button/share-button';
import { challengePath } from '../../utils/challenge-url';
import { ApiService } from '../../services/api.service';
import { AuthService } from '../../services/auth.service';

import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { LocalDatePipe } from '../../i18n/display-pipes';
@Component({
  selector: 'app-challenge-ideas',
  standalone: true,
  imports: [TranslocoDirective, LocalDatePipe, CommonModule, FormsModule, RouterLink, MatIconModule, ContentActionsMenu, Comments, ShareButton],
  templateUrl: './challenge-ideas.html',
  styleUrl: './challenge-ideas.css'
})
export class ChallengeIdeas implements OnInit {
  private readonly transloco = inject(TranslocoService);
  @Input() challengeId!: string | number;
  // Gives links to the challenge page their readable slug
  @Input() challengeTitle?: string | null;
  @Input() allIdeas: Idea[] = [];
  @Input() compact: boolean = true;
  @Input() totalCount?: number;
  @Input() showStepBadge: boolean = true;
  @Output() voteIdea = new EventEmitter<string>();
  @Output() ideaUpdated = new EventEmitter<{ id: string; title: string; description: string }>();

  private readonly apiService = inject(ApiService);
  private readonly authService = inject(AuthService);
  readonly editingId = signal<string | null>(null);
  readonly editTitle = signal('');
  readonly editDescription = signal('');
  readonly editSaving = signal(false);
  readonly editError = signal<string | null>(null);

  isExpanded = false;
  filteredIdeas: Idea[] = [];
  displayedIdeas: Idea[] = [];
  sortBy: 'votes' | 'recent' | 'oldest' | 'title' = 'votes';
  filterStatus: string = 'all';
  currentPage = 1;
  readonly pageSize = 10;
  readonly openComments = new Set<string>();
  readonly highlightedId = signal<string | null>(null);

  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  // A string keeps the routerLink binding stable between change detection runs
  get challengePath(): string {
    return challengePath(this.challengeId, this.challengeTitle);
  }
  // A shared link like #idea-12 to bring into view once the ideas have loaded
  private pendingFragment: string | null = (() => {
    const fragment = inject(ActivatedRoute).snapshot.fragment;
    return fragment?.startsWith('idea-') ? fragment : null;
  })();

  toggleComments(ideaId: string): void {
    if (!this.openComments.delete(ideaId)) {
      this.openComments.add(ideaId);
    }
  }

  get totalPages(): number {
    return Math.max(1, Math.ceil(this.filteredIdeas.length / this.pageSize));
  }

  get visiblePageNumbers(): number[] {
    const total = this.totalPages;
    if (total <= 7) {
      return Array.from({ length: total }, (_, i) => i + 1);
    }
    const pages: number[] = [1];
    const start = Math.max(2, this.currentPage - 2);
    const end = Math.min(total - 1, this.currentPage + 2);
    if (start > 2) pages.push(-1); // ellipsis
    for (let i = start; i <= end; i++) pages.push(i);
    if (end < total - 1) pages.push(-2); // ellipsis
    pages.push(total);
    return pages;
  }

  ngOnInit() {
    this.filterAndSortIdeas();
  }

  ngOnChanges() {
    this.filterAndSortIdeas();
  }

  toggleExpand() {
    this.isExpanded = !this.isExpanded;
    this.updateDisplayedIdeas();
  }

  filterAndSortIdeas() {
    // Filter ideas by challengeId
    this.filteredIdeas = this.allIdeas.filter(idea => idea.challengeId === this.challengeId?.toString());

    // Apply status filter
    if (this.filterStatus !== 'all') {
      this.filteredIdeas = this.filteredIdeas.filter(idea => idea.status === this.filterStatus);
    }

    // Sort ideas
    this.sortIdeas();
    // Reset to first page when filter/sort changes
    this.currentPage = 1;
    this.updateDisplayedIdeas();
    this.revealPendingFragment();
  }

  private revealPendingFragment(): void {
    const target = this.pendingFragment;
    if (!target || !this.isBrowser || this.compact) {
      return;
    }
    const index = this.filteredIdeas.findIndex(idea => `idea-${idea.id}` === target);
    if (index < 0) {
      return;
    }
    this.pendingFragment = null;
    this.currentPage = Math.floor(index / this.pageSize) + 1;
    this.updateDisplayedIdeas();
    // Wait for the card to render before scrolling to it
    setTimeout(() => {
      document.getElementById(target)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      this.highlightedId.set(target);
      setTimeout(() => this.highlightedId.set(null), 3000);
    }, 100);
  }

  sortIdeas() {
    switch (this.sortBy) {
      case 'votes':
        this.filteredIdeas.sort((a, b) => b.votes - a.votes);
        break;
      case 'recent':
        this.filteredIdeas.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        break;
      case 'oldest':
        this.filteredIdeas.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
        break;
      case 'title':
        this.filteredIdeas.sort((a, b) => a.title.localeCompare(b.title, this.transloco.getActiveLang()));
        break;
    }
  }

  updateDisplayedIdeas() {
    if (this.compact && !this.isExpanded) {
      this.displayedIdeas = this.filteredIdeas.slice(0, 3);
    } else {
      const start = (this.currentPage - 1) * this.pageSize;
      this.displayedIdeas = this.filteredIdeas.slice(start, start + this.pageSize);
    }
  }

  goToPage(page: number): void {
    if (page >= 1 && page <= this.totalPages) {
      this.currentPage = page;
      this.updateDisplayedIdeas();
    }
  }

  nextPage(): void { this.goToPage(this.currentPage + 1); }
  prevPage(): void { this.goToPage(this.currentPage - 1); }

  onSortChange(event: Event) {
    const select = event.target as HTMLSelectElement;
    this.sortBy = select.value as 'votes' | 'recent' | 'oldest' | 'title';
    this.filterAndSortIdeas();
  }

  onFilterChange(event: Event) {
    const select = event.target as HTMLSelectElement;
    this.filterStatus = select.value;
    this.filterAndSortIdeas();
  }

  onVoteIdea(ideaId: string) {
    this.voteIdea.emit(ideaId);
  }

  canEdit(idea: Idea): boolean {
    const user = this.authService.currentUser();
    return !!user && idea.authorId != null && idea.authorId === user.id && !idea.isMarked;
  }

  startEdit(idea: Idea) {
    this.editingId.set(idea.id);
    this.editTitle.set(idea.title);
    this.editDescription.set(idea.description);
    this.editError.set(null);
  }

  cancelEdit() {
    this.editingId.set(null);
    this.editError.set(null);
  }

  saveEdit(idea: Idea) {
    const title = this.editTitle().trim();
    const description = this.editDescription().trim();
    if (!title || !description || this.editSaving()) {
      return;
    }
    this.editSaving.set(true);
    this.editError.set(null);
    this.apiService.updateIdea(Number(idea.id), { title, content: description }).subscribe({
      next: () => {
        // Shown right away; the parent can also refresh its own copy via ideaUpdated
        idea.title = title;
        idea.description = description;
        this.editSaving.set(false);
        this.editingId.set(null);
        this.ideaUpdated.emit({ id: idea.id, title, description });
      },
      error: () => {
        this.editSaving.set(false);
        this.editError.set(this.transloco.translate('common.saveFailed'));
      }
    });
  }

  getStatusClass(status: string): string {
    switch (status) {
      case 'Implemented': return 'status-implemented';
      case 'In Development': return 'status-development';
      case 'Under Review': return 'status-review';
      default: return 'status-new';
    }
  }

  getStatusIcon(status: string): string {
    switch (status) {
      case 'Implemented': return '✓';
      case 'In Development': return '⚙';
      case 'Under Review': return '👁';
      default: return '✦';
    }
  }
}
