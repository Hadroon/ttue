import { Component, ElementRef, computed, signal, viewChild, inject } from '@angular/core';

import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
// Client-side simulation of the real flow. Rules mirror the backend:
// - an idea upvote is a toggle; it moves the author's reputation by +1 / -1 (routes/votes.ts, api.service voteIdea)
// - you cannot vote on your own content
// - ranks come from CIVIC_RANKS (services/reputation.ts)
// - challenge tags: at most 10, no duplicates, 50 chars each (add-challenge)
// - anyone can recommend an action, only an admin activates it (routes/challenge-actions.ts)

type StageId = 'challenge' | 'ideas' | 'draft' | 'support' | 'actions';
type Vote = 1 | -1 | 0;

interface Stage { id: StageId; icon: string; }
interface Idea { id: number; author: string; base: number; mine: boolean; }
interface Action { key: string; icon: string; base: number; }
interface LogEntry { id: number; icon: string; text: string; }

const RANKS = [
  { title: 'CITIZEN', min: 0 },
  { title: 'SCRIBE', min: 100 },
  { title: 'TRIBUNE', min: 500 },
  { title: 'ARCHON', min: 2000 },
] as const;

const COMMUNITY = { support: 38, oppose: 11 };
const COMMUNITY_BOOST = 3;
const AUTHOR_START_REP = 97;
const DEFAULT_TAGS = ['water', 'agriculture'];
const MAX_TAGS = 10;
const MAX_TAG_LENGTH = 50;

@Component({
  selector: 'app-how-it-works-demo',
  imports: [TranslocoDirective],
  templateUrl: './demo.html',
  styleUrl: './demo.css'
})
export class HowItWorksDemo {
  private readonly transloco = inject(TranslocoService);
  readonly stages: Stage[] = [
    // Titles and hints: demo.stages.<id>.title / .hint
    { id: 'challenge', icon: '💡' },
    { id: 'ideas', icon: '🗳️' },
    { id: 'draft', icon: '📝' },
    { id: 'support', icon: '🤝' },
    { id: 'actions', icon: '📣' },
  ];

  readonly ideas: Idea[] = [
    // Titles and descriptions: demo.ideas.i<id>.title / .description
    { id: 1, author: 'maya', base: 14, mine: false },
    { id: 2, author: 'tomas', base: 9, mine: false },
    { id: 3, author: 'you', base: 4, mine: true },
  ];

  readonly actions: Action[] = [
    // Titles and unlocked tools: demo.actions.<key>.title / .includes
    { key: 'legal', icon: '⚖️', base: 6 },
    { key: 'economic', icon: '🛒', base: 4 },
    { key: 'direct', icon: '🛠️', base: 7 },
    { key: 'policy', icon: '📜', base: 7 },
    { key: 'info', icon: '📣', base: 3 },
    { key: 'protest', icon: '📢', base: 2 },
  ];

  // Sample texts: demo.sample.challengeTitle, .challengeDescription, .draftKept, .draftRemoved, .draftAdded
  readonly maxTagLength = MAX_TAG_LENGTH;

  readonly stageIndex = signal(0);
  readonly stage = computed(() => this.stages[this.stageIndex()]);
  private readonly stageEl = viewChild<ElementRef<HTMLElement>>('stageEl');

  readonly tags = signal<string[]>([...DEFAULT_TAGS]);
  readonly tagInput = signal('');
  readonly tagError = signal<string | null>(null);
  readonly posted = signal(false);

  readonly ideaVotes = signal<Record<number, boolean>>({});
  readonly communityVoted = signal(false);
  readonly ownVoteBlocked = signal(false);

  readonly proposal = signal<'pending' | 'accepted' | 'rejected'>('pending');
  readonly draftVote = signal<Vote>(0);

  readonly recommended = signal<Record<string, boolean>>({});
  readonly activated = signal<string | null>(null);

  readonly log = signal<LogEntry[]>([]);
  private logId = 0;

