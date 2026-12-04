import { Component, computed, inject, input, output, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { AuthGuardService } from '../../shared/services/auth-guard.service';
import { AuthService } from '../../shared/services/auth.service';
import { ActionsStore, BillAmendment, BillDraft, Representative } from './actions.store';

import { TranslocoService, TranslocoDirective } from '@jsverse/transloco';
interface DiffPart { kind: 'same' | 'added' | 'removed'; text: string; }

/** Word-level diff via longest common subsequence. Fine for clause-sized text. */
function wordDiff(before: string, after: string): DiffPart[] {
  const a = before.split(/\s+/).filter(Boolean);
  const b = after.split(/\s+/).filter(Boolean);
  const lcs: number[][] = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }
  const parts: DiffPart[] = [];
  const push = (kind: DiffPart['kind'], text: string) => {
    const last = parts[parts.length - 1];
    if (last && last.kind === kind) last.text += ' ' + text;
    else parts.push({ kind, text });
  };
  let i = 0, j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { push('same', a[i]); i++; j++; }
    else if (lcs[i + 1][j] >= lcs[i][j + 1]) { push('removed', a[i]); i++; }
    else { push('added', b[j]); j++; }
  }
  while (i < a.length) push('removed', a[i++]);
  while (j < b.length) push('added', b[j++]);
  return parts;
}

