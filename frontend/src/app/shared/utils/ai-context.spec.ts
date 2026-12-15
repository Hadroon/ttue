import { aiChatUrl, providerTakesPromptInUrl, buildAiContext, buildAiPrompt, htmlToText, LINK_LIMITS, CLIPBOARD_LIMITS, truncate } from './ai-context';

const labels = { description: 'Problem', ideas: 'Top ideas', draft: 'Current draft', tags: 'Tags', votes: (n: number) => `${n} votes`, source: 'Source' };

const input = {
  title: 'River pollution ',
  description: '<p>Fertiliser runs <strong>into</strong> the river.</p><p>Fish die.</p>',
  meta: ['Challenge', 'Environment', '', 'Hungary'],
  tags: ['water', 'farming'],
  url: 'https://timetounite.earth/c/7-river',
  ideas: [
    { title: 'Soil tests', description: 'Free tests for farms', votes: 2 },
    { title: 'Buffer strips', description: '<p>10 m of grass</p>', votes: 9 },
  ],
  draft: '',
};

describe('ai-context', () => {
  it('turns editor HTML into readable text', () => {
    expect(htmlToText('<p>One</p><p>Two <em>three</em></p>')).toBe('One\nTwo three');
    expect(htmlToText('plain text')).toBe('plain text');
    expect(htmlToText('')).toBe('');
  });

  it('truncates with an ellipsis', () => {
    expect(truncate('abcdef', 4)).toBe('abc…');
    expect(truncate('abc', 4)).toBe('abc');
  });

  it('builds Markdown with ideas ranked by votes and the source link', () => {
    const text = buildAiContext(input, labels, CLIPBOARD_LIMITS);
    expect(text.startsWith('# River pollution\n\nChallenge · Environment · Hungary\n\nTags: water, farming')).toBeTrue();
    expect(text).toContain('## Problem\n\nFertiliser runs into the river.\nFish die.');
    expect(text.indexOf('Buffer strips')).toBeLessThan(text.indexOf('Soil tests'));
    expect(text).toContain('1. **Buffer strips** (9 votes)\n   10 m of grass');
    expect(text).not.toContain('## Current draft');
    expect(text.endsWith('Source: https://timetounite.earth/c/7-river')).toBeTrue();
  });

  it('keeps link prompts short', () => {
    const long = { ...input, description: 'x'.repeat(5000), draft: 'y'.repeat(5000), ideas: Array.from({ length: 20 }, (_, i) => ({ title: `Idea ${i}`, description: 'z'.repeat(1000), votes: i })) };
    const url = aiChatUrl('claude', buildAiPrompt('Summarise this.', buildAiContext(long, labels, LINK_LIMITS)));
    expect(url.length).toBeLessThan(8000);
  });

  it('builds provider links with the prompt encoded', () => {
    expect(aiChatUrl('claude', 'a b&c')).toBe('https://claude.ai/new?q=a%20b%26c');
    expect(aiChatUrl('chatgpt', 'a b')).toBe('https://chatgpt.com/?q=a%20b');
    expect(aiChatUrl('gemini', 'a b')).toBe('https://gemini.google.com/app');
    expect(providerTakesPromptInUrl('gemini')).toBeFalse();
    expect(providerTakesPromptInUrl('claude')).toBeTrue();
    expect(buildAiPrompt(' Do it. ', 'CTX')).toBe('Do it.\n\n---\n\nCTX');
  });
});
