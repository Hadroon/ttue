import { Component, computed, inject, input, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { MatDialog } from '@angular/material/dialog';
import { AuthGuardService } from '../../shared/services/auth-guard.service';
import { DonationModalComponent, DonationModalData, DonationModalResult } from '../../shared/components/donation-modal/donation-modal';
import { ActionsStore, CivicTask, TaskStatus, VOICE_CREDITS } from './actions.store';
import { DonationOption, donationOptions } from './donation-options';

import { TranslocoDirective } from '@jsverse/transloco';
const QUICK_AMOUNTS = [10, 50, 100];

const SKILLS = ['Electrician', 'Software Engineer', 'Heavy Equipment Operator', 'Legal Advisor', 'Builder', 'Environmental Scientist', 'Organiser'];
const COLUMNS: TaskStatus[] = ['Open', 'Funded', 'In Progress', 'Verification', 'Completed'];

/** Skills and statuses are stored in English; these map them to keys under actions.direct */
const SKILL_KEYS: Record<string, string> = {
  'Electrician': 'electrician', 'Software Engineer': 'softwareEngineer', 'Heavy Equipment Operator': 'heavyEquipment',
  'Legal Advisor': 'legalAdvisor', 'Builder': 'builder', 'Environmental Scientist': 'environmentalScientist', 'Organiser': 'organiser'
};
const STATUS_KEYS: Record<TaskStatus, string> = {
  'Open': 'open', 'Funded': 'funded', 'In Progress': 'inProgress', 'Verification': 'verification', 'Completed': 'completed'
};

function safeUrl(value: string): string | null {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null;
  } catch {
    return null;
  }
}

