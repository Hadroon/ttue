import { CommonModule, isPlatformBrowser } from '@angular/common';
import { AfterViewInit, Component, ElementRef, Inject, PLATFORM_ID, ViewChild, WritableSignal, signal, computed, effect, viewChild, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { MatTabsModule } from '@angular/material/tabs';
import { Header, Footer, AiAssist } from '../shared/components';
import { AiContextInput } from '../shared/utils/ai-context';
import { ApiService, Challenge, ChallengeDraft, ChallengeDraftRevision, ChallengeDraftProposal, ChallengeLink, DraftVoteSummary, Idea } from '../shared/services/api.service';
import { AuthService } from '../shared/services/auth.service';
import { AuthGuardService } from '../shared/services/auth-guard.service';
import { ChallengeIdeas } from '../shared/components/challenge-ideas/challenge-ideas';
import { Comments, CommentSort } from '../shared/components/comments/comments';
import { ShareButton } from '../shared/components/share-button/share-button';
import { ContentActionsMenu } from '../shared/components/content-actions-menu/content-actions-menu';
import { RichTextEditor } from '../shared/components/rich-text-editor/rich-text-editor';
import { Actions } from './actions/actions';
import { ChallengeLinks } from './links/challenge-links';
import { Idea as BaseIdea, Comment as BaseComment } from '../shared/models/baseModels';
import { challengeLink, challengePath, challengeSegment, parseChallengeId } from '../shared/utils/challenge-url';
import { countryName } from '../shared/constants/countries';
import { DEFAULT_LANGUAGE, languageName } from '../shared/constants/languages';
import { translateCategory } from '../shared/i18n/display-pipes';
import { UiLanguageService } from '../shared/i18n/ui-language.service';
import { combineLatest } from 'rxjs';

import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
type DiffKind = 'added' | 'removed' | 'unchanged';

interface DiffSegment {
  kind: DiffKind;
  text: string;
}

interface RevisionSnapshot {
  id: number;
  number: number;
  editor: string;
  summary: string;
  createdAt: string | Date;
}

@Component({
  selector: 'app-article-workbench',
  standalone: true,
  imports: [TranslocoDirective, CommonModule, FormsModule, MatTabsModule, Header, Footer, ChallengeIdeas, Comments, ShareButton, AiAssist, Actions, ChallengeLinks, ContentActionsMenu, RichTextEditor],
  templateUrl: './article-workbench.html',
  styleUrl: './article-workbench.css'
})
export class ArticleWorkbench implements AfterViewInit {
  private readonly transloco = inject(TranslocoService);
  private readonly uiLanguage = inject(UiLanguageService);
  @ViewChild('editorArea') private editorArea?: ElementRef<HTMLDivElement>;

  readonly isBrowser: boolean;
  readonly isEditing: WritableSignal<boolean> = signal(false);
  readonly activeSection: WritableSignal<string> = signal('challenge');

  readonly previousDraft: WritableSignal<string> = signal('');
  readonly draftHtml: WritableSignal<string> = signal('');
  readonly noDraft: WritableSignal<boolean> = signal(false);

  private readonly draftView = viewChild<ElementRef<HTMLDivElement>>('draftView');
  readonly draftExpanded: WritableSignal<boolean> = signal(false);
  readonly draftOverflows: WritableSignal<boolean> = signal(false);

  readonly diffSegments = computed(() => this.createDiffSegments(
    this.htmlToDiffText(this.previousDraft()),
    this.htmlToDiffText(this.draftHtml())
  ));

  readonly diffStats = computed(() => {
    const segments = this.diffSegments();
    const added = this.countWordsForKind(segments, 'added');
    const removed = this.countWordsForKind(segments, 'removed');
    return { added, removed };
  });

  readonly revisions: WritableSignal<RevisionSnapshot[]> =   signal([]);

  readonly challengeComments: WritableSignal<BaseComment[]> = signal([]);
  readonly commentsLoading: WritableSignal<boolean> = signal(false);
  readonly commentsLoadingMore: WritableSignal<boolean> = signal(false);
  readonly commentsSort: WritableSignal<CommentSort> = signal('recent');
  readonly commentsPage: WritableSignal<number> = signal(1);
  readonly commentsTotal: WritableSignal<number> = signal(0);
  readonly commentsHasMore: WritableSignal<boolean> = signal(false);

  readonly supportVotes: WritableSignal<number> = signal(0);
  readonly opposeVotes: WritableSignal<number> = signal(0);
  readonly userVote: WritableSignal<'support' | 'oppose' | null> = signal(null);
  readonly voteBusy: WritableSignal<boolean> = signal(false);
  readonly voteError: WritableSignal<string | null> = signal(null);



  readonly formattingActions = [
    { icon: 'B', label: 'editor.bold', command: 'bold' },
    { icon: 'I', label: 'editor.italic', command: 'italic' },
    { icon: 'U', label: 'editor.underline', command: 'underline' },
    { icon: 'UL', label: 'editor.bulletedList', command: 'insertUnorderedList' },
    { icon: '1.', label: 'editor.numberedList', command: 'insertOrderedList' }
  ];

  readonly challengeId: WritableSignal<number | null> = signal(null);
  readonly challenge: WritableSignal<Challenge | null> = signal(null);
  readonly loadingChallenge: WritableSignal<boolean> = signal(false);
  readonly challengeError: WritableSignal<string | null> = signal(null);

  // Editing the challenge itself (its creator only)
  readonly editingChallenge: WritableSignal<boolean> = signal(false);
  readonly challengeEditTitle: WritableSignal<string> = signal('');
  readonly challengeEditDescription: WritableSignal<string> = signal('');
  readonly challengeEditSaving: WritableSignal<boolean> = signal(false);
  readonly challengeEditError: WritableSignal<string | null> = signal(null);
  readonly canEditChallenge = computed(() => {
    const c = this.challenge();
    const user = this.authService.currentUser();
    return !!c && !!user && c.creatorId != null && c.creatorId === user.id && !c.isMarked;
  });
  readonly canSaveChallengeEdit = computed(() =>
    !this.challengeEditSaving() &&
    this.challengeEditTitle().trim().length > 0 &&
    this.stripHtml(this.challengeEditDescription()).length > 0
  );
  readonly sharePath = computed(() => challengePath(this.challengeId() ?? '', this.challenge()?.title));
  // Clickable details under the title; each opens /challenges filtered by that value
  /** What the "Ask AI" menu hands to the user's own assistant: the challenge, top ideas and draft. */
  readonly aiContext = (): AiContextInput | null => {
    const c = this.challenge();
    if (!c) return null;
    const typeLabel = this.transloco.translate(c.type === 'proposal' ? 'challengeCard.proposal' : 'challengeCard.challenge');
    return {
      title: c.title,
      description: c.description,
      meta: [typeLabel, c.place ?? '', ...this.detailChips().map(chip => chip.label)],
      tags: c.tags ?? [],
      url: typeof window === 'undefined' ? this.sharePath() : window.location.origin + this.sharePath(),
      ideas: this.ideas().map(idea => ({ title: idea.title, description: idea.content ?? '', votes: idea.score ?? 0 })),
      draft: this.backendDraft()?.content ?? '',
    };
  };

  readonly detailChips = computed(() => {
    const c = this.challenge();
    if (!c) return [];
    const language = c.language || DEFAULT_LANGUAGE;
    const lang = this.uiLanguage.current();
    const chips: { label: string; query: Record<string, string> }[] = [
      { label: c.countryCode ? countryName(c.countryCode, lang) : this.transloco.translate('addChallenge.earth', {}, lang), query: { country: c.countryCode || 'global' } },
      { label: languageName(language) ?? language, query: { language } },
    ];
    if (c.category) chips.push({ label: translateCategory(this.transloco, c.category, lang), query: { category: c.category } });
    if (c.domainSlug && c.domainName) chips.push({ label: c.domainName, query: { domain: c.domainSlug } });
    return chips;
  });

  openFilter(query: Record<string, string>) {
    this.router.navigate(['/challenges'], { queryParams: query });
  }

  // Follow state (followers get email notifications)
  readonly following: WritableSignal<boolean> = signal(false);
  readonly followerCount: WritableSignal<number> = signal(0);
  readonly followBusy: WritableSignal<boolean> = signal(false);
  readonly followError: WritableSignal<string | null> = signal(null);

  // Ideas state
  readonly ideas: WritableSignal<Idea[]> = signal([]);
  readonly ideasLoading: WritableSignal<boolean> = signal(false);
  readonly ideasError: WritableSignal<string | null> = signal(null);
  readonly ideasPage: WritableSignal<number> = signal(1);
  readonly ideasHasMore: WritableSignal<boolean> = signal(false);
  readonly ideasLimit = 50;

  // Links state
  readonly links: WritableSignal<ChallengeLink[]> = signal([]);
  readonly linksLoading: WritableSignal<boolean> = signal(false);
  readonly linksError: WritableSignal<string | null> = signal(null);

  readonly mappedIdeas = computed<BaseIdea[]>(() =>
    this.ideas().map(idea => ({
      id: String(idea.id),
      title: idea.title,
      description: idea.content || '',
      author: idea.authorDisplayName || idea.authorUsername || this.transloco.translate('common.anonymous'),
      authorId: idea.authorId,
      authorUsername: idea.authorUsername,
      votes: idea.score,
      voted: idea.voted,
      status: 'New' as const,
      isMarked: idea.isMarked,
      createdAt: new Date(idea.createdAt || idea.created_at || Date.now()),
      challengeId: String(this.challengeId() ?? idea.challengeId ?? ''),
      category: ''
    }))
  );

  // Backend draft state
  readonly backendDraft: WritableSignal<ChallengeDraft | null> = signal(null);
  readonly loadingDraft: WritableSignal<boolean> = signal(false);
  readonly savingDraft: WritableSignal<boolean> = signal(false);
  readonly draftError: WritableSignal<string | null> = signal(null);
  readonly backendRevisions: WritableSignal<ChallengeDraftRevision[]> = signal([]);

  // Proposal state
  readonly proposals: WritableSignal<ChallengeDraftProposal[]> = signal([]);
  readonly selectedProposal: WritableSignal<ChallengeDraftProposal | null> = signal(null);
  readonly editingProposal: WritableSignal<boolean> = signal(false);
  readonly editedProposalContent: WritableSignal<string> = signal('');
  // Initial HTML for the proposal editor; not updated while typing so the caret isn't reset
  readonly proposalEditSeed: WritableSignal<string> = signal('');
  readonly loadingProposals: WritableSignal<boolean> = signal(false);

  readonly listPreviewLimit = 5;
  readonly showAllProposals: WritableSignal<boolean> = signal(false);
  readonly showAllSnapshots: WritableSignal<boolean> = signal(false);

  readonly visibleProposals = computed(() =>
    this.showAllProposals() ? this.proposals() : this.proposals().slice(0, this.listPreviewLimit)
  );

  readonly visibleRevisions = computed(() =>
    this.showAllSnapshots() ? this.revisions() : this.revisions().slice(0, this.listPreviewLimit)
  );

  readonly isDraftCreator = computed(() => {
    const draft = this.backendDraft();
    const user = this.authService.currentUser();
    return draft !== null && user !== null && draft.creatorId === user.id;
  });

  readonly pendingProposals = computed(() =>
    this.proposals().filter(p => p.status === 'pending')
  );

  readonly proposalDiffSegments = computed(() => {
    const proposal = this.selectedProposal();
    const draft = this.backendDraft();
    if (!proposal || !draft) return [];
    return this.createDiffSegments(
      this.htmlToDiffText(draft.content),
      this.htmlToDiffText(this.editedProposalContent())
    );
  });

  readonly proposalDiffStats = computed(() => {
    const segments = this.proposalDiffSegments();
    const added = this.countWordsForKind(segments, 'added');
    const removed = this.countWordsForKind(segments, 'removed');
    return { added, removed };
  });

  constructor(
    @Inject(PLATFORM_ID) private readonly platformId: object,
    private route: ActivatedRoute,
    private router: Router,
    private apiService: ApiService,
    private authService: AuthService,
    private authGuard: AuthGuardService
  ) {
    this.isBrowser = isPlatformBrowser(platformId);

    // Measure after the [innerHTML] binding has rendered
    effect(() => {
      const el = this.draftView()?.nativeElement;
      this.draftHtml();
      if (!el || !this.isBrowser || this.draftExpanded()) return;
      requestAnimationFrame(() => this.draftOverflows.set(el.scrollHeight > el.clientHeight + 1));
    });
    
    // The id comes from /c/<id>-<slug>, or from ?challengeId= on the legacy route
    combineLatest([this.route.paramMap, this.route.queryParamMap]).subscribe(([params, query]) => {
      // Old ?section=comments links now land on the Challenge tab, which hosts its comments
      const requested = query.get('section');
      const section = requested === 'diff' ? 'draft' : requested === 'comments' ? 'challenge' : requested;
      if (section && ['challenge', 'draft', 'ideas', 'links', 'actions'].includes(section)) {
        this.activeSection.set(section);
      }
      const id = parseChallengeId(params.get('slug')) ?? parseChallengeId(query.get('challengeId'));
      // Section-only query param changes must not refetch the challenge
      if (id !== null && id !== this.challengeId()) {
        this.challengeId.set(id);
        this.fetchChallenge(id);
      }
    });

    // Refetch ideas/comments so voted state reflects the logged-in user
    this.authService.loginSuccess$.subscribe(() => {
      const challengeId = this.challengeId();
      if (challengeId == null) {
        return;
      }
      this.loadIdeas();
      this.loadChallengeComments(challengeId);
      this.loadDraftVotes(challengeId);
      this.loadFollow(challengeId);
    });
  }

  private fetchChallenge(id: number): void {
    this.loadingChallenge.set(true);
    this.challengeError.set(null);
    
    this.apiService.getChallenge(id).subscribe({
      next: (challenge) => {
        this.challenge.set(challenge);
        this.loadingChallenge.set(false);
        this.syncChallengeUrl(id, challenge.title);
        // Load draft after challenge is loaded
        this.loadDraft(id);
        // Load ideas after challenge is loaded
        this.loadIdeas();
        // Load links for this challenge
        this.loadLinks(id);
        // Load comments for this challenge
        this.loadChallengeComments(id);
        this.loadDraftVotes(id);
        this.loadFollow(id);
      },
      error: (error) => {
        console.error('Error loading challenge:', error);
        this.challengeError.set(this.transloco.translate('workbench.loadChallengeFailed'));
        this.loadingChallenge.set(false);
      }
    });
  }

  // Shows /c/<id>-<correct slug> once the title is known, without a new history entry; section and anchor stay
  private syncChallengeUrl(id: number, title: string): void {
    if (!this.isBrowser || this.challengeId() !== id) {
      return;
    }
    const segment = challengeSegment(id, title);
    const snapshot = this.route.snapshot;
    if (snapshot.paramMap.get('slug') === segment) {
      return;
    }
    const { challengeId: _, ...queryParams } = snapshot.queryParams;
    this.router.navigate(challengeLink(id, title), { queryParams, preserveFragment: true, replaceUrl: true });
  }

  private loadDraft(challengeId: number): void {
    this.loadingDraft.set(true);
    this.draftError.set(null);
    this.noDraft.set(false);
    
    this.apiService.getChallengeDraft(challengeId).subscribe({
      next: (draft: ChallengeDraft) => {
        this.backendDraft.set(draft);
        this.draftHtml.set(draft.content);
        this.previousDraft.set(draft.content);
        this.loadingDraft.set(false);
        
        // Update editor if it exists
        if (this.editorArea) {
          this.editorArea.nativeElement.innerHTML = draft.content;
        }
        
        // Load revision history
        this.loadRevisions(challengeId);
        // Load proposals
        this.loadProposals(challengeId);
      },
      error: (error: any) => {
        this.loadingDraft.set(false);
        if (error.status === 404) {
          // No draft exists yet for this challenge
          this.noDraft.set(true);
        } else {
          console.error('Error loading draft:', error);
          this.draftError.set(this.transloco.translate('workbench.loadDraftFailed'));
        }
      }
    });
  }

  private loadRevisions(challengeId: number): void {
    this.apiService.getChallengeDraftRevisions(challengeId).subscribe({
      next: (revisions: ChallengeDraftRevision[]) => {
        this.backendRevisions.set(revisions);
        // Convert to local format for display
        this.revisions.set(revisions.map((rev, index) => ({
          id: rev.id,
          number: revisions.length - index,
          editor: rev.editorUsername,
          summary: this.makeSummary(this.stripHtml(rev.content)),
          createdAt: rev.createdAt
        })));
      },
      error: (error: any) => {
        console.error('Error loading revisions:', error);
      }
    });
  }

  openDraftTab(): void {
    this.scrollToSection('draft');
  }

  ngAfterViewInit(): void {
    if (!this.isBrowser) {
      return;
    }

    setTimeout(() => this.scrollToSection(this.activeSection()), 0);

    if (this.editorArea) {
      this.editorArea.nativeElement.innerHTML = this.draftHtml();
    }
  }

  onEditorInput(): void {
    if (!this.editorArea) {
      return;
    }

    this.draftHtml.set(this.editorArea.nativeElement.innerHTML);
  }

  toggleEditMode(): void {
    this.isEditing.set(!this.isEditing());
    if (this.isEditing()) {
      // Sync content to DOM when entering edit mode
      setTimeout(() => {
        if (this.editorArea) {
          this.editorArea.nativeElement.innerHTML = this.draftHtml();
        }
      }, 0);
    }
  }

  scrollToSection(sectionId: string): void {
    this.activeSection.set(sectionId);

    if (!this.isBrowser) {
      return;
    }

    if (this.route.snapshot.queryParamMap.get('section') !== sectionId) {
      this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { section: sectionId },
        queryParamsHandling: 'merge',
        replaceUrl: true
      });
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  applyFormatting(command: string): void {
    if (!this.isBrowser) {
      return;
    }

    document.execCommand(command);
    this.syncDraftFromEditor();
  }

  formatBlock(tagName: string): void {
    if (!this.isBrowser) {
      return;
    }

    document.execCommand('formatBlock', false, tagName);
    this.syncDraftFromEditor();
  }

  insertLink(): void {
    if (!this.isBrowser) {
      return;
    }

    const selection = window.getSelection();
    if (!selection || selection.toString().trim().length === 0) {
      return;
    }

    const url = window.prompt(this.transloco.translate('workbench.enterLinkUrl'), 'https://');
    if (!url) {
      return;
    }

    document.execCommand('createLink', false, url);
    this.syncDraftFromEditor();
  }

  clearFormatting(): void {
    if (!this.isBrowser) {
      return;
    }

    document.execCommand('removeFormat');
    this.syncDraftFromEditor();
  }

  saveSnapshot(): void {
    const challengeId = this.challengeId();
    if (!challengeId) {
      console.error('No challenge ID available');
      return;
    }

    const content = this.draftHtml();
    const draft = this.backendDraft();
    
    this.savingDraft.set(true);
    this.draftError.set(null);

    if (draft) {
      // Update existing draft (or create proposal if non-creator)
      this.apiService.updateChallengeDraft(challengeId, content).subscribe({
        next: (response: any) => {
          if (response.type === 'proposal') {
            // Non-creator: a proposal was created instead
            this.savingDraft.set(false);
            // Reload proposals to show the new one
            this.loadProposals(challengeId);
            // Revert editor to current draft content (proposal doesn't change active draft)
            this.draftHtml.set(this.previousDraft());
            this.updateEditorContent();
            this.isEditing.set(false);
          } else {
            // Creator: draft updated directly
            const updatedDraft = response as ChallengeDraft;
            this.backendDraft.set(updatedDraft);
            this.previousDraft.set(content);
            this.savingDraft.set(false);
            // Reload revisions to show the new one
            this.loadRevisions(challengeId);
          }
        },
        error: (error: any) => {
          console.error('Error saving draft:', error);
          this.draftError.set(this.transloco.translate('workbench.saveDraftFailed'));
          this.savingDraft.set(false);
        }
      });
    } else {
      // Create new draft
      this.apiService.createChallengeDraft(challengeId, content).subscribe({
        next: (response: any) => {
          const newDraft = 'data' in response ? response.data : response;
          this.backendDraft.set(newDraft as ChallengeDraft);
          this.previousDraft.set(content);
          this.noDraft.set(false);
          this.savingDraft.set(false);
        },
        error: (error: any) => {
          console.error('Error creating draft:', error);
          this.draftError.set(this.transloco.translate('workbench.createDraftFailed'));
          this.savingDraft.set(false);
        }
      });
    }
  }

  private loadProposals(challengeId: number): void {
    this.loadingProposals.set(true);
    this.apiService.getDraftProposals(challengeId).subscribe({
      next: (proposals: ChallengeDraftProposal[]) => {
        this.proposals.set(proposals);
        this.loadingProposals.set(false);
      },
      error: (error: any) => {
        console.error('Error loading proposals:', error);
        this.loadingProposals.set(false);
      }
    });
  }

  loadIdeas(page?: number): void {
    const challengeId = this.challengeId();
    const targetPage = page ?? this.ideasPage();
    this.ideasLoading.set(true);
    this.ideasError.set(null);
    const offset = (targetPage - 1) * this.ideasLimit;
    this.apiService.getIdeas({ challengeId: challengeId ?? undefined, limit: this.ideasLimit, offset }).subscribe({
      next: (res) => {
        this.ideas.set(res.ideas);
        this.ideasHasMore.set(res.ideas.length === this.ideasLimit);
        this.ideasPage.set(targetPage);
        this.ideasLoading.set(false);
      },
      error: () => {
        this.ideasError.set(this.transloco.translate('workbench.loadIdeasFailed'));
        this.ideasLoading.set(false);
      }
    });
  }

  private loadLinks(challengeId: number): void {
    this.linksLoading.set(true);
    this.linksError.set(null);
    this.apiService.getChallengeLinks(challengeId).subscribe({
      next: (links) => {
        this.links.set(links);
        this.linksLoading.set(false);
      },
      error: () => {
        this.linksError.set(this.transloco.translate('workbench.loadLinksFailed'));
        this.linksLoading.set(false);
      }
    });
  }

  nextIdeasPage(): void {
    if (this.ideasHasMore()) {
      this.loadIdeas(this.ideasPage() + 1);
    }
  }

  prevIdeasPage(): void {
    if (this.ideasPage() > 1) {
      this.loadIdeas(this.ideasPage() - 1);
    }
  }

  navigateToAddIdea(): void {
    const challengeId = this.challengeId();
    const extras = challengeId != null ? { queryParams: { challengeId } } : {};
    this.router.navigate(['/add-idea'], extras);
  }

  startChallengeEdit(): void {
    const c = this.challenge();
    if (!c) {
      return;
    }
    this.challengeEditTitle.set(c.title);
    this.challengeEditDescription.set(c.description);
    this.challengeEditError.set(null);
    this.editingChallenge.set(true);
    this.scrollToSection('challenge');
  }

  cancelChallengeEdit(): void {
    this.editingChallenge.set(false);
    this.challengeEditError.set(null);
  }

  saveChallengeEdit(): void {
    const id = this.challengeId();
    if (id == null || !this.canSaveChallengeEdit()) {
      return;
    }
    this.challengeEditSaving.set(true);
    this.challengeEditError.set(null);
    this.apiService.updateChallenge(id, {
      title: this.challengeEditTitle().trim(),
      description: this.challengeEditDescription(),
    }).subscribe({
      next: (updated) => {
        this.challenge.update(c => c && { ...c, title: updated.title, description: updated.description, updatedAt: updated.updatedAt });
        this.syncChallengeUrl(id, updated.title);
        this.challengeEditSaving.set(false);
        this.editingChallenge.set(false);
      },
      error: () => {
        this.challengeEditSaving.set(false);
        this.challengeEditError.set(this.transloco.translate('common.saveFailed'));
      }
    });
  }

  onIdeaUpdated(change: { id: string; title: string; description: string }): void {
    const numId = Number(change.id);
    this.ideas.update(list =>
      list.map(idea => idea.id === numId ? { ...idea, title: change.title, content: change.description } : idea)
    );
  }

  onCommentUpdated(change: { id: string; content: string }): void {
    this.challengeComments.update(list =>
      list.map(c => c.id === change.id ? { ...c, content: change.content } : c)
    );
  }

  onVoteIdea(ideaId: string): void {
    if (!this.authGuard.requireAuth('authRequired.voteOnThisIdea')) {
      return;
    }
    const numId = Number(ideaId);
    this.apiService.voteIdea(numId).subscribe({
      next: (res) => {
        this.ideas.update(list =>
          list.map(idea => idea.id === numId ? { ...idea, score: res.score, voted: res.voted } : idea)
        );
      },
      error: () => {}
    });
  }

  selectProposal(proposal: ChallengeDraftProposal): void {
    this.selectedProposal.set(proposal);
    this.editingProposal.set(false);
    this.editedProposalContent.set(proposal.content);
  }

  clearProposalView(): void {
    this.selectedProposal.set(null);
    this.editingProposal.set(false);
  }

  toggleProposalEdit(): void {
    if (!this.editingProposal()) {
      this.proposalEditSeed.set(this.editedProposalContent());
    }
    this.editingProposal.set(!this.editingProposal());
  }

  onProposalEditInput(event: Event): void {
    const target = event.target as HTMLElement;
    this.editedProposalContent.set(target.innerHTML);
  }

  resolveProposal(action: 'accept' | 'reject'): void {
    const proposal = this.selectedProposal();
    const challengeId = this.challengeId();
    if (!proposal || !challengeId) return;

    const edited = this.editedProposalContent();
    const editedContent = edited !== proposal.content ? edited : undefined;
    this.apiService.resolveDraftProposal(challengeId, proposal.id, action, editedContent).subscribe({
      next: (resolved: ChallengeDraftProposal) => {
        this.selectedProposal.set(null);
        // Reload draft if accepted (content changed)
        if (action === 'accept') {
          this.loadDraft(challengeId);
        }
        // Reload proposals to update statuses
        this.loadProposals(challengeId);
      },
      error: (error: any) => {
        console.error(`Error ${action}ing proposal:`, error);
        this.draftError.set(this.transloco.translate(action === 'accept' ? 'workbench.acceptFailed' : 'workbench.rejectFailed'));
      }
    });
  }

  revertToSnapshot(): void {
    this.draftHtml.set(this.previousDraft());
    this.updateEditorContent();
  }

  resetDraft(): void {
    this.draftHtml.set('');
    this.updateEditorContent();
  }

  publishDraft(): void {
    // For now, save as snapshot (same as saveSnapshot)
    // In future, this could publish to ideas/posts
    this.saveSnapshot();
  }

  castVote(choice: 'support' | 'oppose'): void {
    const challengeId = this.challengeId();
    if (challengeId == null || this.voteBusy()) {
      return;
    }
    if (!this.authGuard.requireAuth('authRequired.voteOnThisDraft')) {
      return;
    }

    this.voteBusy.set(true);
    this.voteError.set(null);
    this.apiService.voteDraft(challengeId, choice).subscribe({
      next: (summary) => {
        this.applyDraftVotes(summary);
        this.voteBusy.set(false);
      },
      error: (error: any) => {
        this.voteError.set(error?.error?.error ?? this.transloco.translate('workbench.voteFailed'));
        this.voteBusy.set(false);
      }
    });
  }

  private loadDraftVotes(challengeId: number): void {
    this.apiService.getDraftVotes(challengeId).subscribe({
      next: (summary) => this.applyDraftVotes(summary),
      error: (error: any) => console.error('Error loading draft votes:', error)
    });
  }

  private applyDraftVotes(summary: DraftVoteSummary): void {
    this.supportVotes.set(summary.support);
    this.opposeVotes.set(summary.oppose);
    this.userVote.set(summary.myVote);
  }

  private loadFollow(challengeId: number): void {
    this.apiService.getChallengeFollow(challengeId).subscribe({
      next: (state) => {
        this.following.set(state.following);
        this.followerCount.set(state.followers);
      },
      error: (error: any) => console.error('Error loading follow state:', error)
    });
  }

  toggleFollow(): void {
    const challengeId = this.challengeId();
    if (challengeId == null || this.followBusy()) {
      return;
    }
    if (!this.authGuard.requireAuth('authRequired.followThisChallenge')) {
      return;
    }

    const wasFollowing = this.following();
    const previousCount = this.followerCount();
    this.following.set(!wasFollowing);
    this.followerCount.set(Math.max(0, previousCount + (wasFollowing ? -1 : 1)));
    this.followBusy.set(true);
    this.followError.set(null);
    const request = wasFollowing
      ? this.apiService.unfollowChallenge(challengeId)
      : this.apiService.followChallenge(challengeId);
    request.subscribe({
      next: (state) => {
        this.following.set(state.following);
        this.followerCount.set(state.followers);
        this.followBusy.set(false);
      },
      error: (error: any) => {
        this.following.set(wasFollowing);
        this.followerCount.set(previousCount);
        this.followError.set(error?.error?.error ?? this.transloco.translate('profile.followFailed'));
        this.followBusy.set(false);
      }
    });
  }

  submitComment(): void {
  }

  private loadChallengeComments(challengeId: number, page: number = 1): void {
    const append = page > 1;
    if (append) {
      this.commentsLoadingMore.set(true);
    } else if (this.challengeComments().length === 0) {
      this.commentsLoading.set(true);
    }
    this.apiService.getChallengeComments(challengeId, { sort: this.commentsSort(), page }).subscribe({
      next: (res) => {
        const mapped: BaseComment[] = res.comments.map(c => ({
          id: String(c.id),
          author: c.authorDisplayName || c.authorUsername || this.transloco.translate('common.anonymous'),
          authorId: c.authorId,
          authorUsername: c.authorUsername,
          content: c.content,
          createdAt: new Date(c.createdAt || c.created_at || Date.now()),
          votes: c.score,
          voted: c.voted,
          isMarked: c.isMarked,
          parentId: c.parentId != null ? String(c.parentId) : undefined,
          ideaId: c.ideaId != null ? String(c.ideaId) : undefined,
          challengeId: String(challengeId),
        }));
        if (append) {
          // Skip items already shown (e.g. shifted into this page by newly posted comments)
          const existing = new Set(this.challengeComments().map(c => c.id));
          this.challengeComments.update(list => [...list, ...mapped.filter(c => !existing.has(c.id))]);
        } else {
          this.challengeComments.set(mapped);
        }
        this.commentsPage.set(res.page);
        this.commentsTotal.set(res.total);
        this.commentsHasMore.set(res.hasNext);
        this.commentsLoading.set(false);
        this.commentsLoadingMore.set(false);
      },
      error: () => {
        this.commentsLoading.set(false);
        this.commentsLoadingMore.set(false);
      }
    });
  }

  onCommentsSortChange(sort: CommentSort): void {
    const challengeId = this.challengeId();
    if (challengeId == null) {
      return;
    }
    this.commentsSort.set(sort);
    this.loadChallengeComments(challengeId);
  }

  onLoadMoreComments(): void {
    const challengeId = this.challengeId();
    if (challengeId == null || this.commentsLoadingMore()) {
      return;
    }
    this.loadChallengeComments(challengeId, this.commentsPage() + 1);
  }

  onVoteComment(commentId: string): void {
    if (!this.authGuard.requireAuth('authRequired.voteOnThisComment')) {
      return;
    }
    this.apiService.voteComment(Number(commentId)).subscribe({
      next: (res) => {
        this.challengeComments.update(list =>
          list.map(c => c.id === commentId ? { ...c, votes: res.score, voted: res.voted } : c)
        );
      },
      error: () => {}
    });
  }

  private syncDraftFromEditor(): void {
    if (!this.editorArea) {
      return;
    }

    this.draftHtml.set(this.editorArea.nativeElement.innerHTML);
  }

  private updateEditorContent(): void {
    if (!this.editorArea) {
      return;
    }

    this.editorArea.nativeElement.innerHTML = this.draftHtml();
  }

  stripHtml(html: string): string {
    const text = html.replace(/<[^>]+>/g, ' ');
    return this.decodeEntities(text).replace(/\s+/g, ' ').trim();
  }

  private htmlToDiffText(html: string): string {
    const text = html
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/?(p|div|h[1-6]|li|ul|ol|blockquote|pre)\b[^>]*>/gi, '\n')
      .replace(/<[^>]+>/g, ' ');
    return this.decodeEntities(text)
      .replace(/[^\S\n]+/g, ' ')
      .replace(/\s*\n\s*/g, '\n')
      .trim();
  }

  private decodeEntities(text: string): string {
    const named: Record<string, string> = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
    return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code: string) => {
      if (code[0] === '#') {
        const num = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
        return Number.isFinite(num) && num <= 0x10ffff ? String.fromCodePoint(num) : match;
      }
      return named[code.toLowerCase()] ?? match;
    });
  }

  private countWordsForKind(segments: DiffSegment[], kind: DiffKind): number {
    return segments
      .filter((segment) => segment.kind === kind)
      .reduce((total, segment) => {
        const words = segment.text.split(/\s+/).filter(Boolean);
        return total + words.length;
      }, 0);
  }

  private createDiffSegments(previousText: string, currentText: string): DiffSegment[] {
    // Implements a lightweight LCS-based diff so the UI can highlight added and removed words.
    if (!previousText && !currentText) {
      return [];
    }

    // Line breaks are kept as their own tokens so the diff can render them
    const oldWords = previousText.match(/\n|\S+/g) ?? [];
    const newWords = currentText.match(/\n|\S+/g) ?? [];
    const m = oldWords.length;
    const n = newWords.length;

    const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));

    for (let i = m - 1; i >= 0; i--) {
      for (let j = n - 1; j >= 0; j--) {
        if (oldWords[i] === newWords[j]) {
          dp[i][j] = dp[i + 1][j + 1] + 1;
        } else {
          dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
        }
      }
    }

    const segments: DiffSegment[] = [];
    let currentSegment: DiffSegment | null = null;

    const pushSegment = (kind: DiffKind, word: string) => {
      if (!currentSegment || currentSegment.kind !== kind) {
        if (currentSegment) {
          segments.push(currentSegment);
        }

        currentSegment = { kind, text: word };
      } else {
        const joiner = word === '\n' || currentSegment.text.endsWith('\n') ? '' : ' ';
        currentSegment.text += joiner + word;
      }
    };

    let i = 0;
    let j = 0;

    while (i < m && j < n) {
      if (oldWords[i] === newWords[j]) {
        pushSegment('unchanged', newWords[j]);
        i += 1;
        j += 1;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        pushSegment('removed', oldWords[i]);
        i += 1;
      } else {
        pushSegment('added', newWords[j]);
        j += 1;
      }
    }

    while (i < m) {
      pushSegment('removed', oldWords[i]);
      i += 1;
    }

    while (j < n) {
      pushSegment('added', newWords[j]);
      j += 1;
    }

    if (currentSegment) {
      segments.push(currentSegment);
    }

    return segments;
  }

  makeSummary(text: string): string {
    if (!text) {
      return this.transloco.translate('workbench.structuralChanges');
    }

    const summary = text.slice(0, 140).trim();
  return summary.length < text.length ? summary + '...' : summary;
  }
}
