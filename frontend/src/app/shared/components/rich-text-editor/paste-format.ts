// Turns pasted content into the small set of tags the editor toolbar itself produces:
// p, br, b, i, u, ul, ol, li and a (web and mailto links only). Everything else is unwrapped or dropped.

const FORMATTING_SELECTOR = 'b, i, u, ul, ol, a';
const DROPPED_TAGS = new Set(['SCRIPT', 'STYLE', 'META', 'LINK', 'TITLE', 'HEAD', 'NOSCRIPT', 'TEMPLATE', 'IFRAME', 'OBJECT', 'SVG', 'IMG', 'BUTTON', 'INPUT', 'TEXTAREA', 'SELECT']);
const BLOCK_TAGS = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE', 'PRE', 'SECTION', 'ARTICLE', 'TABLE', 'TR']);
const HEADING_TAGS = new Set(['H1', 'H2', 'H3', 'H4', 'H5', 'H6']);
const INLINE_MAP: Record<string, string> = { B: 'b', STRONG: 'b', I: 'i', EM: 'i', U: 'u' };

/** Clean pasted HTML; returns '' when it carries no formatting worth keeping. */
export function sanitizePastedHtml(html: string): string {
  const source = new DOMParser().parseFromString(html, 'text/html');
  const out = document.createElement('div');
  copyChildren(source.body, out, out);
  return out.querySelector(FORMATTING_SELECTOR) ? out.innerHTML : '';
}

function copyChildren(from: Node, to: HTMLElement, root: HTMLElement): void {
  from.childNodes.forEach(child => copyNode(child, to, root));
}

function copyNode(node: Node, to: HTMLElement, root: HTMLElement): void {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = node.textContent ?? '';
    // Whitespace between block elements in the source markup is not content
    if (!/^\s*\n\s*$/.test(text)) {
      to.appendChild(document.createTextNode(text));
    }
    return;
  }
  if (!(node instanceof Element) || DROPPED_TAGS.has(node.tagName.toUpperCase())) {
    return;
  }

  const tag = node.tagName.toUpperCase();
  const target = (name: string) => to.appendChild(document.createElement(name));

  if (tag === 'BR') {
    target('br');
  } else if (tag === 'UL' || tag === 'OL') {
    copyChildren(node, target(tag.toLowerCase()), root);
  } else if (tag === 'LI') {
    // A stray li outside a list gets a list of its own
    const list = to.tagName === 'UL' || to.tagName === 'OL' ? to : target('ul');
    copyChildren(node, list.appendChild(document.createElement('li')), root);
  } else if (INLINE_MAP[tag] || isBoldSpan(node)) {
    copyChildren(node, target(INLINE_MAP[tag] ?? 'b'), root);
  } else if (tag === 'A') {
    const href = safeHref(node.getAttribute('href'));
    if (href) {
      const anchor = target('a') as HTMLAnchorElement;
      anchor.href = href;
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
      copyChildren(node, anchor, root);
    } else {
      copyChildren(node, to, root);
    }
  } else if (BLOCK_TAGS.has(tag) && hasBlockChild(node)) {
    // A wrapper (for example a div around the whole message) adds nothing of its own
    copyChildren(node, to, root);
  } else if (BLOCK_TAGS.has(tag)) {
    // Paragraphs only at the top level; inside a list item or paragraph, just keep the content
    const block = to === root ? target('p') : to;
    copyChildren(node, HEADING_TAGS.has(tag) ? block.appendChild(document.createElement('b')) : block, root);
  } else {
    copyChildren(node, to, root);
  }
}

function hasBlockChild(el: Element): boolean {
  return Array.from(el.children).some(child => {
    const tag = child.tagName.toUpperCase();
    return BLOCK_TAGS.has(tag) || tag === 'UL' || tag === 'OL' || tag === 'LI';
  });
}

