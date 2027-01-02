import { scopeKey, scopeLabel, scopedReviews, type ScopedReview } from "../reviews/scope.ts";

export type ShowMetadata = { id: number; title: string; backdrop_path: string | null; poster_path: string | null };
export type TvShelfReview = ScopedReview & { show_id: number; movie_id?: number | null; game_id?: number | null; shows: ShowMetadata | ShowMetadata[] | null };

// Only verified whole-season/whole-series targets qualify. No episode vote can
// contribute to either, and a critic's latest neutral supersedes their binary.
export function tvShelf(rows: TvShelfReview[], limit = 8) {
  const groups = new Map<string, { show: ShowMetadata; season: number | null; key: string; rows: TvShelfReview[] }>();
  for (const row of rows) {
    const key = scopeKey(row.season_number, row.episode_number);
    if (row.quality_status !== "verified" || row.movie_id != null || row.game_id != null || row.episode_number != null || !key) continue;
    const show = Array.isArray(row.shows) ? row.shows[0] : row.shows;
    if (!show || show.id !== row.show_id) continue;
    const id = `${show.id}:${key}`;
    const group = groups.get(id) ?? { show, season: row.season_number ?? null, key, rows: [] };
    group.rows.push(row);
    groups.set(id, group);
  }
  const eligible = [...groups.values()].flatMap(g => {
    const score = scopedReviews(g.rows, g.key);
    if (score.pct === null || score.pct < 75) return [];
    return [{ ...g.show, season: g.season, label: scopeLabel(g.season, null),
      pct: score.pct, count: score.total,
      latest: Math.max(0, ...score.visible.map(r => Date.parse(r.posted_at ?? "") || 0)),
      href: `/show/${g.show.id}${g.season ? "/season/"+g.season : ""}` }];
  }).sort((a,b) => b.latest-a.latest || b.count-a.count || b.pct-a.pct || a.id-b.id || (a.season??0)-(b.season??0));
  const distinct = new Set<number>();
  return eligible.filter(v => {
    if (distinct.has(v.id)) return false;
    distinct.add(v.id); return true;
  }).slice(0, limit);
}
