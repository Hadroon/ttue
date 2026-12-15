import { Component, ElementRef, HostListener, PLATFORM_ID, inject, input, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import {
  AI_PROVIDERS, AiContextInput, AiContextLabels, AiProvider, CLIPBOARD_LIMITS, LINK_LIMITS,
  aiChatUrl, buildAiContext, buildAiPrompt, providerTakesPromptInUrl
} from '../../utils/ai-context';

interface AiTask { key: string; href: string; }

const PROVIDER_NAMES: Record<AiProvider, string> = { claude: 'Claude', chatgpt: 'ChatGPT', gemini: 'Gemini' };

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
  /** Set after a prompt was copied for a provider that cannot take it from a link */
  readonly pasteHint = signal(false);
  readonly providers = AI_PROVIDERS.map(id => ({ id, name: PROVIDER_NAMES[id] }));
  readonly takesPromptInUrl = providerTakesPromptInUrl;

  private context: AiContextInput | null = null;
  private readonly transloco = inject(TranslocoService);
  private readonly elementRef = inject(ElementRef);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private copiedTimer?: ReturnType<typeof setTimeout>;

  constructor() {
    if (this.isBrowser) {
      const saved = localStorage.getItem(PROVIDER_STORAGE_KEY);
      if (AI_PROVIDERS.includes(saved as AiProvider)) this.provider.set(saved as AiProvider);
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
    this.pasteHint.set(false);
    this.rebuildTasks();
    this.isOpen.set(true);
  }

  chooseProvider(provider: AiProvider, event: MouseEvent): void {
    event.stopPropagation();
    this.provider.set(provider);
    this.pasteHint.set(false);
    if (this.isBrowser) localStorage.setItem(PROVIDER_STORAGE_KEY, provider);
    this.rebuildTasks();
  }

  /** For providers that cannot take a prompt from a link: copy the full prompt, then open the provider. */
  async copyAndOpen(task: AiTask, event: MouseEvent): Promise<void> {
    event.stopPropagation();
    if (!this.context) return;
    const prompt = buildAiPrompt(
      this.transloco.translate(`ai.prompts.${task.key}`),
      buildAiContext(this.context, this.labels(), CLIPBOARD_LIMITS)
    );
    // Copy before opening the tab: the clipboard needs this page to have focus
    if (await this.writeClipboard(prompt)) this.pasteHint.set(true);
    window.open(task.href, '_blank', 'noopener,noreferrer');
  }

  async copyForAi(event: MouseEvent): Promise<void> {
    event.stopPropagation();
    if (!this.context) return;
    const text = buildAiContext(this.context, this.labels(), CLIPBOARD_LIMITS);
    if (await this.writeClipboard(text)) {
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

  private async writeClipboard(text: string): Promise<boolean> {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return this.legacyCopy(text);
    }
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