function isBoldSpan(el: Element): boolean {
  const weight = (el as HTMLElement).style?.fontWeight ?? '';
  return el.tagName === 'SPAN' && (weight === 'bold' || Number(weight) >= 600);
}

function safeHref(href: string | null): string | null {
  if (!href) return null;
  try {
    const url = new URL(href, 'https://invalid.invalid');
    if ((url.protocol === 'https:' || url.protocol === 'http:') && url.hostname !== 'invalid.invalid') return url.href;
    if (url.protocol === 'mailto:') return href;
  } catch {
    // not a URL
  }
  return null;
}

const MARKDOWN_HINT = /(^|\n)\s*([-*+]|\d+[.)])\s+\S|\*\*[^*\n]+\*\*|(^|\n)#{1,6}\s+\S|\[[^\]\n]+\]\(https?:\/\//;

/** True when plain text uses Markdown that should become formatting (lists, bold, headings, links). */
export function looksLikeMarkdown(text: string): boolean {
  return MARKDOWN_HINT.test(text);
}

/** Convert the Markdown a chat assistant writes into editor HTML. Nested lists are flattened. */
export function markdownToHtml(markdown: string): string {
  const html: string[] = [];
  let paragraph: string[] = [];
  let list: { tag: 'ul' | 'ol'; items: string[] } | null = null;

  const flushParagraph = () => {
    if (paragraph.length) html.push(`<p>${paragraph.join(' ')}</p>`);
    paragraph = [];
  };
  const flushList = () => {
    if (list) html.push(`<${list.tag}>${list.items.map(item => `<li>${item}</li>`).join('')}</${list.tag}>`);
    list = null;
  };
  const addItem = (tag: 'ul' | 'ol', content: string) => {
    flushParagraph();
    if (list?.tag !== tag) {
      flushList();
      list = { tag, items: [] };
    }
    list!.items.push(inlineMarkdown(content));
  };

  for (const rawLine of markdown.replace(/\r\n?/g, '\n').split('\n')) {
    const line = rawLine.trim();
    let match: RegExpMatchArray | null;
    if (!line || /^(```|---+|\*\*\*+)$/.test(line)) {
      flushParagraph();
      flushList();
    } else if ((match = line.match(/^[-*+]\s+(.*)$/))) {
      addItem('ul', match[1]);
    } else if ((match = line.match(/^\d+[.)]\s+(.*)$/))) {
      addItem('ol', match[1]);
    } else if ((match = line.match(/^#{1,6}\s+(.*)$/))) {
      flushParagraph();
      flushList();
      html.push(`<p><b>${inlineMarkdown(match[1].replace(/^\*\*(.*)\*\*$/, '$1'))}</b></p>`);
    } else {
      flushList();
      paragraph.push(inlineMarkdown(line));
    }
  }
  flushParagraph();
  flushList();
  return html.join('');
}

const INLINE = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>()]*[^\s<>().,;:!?'"])|\*\*(.+?)\*\*|__(.+?)__|\*([^*\s][^*]*?)\*/g;

function inlineMarkdown(text: string): string {
  let result = '';
  let last = 0;
  for (const match of text.matchAll(INLINE)) {
    result += escapeHtml(text.slice(last, match.index));
    const [whole, linkText, linkUrl, bareUrl, bold1, bold2, italic] = match;
    if (linkUrl) result += link(linkUrl, inlineMarkdown(linkText));
    else if (bareUrl) result += link(bareUrl, escapeHtml(bareUrl));
    else if (bold1 ?? bold2) result += `<b>${inlineMarkdown(bold1 ?? bold2)}</b>`;
    else if (italic) result += `<i>${inlineMarkdown(italic)}</i>`;
    else result += escapeHtml(whole);
    last = match.index! + whole.length;
  }
  return result + escapeHtml(text.slice(last));
}

function link(url: string, innerHtml: string): string {
  const href = safeHref(url);
  return href ? `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${innerHtml}</a>` : innerHtml;
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