@Component({
  selector: 'app-policy-lobbying',
  styleUrl: './actions-shared.css',
  styles: [`
    .diff { margin: 0; padding: 10px 12px; border: 1px solid var(--border); border-radius: 8px; background: var(--bg); font-size: 14px; line-height: 1.6; }
    ins { background: color-mix(in srgb, #22c55e 25%, transparent); text-decoration: none; border-radius: 3px; padding: 0 2px; }
    del { background: color-mix(in srgb, #ef4444 25%, transparent); border-radius: 3px; padding: 0 2px; }
  `],
  imports: [TranslocoDirective],
  template: `
    <ng-container *transloco="let t">
    <section class="feature" aria-labelledby="pl-studio">
      <header>
        <h4 id="pl-studio">{{ t('actions.policy.studioTitle') }}</h4>
        <p class="muted">{{ t('actions.policy.studioLead') }}</p>
      </header>
      <div class="btn-row">
        <button class="abtn sm" type="button" (click)="openDraft.emit()">{{ t('actions.policy.startFromDraft') }}</button>
      </div>
      <div class="form-grid">
        <label class="field wide">{{ t('actions.policy.policyTitle') }}
          <input maxlength="200" [value]="bill().title" (change)="setField('title', $any($event.target).value)">
        </label>
        <label class="field wide">{{ t('actions.policy.intent') }}
          <textarea rows="3" maxlength="2000" [value]="bill().intent" (change)="setField('intent', $any($event.target).value)"></textarea>
        </label>
      </div>

      <h5 style="margin:6px 0 0">{{ t('actions.policy.amendmentsTitle') }}</h5>
      @for (a of bill().amendments; track a.id) {
        <div class="item">
          <div class="item-head"><span class="item-title">{{ a.section }}</span>
            <button class="abtn sm quiet" type="button" (click)="removeAmendment(a)">{{ t('actions.common.remove') }}</button></div>
          <p class="diff" [attr.aria-label]="t('actions.policy.changesLabel')">
            @for (p of diff(a); track $index) {
              @switch (p.kind) {
                @case ('added') { <ins>{{ p.text }}</ins>{{ ' ' }} }
                @case ('removed') { <del>{{ p.text }}</del>{{ ' ' }} }
                @default { {{ p.text }}{{ ' ' }} }
              }
            }
          </p>
        </div>
      }
      <form class="form-grid" (submit)="addAmendment($event)">
        <label class="field wide">{{ t('actions.policy.section') }} <input name="section" required maxlength="200" [placeholder]="t('actions.policy.sectionPlaceholder')"></label>
        <label class="field">{{ t('actions.policy.oldText') }} <textarea name="oldText" rows="3" maxlength="5000" [placeholder]="t('actions.policy.oldTextPlaceholder')"></textarea></label>
        <label class="field">{{ t('actions.policy.newText') }} <textarea name="newText" rows="3" required maxlength="5000"></textarea></label>
        <div class="btn-row wide"><button class="abtn" type="submit">{{ t('actions.policy.addAmendment') }}</button></div>
      </form>

      <div class="form-grid">
        <label class="field wide">{{ t('actions.policy.impact') }}
          <textarea rows="3" maxlength="5000" [value]="bill().impact" (change)="setField('impact', $any($event.target).value)" [placeholder]="t('actions.policy.impactPlaceholder')"></textarea>
        </label>
        <label class="field wide">{{ t('actions.policy.citations') }}
          <textarea rows="3" maxlength="5000" [value]="bill().citations" (change)="setField('citations', $any($event.target).value)"></textarea>
        </label>
      </div>
      <div class="btn-row">
        <button class="abtn primary" type="button" (click)="copyBill()">{{ billCopied() ? t('actions.common.copied') : t('actions.policy.copyMarkdown') }}</button>
        <button class="abtn quiet" type="button" (click)="clearBill()">{{ t('actions.policy.clearDraft') }}</button>
      </div>
    </section>

    <section class="feature" aria-labelledby="pl-reps">
      <header>
        <h4 id="pl-reps">{{ t('actions.policy.repsTitle') }}</h4>
        <p class="muted">{{ t('actions.policy.repsLead') }}</p>
      </header>
      @if (reps().length > 0) {
        <ul class="list">
          @for (r of reps(); track r.id) {
            <li class="item">
              <div class="item-head"><span class="item-title">{{ r.name }}</span><span class="tag">{{ r.office }}</span></div>
              <span class="muted">{{ r.email || t('actions.policy.noEmail') }} · {{ r.phone || t('actions.policy.noPhone') }}</span>
              <div class="btn-row"><button class="abtn sm quiet" type="button" (click)="removeRep(r)">{{ t('actions.common.remove') }}</button></div>
            </li>
          }
        </ul>
      }
      <form class="form-grid" (submit)="addRep($event)">
        <label class="field">{{ t('actions.policy.name') }} <input name="name" required maxlength="200"></label>
        <label class="field">{{ t('actions.policy.office') }} <input name="office" required maxlength="200" [placeholder]="t('actions.policy.officePlaceholder')"></label>
        <label class="field">{{ t('actions.policy.email') }} <input name="email" type="email" maxlength="200"></label>
        <label class="field">{{ t('actions.policy.phone') }} <input name="phone" type="tel" maxlength="50"></label>
        <div class="btn-row wide"><button class="abtn" type="submit">{{ t('actions.policy.addRep') }}</button></div>
      </form>
    </section>

    <section class="feature" aria-labelledby="pl-dispatch">
      <header>
        <h4 id="pl-dispatch">{{ t('actions.policy.campaignTitle') }}</h4>
        <p class="muted">{{ t('actions.policy.campaignLead') }}</p>
      </header>
      <div class="form-grid">
        <label class="field">{{ t('actions.policy.representative') }}
          <select [value]="repId() ?? ''" (change)="repId.set($any($event.target).value ? +$any($event.target).value : null)">
            <option value="">{{ t('actions.common.choose') }}</option>
            @for (r of reps(); track r.id) { <option [value]="r.id">{{ r.name }} ({{ r.office }})</option> }
          </select>
        </label>
        <label class="field">{{ t('actions.policy.postalCode') }}
          <input maxlength="20" [value]="postalCode()" (change)="setPostal($any($event.target).value)" autocomplete="postal-code">
        </label>
        <label class="field wide">{{ t('actions.policy.messageEditable') }}
          <textarea rows="8" [value]="message()" (input)="messageOverride.set($any($event.target).value)"></textarea>
        </label>
      </div>
      <div class="btn-row">
        <a class="abtn primary" [href]="mailto()" (click)="log('email')">{{ t('actions.common.openInEmail') }}</a>
        @if (selectedRep()?.phone; as phone) { <a class="abtn" [href]="'tel:' + phone" (click)="log('call')">{{ t('actions.policy.call') }}</a> }
        <button class="abtn" type="button" (click)="copyMessage()">{{ copied() ? t('actions.common.copied') : t('actions.policy.copyMessage') }}</button>
        <button class="abtn" type="button" (click)="log('mail')">{{ t('actions.policy.postedLetter') }}</button>
        @if (messageOverride() !== null) { <button class="abtn quiet" type="button" (click)="messageOverride.set(null)">{{ t('actions.common.resetText') }}</button> }
      </div>
      <div class="stats" [attr.aria-label]="t('actions.policy.yourOutreach')">
        <div class="stat-box"><strong>{{ outreach().email }}</strong><span>{{ t('actions.policy.emailsStarted') }}</span></div>
        <div class="stat-box"><strong>{{ outreach().call }}</strong><span>{{ t('actions.policy.callsStarted') }}</span></div>
        <div class="stat-box"><strong>{{ outreach().mail }}</strong><span>{{ t('actions.policy.lettersPosted') }}</span></div>
      </div>
    </section>
    </ng-container>
  `
})
export class PolicyLobbying {
  private readonly transloco = inject(TranslocoService);
  readonly challengeTitle = input('');
  readonly openDraft = output<void>();

  private readonly store = inject(ActionsStore);
  private readonly guard = inject(AuthGuardService);
  private readonly auth = inject(AuthService);

  readonly bill = computed(() => this.store.data().bill);
  readonly reps = computed(() => this.store.data().reps);
  readonly postalCode = computed(() => this.store.data().outreach.postalCode);
  readonly outreach = computed(() => this.store.data().outreach);

  readonly repId = signal<number | null>(null);
  readonly messageOverride = signal<string | null>(null);
  readonly copied = signal(false);
  readonly billCopied = signal(false);