  readonly completed = computed<Record<StageId, boolean>>(() => ({
    challenge: this.posted(),
    ideas: Object.values(this.ideaVotes()).some(Boolean) || this.communityVoted(),
    draft: this.proposal() !== 'pending',
    support: this.draftVote() !== 0,
    actions: this.activated() !== null,
  }));
  readonly doneCount = computed(() => Object.values(this.completed()).filter(Boolean).length);
  readonly allDone = computed(() => this.doneCount() === this.stages.length);

  readonly rankedIdeas = computed(() =>
    this.ideas
      .map(i => ({ ...i, voted: !!this.ideaVotes()[i.id], score: this.scoreOf(i) }))
      .sort((a, b) => b.score - a.score));

  /** @maya's reputation: a starting point plus every vote her idea received during the demo */
  readonly authorRep = computed(() => AUTHOR_START_REP + this.scoreOf(this.ideas[0]) - this.ideas[0].base);
  readonly authorRank = computed(() => this.rankOf(this.authorRep()).title);
  readonly nextRank = computed(() => RANKS.find(r => r.min > this.authorRep()) ?? null);
  readonly rankProgress = computed(() => {
    const rep = this.authorRep();
    const current = this.rankOf(rep);
    const next = this.nextRank();
    if (!next) return 100;
    return Math.max(0, Math.min(100, ((rep - current.min) / (next.min - current.min)) * 100));
  });

  readonly tally = computed(() => {
    const v = this.draftVote();
    const support = COMMUNITY.support + (v === 1 ? 1 : 0);
    const oppose = COMMUNITY.oppose + (v === -1 ? 1 : 0);
    return { support, oppose, pct: Math.round((support / (support + oppose)) * 100) };
  });

  readonly actionStates = computed(() => this.actions.map(a => {
    const mine = !!this.recommended()[a.key];
    return { ...a, mine, votes: a.base + (mine ? 1 : 0), active: this.activated() === a.key };
  }));
  readonly activeAction = computed(() => this.actionStates().find(a => a.active) ?? null);

  /** Mirrors the "Most recommended" tag: only shown when one open action is strictly ahead */
  readonly leader = computed(() => {
    const open = this.actionStates().filter(a => !a.active && a.votes > 0);
    if (!open.length) return null;
    const top = Math.max(...open.map(a => a.votes));
    const leaders = open.filter(a => a.votes === top);
    return leaders.length === 1 ? leaders[0].key : null;
  });

  goTo(index: number): void {
    this.stageIndex.set(Math.max(0, Math.min(this.stages.length - 1, index)));
    // On small screens the Next button sits far below the stage top, so bring the new stage into view.
    const el = this.stageEl()?.nativeElement;
    if (el && typeof el.scrollIntoView === 'function' && el.getBoundingClientRect().top < 0) {
      el.scrollIntoView({ block: 'start' });
    }
  }

  addTag(): void {
    const tag = this.tagInput().trim().toLowerCase();
    if (!tag) return;
    if (this.tags().includes(tag)) {
      this.tagError.set(this.transloco.translate('demo.log.tagExists', { tag }));
      return;
    }
    if (this.tags().length >= MAX_TAGS) {
      this.tagError.set(this.transloco.translate('demo.log.tagLimit', { max: MAX_TAGS }));
      return;
    }
    this.tags.update(t => [...t, tag.slice(0, MAX_TAG_LENGTH)]);
    this.tagInput.set('');
    this.tagError.set(null);
  }

  removeTag(tag: string): void {
    this.tags.update(t => t.filter(x => x !== tag));
    this.tagError.set(null);
  }

