import { Component, computed, inject, input, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { AuthGuardService } from '../../shared/services/auth-guard.service';
import { AuthService } from '../../shared/services/auth.service';
import { ActionsStore, EconPledge, EconTarget } from './actions.store';

import { TranslocoService, TranslocoDirective } from '@jsverse/transloco';
/** Pledge durations are stored in English; these map them to keys under actions.economic.durations */
const DURATION_KEYS: Record<string, string> = {
  '1 month': 'oneMonth', '3 months': 'threeMonths', '6 months': 'sixMonths', 'Until demands are met': 'untilMet'
};

@Component({
  selector: 'app-economic-pressure',
  imports: [TranslocoDirective, DecimalPipe],
  styleUrl: './actions-shared.css',
  template: `
    <ng-container *transloco="let t; currentLang as lang">
    <section class="feature" aria-labelledby="eco-impact">
      <header>
        <h4 id="eco-impact">{{ t('actions.economic.impactTitle') }}</h4>
        <p class="muted">{{ t('actions.economic.impactLead') }}</p>
      </header>
      <div class="stats">
        <div class="stat-box"><strong>{{ pledges().length }}</strong><span>{{ t('actions.economic.yourPledges') }}</span></div>
        <div class="stat-box"><strong>{{ monthlyTotal() | number:'1.0-0':lang }}</strong><span>{{ t('actions.economic.perMonth') }}</span></div>
        <div class="stat-box"><strong>{{ coveredBrands() }}</strong><span>{{ t('actions.economic.brandsCovered') }}</span></div>
      </div>
    </section>

    <section class="feature" aria-labelledby="eco-targets">
      <header>
        <h4 id="eco-targets">{{ t('actions.economic.targetsTitle') }}</h4>
        <p class="muted">{{ t('actions.economic.targetsLead') }}</p>
      </header>
      @if (targets().length === 0) {
        <div class="empty">{{ t('actions.economic.noTargets') }}</div>
      } @else {
        <ul class="list">
          @for (tg of targets(); track tg.id) {
            <li class="item">
              <div class="item-head">
                <span class="item-title">{{ tg.brand }}</span>
                <span class="tag">{{ t('actions.economic.parent', { parent: tg.parent || t('actions.economic.unknownParent') }) }}</span>
              </div>
              @if (tg.subsidiaries.length > 0) {
                <div class="tags" [attr.aria-label]="t('actions.economic.subBrands')">
                  @for (s of tg.subsidiaries; track s.name) {
                    <a class="tag warn" [href]="s.citation" target="_blank" rel="noopener noreferrer" [title]="t('actions.economic.sourceUnverified')">{{ s.name }}</a>
                  }
                </div>
              }
              @if (tg.alternative; as alt) {
                <div class="two-col" role="group" [attr.aria-label]="t('actions.economic.compare', { brand: tg.brand, alternative: alt.name })">
                  <div class="item"><span class="muted">{{ t('actions.economic.insteadOf') }}</span><span class="item-title">{{ tg.brand }}</span></div>
                  <div class="item"><span class="muted">{{ t('actions.economic.try') }}</span><span class="item-title">{{ alt.name }}</span>@if (alt.note) { <span class="muted">{{ alt.note }}</span> }</div>
                </div>
              }
              <div class="btn-row">
                <button class="abtn sm" type="button" (click)="selected.set(tg.id)">{{ t('actions.economic.pledgeOnTarget') }}</button>
                @if (canRemove(tg.ownerId)) { <button class="abtn sm quiet" type="button" (click)="removeTarget(tg)">{{ t('actions.common.remove') }}</button> }
              </div>
            </li>
          }
        </ul>
      }
      <details>
        <summary>{{ t('actions.economic.addTargetSummary') }}</summary>
        <form class="form-grid" style="margin-top:10px" (submit)="addTarget($event)">
          <label class="field">{{ t('actions.economic.brand') }} <input name="brand" required maxlength="200"></label>
          <label class="field">{{ t('actions.economic.parentCompany') }} <input name="parent" maxlength="200"></label>
          <label class="field">{{ t('actions.economic.altName') }} <input name="altName" maxlength="200" [placeholder]="t('actions.economic.altNamePlaceholder')"></label>
          <label class="field">{{ t('actions.economic.altNote') }} <input name="altNote" maxlength="500"></label>
          <div class="btn-row wide"><button class="abtn primary" type="submit">{{ t('actions.economic.addTarget') }}</button></div>
        </form>
      </details>
    </section>

    <section class="feature" aria-labelledby="eco-pledge">
      <header>
        <h4 id="eco-pledge">{{ t('actions.economic.pledgeTitle') }}</h4>
        <p class="muted">{{ t('actions.economic.pledgeLead') }}</p>
      </header>
      @if (targets().length === 0) {
        <div class="empty">{{ t('actions.economic.addTargetFirst') }}</div>
      } @else {
        <form class="form-grid" (submit)="addPledge($event)">
          <label class="field">{{ t('actions.economic.brand') }}
            <select name="targetId" required [value]="selected() ?? ''">
              <option value="">{{ t('actions.common.choose') }}</option>
              @for (tg of targets(); track tg.id) { <option [value]="tg.id" [selected]="selected() === tg.id">{{ tg.brand }}</option> }
            </select>
          </label>
          <label class="field">{{ t('actions.economic.type') }}
            <select name="kind"><option value="boycott">{{ t('actions.economic.boycott') }}</option><option value="buycott">{{ t('actions.economic.buycottOption') }}</option></select>
          </label>
          <label class="field">{{ t('actions.economic.monthly') }} <input name="monthly" type="number" min="0" step="1" required></label>
          <label class="field">{{ t('actions.economic.duration') }}
            <select name="duration">
              @for (d of durations; track d) { <option [value]="d">{{ t('actions.economic.durations.' + durationKeys[d]) }}</option> }
            </select>
          </label>
          <label class="field wide">{{ t('actions.economic.alternativeVendor') }} <input name="alternative" maxlength="200"></label>
          <div class="btn-row wide"><button class="abtn primary" type="submit">{{ t('actions.economic.pledge') }}</button></div>
        </form>
        @if (pledges().length > 0) {
          <ul class="list">
            @for (p of pledges(); track p.id) {
              <li class="item">
                <div class="item-head">
                  <span class="item-title">{{ t(p.kind === 'boycott' ? 'actions.economic.boycott' : 'actions.economic.buycott') }}: {{ brandName(p.targetId) }}</span>
                  <button class="abtn sm quiet" type="button" (click)="removePledge(p)">{{ t('actions.common.withdraw') }}</button>
                </div>
                <span class="muted">{{ t('actions.economic.perMonthShort', { amount: (p.monthly | number:'1.0-0':lang) }) }} · {{ durationKeys[p.duration] ? t('actions.economic.durations.' + durationKeys[p.duration]) : p.duration }}@if (p.alternative) { · {{ t('actions.economic.switchingTo', { vendor: p.alternative }) }} }</span>
                @if (subsOf(p.targetId).length > 0) { <span class="muted">{{ t('actions.economic.alsoCovers', { brands: subsOf(p.targetId).join(', ') }) }}</span> }
              </li>
            }
          </ul>
        }
      }
    </section>

    <section class="feature" aria-labelledby="eco-map">
      <header>
        <h4 id="eco-map">{{ t('actions.economic.mapTitle') }}</h4>
        <p class="muted">{{ t('actions.economic.mapLead') }}</p>
      </header>
      @if (targets().length === 0) {
        <div class="empty">{{ t('actions.economic.addTargetFirst') }}</div>
      } @else {
        <form class="form-grid" (submit)="addSubsidiary($event)">
          <label class="field">{{ t('actions.economic.target') }}
            <select name="targetId" required>
              <option value="">{{ t('actions.common.choose') }}</option>
              @for (tg of targets(); track tg.id) { <option [value]="tg.id">{{ tg.brand }}</option> }
            </select>
          </label>
          <label class="field">{{ t('actions.economic.subBrand') }} <input name="name" required maxlength="200"></label>
          <label class="field wide">{{ t('actions.economic.citation') }} <input name="citation" type="url" required maxlength="500" [placeholder]="t('actions.economic.citationPlaceholder')"></label>
          <div class="btn-row wide"><button class="abtn primary" type="submit">{{ t('actions.economic.addMapping') }}</button></div>
        </form>
        <p class="muted">{{ t('actions.economic.mappingUnverified') }}</p>
      }
    </section>

    <section class="feature" aria-labelledby="eco-letter">
      <header>
        <h4 id="eco-letter">{{ t('actions.economic.letterTitle') }}</h4>
        <p class="muted">{{ t('actions.economic.letterLead') }}</p>
      </header>
      <div class="form-grid">
        <label class="field">{{ t('actions.economic.institution') }} <input #inst [placeholder]="t('actions.economic.institutionInputPlaceholder')" (input)="institution.set(inst.value)"></label>
        <label class="field">{{ t('actions.economic.company') }} <input #comp [placeholder]="t('actions.economic.companyInputPlaceholder')" (input)="company.set(comp.value)"></label>
      </div>
      <label class="field">{{ t('actions.economic.letterEditable') }}
        <textarea rows="10" [value]="letter()" (input)="letterOverride.set($any($event.target).value)"></textarea>
      </label>
      <div class="btn-row">
        <button class="abtn primary" type="button" (click)="copyLetter()">{{ copied() ? t('actions.common.copied') : t('actions.economic.copyLetter') }}</button>
        <a class="abtn" [href]="mailto()">{{ t('actions.common.openInEmail') }}</a>
        @if (letterOverride() !== null) { <button class="abtn quiet" type="button" (click)="letterOverride.set(null)">{{ t('actions.common.resetText') }}</button> }
      </div>
    </section>
    </ng-container>
  `
})
export class EconomicPressure {
  private readonly transloco = inject(TranslocoService);
  readonly challengeTitle = input('');

  private readonly store = inject(ActionsStore);
  private readonly guard = inject(AuthGuardService);
  private readonly auth = inject(AuthService);

  readonly targets = computed(() => this.store.data().targets);
  readonly pledges = computed(() => this.store.data().pledges);
  readonly selected = signal<number | null>(null);
  readonly institution = signal('');
  readonly company = signal('');
  readonly letterOverride = signal<string | null>(null);
  readonly copied = signal(false);
  readonly durationKeys = DURATION_KEYS;
  readonly durations = Object.keys(DURATION_KEYS);

  readonly monthlyTotal = computed(() => this.pledges().reduce((sum, p) => sum + p.monthly, 0));
  readonly coveredBrands = computed(() => {
    const ids = new Set(this.pledges().map(p => p.targetId));
    return this.targets().filter(t => ids.has(t.id)).reduce((n, t) => n + 1 + t.subsidiaries.length, 0);
  });

  /** The letter text follows the interface language */
  private readonly lang = toSignal(this.transloco.langChanges$, { initialValue: this.transloco.getActiveLang() });
  readonly letter = computed(() => this.letterOverride() ?? this.defaultLetter());

  brandName(id: number): string {
    return this.targets().find(t => t.id === id)?.brand ?? this.transloco.translate('actions.economic.removedTarget');
  }

  subsOf(id: number): string[] {
    return this.targets().find(t => t.id === id)?.subsidiaries.map(s => s.name) ?? [];
  }

  private fields(event: Event): { form: HTMLFormElement; data: FormData } {
    event.preventDefault();
    const form = event.target as HTMLFormElement;
    return { form, data: new FormData(form) };
  }

  async addTarget(event: Event): Promise<void> {
    const { form, data } = this.fields(event);
    if (!this.guard.requireAuth('authRequired.addATarget')) return;
    const altName = String(data.get('altName') ?? '').trim();
    const ok = await this.store.create('target', {
      brand: String(data.get('brand')).trim(),
      parent: String(data.get('parent') ?? '').trim(),
      alternative: altName ? { name: altName, note: String(data.get('altNote') ?? '').trim() } : null
    });
    if (ok) form.reset();
  }

  canRemove(ownerId: number | null): boolean {
    return this.store.canRemove(ownerId);
  }

  async removeTarget(t: EconTarget): Promise<void> {
    await this.store.remove(t.id);
  }

  async addPledge(event: Event): Promise<void> {
    const { form, data } = this.fields(event);
    if (!this.guard.requireAuth('authRequired.makeAPledge')) return;
    const ok = await this.store.create('pledge', {
      kind: data.get('kind') === 'buycott' ? 'buycott' : 'boycott',
      monthly: Math.max(0, Math.round(Number(data.get('monthly')) || 0)),
      duration: String(data.get('duration')),
      alternative: String(data.get('alternative') ?? '').trim()
    }, Number(data.get('targetId')));
    if (ok) {
      form.reset();
      this.selected.set(null);
    }
  }

  async removePledge(p: EconPledge): Promise<void> {
    await this.store.remove(p.id);
  }

  async addSubsidiary(event: Event): Promise<void> {
    const { form, data } = this.fields(event);
    if (!this.guard.requireAuth('authRequired.mapASubsidiary')) return;
    const ok = await this.store.create('subsidiary', {
      name: String(data.get('name')).trim(),
      citation: String(data.get('citation')).trim()
    }, Number(data.get('targetId')));
    if (ok) form.reset();
  }

  private defaultLetter(): string {
    const lang = this.lang();
    const tr = (key: string, params = {}) => this.transloco.translate(`actions.economic.letter.${key}`, params, lang);
    const institution = this.institution().trim() || tr('institutionPlaceholder');
    const company = this.company().trim() || tr('companyPlaceholder');
    const topic = this.challengeTitle() || tr('topicFallback');
    const sender = this.auth.currentUser()?.displayName ?? tr('senderPlaceholder');
    return tr('body', { institution, company, topic, sender });
  }

  async copyLetter(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.letter());
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 2000);
    } catch { /* clipboard blocked: text can still be selected manually */ }
  }

  mailto(): string {
    const subject = encodeURIComponent(this.transloco.translate('actions.economic.letter.subject', {
      company: this.company().trim() || this.transloco.translate('actions.economic.letter.subjectFallback')
    }));
    return `mailto:?subject=${subject}&body=${encodeURIComponent(this.letter())}`;
  }
}
