import { Component, computed, inject, input, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { MatDialog } from '@angular/material/dialog';
import { AuthGuardService } from '../../shared/services/auth-guard.service';
import { DonationModalComponent, DonationModalData, DonationModalResult } from '../../shared/components/donation-modal/donation-modal';
import { ActionsStore, Confidentiality, Evidence, LegalCase } from './actions.store';
import { DonationOption, donationOptions } from './donation-options';

import { TranslocoDirective } from '@jsverse/transloco';
const QUICK_AMOUNTS = [10, 25, 50, 100];

/** Stored values stay in English; these map them to translation keys under actions.legal */
const BASIS_KEYS: Record<string, string> = {
  'Environmental violation': 'environmental',
  'Civil rights breach': 'civilRights',
  'Consumer protection': 'consumer',
  'Public-health regulation': 'publicHealth',
  'Administrative / procedural failure': 'administrative',
  'Other': 'other'
};
const CONFIDENTIALITY_KEYS: Record<string, string> = { 'Public': 'public', 'Redacted': 'redacted', 'Court-only': 'courtOnly' };

async function sha256Hex(file: File): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
}

@Component({
  selector: 'app-legal-action',
  imports: [TranslocoDirective, DecimalPipe, DatePipe],
  styleUrl: './actions-shared.css',
  template: `
    <ng-container *transloco="let t; currentLang as lang">
    <section class="feature" aria-labelledby="legal-setup">
      <header>
        <h4 id="legal-setup">{{ t('actions.legal.setupTitle') }}</h4>
        <p class="muted">{{ t('actions.legal.setupLead') }}</p>
      </header>
      <form class="form-grid" (submit)="createCase($event)">
        <label class="field">{{ t('actions.legal.target') }} <input name="target" required maxlength="200" [placeholder]="t('actions.legal.targetPlaceholder')"></label>
        <label class="field">{{ t('actions.legal.jurisdiction') }} <input name="jurisdiction" required maxlength="200" [placeholder]="t('actions.legal.jurisdictionPlaceholder')"></label>
        <label class="field">{{ t('actions.legal.basis') }}
          <select name="basis" required>
            <option value="">{{ t('actions.common.choose') }}</option>
            @for (b of basisOptions; track b) { <option [value]="b">{{ t('actions.legal.basisOptions.' + basisKeys[b]) }}</option> }
          </select>
        </label>
        <label class="field">{{ t('actions.legal.budget') }} <input name="budget" type="number" min="0" step="1" required [placeholder]="t('actions.legal.budgetPlaceholder')"></label>
        <label class="field wide">{{ t('actions.legal.lead') }} <input name="lead" maxlength="200" [placeholder]="t('actions.legal.leadPlaceholder')"></label>
        <div class="btn-row wide"><button class="abtn primary" type="submit">{{ t('actions.legal.createCase') }}</button></div>
      </form>
    </section>

    <section class="feature" aria-labelledby="legal-cases">
      <header>
        <h4 id="legal-cases">{{ t('actions.legal.casesTitle') }}</h4>
        <p class="muted">{{ t('actions.legal.casesLead') }}</p>
      </header>
      @if (cases().length === 0) {
        <div class="empty">{{ t('actions.legal.noCases') }}</div>
      } @else {
        <ul class="list">
          @for (c of cases(); track c.id) {
            <li class="item">
              <div class="item-head">
                <span class="item-title">{{ c.target }}</span>
                <span class="tag">{{ basisKeys[c.basis] ? t('actions.legal.basisOptions.' + basisKeys[c.basis]) : c.basis }}</span>
                @if (c.approval === 'Pending') { <span class="tag warn">{{ t('actions.common.underApproval') }}</span> }
              </div>
              <span class="muted">{{ c.jurisdiction }} · {{ t('actions.legal.leadLabel', { lead: c.lead || t('actions.legal.notAssigned') }) }}</span>
              <div class="progress" role="progressbar" [attr.aria-label]="t('actions.legal.retainerDonated')"
                   [attr.aria-valuenow]="percent(c)" aria-valuemin="0" aria-valuemax="100"><span [style.width.%]="percent(c)"></span></div>
              <span class="muted">{{ t('actions.legal.donatedOf', { donated: (c.donated | number:'1.0-0':lang), budget: (c.budget | number:'1.0-0':lang), percent: percent(c) }) }}</span>
              <div class="btn-row">
                @for (option of options(c); track option.amount) {
                  <button class="abtn sm" type="button" [disabled]="c.approval !== 'Approved'"
                          [attr.title]="c.approval === 'Approved' ? null : t('actions.legal.donationsOpenTitle')"
                          (click)="donate(c, option.amount)">{{ option.rest ? t('actions.common.fundRest', { amount: option.amount }) : '+ ' + option.amount }}</button>
                } @empty {
                  <span class="muted">{{ t('actions.common.fullyFunded') }}</span>
                }
              </div>
              @if (c.approval === 'Pending') {
                <span class="muted">{{ t('actions.legal.donationsDisabled') }}</span>
              }
              <details>
                <summary>{{ t('actions.legal.caseFileSummary', { filings: c.filings.length, evidence: evidenceFor(c).length }) }}</summary>
                <div class="list" style="margin-top:10px">
                  @for (f of c.filings; track f.url) {
                    <a [href]="f.url" target="_blank" rel="noopener noreferrer">{{ f.title }}</a>
                  }
                  @for (e of evidenceFor(c); track e.id) {
                    <span class="muted">📎 {{ e.name }} · {{ t('actions.legal.confidentiality.' + confKeys[e.confidentiality]) }}</span>
                  }
                </div>
                <form class="btn-row" style="margin-top:10px" (submit)="addFiling($event, c)">
                  <input class="plain-input" style="flex:1 1 140px" name="title" [placeholder]="t('actions.legal.filingTitle')" required maxlength="200" [attr.aria-label]="t('actions.legal.filingTitle')">
                  <input class="plain-input" style="flex:2 1 200px" name="url" type="url" placeholder="https://…" required maxlength="500" [attr.aria-label]="t('actions.legal.filingLink')">
                  <button class="abtn sm" type="submit">{{ t('actions.legal.addFiling') }}</button>
                </form>
              </details>
            </li>
          }
        </ul>
      }
    </section>

    <section class="feature" aria-labelledby="legal-evidence">
      <header>
        <h4 id="legal-evidence">{{ t('actions.legal.evidenceTitle') }}</h4>
        <p class="muted">{{ t('actions.legal.evidenceLead') }}</p>
      </header>
      <form class="form-grid" (submit)="addEvidence($event)">
        <label class="field wide">{{ t('actions.legal.evidenceFile') }} <input name="file" type="file" required></label>
        <label class="field">{{ t('actions.legal.case') }}
          <select name="caseId">
            <option value="">{{ t('actions.legal.notLinked') }}</option>
            @for (c of cases(); track c.id) { <option [value]="c.id">{{ c.target }}</option> }
          </select>
        </label>
        <label class="field">{{ t('actions.legal.confidentialityLabel') }}
          <select name="confidentiality">
            <option value="Public">{{ t('actions.legal.confidentiality.public') }}</option>
            <option value="Redacted">{{ t('actions.legal.confidentiality.redacted') }}</option>
            <option value="Court-only">{{ t('actions.legal.confidentiality.courtOnly') }}</option>
          </select>
        </label>
        <label class="field">{{ t('actions.legal.capturedAt') }} <input name="capturedAt" type="date" required></label>
        <label class="field">{{ t('actions.legal.location') }} <input name="location" required maxlength="200" [placeholder]="t('actions.legal.locationPlaceholder')"></label>
        <label class="field wide">{{ t('actions.legal.device') }} <input name="device" maxlength="200" [placeholder]="t('actions.legal.devicePlaceholder')"></label>
        <label class="check wide"><input type="checkbox" name="affidavit" required> {{ t('actions.legal.affidavit') }}</label>
        <div class="btn-row wide">
          <button class="abtn primary" type="submit" [disabled]="hashing()">{{ hashing() ? t('actions.legal.hashing') : t('actions.legal.recordEvidence') }}</button>
        </div>
      </form>
      @if (evidence().length > 0) {
        <ul class="list">
          @for (e of evidence(); track e.id) {
            <li class="item">
              <div class="item-head"><span class="item-title">{{ e.name }}</span><span class="tag" [class.warn]="e.confidentiality !== 'Public'">{{ t('actions.legal.confidentiality.' + confKeys[e.confidentiality]) }}</span></div>
              <span class="muted">{{ t('actions.legal.capturedInfo', { date: (e.capturedAt | date:'mediumDate':undefined:lang), location: e.location, size: (e.size | number:'1.0-0':lang) }) }}</span>
              <span class="mono">SHA-256 {{ e.sha256 }}</span>
            </li>
          }
        </ul>
      }
    </section>

    <section class="feature" aria-labelledby="legal-counsel">
      <header>
        <h4 id="legal-counsel">{{ t('actions.legal.counselTitle') }}</h4>
        <p class="muted">{{ t('actions.legal.counselLead') }}</p>
      </header>
      @if (lawyer(); as l) {
        <div class="notice">{{ t('actions.legal.requestSubmittedBefore', { date: (l.submittedAt | date:'mediumDate':undefined:lang), jurisdiction: l.jurisdiction }) }} <strong>{{ t('actions.legal.pendingReview') }}</strong>{{ t('actions.legal.requestSubmittedAfter') }}</div>
        <div class="btn-row"><button class="abtn quiet" type="button" (click)="withdrawLawyer()">{{ t('actions.legal.withdrawRequest') }}</button></div>
      } @else {
        <form class="form-grid" (submit)="requestLawyer($event)">
          <label class="field">{{ t('actions.legal.fullName') }} <input name="name" required maxlength="200"></label>
          <label class="field">{{ t('actions.legal.bar') }} <input name="jurisdiction" required maxlength="200"></label>
          <label class="field wide">{{ t('actions.legal.credential') }} <input name="credentialRef" required [placeholder]="t('actions.legal.credentialPlaceholder')"></label>
          <div class="btn-row wide"><button class="abtn primary" type="submit">{{ t('actions.legal.requestVerification') }}</button></div>
        </form>
      }
    </section>
    </ng-container>
  `
})
export class LegalAction {
  readonly challengeId = input<number | null>(null);

