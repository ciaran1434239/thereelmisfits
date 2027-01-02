import { scopeKey, scopeLabel } from "./scope.ts";
export type TVRow = {
  id: string;
  show_id: number | null;
  season_number: number | null;
  episode_number: number | null;
  quality_status: string;
  creator_id: string | null;
  title: string | null;
  youtube_video_id: string | null;
  shows: { title: string } | { title: string }[] | null;
  creators: { name: string } | { name: string }[] | null;
};
const first = <T>(v: T | T[] | null): T | null =>
  Array.isArray(v) ? (v[0] ?? null) : v;
// A title can suggest a narrower target, but cannot prove either scope or
// verdict. The hints are for spending priority, never an eligibility rule.
export function narrowerScopeHint(title: string, episode: number | null) {
  return (
    episode != null ||
    /\b(?:episodes?|premiere|finale|part\s+[12]\s+of\s+\d+|s\d{1,2}\s*e\d{1,3})\b/i.test(
      title,
    )
  );
}
export function tvRecoveryPriority(rows: TVRow[], limit = 20) {
  const groups = new Map<
    string,
    {
      showId: number;
      title: string;
      season: number | null;
      episode: number | null;
      label: string;
      rows: {
        id: string;
        creatorId: string;
        critic: string;
        title: string;
        videoId: string;
        narrower: boolean;
      }[];
    }
  >();
  for (const r of rows) {
    if (
      !r.show_id ||
      r.quality_status !== "legacy" ||
      !r.creator_id ||
      !r.youtube_video_id ||
      !/^[\w-]{11}$/.test(r.youtube_video_id)
    )
      continue;
    const key = scopeKey(r.season_number, r.episode_number),
      show = first(r.shows),
      critic = first(r.creators);
    if (!key || !show || !critic) continue;
    const id = r.show_id + ":" + key,
      g = groups.get(id) ?? {
        showId: r.show_id,
        title: show.title,
        season: r.season_number,
        episode: r.episode_number,
        label: scopeLabel(r.season_number, r.episode_number),
        rows: [],
      };
    g.rows.push({
      id: r.id,
      creatorId: r.creator_id,
      critic: critic.name,
      title: r.title ?? "Untitled source",
      videoId: r.youtube_video_id,
      narrower: narrowerScopeHint(r.title ?? "", r.episode_number),
    });
    groups.set(id, g);
  }
  return [...groups.values()]
    .map((g) => ({
      ...g,
      storedCritics: new Set(g.rows.map((r) => r.creatorId)).size,
      possibleFullCritics: new Set(
        g.rows.filter((r) => !r.narrower).map((r) => r.creatorId),
      ).size,
      rows: g.rows.sort(
        (a, b) =>
          Number(a.narrower) - Number(b.narrower) ||
          a.critic.localeCompare(b.critic) ||
          a.id.localeCompare(b.id),
      ),
    }))
    .sort(
      (a, b) =>
        b.possibleFullCritics - a.possibleFullCritics ||
        b.storedCritics - a.storedCritics ||
        a.showId - b.showId,
    )
    .slice(0, limit);
}
