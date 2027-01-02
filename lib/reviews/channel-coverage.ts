// Private admin coverage. These are stored verdicts, not an accuracy benchmark.
import { distinctScored } from "../data/critic-score.ts";
import { PUBLIC_QUALITY_STATUSES, QUARANTINE_FILTER } from "../data/review-integrity.ts";
import { scopeKey, verifiedNeutral } from "./scope.ts";

type RosterChannel = { id: string; content_types: string[] | null };
export type CoverageReview = {
  id: string;
  creator_id: string | null;
  movie_id: number | null;
  show_id: number | null;
  game_id: number | null;
  season_number: number | null;
  episode_number: number | null;
  recommend: boolean | null;
  quality_status: string;
  is_neutral: boolean;
  posted_at: string | null;
};
export type CoverageScan = {
  creator_id: string;
  last_attempt_at: string | null;
  last_complete_at: string | null;
  failed: boolean;
  pending: number;
};
export type ChannelCoverage = {
  id: string;
  films: number;
  verifiedFilms: number;
  recentFilms: number;
  pendingFilms: number;
  withheldFilms: number;
  verifiedTvScopes: number;
  legacyTvRows: number;
  scan: "not_scanned" | "incomplete" | "scanned" | "unknown";
  uninspectedUploads: number | null;
};
const quarantined = new Set(QUARANTINE_FILTER.slice(1, -1).split(","));
const positiveId = (id: number | null) => Number.isSafeInteger(id) && (id ?? 0) > 0;
const date = (r: CoverageReview) => Date.parse(r.posted_at ?? "") || 0;

export function buildChannelCoverage(
  roster: RosterChannel[], reviews: CoverageReview[], scans: CoverageScan[],
  now = Date.now(),
) {
  const byScan = new Map(scans.map(s => [s.creator_id, s]));
  const byChannel = new Map<string, ChannelCoverage>();
  for (const c of roster) {
    if (!c.content_types?.includes("review")) continue;
    const s = byScan.get(c.id);
    byChannel.set(c.id, {
      id: c.id, films: 0, verifiedFilms: 0, recentFilms: 0, pendingFilms: 0, withheldFilms: 0,
      verifiedTvScopes: 0, legacyTvRows: 0,
      scan: !s ? "unknown" : s.failed || (s.last_attempt_at && !s.last_complete_at) ? "incomplete" : s.last_complete_at ? "scanned" : "not_scanned",
      uninspectedUploads: s?.pending ?? null,
    });
  }
  const filmVotes: CoverageReview[] = [];
  const tvScopes = new Map<string, CoverageReview>();
  for (const r of reviews) {
    const c = r.creator_id ? byChannel.get(r.creator_id) : undefined;
    if (!c) continue;
    const movie = positiveId(r.movie_id) && r.show_id === null && r.game_id === null &&
      r.season_number === null && r.episode_number === null;
    const tv = positiveId(r.show_id) && r.movie_id === null && r.game_id === null;
    if (movie) {
      if (r.quality_status === "pending" && r.recommend === null && !r.is_neutral) c.pendingFilms++;
      if (r.quality_status === "needs_review") c.withheldFilms++;
      if (!quarantined.has(r.id) && !r.is_neutral &&
          PUBLIC_QUALITY_STATUSES.includes(r.quality_status) &&
          typeof r.recommend === "boolean") filmVotes.push(r);
    } else if (tv) {
      if (r.quality_status === "legacy") c.legacyTvRows++;
      const scope = scopeKey(r.season_number, r.episode_number);
      if (!scope || quarantined.has(r.id) || r.quality_status !== "verified" ||
          (typeof r.recommend !== "boolean" && !verifiedNeutral(r))) continue;
      const key = JSON.stringify([r.creator_id, r.show_id, scope]);
      const old = tvScopes.get(key);
      if (!old || date(r)>date(old) || (date(r)===date(old) && r.id>old.id)) tvScopes.set(key,r);
    }
  }
  for (const r of distinctScored(filmVotes, r => ({creator:r.creator_id,target:String(r.movie_id)}))) {
    const c = byChannel.get(r.creator_id!)!;
    c.films++;
    if (r.quality_status === "verified") c.verifiedFilms++;
    const posted = Date.parse(r.posted_at ?? "");
    if (posted >= now-30*86400000 && posted <= now) c.recentFilms++;
  }
  for (const r of tvScopes.values()) byChannel.get(r.creator_id!)!.verifiedTvScopes++;
  const channels = [...byChannel.values()];
  const sum = (key: "films"|"verifiedFilms"|"recentFilms"|"pendingFilms"|"withheldFilms"|"verifiedTvScopes"|"legacyTvRows") =>
    channels.reduce((n,c) => n+c[key],0);
  return {
    channels,
    summary: {
      channels: channels.length,
      filmContributors: channels.filter(c=>c.films>0).length,
      verifiedContributors: channels.filter(c=>c.verifiedFilms>0).length,
      recentContributors: channels.filter(c=>c.recentFilms>0).length,
      scanned: channels.filter(c=>c.scan==="scanned").length,
      incomplete: channels.filter(c=>c.scan==="incomplete").length,
      notScanned: channels.filter(c=>c.scan==="not_scanned").length,
      unknownScans: channels.filter(c=>c.scan==="unknown").length,
      films: sum("films"), verifiedFilms: sum("verifiedFilms"), recentFilms: sum("recentFilms"),
      pendingFilms: sum("pendingFilms"), withheldFilms: sum("withheldFilms"),
      verifiedTvScopes: sum("verifiedTvScopes"), legacyTvRows: sum("legacyTvRows"),
      uninspectedUploads: channels.some(c=>c.uninspectedUploads===null)
        ? null : channels.reduce((n,c)=>n+(c.uninspectedUploads??0),0),
    },
  };
}
export type CoverageReport = ReturnType<typeof buildChannelCoverage>;
export type CoverageFilter = "all" | "no-films" | "legacy-only" | "verified" | "not-scanned";
export function matchesCoverage(c: ChannelCoverage | undefined, filter: CoverageFilter) {
  if (filter==="all") return true;
  if (!c) return false; // unavailable data is not zero coverage
  if (filter==="no-films") return c.films===0;
  if (filter==="legacy-only") return c.films>0 && c.verifiedFilms===0;
  if (filter==="verified") return c.verifiedFilms>0;
  return c.scan==="not_scanned";
}
