import { looksLikeMarkdown, markdownToHtml, sanitizePastedHtml } from './paste-format';

describe('paste-format', () => {
  describe('markdownToHtml', () => {
    it('turns a chat-style description into paragraphs, bold and lists', () => {
      const markdown = [
        '**The river is polluted every spring.**',
        '',
        '**How can we stop it?**',
        '',
        'Rain washes fertiliser into the water.',
        '',
        '**Who it affects**',
        '- Swimmers',
        '- Fish, about **40%** fewer',
        '',
        '1. First step',
        '2. Second step',
      ].join('\n');

      expect(markdownToHtml(markdown)).toBe(
        '<p><b>The river is polluted every spring.</b></p>' +
        '<p><b>How can we stop it?</b></p>' +
        '<p>Rain washes fertiliser into the water.</p>' +
        '<p><b>Who it affects</b></p>' +
        '<ul><li>Swimmers</li><li>Fish, about <b>40%</b> fewer</li></ul>' +
        '<ol><li>First step</li><li>Second step</li></ol>'
      );
    });

    it('makes links from Markdown links and bare URLs, and escapes HTML', () => {
      expect(markdownToHtml('- [Report](https://example.org/a), 2024 https://example.org/b.'))
        .toBe('<ul><li><a href="https://example.org/a" target="_blank" rel="noopener noreferrer">Report</a>, 2024 ' +
          '<a href="https://example.org/b" target="_blank" rel="noopener noreferrer">https://example.org/b</a>.</li></ul>');
      expect(markdownToHtml('a <script>x</script> & b')).toBe('<p>a &lt;script&gt;x&lt;/script&gt; &amp; b</p>');
    });

    it('turns headings into bold paragraphs', () => {
      expect(markdownToHtml('## Sources')).toBe('<p><b>Sources</b></p>');
    });
  });

  describe('looksLikeMarkdown', () => {
    it('detects lists and bold, not ordinary text', () => {
      expect(looksLikeMarkdown('- one\n- two')).toBeTrue();
      expect(looksLikeMarkdown('a **b** c')).toBeTrue();
      expect(looksLikeMarkdown('Just a sentence. And another - with a dash.')).toBeFalse();
    });
  });

  describe('sanitizePastedHtml', () => {
    it('keeps formatting and drops everything else', () => {
      const html = '<meta charset="utf-8"><div style="color:red"><h3>Title</h3><p class="x">Some <strong>bold</strong> and ' +
        '<em>italic</em> <a href="javascript:alert(1)">bad</a> <a href="https://example.org">good</a></p>' +
        '<ul>\n<li><p>One</p></li>\n<li>Two</li>\n</ul><script>alert(1)</script></div>';

      expect(sanitizePastedHtml(html)).toBe(
        '<p><b>Title</b></p>' +
        '<p>Some <b>bold</b> and <i>italic</i> bad ' +
        '<a href="https://example.org/" target="_blank" rel="noopener noreferrer">good</a></p>' +
        '<ul><li>One</li><li>Two</li></ul>'
      );
    });

    it('returns nothing when there is no formatting, so plain text or Markdown is used instead', () => {
      expect(sanitizePastedHtml('<pre><code>**bold**\n- item</code></pre>')).toBe('');
    });
  });
});
