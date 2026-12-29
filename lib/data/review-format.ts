// Runtime fields use clock notation or YouTube's ISO 8601 durations.
export function durationSeconds(
  runtime: string | null | undefined,
): number | null {
  if (!runtime) return null;
  const value = runtime.trim();
  const iso = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/i.exec(value);
  if (iso && (iso[1] || iso[2] || iso[3])) {
    return (
      Number(iso[1] ?? 0) * 3600 +
      Number(iso[2] ?? 0) * 60 +
      Number(iso[3] ?? 0)
    );
  }
  if (/^\d+(?::[0-5]\d){1,2}$/.test(value)) {
    return value
      .split(':')
      .reduce((seconds, part) => seconds * 60 + Number(part), 0);
  }
  return null;
}

type ReviewFormat = {
  videoTitle?: string | null;
  creatorName: string;
  runtime?: string | null;
};

// YouTube does not provide orientation with the public videos.list endpoint.
// Exclude clips likely to be Shorts from this curated feed, not from scoring.
export function isShortReview(
  review: ReviewFormat,
  apiDuration?: number | null,
) {
  const title = review.videoTitle ?? '';
  if (
    /#shorts?\b|\b(?:youtube short|short review|60[- ]second review|one[- ]minute review)\b/i.test(
      title,
    )
  )
    return true;
  if (
    review.creatorName.toLowerCase() === 'austin burke' &&
    /\bquick review\b/i.test(title)
  )
    return true;
  const seconds = apiDuration ?? durationSeconds(review.runtime);
  return seconds !== null && seconds > 0 && seconds <= 180;
}
