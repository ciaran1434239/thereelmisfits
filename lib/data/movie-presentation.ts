// Display choices only: never edit a quotation or infer a new verdict.
type Take = {
  quote: string | null;
  quality_status?: string | null;
  critic?: { handle?: string | null } | null;
  youtube_video_id: string | null;
};
const emphatic = {
  positive:
    /\b(?:favorite|favourite|masterpiece|best|outstanding|loved|brilliant)\b/i,
  negative:
    /\b(?:worst|hated|unwatchable|relentlessly tedious|dreadful|disaster|awful)\b/i,
};
const clear = {
  positive: /\b(?:excellent|great|strongest|fantastic|spectacular)\b/i,
  negative: /\b(?:boring|tedious|terrible|painful|a mess|waste)\b/i,
};
export function standoutTake<T extends Take>(
  rows: T[],
  positive: boolean,
  exclude?: string | null,
): T | undefined {
  const polarity = positive ? "positive" : "negative";
  const score = (quote: string) =>
    emphatic[polarity].test(quote) ? 10 : clear[polarity].test(quote) ? 4 : 0;
  return rows
    .filter(
      (r) =>
        r.quote &&
        r.critic?.handle &&
        r.critic.handle !== exclude &&
        r.youtube_video_id &&
        /^[\w-]{11}$/.test(r.youtube_video_id) &&
        score(r.quote),
    )
    .sort(
      (a, b) =>
        Number(b.quality_status === "verified") -
          Number(a.quality_status === "verified") ||
        score(b.quote!) - score(a.quote!) ||
        a.quote!.length - b.quote!.length,
    )[0];
}
type Backdrop = {
  file_path?: string;
  width?: number;
  height?: number;
  iso_639_1?: string | null;
  vote_average?: number;
  vote_count?: number;
};
export function stillCandidates(
  primary?: string | null,
  images: Backdrop[] = [],
) {
  const valid = (path?: string | null): path is string =>
    !!path && /^\/[\w.-]+\.(?:jpg|jpeg|png|webp)$/i.test(path);
  const candidates = images
    .filter(
      (i) =>
        valid(i.file_path) &&
        (i.width ?? 0) >= 780 &&
        (i.height ?? 0) >= 430 &&
        !i.iso_639_1,
    )
    .sort(
      (a, b) =>
        (b.vote_count ?? 0) - (a.vote_count ?? 0) ||
        (b.vote_average ?? 0) - (a.vote_average ?? 0),
    )
    .map((i) => i.file_path!);
  // Try the catalogue's best-rated text-free alternatives, then its default.
  return [...new Set([...candidates.slice(0, 3), primary].filter(valid))];
}