  private readonly store = inject(ActionsStore);
  private readonly guard = inject(AuthGuardService);
  private readonly dialog = inject(MatDialog);

  readonly cases = computed(() => this.store.data().cases);
  readonly evidence = computed(() => this.store.data().evidence);
  readonly lawyer = computed(() => this.store.data().lawyerRequest);
  readonly hashing = signal(false);
  readonly basisKeys = BASIS_KEYS;
  readonly basisOptions = Object.keys(BASIS_KEYS);
  readonly confKeys = CONFIDENTIALITY_KEYS;

  percent(c: LegalCase): number {
    return c.budget > 0 ? Math.min(100, Math.round((c.donated / c.budget) * 100)) : 0;
  }

  options(c: LegalCase): DonationOption[] {
    return donationOptions(c.budget - c.donated, QUICK_AMOUNTS);
  }

  evidenceFor(c: LegalCase): Evidence[] {
    return this.evidence().filter(e => e.caseId === c.id);
  }

  private formData(event: Event): { form: HTMLFormElement; data: FormData } {
    event.preventDefault();
    const form = event.target as HTMLFormElement;
    return { form, data: new FormData(form) };
  }

  async createCase(event: Event): Promise<void> {
    const { form, data } = this.formData(event);
    if (!this.guard.requireAuth('authRequired.startALegalAction')) return;
    const ok = await this.store.create('case', {
      target: String(data.get('target')).trim(),
      jurisdiction: String(data.get('jurisdiction')).trim(),
      basis: String(data.get('basis')),
      budget: Math.max(0, Math.round(Number(data.get('budget')) || 0)),
      lead: String(data.get('lead') ?? '').trim()
    });
    if (ok) form.reset();
  }