@Component({
  selector: 'app-direct-action',
  imports: [TranslocoDirective, DecimalPipe],
  styleUrl: './actions-shared.css',
  styles: [`
    .board { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(250px, 1fr); gap: 12px; overflow-x: auto; padding-bottom: 6px; }
    .column { display: grid; gap: 10px; align-content: start; padding: 10px; border: 1px solid var(--border); border-radius: 12px; background: var(--bg); }
    .column h5 { margin: 0; font-size: 13px; text-transform: uppercase; letter-spacing: .06em; color: var(--muted); }
    .column .item { background: var(--card); }
    .gallery { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 12px; }
    .gallery img { width: 100%; aspect-ratio: 4 / 3; object-fit: cover; border-radius: 8px; border: 1px solid var(--border); background: var(--bg); }
    .ba { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
    .ba figcaption { font-size: 11px; color: var(--muted); text-transform: uppercase; letter-spacing: .05em; }
    .ba figure { margin: 0; display: grid; gap: 4px; }
    .alloc { display: flex; align-items: center; gap: 10px; }
    .alloc output { min-width: 2ch; text-align: center; font-weight: 700; }
  `],
  template: `
    <ng-container *transloco="let t; currentLang as lang">
    <section class="feature" aria-labelledby="da-propose">
      <header>
        <h4 id="da-propose">{{ t('actions.direct.proposeTitle') }}</h4>
        <p class="muted">{{ t('actions.direct.proposeLead') }}</p>
      </header>
      <form class="form-grid" (submit)="addTask($event)">
        <label class="field wide">{{ t('actions.direct.taskTitle') }} <input name="title" required maxlength="200"></label>
        <fieldset class="wide" style="border:none;padding:0;margin:0">
          <legend class="muted" style="margin-bottom:6px;font-weight:600">{{ t('actions.direct.skillsRequired') }}</legend>
          <div class="tags">
            @for (s of skills; track s) { <label class="check"><input type="checkbox" name="skills" [value]="s"> {{ t('actions.direct.skills.' + skillKeys[s]) }}</label> }
          </div>
        </fieldset>
        <label class="field">{{ t('actions.direct.cost') }} <input name="cost" type="number" min="0" step="1" required></label>
        <label class="field">{{ t('actions.direct.location') }} <input name="location" maxlength="200" [placeholder]="t('actions.direct.locationPlaceholder')"></label>
        <label class="field wide">{{ t('actions.direct.milestones') }} <textarea name="milestones" rows="3" required></textarea></label>
        <div class="btn-row wide"><button class="abtn primary" type="submit">{{ t('actions.direct.addTask') }}</button></div>
      </form>
    </section>

    <section class="feature" aria-labelledby="da-board">
      <header>
        <h4 id="da-board">{{ t('actions.direct.boardTitle') }}</h4>
        <p class="muted">{{ t('actions.direct.boardLead') }}</p>
      </header>
      <div class="tags" role="group" [attr.aria-label]="t('actions.direct.filterBySkill')">
        <span class="muted" style="align-self:center">{{ t('actions.direct.skillMatcher') }}</span>
        @for (s of skills; track s) {
          <button type="button" class="abtn sm" [class.primary]="filter().has(s)" [attr.aria-pressed]="filter().has(s)" (click)="toggleFilter(s)">{{ t('actions.direct.skills.' + skillKeys[s]) }}</button>
        }
        @if (filter().size > 0) { <button type="button" class="abtn sm quiet" (click)="filter.set(emptySet())">{{ t('actions.direct.clear') }}</button> }
      </div>
      @if (tasks().length === 0) {
        <div class="empty">{{ t('actions.direct.noTasks') }}</div>
      } @else {
        <div class="board">
          @for (col of columns; track col) {
            @let colLabel = t('actions.direct.status.' + statusKeys[col]);
            <div class="column" role="group" [attr.aria-label]="colLabel">
              <h5>{{ colLabel }} ({{ inColumn(col).length }})</h5>
              @for (task of inColumn(col); track task.id) {
                <div class="item">
                  <span class="item-title">{{ task.title }}</span>
                  @if (task.approval === 'Pending') { <span class="tag warn">{{ t('actions.common.underApproval') }}</span> }
                  @if (task.location) { <span class="muted">📍 {{ task.location }}</span> }
                  <div class="tags">@for (s of task.skills; track s) { <span class="tag">{{ skillKeys[s] ? t('actions.direct.skills.' + skillKeys[s]) : s }}</span> }</div>
                  <div class="progress" role="progressbar" [attr.aria-valuenow]="pct(task)" aria-valuemin="0" aria-valuemax="100"><span [style.width.%]="pct(task)"></span></div>
                  <span class="muted">{{ t('actions.direct.fundedOf', { funded: (task.funded | number:'1.0-0':lang), cost: (task.cost | number:'1.0-0':lang) }) }}</span>

                  @if (task.status === 'Open' || task.status === 'Funded') {
                    <div class="btn-row">
                      @for (option of options(task); track option.amount) {
                        <button class="abtn sm" type="button" [disabled]="task.approval !== 'Approved'"
                                [attr.title]="task.approval === 'Approved' ? null : t('actions.direct.fundingOpensTitle')"
                                (click)="fund(task, option.amount)">{{ option.rest ? t('actions.common.fundRest', { amount: option.amount }) : '+ ' + option.amount }}</button>
                      } @empty {
                        <span class="muted">{{ t('actions.common.fullyFunded') }}</span>
                      }
                    </div>
                    @if (task.approval === 'Pending') {
                      <span class="muted">{{ t('actions.direct.fundingDisabled') }}</span>
                    }
                  }
                  @if (task.status === 'Funded' || (task.status === 'In Progress' && !task.applied)) {
                    <details>
                      <summary>{{ t(task.applicationCount === 1 ? 'actions.direct.applySummaryOne' : 'actions.direct.applySummaryOther', { count: task.applicationCount }) }}</summary>
                      <form class="form-grid" style="margin-top:8px" (submit)="apply($event, task)">
                        <label class="field wide">{{ t('actions.direct.coverNote') }} <textarea name="note" rows="2" required maxlength="1000"></textarea></label>
                        <label class="field">{{ t('actions.direct.availability') }} <input name="availability" required maxlength="200" [placeholder]="t('actions.direct.availabilityPlaceholder')"></label>
                        <label class="field">{{ t('actions.direct.tools') }} <input name="tools" maxlength="200"></label>
                        <div class="btn-row wide"><button class="abtn primary sm" type="submit">{{ t('actions.direct.applyAndStart') }}</button></div>
                      </form>
                    </details>
                  }
                  @if (task.status === 'In Progress' && (task.applied || canRemove(task.ownerId))) {
                    <details>
                      <summary>{{ t('actions.direct.submitCompletion') }}</summary>
                      <form class="form-grid" style="margin-top:8px" (submit)="complete($event, task)">
                        <label class="field wide">{{ t('actions.direct.beforeLink') }} <input name="before" type="url" required maxlength="500"></label>
                        <label class="field wide">{{ t('actions.direct.afterLink') }} <input name="after" type="url" required maxlength="500"></label>
                        <label class="field wide">{{ t('actions.direct.whatWasDone') }} <textarea name="note" rows="2" required maxlength="1000"></textarea></label>
                        <fieldset class="wide" style="border:none;padding:0;margin:0">
                          <legend class="muted" style="font-weight:600">{{ t('actions.direct.milestonesCompleted') }}</legend>
                          @for (m of task.milestones; track m) { <label class="check"><input type="checkbox" name="milestone"> {{ m }}</label> }
                        </fieldset>
                        <label class="field wide">{{ t('actions.direct.receipts') }} <input name="receipts" type="file" multiple></label>
                        <div class="btn-row wide"><button class="abtn primary sm" type="submit">{{ t('actions.direct.sendForVerification') }}</button></div>
                      </form>
                    </details>
                  }
                  @if (task.status === 'Verification') {
                    <span class="notice">{{ t('actions.direct.waitingAuditors') }}</span>
                  }
                  @if (canRemove(task.ownerId)) { <button class="abtn sm quiet" type="button" (click)="removeTask(task)">{{ t('actions.common.remove') }}</button> }
                </div>
              }
            </div>
          }
        </div>
      }
    </section>

    <section class="feature" aria-labelledby="da-gallery">
      <header>
        <h4 id="da-gallery">{{ t('actions.direct.galleryTitle') }}</h4>
        <p class="muted">{{ t('actions.direct.galleryLead') }}</p>
      </header>
      @if (proofs().length === 0) {
        <div class="empty">{{ t('actions.direct.nothingSubmitted') }}</div>
      } @else {
        <div class="gallery">
          @for (task of proofs(); track task.id) {
            <article class="item">
              <span class="item-title">{{ task.title }}</span>
              <div class="ba">
                @if (safe(task.proof!.beforeUrl); as before) { <figure><img [src]="before" [alt]="t('actions.direct.beforeAlt', { title: task.title })" referrerpolicy="no-referrer" loading="lazy"><figcaption>{{ t('actions.direct.before') }}</figcaption></figure> }
                @if (safe(task.proof!.afterUrl); as after) { <figure><img [src]="after" [alt]="t('actions.direct.afterAlt', { title: task.title })" referrerpolicy="no-referrer" loading="lazy"><figcaption>{{ t('actions.direct.after') }}</figcaption></figure> }
              </div>
              <span class="muted">{{ task.proof!.note }}</span>
              <span class="muted">{{ t('actions.direct.proofInfo', { done: task.proof!.milestonesDone, total: task.milestones.length, receipts: task.proof!.receipts }) }} · <strong>{{ t('actions.direct.status.' + statusKeys[task.status]) }}</strong></span>
            </article>
          }
        </div>
      }
    </section>

    <section class="feature" aria-labelledby="da-budget">
      <header>
        <h4 id="da-budget">{{ t('actions.direct.budgetTitle') }}</h4>
        <p class="muted">{{ t('actions.direct.budgetLead', { credits: credits }) }}</p>
      </header>
      <div class="stats">
        <div class="stat-box"><strong>{{ creditsLeft() }}</strong><span>{{ t('actions.direct.creditsLeft') }}</span></div>
        <div class="stat-box"><strong>{{ creditsUsed() }}</strong><span>{{ t('actions.direct.creditsUsed') }}</span></div>
      </div>
      @if (votable().length === 0) {
        <div class="empty">{{ t('actions.direct.noVotable') }}</div>
      } @else {
        <ul class="list">
          @for (task of votable(); track task.id) {
            <li class="item">
              <div class="item-head">
                <span class="item-title">{{ task.title }}</span>
                <div class="alloc">
                  <button class="abtn sm" type="button" [attr.aria-label]="t('actions.direct.removeVote', { title: task.title })" [disabled]="votes(task) === 0" (click)="vote(task, -1)">−</button>
                  <output [attr.aria-label]="t('actions.direct.votesFor', { title: task.title })">{{ votes(task) }}</output>
                  <button class="abtn sm" type="button" [attr.aria-label]="t('actions.direct.addVote', { title: task.title })" [disabled]="!canAdd(task)" (click)="vote(task, 1)">+</button>
                </div>
              </div>
              <span class="muted">{{ t('actions.direct.voteCost', { cost: votes(task) * votes(task), next: 2 * votes(task) + 1 }) }}</span>
            </li>
          }
        </ul>
      }
    </section>
    </ng-container>
  `
})
export class DirectAction {
  readonly challengeId = input<number | null>(null);

