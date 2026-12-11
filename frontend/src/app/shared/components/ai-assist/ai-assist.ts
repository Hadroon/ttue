import { Component, ElementRef, HostListener, PLATFORM_ID, inject, input, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import {
  AiContextInput, AiContextLabels, AiProvider, CLIPBOARD_LIMITS, LINK_LIMITS,
  aiChatUrl, buildAiContext, buildAiPrompt
} from '../../utils/ai-context';

interface AiTask { key: string; href: string; }

const PROVIDER_STORAGE_KEY = 'ttue.aiProvider';

/**
 * "Ask AI" menu: opens the user's own Claude or ChatGPT with a ready-made prompt about this page,
 * or copies the page as Markdown. Nothing is sent from this site.
 */
@Component({
  selector: 'app-ai-assist',
  standalone: true,
  imports: [TranslocoDirective],
  templateUrl: './ai-assist.html',
  styleUrl: './ai-assist.css'
})
export class AiAssist {
  /** Read when the menu opens, so the prompt reflects what the page has loaded by then */
  readonly resolveContext = input.required<() => AiContextInput | null>();

  readonly isOpen = signal(false);
  readonly copied = signal(false);
  readonly provider = signal<AiProvider>('claude');
  readonly tasks = signal<AiTask[]>([]);

  private context: AiContextInput | null = null;
  private readonly transloco = inject(TranslocoService);
  private readonly elementRef = inject(ElementRef);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private copiedTimer?: ReturnType<typeof setTimeout>;

  constructor() {
    if (this.isBrowser) {
      const saved = localStorage.getItem(PROVIDER_STORAGE_KEY);
      if (saved === 'claude' || saved === 'chatgpt') this.provider.set(saved);
    }
  }

  toggle(event: MouseEvent): void {
    event.stopPropagation();
    if (this.isOpen()) {
      this.isOpen.set(false);
      return;
    }
    this.context = this.resolveContext()();
    this.copied.set(false);
    this.rebuildTasks();
    this.isOpen.set(true);
  }

  chooseProvider(provider: AiProvider, event: MouseEvent): void {
    event.stopPropagation();
    this.provider.set(provider);
    if (this.isBrowser) localStorage.setItem(PROVIDER_STORAGE_KEY, provider);
    this.rebuildTasks();
  }

  async copyForAi(event: MouseEvent): Promise<void> {
    event.stopPropagation();
    if (!this.context) return;
    const text = buildAiContext(this.context, this.labels(), CLIPBOARD_LIMITS);
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      ok = this.legacyCopy(text);
    }
    if (ok) {
      this.copied.set(true);
      clearTimeout(this.copiedTimer);
      this.copiedTimer = setTimeout(() => this.copied.set(false), 2000);
    }
  }

  closeMenu(): void {
    this.isOpen.set(false);
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (this.isOpen() && !this.elementRef.nativeElement.contains(event.target)) this.isOpen.set(false);
  }

  @HostListener('keydown.escape')
  onEscape(): void {
    this.isOpen.set(false);
  }

  private rebuildTasks(): void {
    const ctx = this.context;
    if (!ctx) {
      this.tasks.set([]);
      return;
    }
    const context = buildAiContext(ctx, this.labels(), LINK_LIMITS);
    const keys = ['summarize', 'idea', 'debate', ...(ctx.draft.trim() ? ['reviewDraft'] : [])];
    this.tasks.set(keys.map(key => ({
      key,
      href: aiChatUrl(this.provider(), buildAiPrompt(this.transloco.translate(`ai.prompts.${key}`), context))
    })));
  }

  private labels(): AiContextLabels {
    const t = (key: string) => this.transloco.translate(`ai.context.${key}`);
    return {
      description: t('description'), ideas: t('ideas'), draft: t('draft'), tags: t('tags'), source: t('source'),
      votes: (count: number) => this.transloco.translate('ai.context.votes', { count })
    };
  }

  private legacyCopy(text: string): boolean {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    try {
      return document.execCommand('copy');
    } catch {
      return false;
    } finally {
      area.remove();
    }
  }
}
