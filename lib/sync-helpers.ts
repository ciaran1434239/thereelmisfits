// ── Blocklist ────────────────────────────────────────────────────────────────

export function isBlocklisted(title: string): boolean {
  // Generic words can be the film title (They Live, Broadcast News, Shorts).
  // Explicit review framing goes to the normal metadata classifier, not a
  // title-only discard. Obvious recurring formats are cheaper to skip.
  if (/\breviews?\b/i.test(title)) return false;
  return /^(?:\s*\[\s*(?:live|news|shorts)\s*\]|\s*\(?\s*(?:weekly recap|movie news|breaking news|live stream|livestream|shorts)\s*[:|]|\s*(?:friday night tights|fnt|open bar|weekly recap)\s*(?:#\s*\d+|[-–—:|]))/i.test(title);
}

// ── Title matching ────────────────────────────────────────────────────────────

function normalize(s: string): string {
  return s.toLowerCase().replace(/[^\w\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function hasTvEvidence(text: string) {
  return /\b(?:season\s+\d+|episodes?\s+\d+|s\d+e\d+|HBO\s+(?:original\s+)?(?:series|show)|(?:series|show)\s+on\s+HBO)\b/i.test(text);
}

export function titleMatchesContent(videoTitle: string, contentTitle: string): boolean {
  const title = normalize(contentTitle);
  const video = normalize(videoTitle);
  if (!title) return false;
  const index = (' ' + video + ' ').indexOf(' ' + title + ' ');
  if (index < 0) return false;
  const remainder = video.slice(index + title.length).trim();
  if (/^(?:part|chapter|volume|vol)\s+\w+|^(?:[2-9]|ii|iii|iv|vi|vii|viii)\b/i.test(remainder)) return false;
  // A single word needs title-like framing, not a random mention.
  if (!title.includes(' ')) return video.startsWith(title + ' ') && /\breview\b/i.test(videoTitle);
  return true;
}

// ── Season extraction ─────────────────────────────────────────────────────────

export function extractSeason(title: string): number | null {
  const match = title.match(/Season\s+(\d+)/i) || title.match(/\bS(\d{1,2})\b/i);
  if (match?.[1]) return parseInt(match[1], 10);
  return null;
}

// ── Release date gate ─────────────────────────────────────────────────────────

/**
 * Returns true if the content is released or releasing within 14 days.
 * This allows reviews for imminent releases (e.g. embargo lifts before opening day)
 * while still blocking reviews for films months away like The Odyssey.
 * Unknown date → true: we'd rather let an edge case through than silently miss reviews.
 */
export function isAvailableForReview(dateStr: string | null | undefined): boolean {
  if (!dateStr) return true;
  const releaseDate = new Date(dateStr);
  const windowEnd = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000); // now + 14 days
  return releaseDate <= windowEnd;
}

// ── Same-title disambiguation (remakes, reboots) ──────────────────────────────

interface TmdbHit {
  title?: string;
  name?: string;
  original_title?: string;
  original_name?: string;
  release_date?: string;
  first_air_date?: string;
}

export function pickBestByRelease<T extends TmdbHit>(results: T[], videoTitle: string, publishedAt: string | Date, expectedTitle: string): T | null {
  const expected = normalize(expectedTitle);
  if (!expected || !titleMatchesContent(videoTitle, expectedTitle)) return null;
  const published = new Date(publishedAt).getTime();
  if (!Number.isFinite(published)) return null;
  const year = videoTitle.match(/\((19\d{2}|20\d{2})\)|\b(?:movie|film|series)\s+(19\d{2}|20\d{2})\b/i);
  const explicit = year ? Number(year[1] ?? year[2]) : null;
  const candidates = results.filter(r => {
    const names = [r.title,r.name,r.original_title,r.original_name].filter(Boolean).map(n=>normalize(n!));
    const date = Date.parse(r.release_date ?? r.first_air_date ?? '');
    return names.includes(expected) && Number.isFinite(date) && date <= published + 14*86400000 &&
      (!explicit || new Date(date).getUTCFullYear()===explicit);
  });
  // An exact title can still be a remake. Do not rank ambiguous versions by popularity.
  return candidates.length === 1 ? candidates[0] ?? null : null;
}
