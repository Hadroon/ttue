// Helpers for turning stored rich-text HTML into plain text that is safe to re-emit
const NAMED_ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const BLOCK_TAG = /<\/?(?:p|div|br|hr|li|ul|ol|h[1-6]|blockquote|pre|table|tr|td|th|section|article|header|footer|figure|figcaption)\b[^>]*>/gi;

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, ref: string) => {
    if (ref[0] !== "#") {
      return NAMED_ENTITIES[ref.toLowerCase()] ?? match;
    }
    const code = ref[1] === "x" || ref[1] === "X" ? parseInt(ref.slice(2), 16) : parseInt(ref.slice(1), 10);
    const valid = code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff);
    return valid ? String.fromCodePoint(code) : match;
  });
}

function truncate(text: string, maxLength: number): string {
  return text.length > maxLength ? text.slice(0, Math.max(0, maxLength - 1)).trimEnd() + "…" : text;
}

// Block-level tags mark line breaks; plain text without them keeps its own newlines
function toLines(html: string): string[] {
  let text = html.replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, " ");
  if (text.search(BLOCK_TAG) !== -1) {
    text = text.replace(/\s+/g, " ").replace(BLOCK_TAG, "\n");
  }
  return decodeEntities(text.replace(/<[^>]*>/g, ""))
    .split("\n")
    .map(line => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

export function toPlainText(html: string, maxLength: number): string {
  return truncate(toLines(html).join(" "), maxLength);
}

// Plain-text paragraphs (not escaped) with a total length cap
export function toParagraphs(html: string, maxLength: number): string[] {
  const paragraphs: string[] = [];
  let remaining = maxLength;
  for (const line of toLines(html)) {
    if (line.length > remaining) {
      paragraphs.push(truncate(line, remaining));
      break;
    }
    paragraphs.push(line);
    remaining -= line.length;
  }
  return paragraphs;
}