  private readonly store = inject(ActionsStore);
  private readonly guard = inject(AuthGuardService);
  private readonly dialog = inject(MatDialog);

  readonly skills = SKILLS;
  readonly columns = COLUMNS;
  readonly credits = VOICE_CREDITS;
  readonly skillKeys = SKILL_KEYS;
  readonly statusKeys = STATUS_KEYS;
  readonly filter = signal<Set<string>>(new Set());

  readonly tasks = computed(() => this.store.data().tasks);
  readonly proofs = computed(() => this.tasks().filter(t => t.proof !== null));
  readonly votable = computed(() => this.tasks().filter(t => t.approval === 'Approved' && (t.status === 'Open' || t.status === 'Funded')));
  readonly creditsUsed = computed(() => {
    const allocation = this.store.data().allocation;
    return this.tasks().reduce((sum, t) => sum + (allocation[t.id] ?? 0) ** 2, 0);
  });
  readonly creditsLeft = computed(() => VOICE_CREDITS - this.creditsUsed());

  emptySet(): Set<string> { return new Set(); }

  toggleFilter(skill: string): void {
    const next = new Set(this.filter());
    if (!next.delete(skill)) next.add(skill);
    this.filter.set(next);
  }

  inColumn(status: TaskStatus): CivicTask[] {
    const wanted = this.filter();
    return this.tasks().filter(t =>
      t.status === status && (wanted.size === 0 || t.skills.some(s => wanted.has(s))));
  }

