import { Component, computed, inject } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { AuthGuardService } from '../../shared/services/auth-guard.service';
import { ActionsStore, MediaAsset, ShareResolution } from './actions.store';

import { TranslocoDirective } from '@jsverse/transloco';
/** Media types are stored in English; these map them to keys under actions.info.mediaTypes */
const MEDIA_TYPE_KEYS: Record<string, string> = { 'Infographic': 'infographic', 'Logo': 'logo', 'Video': 'video', 'Press kit': 'pressKit' };

function safeUrl(value: string): string | null {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null;
  } catch {
    return null;
  }
}

@Component({
  selector: 'app-info-campaigns',
  imports: [TranslocoDirective, DecimalPipe],
  styleUrl: './actions-shared.css',
  template: `
    <ng-container *transloco="let t; currentLang as lang">
    <section class="feature" aria-labelledby="ic-media">
      <header>
        <h4 id="ic-media">{{ t('actions.info.mediaTitle') }}</h4>
        <p class="muted">{{ t('actions.info.mediaLead') }}</p>
      </header>
      @if (media().length === 0) {
        <div class="empty">{{ t('actions.info.noMedia') }}</div>
      } @else {
        <ul class="list">
          @for (m of media(); track m.id) {
            <li class="item">
              <div class="item-head"><span class="item-title">{{ m.title }}</span><span class="tag">{{ mediaTypeKeys[m.type] ? t('actions.info.mediaTypes.' + mediaTypeKeys[m.type]) : m.type }}</span></div>
              <span class="muted">{{ t('actions.info.licenseLabel', { license: m.license }) }}</span>
              <div class="btn-row">
                <a class="abtn sm primary" [href]="m.url" target="_blank" rel="noopener noreferrer">{{ t('actions.info.openDownload') }}</a>
                @if (canRemove(m.ownerId)) { <button class="abtn sm quiet" type="button" (click)="removeMedia(m)">{{ t('actions.common.remove') }}</button> }
              </div>
            </li>
          }
        </ul>
      }
      <form class="form-grid" (submit)="addMedia($event)">
        <label class="field">{{ t('actions.info.title') }} <input name="title" required maxlength="200"></label>
        <label class="field">{{ t('actions.info.type') }}
          <select name="type">
            @for (mt of mediaTypes; track mt) { <option [value]="mt">{{ t('actions.info.mediaTypes.' + mediaTypeKeys[mt]) }}</option> }
          </select>
        </label>
        <label class="field">{{ t('actions.info.link') }} <input name="url" type="url" required maxlength="500" placeholder="https://…"></label>
        <label class="field">{{ t('actions.info.license') }} <input name="license" required maxlength="100" value="CC BY 4.0"></label>
        <div class="btn-row wide"><button class="abtn primary" type="submit">{{ t('actions.info.shareAsset') }}</button></div>
      </form>
    </section>

    <section class="feature" aria-labelledby="ic-shares">
      <header>
        <h4 id="ic-shares">{{ t('actions.info.sharesTitle') }}</h4>
        <p class="muted">{{ t('actions.info.sharesLead') }}</p>
      </header>
      @if (resolutions().length === 0) {
        <div class="empty">{{ t('actions.info.noResolutions') }}</div>
      } @else {
        <ul class="list">
          @for (r of resolutions(); track r.id) {
            <li class="item">
              <div class="item-head"><span class="item-title">{{ r.ticker }}</span>
                <span class="tag" [class.good]="pooled(r) >= r.threshold">{{ pooled(r) >= r.threshold ? t('actions.info.thresholdReached') : t('actions.info.collecting') }}</span></div>
              <span>{{ r.text }}</span>
              <div class="progress" role="progressbar" [attr.aria-valuenow]="pct(r)" aria-valuemin="0" aria-valuemax="100"><span [style.width.%]="pct(r)"></span></div>
              <span class="muted">{{ t('actions.info.sharesPledged', { pooled: (pooled(r) | number:'1.0-0':lang), threshold: (r.threshold | number:'1.0-0':lang) }) }}</span>
              <div class="btn-row">
                <label class="check"><input type="checkbox" [checked]="r.cosponsor" (change)="toggleCosponsor(r)"> {{ t('actions.info.cosponsor') }}</label>
                @if (canRemove(r.ownerId)) { <button class="abtn sm quiet" type="button" (click)="removeResolution(r)">{{ t('actions.common.remove') }}</button> }
              </div>
            </li>
          }
        </ul>
      }
      <form class="form-grid" (submit)="addResolution($event)">
        <label class="field">{{ t('actions.info.ticker') }} <input name="ticker" required [placeholder]="t('actions.info.tickerPlaceholder')" maxlength="12"></label>
        <label class="field">{{ t('actions.info.threshold') }} <input name="threshold" type="number" min="1" step="1" required></label>
        <label class="field">{{ t('actions.info.mine') }} <input name="mine" type="number" min="0" step="1" value="0"></label>
        <label class="field wide">{{ t('actions.info.resolutionText') }} <textarea name="text" rows="3" required maxlength="5000"></textarea></label>
        <label class="field wide">{{ t('actions.info.proof') }} <input name="proof" type="file" disabled></label>
        <label class="check wide"><input type="checkbox" name="cosponsor" checked> {{ t('actions.info.countMine') }}</label>
        <div class="btn-row wide"><button class="abtn primary" type="submit">{{ t('actions.info.startResolution') }}</button></div>
      </form>
    </section>

    <section class="feature" aria-labelledby="ic-whistle">
      <header>
        <h4 id="ic-whistle">{{ t('actions.info.whistleTitle') }}</h4>
        <p class="muted">{{ t('actions.info.notAvailable') }}</p>
      </header>
      <div class="notice danger" role="alert">
        <strong>{{ t('actions.info.whistleWarning') }}</strong>
        {{ t('actions.info.whistleBody') }}
      </div>
      <form class="form-grid" (submit)="$event.preventDefault()" aria-disabled="true">
        <fieldset disabled style="border:none;padding:0;margin:0;display:contents">
          <label class="field wide">{{ t('actions.info.document') }} <input type="file"></label>
          <label class="field wide">{{ t('actions.info.contactPhrase') }} <input></label>
          <div class="btn-row wide"><button class="abtn" type="submit">{{ t('actions.info.submitDisabled') }}</button></div>
        </fieldset>
      </form>
    </section>
    </ng-container>
  `
})
export class InfoCampaigns {
  private readonly store = inject(ActionsStore);
  private readonly guard = inject(AuthGuardService);

