// Builds the text a user hands to their own AI assistant (Claude, ChatGPT) about a challenge.
// Nothing is sent from this site: the text goes to the clipboard or into a link the user opens.

export type AiProvider = 'claude' | 'chatgpt' | 'gemini';
export const AI_PROVIDERS: AiProvider[] = ['claude', 'chatgpt', 'gemini'];

export interface AiContextLabels {
  description: string;
  ideas: string;
  draft: string;
  tags: string;
  votes: (count: number) => string;
  source: string;
}

export interface AiContextInput {
  title: string;
  /** Plain text or HTML from the rich text editor */
  description: string;
  meta: string[];
  tags: string[];
  url: string;
  ideas: { title: string; description: string; votes: number }[];
  /** Plain text or HTML; empty when there is no draft */
  draft: string;
}

export interface AiContextLimits {
  description: number;
  ideas: number;
  ideaText: number;
  draft: number;
}

/** Copy for AI: generous, the clipboard has room. */
export const CLIPBOARD_LIMITS: AiContextLimits = { description: 6000, ideas: 15, ideaText: 1200, draft: 12000 };
/** Prompt links: kept short so the URL stays well under browser and server limits. */
export const LINK_LIMITS: AiContextLimits = { description: 1200, ideas: 5, ideaText: 240, draft: 1500 };

export function htmlToText(html: string): string {
  if (!html) return '';
  if (!/[<&]/.test(html)) return html.trim();
  let text: string;
  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(
      html.replace(/<\/(p|div|li|h[1-6]|blockquote)>/gi, '$&\n').replace(/<br\s*\/?>/gi, '\n'),
      'text/html'
    );
    text = doc.body.textContent ?? '';
  } else {
    text = html.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li|h[1-6])>/gi, '\n').replace(/<[^>]+>/g, '');
  }
  return text.replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

export function truncate(text: string, max: number): string {
  return text.length > max ? text.slice(0, max - 1).trimEnd() + '…' : text;
}

export function buildAiContext(input: AiContextInput, labels: AiContextLabels, limits: AiContextLimits): string {
  const parts: string[] = [`# ${input.title.trim()}`];
  const meta = input.meta.filter(Boolean);
  if (meta.length) parts.push(meta.join(' · '));
  if (input.tags.length) parts.push(`${labels.tags}: ${input.tags.join(', ')}`);

  const description = truncate(htmlToText(input.description), limits.description);
  if (description) parts.push(`## ${labels.description}\n\n${description}`);

  const ideas = [...input.ideas].sort((a, b) => b.votes - a.votes).slice(0, limits.ideas);
  if (ideas.length) {
    const lines = ideas.map((idea, i) => {
      const text = truncate(htmlToText(idea.description), limits.ideaText);
      const votes = labels.votes(idea.votes);
      return `${i + 1}. **${idea.title.trim()}** (${votes})${text ? `\n   ${text.replace(/\n+/g, ' ')}` : ''}`;
    });
    parts.push(`## ${labels.ideas}\n\n${lines.join('\n')}`);
  }

  const draft = truncate(htmlToText(input.draft), limits.draft);
  if (draft) parts.push(`## ${labels.draft}\n\n${draft}`);

  parts.push(`${labels.source}: ${input.url}`);
  return parts.join('\n\n');
}

export function buildAiPrompt(instruction: string, context: string): string {
  return `${instruction.trim()}\n\n---\n\n${context}`;
}

/** Gemini has no documented way to receive a prompt from a link, so its prompt goes via the clipboard. */
export function providerTakesPromptInUrl(provider: AiProvider): boolean {
  return provider !== 'gemini';
}

export function aiChatUrl(provider: AiProvider, prompt: string): string {
  const q = encodeURIComponent(prompt);
  switch (provider) {
    case 'claude': return `https://claude.ai/new?q=${q}`;
    case 'chatgpt': return `https://chatgpt.com/?q=${q}`;
    case 'gemini': return 'https://gemini.google.com/app';
  }
}