  onTagKey(event: KeyboardEvent): void {
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault();
      this.addTag();
    }
  }

  postChallenge(): void {
    if (this.posted()) return;
    this.posted.set(true);
    const tags = this.tags();
    this.addLog('🎯', tags.length
      ? this.tr('demo.log.postedTagged', { tags: tags.map(t => '#' + t).join(' ') })
      : this.tr('demo.log.posted'));
    if (tags.length) this.addLog('🔎', this.tr('demo.log.tagsHelp'));
  }

  voteIdea(idea: Idea): void {
    if (idea.mine) {
      this.ownVoteBlocked.set(true);
      return;
    }
    this.ownVoteBlocked.set(false);
    const voted = !this.ideaVotes()[idea.id];
    this.trackRankUp(() => this.ideaVotes.update(v => ({ ...v, [idea.id]: voted })));
    const title = this.tr(`demo.ideas.i${idea.id}.title`);
    this.addLog(voted ? '👍' : '↩️', this.tr(voted ? 'demo.log.upvoted' : 'demo.log.upvoteRemoved', { title, author: idea.author }));
  }

  letCommunityVote(): void {
    if (this.communityVoted()) return;
    this.addLog('👥', this.tr('demo.log.communityVoted', { boost: COMMUNITY_BOOST }));
    this.trackRankUp(() => this.communityVoted.set(true));
  }

  resolveProposal(accept: boolean): void {
    this.proposal.set(accept ? 'accepted' : 'rejected');
    this.addLog(accept ? '✅' : '✖️', this.tr(accept ? 'demo.log.merged' : 'demo.log.rejected'));
  }

  castDraftVote(value: 1 | -1): void {
    const next: Vote = this.draftVote() === value ? 0 : value;
    this.draftVote.set(next);
    this.addLog(next === 1 ? '✓' : next === -1 ? '✕' : '↩️',
      this.tr(next === 0 ? 'demo.log.voteWithdrawn' : next === 1 ? 'demo.log.youSupport' : 'demo.log.youOppose'));
  }

  recommend(key: string): void {
    const on = !this.recommended()[key];
    this.recommended.update(r => ({ ...r, [key]: on }));
    const title = this.tr(`demo.actions.${key}.title`);
    this.addLog('⭐', this.tr(on ? 'demo.log.recommended' : 'demo.log.recommendationRemoved', { title }));
  }

  approveLeader(): void {
    const key = this.leader();
    if (!key) return;
    this.activated.set(key);
    const title = this.tr(`demo.actions.${key}.title`);
    this.addLog('🛡️', this.tr('demo.log.approved', { title }));
  }

  reset(): void {
    this.stageIndex.set(0);
    this.tags.set([...DEFAULT_TAGS]);
    this.tagInput.set('');
    this.tagError.set(null);
    this.posted.set(false);
    this.ideaVotes.set({});
    this.communityVoted.set(false);
    this.ownVoteBlocked.set(false);
    this.proposal.set('pending');
    this.draftVote.set(0);
    this.recommended.set({});
    this.activated.set(null);
    this.log.set([]);
  }

  private scoreOf(idea: Idea): number {
    const boost = this.communityVoted() && !idea.mine ? COMMUNITY_BOOST : 0;
    return idea.base + boost + (this.ideaVotes()[idea.id] ? 1 : 0);
  }

  private rankOf(rep: number) {
    return [...RANKS].reverse().find(r => rep >= r.min)!;
  }

  private trackRankUp(change: () => void): void {
    const before = this.authorRank();
    change();
    const after = this.authorRank();
    if (after !== before) {
      const up = RANKS.findIndex(r => r.title === after) > RANKS.findIndex(r => r.title === before);
      this.addLog(up ? '🏅' : '📉', this.tr(up ? 'demo.log.rankedUp' : 'demo.log.dropped', { rank: this.tr(`ranks.${after}`) }));
    }
  }

  // Log lines are translated when they happen; switching language later leaves earlier lines as they were
  private tr(key: string, params: Record<string, unknown> = {}): string {
    return this.transloco.translate(key, params);
  }

  private addLog(icon: string, text: string): void {
    this.log.update(l => [{ id: ++this.logId, icon, text }, ...l].slice(0, 8));
  }
}