  donate(c: LegalCase, amount: number): void {
    const challengeId = this.challengeId();
    if (c.approval !== 'Approved' || challengeId === null) return;
    if (!this.guard.requireAuth('authRequired.donateToThisCase')) return;
    const data: DonationModalData = {
      amount,
      label: `${c.target} (${c.jurisdiction})`,
      context: { challengeId, actionKey: 'legal', targetId: String(c.id), targetTitle: c.target, targetLocation: c.jurisdiction }
    };
    this.dialog
      .open<DonationModalComponent, DonationModalData, DonationModalResult>(DonationModalComponent, { data, width: '520px', maxWidth: '90vw' })
      .afterClosed()
      .subscribe(result => {
        if (result?.paid) void this.store.reload(challengeId);
      });
  }

  async addFiling(event: Event, c: LegalCase): Promise<void> {
    const { form, data } = this.formData(event);
    if (!this.guard.requireAuth('authRequired.addAFiling')) return;
    const ok = await this.store.create('filing', { title: String(data.get('title')).trim(), url: String(data.get('url')).trim() }, c.id);
    if (ok) form.reset();
  }

  async addEvidence(event: Event): Promise<void> {
    const { form, data } = this.formData(event);
    const file = data.get('file');
    if (!(file instanceof File) || file.size === 0) return;
    if (!this.guard.requireAuth('authRequired.recordEvidence')) return;
    this.hashing.set(true);
    try {
      const caseId = data.get('caseId') ? Number(data.get('caseId')) : undefined;
      const ok = await this.store.create('evidence', {
        name: file.name,
        size: file.size,
        sha256: await sha256Hex(file),
        confidentiality: String(data.get('confidentiality')) as Confidentiality,
        capturedAt: String(data.get('capturedAt')),
        location: String(data.get('location')).trim(),
        device: String(data.get('device') ?? '').trim()
      }, caseId);
      if (ok) form.reset();
    } finally {
      this.hashing.set(false);
    }
  }

  async requestLawyer(event: Event): Promise<void> {
    const { data } = this.formData(event);
    if (!this.guard.requireAuth('authRequired.requestLawyerVerification')) return;
    await this.store.create('lawyer_request', {
      name: String(data.get('name')).trim(),
      jurisdiction: String(data.get('jurisdiction')).trim()
    });
  }

  async withdrawLawyer(): Promise<void> {
    const request = this.lawyer();
    if (request) await this.store.remove(request.id);
  }
}