  pct(t: CivicTask): number {
    return t.cost > 0 ? Math.min(100, Math.round((t.funded / t.cost) * 100)) : 100;
  }

  options(t: CivicTask): DonationOption[] {
    return donationOptions(t.cost - t.funded, QUICK_AMOUNTS);
  }

  safe(url: string): string | null { return safeUrl(url); }

  votes(t: CivicTask): number { return this.store.data().allocation[t.id] ?? 0; }

  canAdd(t: CivicTask): boolean {
    const v = this.votes(t);
    return (v + 1) ** 2 - v ** 2 <= this.creditsLeft();
  }

  async vote(t: CivicTask, delta: 1 | -1): Promise<void> {
    if (delta === 1 && !this.canAdd(t)) return;
    if (!this.guard.requireAuth('authRequired.allocateYourBudgetVotes')) return;
    const current = this.store.data().allocation;
    // Only send votes for tasks that still exist
    const votes: Record<string, number> = {};
    for (const task of this.tasks()) votes[task.id] = current[task.id] ?? 0;
    votes[t.id] = Math.max(0, votes[t.id] + delta);
    await this.store.create('allocation', { votes });
  }

  canRemove(ownerId: number | null): boolean {
    return this.store.canRemove(ownerId);
  }

  private fields(event: Event): { form: HTMLFormElement; data: FormData } {
    event.preventDefault();
    const form = event.target as HTMLFormElement;
    return { form, data: new FormData(form) };
  }

  async addTask(event: Event): Promise<void> {
    const { form, data } = this.fields(event);
    if (!this.guard.requireAuth('authRequired.proposeATask')) return;
    const ok = await this.store.create('task', {
      title: String(data.get('title')).trim(),
      skills: data.getAll('skills').map(String),
      cost: Math.max(0, Math.round(Number(data.get('cost')) || 0)),
      milestones: String(data.get('milestones')).split('\n').map(s => s.trim()).filter(Boolean),
      location: String(data.get('location') ?? '').trim()
    });
    if (ok) form.reset();
  }

  async removeTask(t: CivicTask): Promise<void> {
    await this.store.remove(t.id);
  }

  fund(t: CivicTask, amount: number): void {
    if (t.approval !== 'Approved') return;
    if (!this.guard.requireAuth('authRequired.fundThisTask')) return;
    const challengeId = this.challengeId();
    const data: DonationModalData = {
      amount,
      label: t.location ? `${t.title} (${t.location})` : t.title,
      context: challengeId === null ? undefined : {
        challengeId,
        actionKey: 'direct',
        targetId: String(t.id),
        targetTitle: t.title,
        targetLocation: t.location || undefined
      }
    };
    this.dialog
      .open<DonationModalComponent, DonationModalData, DonationModalResult>(DonationModalComponent, { data, width: '520px', maxWidth: '90vw' })
      .afterClosed()
      .subscribe(result => {
        if (result?.paid) void this.store.reload(challengeId);
      });
  }

  async apply(event: Event, t: CivicTask): Promise<void> {
    const { data } = this.fields(event);
    if (!this.guard.requireAuth('authRequired.applyForThisTask')) return;
    await this.store.create('application', {
      note: String(data.get('note')).trim(),
      availability: String(data.get('availability')).trim(),
      tools: String(data.get('tools') ?? '').trim()
    }, t.id);
  }

  async complete(event: Event, t: CivicTask): Promise<void> {
    const { data } = this.fields(event);
    const before = safeUrl(String(data.get('before')));
    const after = safeUrl(String(data.get('after')));
    if (!before || !after) return;
    if (!this.guard.requireAuth('authRequired.submitCompletionProof')) return;
    const receipts = data.getAll('receipts').filter(f => f instanceof File && f.size > 0).length;
    await this.store.create('proof', {
      beforeUrl: before,
      afterUrl: after,
      note: String(data.get('note')).trim(),
      milestonesDone: data.getAll('milestone').length,
      receipts
    }, t.id);
  }
}