  readonly media = computed(() => this.store.data().media);
  readonly resolutions = computed(() => this.store.data().resolutions);
  readonly mediaTypeKeys = MEDIA_TYPE_KEYS;
  readonly mediaTypes = Object.keys(MEDIA_TYPE_KEYS);

  pooled(r: ShareResolution): number { return r.pooled; }
  pct(r: ShareResolution): number {
    return r.threshold > 0 ? Math.min(100, Math.round((this.pooled(r) / r.threshold) * 100)) : 0;
  }

  canRemove(ownerId: number | null): boolean {
    return this.store.canRemove(ownerId);
  }

  async addMedia(event: Event): Promise<void> {
    event.preventDefault();
    const form = event.target as HTMLFormElement;
    const data = new FormData(form);
    const url = safeUrl(String(data.get('url')));
    if (!url) return;
    if (!this.guard.requireAuth('authRequired.shareAnAsset')) return;
    const created = await this.store.create('media', {
      title: String(data.get('title')).trim(),
      type: String(data.get('type')),
      url,
      license: String(data.get('license')).trim()
    });
    if (created) form.reset();
  }

  async removeMedia(m: MediaAsset): Promise<void> {
    await this.store.remove(m.id);
  }

  async addResolution(event: Event): Promise<void> {
    event.preventDefault();
    const form = event.target as HTMLFormElement;
    const data = new FormData(form);
    if (!this.guard.requireAuth('authRequired.startAShareholderResolution')) return;
    const created = await this.store.create('resolution', {
      ticker: String(data.get('ticker')).trim().toUpperCase(),
      text: String(data.get('text')).trim(),
      threshold: Math.max(1, Math.round(Number(data.get('threshold')) || 1))
    });
    if (!created) return;
    const shares = Math.max(0, Math.round(Number(data.get('mine')) || 0));
    if (shares > 0) {
      await this.store.create('resolution_cosponsor', { shares, cosponsor: data.get('cosponsor') !== null }, created.id);
    }
    form.reset();
  }

  async toggleCosponsor(r: ShareResolution): Promise<void> {
    if (!this.guard.requireAuth('authRequired.coSponsorAResolution')) return;
    await this.store.create('resolution_cosponsor', { shares: r.mine, cosponsor: !r.cosponsor }, r.id);
  }

  async removeResolution(r: ShareResolution): Promise<void> {
    await this.store.remove(r.id);
  }
}