  readonly selectedRep = computed(() => this.reps().find(r => r.id === this.repId()) ?? null);
  /** The message text follows the interface language */
  private readonly lang = toSignal(this.transloco.langChanges$, { initialValue: this.transloco.getActiveLang() });
  readonly message = computed(() => this.messageOverride() ?? this.defaultMessage());

  diff(a: BillAmendment): DiffPart[] { return wordDiff(a.oldText, a.newText); }

  /** The draft is one personal entry; every change saves the whole draft */
  private async saveBill(next: BillDraft): Promise<boolean> {
    if (!this.guard.requireAuth('authRequired.saveYourPolicyDraft')) return false;
    return (await this.store.create('bill_draft', {
      title: next.title, intent: next.intent, impact: next.impact, citations: next.citations,
      amendments: next.amendments.map(({ section, oldText, newText }) => ({ section, oldText, newText }))
    })) !== null;
  }

  async setField(field: 'title' | 'intent' | 'impact' | 'citations', value: string): Promise<void> {
    await this.saveBill({ ...this.bill(), [field]: value.trim() });
  }

  async addAmendment(event: Event): Promise<void> {
    event.preventDefault();
    const form = event.target as HTMLFormElement;
    const data = new FormData(form);
    const amendment: BillAmendment = {
      id: this.bill().amendments.length,
      section: String(data.get('section')).trim(),
      oldText: String(data.get('oldText') ?? '').trim(),
      newText: String(data.get('newText')).trim()
    };
    const ok = await this.saveBill({ ...this.bill(), amendments: [...this.bill().amendments, amendment] });
    if (ok) form.reset();
  }

  async removeAmendment(a: BillAmendment): Promise<void> {
    await this.saveBill({ ...this.bill(), amendments: this.bill().amendments.filter(x => x.id !== a.id) });
  }

  async clearBill(): Promise<void> {
    await this.saveBill({ title: '', intent: '', amendments: [], impact: '', citations: '' });
  }

  private billMarkdown(): string {
    const b = this.bill();
    const tr = (key: string) => this.transloco.translate(`actions.policy.markdown.${key}`);
    const amendments = b.amendments.map(a =>
      `### ${a.section}\n\n${a.oldText ? `**${tr('currentText')}:** ${a.oldText}\n\n` : ''}**${tr('proposedText')}:** ${a.newText}`).join('\n\n');
    return [`# ${b.title || tr('untitled')}`, `## ${tr('intent')}\n\n${b.intent}`, `## ${tr('amendments')}\n\n${amendments}`,
      `## ${tr('impact')}\n\n${b.impact}`, `## ${tr('citations')}\n\n${b.citations}`].join('\n\n');
  }

  async copyBill(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.billMarkdown());
      this.billCopied.set(true);
      setTimeout(() => this.billCopied.set(false), 2000);
    } catch { /* clipboard blocked */ }
  }

  async addRep(event: Event): Promise<void> {
    event.preventDefault();
    const form = event.target as HTMLFormElement;
    const data = new FormData(form);
    if (!this.guard.requireAuth('authRequired.saveARepresentative')) return;
    const ok = await this.store.create('representative', {
      name: String(data.get('name')).trim(),
      office: String(data.get('office')).trim(),
      email: String(data.get('email') ?? '').trim(),
      phone: String(data.get('phone') ?? '').trim()
    });
    if (ok) form.reset();
  }

  async removeRep(r: Representative): Promise<void> {
    if (await this.store.remove(r.id) && this.repId() === r.id) this.repId.set(null);
  }

  async setPostal(value: string): Promise<void> {
    if (!this.guard.requireAuth('authRequired.saveYourPostalCode')) return;
    await this.store.create('outreach', { ...this.outreach(), postalCode: value.trim() });
  }

  private defaultMessage(): string {
    const lang = this.lang();
    const tr = (key: string, params = {}) => this.transloco.translate(`actions.policy.message.${key}`, params, lang);
    const rep = this.selectedRep();
    const postal = this.postalCode();
    return tr('body', {
      name: rep ? rep.name : tr('representativeFallback'),
      postal: postal ? tr('postalPart', { postal }) : '',
      topic: this.challengeTitle() || tr('topicFallback'),
      sender: this.auth.currentUser()?.displayName ?? ''
    }).trimEnd();
  }

  mailto(): string {
    const subject = encodeURIComponent(this.transloco.translate('actions.policy.message.subject', {
      topic: this.challengeTitle() || this.transloco.translate('actions.policy.message.subjectFallback')
    }));
    const to = this.selectedRep()?.email ?? '';
    return `mailto:${encodeURIComponent(to)}?subject=${subject}&body=${encodeURIComponent(this.message())}`;
  }

  async copyMessage(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.message());
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 2000);
    } catch { /* clipboard blocked */ }
  }

  async log(kind: 'email' | 'call' | 'mail'): Promise<void> {
    if (!this.guard.requireAuth('authRequired.logYourOutreach')) return;
    const current = this.outreach();
    await this.store.create('outreach', { ...current, [kind]: current[kind] + 1 });
  }
}
