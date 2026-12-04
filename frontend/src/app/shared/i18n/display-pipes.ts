import { Pipe, PipeTransform, inject } from '@angular/core';
import { TranslocoService } from '@jsverse/transloco';
import { CHALLENGE_CATEGORIES } from '../constants/challenge-categories';
import { countryName } from '../constants/countries';

/** Translation key of a stored category ("Economy" -> "categories.Economy"), or null for an unknown one. */
export function categoryKey(category: string | null | undefined): string | null {
  const term = category?.trim().toLowerCase();
  const known = CHALLENGE_CATEGORIES.find(c => c.toLowerCase() === term);
  return known ? `categories.${known}` : null;
}

/** Categories are stored in English; this shows them in the interface language (unknown ones as stored). */
export function translateCategory(transloco: TranslocoService, category: string, lang?: string): string {
  const key = categoryKey(category);
  return key ? transloco.translate(key, {}, lang) : category.trim();
}

/** {{ challenge.category | categoryLabel: lang }}, with lang from *transloco="let t; currentLang as lang" */
@Pipe({ name: 'categoryLabel' })
export class CategoryLabelPipe implements PipeTransform {
  private readonly transloco = inject(TranslocoService);

  transform(category: string | null | undefined, lang: string): string {
    return category ? translateCategory(this.transloco, category, lang) : '';
  }
}

/** {{ code | countryName: lang }}: the country's name in the interface language. */
@Pipe({ name: 'countryName' })
export class CountryNamePipe implements PipeTransform {
  transform(code: string | null | undefined, lang: string): string {
    return code ? countryName(code, lang) : '';
  }
}

/** {{ date | localDate: lang }}: a date formatted for the interface language rather than the browser's. */
@Pipe({ name: 'localDate' })
export class LocalDatePipe implements PipeTransform {
  transform(value: Date | string | number | null | undefined, lang: string, options?: Intl.DateTimeFormatOptions): string {
    if (value === null || value === undefined || value === '') return '';
    const date = value instanceof Date ? value : new Date(value);
    return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString(lang, options);
  }
}

/** {{ date | timeAgo: lang }}: "Just now", "5m ago", "3h ago", "2d ago", then the date. */
@Pipe({ name: 'timeAgo' })
export class TimeAgoPipe implements PipeTransform {
  private readonly transloco = inject(TranslocoService);

  transform(value: Date | string | number | null | undefined, lang: string): string {
    if (value === null || value === undefined || value === '') return '';
    const date = value instanceof Date ? value : new Date(value);
    const diffMs = Date.now() - date.getTime();
    const mins = Math.floor(diffMs / 60000);
    const hours = Math.floor(diffMs / 3600000);
    const days = Math.floor(diffMs / 86400000);
    if (mins < 1) return this.transloco.translate('time.justNow', {}, lang);
    if (mins < 60) return this.transloco.translate('time.minutesAgo', { count: mins }, lang);
    if (hours < 24) return this.transloco.translate('time.hoursAgo', { count: hours }, lang);
    if (days < 7) return this.transloco.translate('time.daysAgo', { count: days }, lang);
    return date.toLocaleDateString(lang);
  }
}
