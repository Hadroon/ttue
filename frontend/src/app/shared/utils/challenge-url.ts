// Public URL of a challenge page: /c/<id>-<slug>. The backend has an identical copy in
// backend/src/utils/challenge-url.ts (sitemap, canonical, redirects); keep both in step.

const MAX_SLUG_LENGTH = 60;

// NFKD without combining marks, lower-case, letters and digits joined by single dashes, at most 60 characters
export function challengeSlug(title: string | null | undefined): string {
  const slug = (title ?? '')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{Nd}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
  return Array.from(slug).slice(0, MAX_SLUG_LENGTH).join('').replace(/-+$/, '');
}

// The ":slug" route segment, e.g. "12-clean-water", or just "12" when no title is known
export function challengeSegment(id: number | string, title?: string | null): string {
  const slug = challengeSlug(title);
  return slug ? `${id}-${slug}` : String(id);
}

/** Router link commands, e.g. ['/c', '12-clean-water']; the page fixes its own URL if the title is unknown */
export function challengeLink(id: number | string, title?: string | null): string[] {
  return ['/c', challengeSegment(id, title)];
}

/** Path for string inputs such as share links; not percent-encoded, the router encodes it */
export function challengePath(id: number | string, title?: string | null): string {
  return `/c/${challengeSegment(id, title)}`;
}

// The id is the leading digits of the ":slug" segment
export function parseChallengeId(segment: string | null | undefined): number | null {
  const match = /^(\d+)/.exec(segment ?? '');
  const id = match ? Number(match[1]) : NaN;
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}
