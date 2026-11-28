// The single place that knows the public URL of a challenge page; build every challenge link with it.
// The frontend has an identical copy in frontend/src/app/shared/utils/challenge-url.ts; keep both in step.

const MAX_SLUG_LENGTH = 60;
const CHALLENGE_PATH = /^\/c\/(\d+)[^/]*$/;

// NFKD without combining marks, lower-case, letters and digits joined by single dashes, at most 60 characters
export function challengeSlug(title: string | null | undefined): string {
  const slug = (title ?? "")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{Nd}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
  return Array.from(slug).slice(0, MAX_SLUG_LENGTH).join("").replace(/-+$/, "");
}

// "/c/12-clean-water", or "/c/12" without a usable title; non-ASCII slugs are percent-encoded
export function challengePath(id: number, title?: string | null): string {
  const slug = challengeSlug(title);
  return slug ? `/c/${id}-${encodeURIComponent(slug)}` : `/c/${id}`;
}

// The id is the leading digits of "/c/<id>-<slug>"; the slug is decorative and may be wrong or missing
export function parseChallengePath(pathname: string): number | null {
  const match = pathname.match(CHALLENGE_PATH);
  const id = match ? Number(match[1]) : NaN;
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}
