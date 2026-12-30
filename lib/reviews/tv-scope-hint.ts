// Display-only hint. These title markers justify inspection, not a change to
// the stored identity or score. A complete limited season can mention episodes.
export function tvScopeHint(title: string, isTv: boolean): string | null {
  if (!isTv) return null;
  if (/\b(?:series|season)\s+premiere\b/i.test(title))
    return "Premiere mentioned";
  if (
    /\bepisodes?\s*(?:#\s*)?\d+\b|\bs\d{1,2}\s*e\d{1,3}\b|\bepisode\s+(?:one|two|three|four|five|six|seven|eight|nine|ten)\b/i.test(
      title,
    )
  )
    return "Episode scope mentioned";
  return null;
}
