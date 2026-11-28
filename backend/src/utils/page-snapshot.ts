import { challengePath } from "./challenge-url";
import { escapeHtml, toParagraphs, toPlainText } from "./html-text";
import { COUNTRY_CODE_SET, DEFAULT_LANGUAGE, LANGUAGE_CODE_SET, countryName } from "./locales";

// Readable HTML placed inside <app-root> for crawlers that do not run JavaScript; Angular replaces it on bootstrap.
// Every value is user-authored, so it is reduced to plain text and escaped; stored HTML is never emitted.

const MAX_LONG_TEXT = 5000;
const MAX_IDEA_TEXT = 500;
const MAX_SUMMARY = 160;
const CONTAINER_STYLE = "max-width:760px;margin:0 auto;padding:24px 16px;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;line-height:1.6;color:#1f2328";
const MUTED_STYLE = "color:#57606a";
const APP_ROOT = /<app-root\b([^>]*)>[\s\S]*?<\/app-root\s*>/i;

export interface SnapshotChallengeLink {
  id: number;
  title: string;
}

export interface SnapshotChallengeSummary extends SnapshotChallengeLink {
  description: string;
}

export interface SnapshotChallenge extends SnapshotChallengeSummary {
  type: string;
  tags: unknown;
  creatorUsername: string | null;
  countryCode?: string | null;
  place?: string | null;
  language?: string | null;
}

export interface SnapshotIdea {
  title: string;
  content: string;
  authorUsername: string | null;
}

function container(parts: string[]): string {
  return `<main style="${CONTAINER_STYLE}">${parts.join("")}</main>`;
}

function link(href: string, text: string): string {
  return `<a href="${escapeHtml(href)}">${escapeHtml(text)}</a>`;
}

function challengeLink(challenge: SnapshotChallengeLink): string {
  return link(challengePath(challenge.id, challenge.title), challenge.title);
}

function paragraphs(html: string, maxLength: number): string {
  return toParagraphs(html, maxLength).map(text => `<p>${escapeHtml(text)}</p>`).join("");
}

export function renderHomeSnapshot(siteName: string, description: string, challenges: SnapshotChallengeLink[]): string {
  return container([
    `<h1>${escapeHtml(siteName)}</h1>`,
    `<p>${escapeHtml(description)}</p>`,
    challenges.length
      ? `<h2>Top challenges</h2><ul>${challenges.map(challenge => `<li>${challengeLink(challenge)}</li>`).join("")}</ul>`
      : "",
    `<p>${link("/challenges", "Browse all challenges")} · ${link("/how-it-works", "How it works")}</p>`,
  ]);
}

export function renderChallengeListSnapshot(challenges: SnapshotChallengeSummary[]): string {
  const items = challenges.map(challenge => {
    const summary = toPlainText(challenge.description, MAX_SUMMARY);
    return `<li style="margin-bottom:12px">${challengeLink(challenge)}${summary ? `<br>${escapeHtml(summary)}` : ""}</li>`;
  });
  return container([
    "<h1>Challenges and proposals</h1>",
    items.length ? `<ul>${items.join("")}</ul>` : "<p>No challenges yet.</p>",
    `<p>${link("/", "Home")} · ${link("/how-it-works", "How it works")}</p>`,
  ]);
}

export function renderChallengeSnapshot(challenge: SnapshotChallenge, ideas: SnapshotIdea[], draft: string | null): string {
  const tags = Array.isArray(challenge.tags) ? challenge.tags.filter((tag): tag is string => typeof tag === "string") : [];
  const details = [
    challenge.type === "proposal" ? "Proposal" : "Challenge",
    challenge.creatorUsername ? `posted by @${challenge.creatorUsername}` : "",
    tags.length ? `Tags: ${tags.join(", ")}` : "",
  ].filter(Boolean).join(" · ");

  const ideaSections = ideas.map(idea => [
    "<section>",
    `<h3>${escapeHtml(idea.title)}</h3>`,
    idea.authorUsername ? `<p style="${MUTED_STYLE}">by @${escapeHtml(idea.authorUsername)}</p>` : "",
    paragraphs(idea.content, MAX_IDEA_TEXT),
    "</section>",
  ].join(""));
  const draftText = draft ? paragraphs(draft, MAX_LONG_TEXT) : "";

  const language = challenge.language && LANGUAGE_CODE_SET.has(challenge.language) ? challenge.language : DEFAULT_LANGUAGE;
  // Generated labels stay marked as English inside content written in another language
  const labelLang = language === DEFAULT_LANGUAGE ? "" : ` lang="${DEFAULT_LANGUAGE}"`;
  const location = challenge.countryCode && COUNTRY_CODE_SET.has(challenge.countryCode)
    ? [challenge.place?.trim(), countryName(challenge.countryCode)].filter(Boolean).join(", ")
    : "";

  return container([
    `<article lang="${escapeHtml(language)}">`,
    `<h1>${escapeHtml(challenge.title)}</h1>`,
    `<p style="${MUTED_STYLE}"${labelLang}>${escapeHtml(details)}</p>`,
    location ? `<p style="${MUTED_STYLE}"${labelLang}>${escapeHtml(`Location: ${location}`)}</p>` : "",
    paragraphs(challenge.description, MAX_LONG_TEXT),
    ideaSections.length ? `<h2${labelLang}>Top ideas</h2>${ideaSections.join("")}` : "",
    draftText ? `<h2${labelLang}>Draft bill</h2>${draftText}` : "",
    "</article>",
    `<p>${link("/challenges", "Browse all challenges")}</p>`,
  ]);
}

// A function replacement keeps "$" sequences in user content literal
export function injectSnapshot(html: string, snapshot: string): string {
  return html.replace(APP_ROOT, (_, attributes: string) => `<app-root${attributes}>${snapshot}</app-root>`);
}
