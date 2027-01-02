import {
  identityIssue,
  targetIssue,
  normalizeTitle,
  catalogueTitle,
  televisionCue,
  explicitlyYear,
  titleMention,
  type Identity,
  type Source,
  type Target,
} from "./policy.ts";

type TmdbHit = {
  id: number;
  title?: string;
  name?: string;
  original_title?: string;
  original_name?: string;
  release_date?: string;
  first_air_date?: string;
  season_air_date?: string;
  episode_air_date?: string;
  episode_number?: number;
  backdrop_path?: string | null;
  poster_path?: string | null;
};
export type CatalogMatch = Target & {
  backdrop_path: string | null;
  poster_path: string | null;
  cover_image_id?: string | null;
  showFirstAirDate?: string;
  yearSearch?: number;
};
const BLOCKED_SHOWS = new Set([321564, 101978]);
type SearchResult = { results: TmdbHit[]; total_pages: number };
export type CatalogueFailure =
  | "catalogue_access_denied"
  | "catalogue_rate_limited"
  | "catalogue_provider_error"
  | "catalogue_request_rejected"
  | "catalogue_timeout"
  | "catalogue_network_error"
  | "catalogue_invalid_response";
type FailureReporter = (failure: CatalogueFailure) => void;
export type CatalogueUnconfirmed =
  | "catalogue_search_too_broad"
  | "catalogue_exact_title_missing"
  | "catalogue_release_unconfirmed"
  | "catalogue_year_mismatch"
  | "catalogue_multiple_versions"
  | "catalogue_cross_medium_ambiguous"
  | "catalogue_target_evidence_unconfirmed"
  | "ambiguous_catalogue_match";
type UnconfirmedReporter = (reason: CatalogueUnconfirmed) => void;
function httpFailure(status: number): CatalogueFailure {
  return status === 401 || status === 403 ? "catalogue_access_denied"
    : status === 402 || status === 429 ? "catalogue_rate_limited"
    : status === 408 ? "catalogue_timeout"
    : status >= 500 ? "catalogue_provider_error" : "catalogue_request_rejected";
}
function exceptionFailure(error: unknown): CatalogueFailure {
  return error instanceof SyntaxError ? "catalogue_invalid_response"
    : error instanceof Error && ["AbortError", "TimeoutError"].includes(error.name)
      ? "catalogue_timeout" : "catalogue_network_error";
}
async function tmdbSearch(
  title: string,
  type: "movie" | "tv",
  key: string,
  candidate = false,
  explicitYear?: number,
  onFailure?: FailureReporter,
  onUnconfirmed?: UnconfirmedReporter,
): Promise<TmdbHit[] | null> {
  const fail = (reason: CatalogueFailure) => {
    onFailure?.(reason);
    return null;
  };
  if (!key) return fail("catalogue_access_denied");
  try {
    const pages = async (page: number): Promise<SearchResult | null> => {
      try {
        const q = new URLSearchParams({
          api_key: key,
          query: title,
          language: "en-US",
          page: String(page),
          include_adult: "false",
        });
        if (explicitYear !== undefined)
          q.set(type === "movie" ? "primary_release_year" : "first_air_date_year", String(explicitYear));
        const r = await fetch(
          "https://api.themoviedb.org/3/search/" + type + "?" + q,
          { next: { revalidate: 86400 }, signal: AbortSignal.timeout(10_000) },
        );
        if (!r.ok) return fail(httpFailure(r.status));
        const data = await r.json();
        if (!data || !Array.isArray(data.results) ||
            !Number.isSafeInteger(data.total_pages) || data.total_pages < 0 ||
            (data.page !== undefined && data.page !== page) ||
            (data.total_pages === 0 && data.results.length !== 0) ||
            data.results.some((hit: unknown) => {
              if (!hit || typeof hit !== "object") return true;
              const h = hit as TmdbHit;
              const name = type === "movie" ? h.title : h.name;
              const textFields = [h.original_title, h.original_name, h.release_date, h.first_air_date,
                h.backdrop_path, h.poster_path];
              return !Number.isSafeInteger(h.id) || h.id <= 0 || typeof name !== "string" || !name.trim() ||
                textFields.some(value => value != null && typeof value !== "string");
            })) return fail("catalogue_invalid_response");
        return data;
      } catch (error) {
        return fail(exceptionFailure(error));
      }
    };
    const first = await pages(1);
    // A successful but overly broad search remains an editorial uncertainty.
    if (!first) return null;
    if (first.total_pages > (candidate ? 15 : 5)) {
      onUnconfirmed?.("catalogue_search_too_broad");
      return null;
    }
    if (first.total_pages > 1 && !first.results.length) return fail("catalogue_invalid_response");
    const rest = await Promise.all(
      Array.from({ length: Math.max(0, first.total_pages - 1) }, (_, i) => pages(i + 2)),
    );
    if (rest.some(r => r === null)) return null;
    if (rest.some(r => r!.total_pages !== first.total_pages || !r!.results.length))
      return fail("catalogue_invalid_response");
    const all = [...first.results, ...rest.flatMap(r => r?.results ?? [])];
    // A shifting catalogue page can silently lose a competing adaptation.
    if (new Set(all.map(h => h.id)).size !== all.length)
      return fail("catalogue_invalid_response");
    return all;
  } catch (error) {
    return fail(exceptionFailure(error));
  }
}
function matchHit(
  hit: TmdbHit,
  type: "movie" | "tv",
  identity: Identity,
  candidate = false,
): CatalogMatch | null {
  const title = type === "movie" ? hit.title : hit.name;
  const releaseDate =
    type === "movie"
      ? hit.release_date
      : identity.scope === "episode"
        ? hit.episode_air_date
        : identity.season !== null
          ? hit.season_air_date
          : hit.first_air_date;
  if (!Number.isInteger(hit.id) || !title || !releaseDate) return null;
  const names = [
    title,
    type === "movie" ? hit.original_title : hit.original_name,
  ]
    .filter(Boolean)
    .map((t) => catalogueTitle(t!, candidate));
  if (!names.includes(catalogueTitle(identity.title ?? "", candidate)))
    return null;
  if (type === "tv" && BLOCKED_SHOWS.has(hit.id)) return null;
  return {
    id: hit.id,
    title,
    medium: type,
    releaseDate,
    season: type === "tv" ? identity.season : null,
    ...(type === "tv" && identity.scope === "episode"
      ? { episode: hit.episode_number }
      : {}),
    showFirstAirDate: type === "tv" ? hit.first_air_date : undefined,
    backdrop_path: hit.backdrop_path ?? null,
    poster_path: hit.poster_path ?? null,
  };
}
// Pure matching: require an exact canonical name, safe release version and
// corroboration if the same name is also an eligible film or television show.
export function chooseTmdbMatch(
  identity: Identity,
  source: Source,
  movies: TmdbHit[],
  shows: TmdbHit[],
  transcript?: string,
  candidate = false,
  allowExactEpisode = false,
  onUnconfirmed?: UnconfirmedReporter,
): CatalogMatch | null {
  if (
    identityIssue(identity, source, transcript, candidate, allowExactEpisode) ||
    !identity.title ||
    !identity.medium ||
    identity.medium === "game"
  )
    return null;
  const own = identity.medium === "movie" ? movies : shows;
  const other = identity.medium === "movie" ? shows : movies;
  const opposite = identity.medium === "movie" ? "tv" : "movie";
  const date = Date.parse(source.publishedAt);
  const exactCandidates = own
    .map((h) =>
      matchHit(h, identity.medium as "movie" | "tv", identity, candidate),
    )
    .filter((h): h is CatalogMatch => !!h);
  const ownCandidates = exactCandidates
    .filter(
      (h) =>
        Number.isFinite(Date.parse(h.releaseDate)) &&
        Date.parse(h.releaseDate) <= date + 14 * 86400000,
    );
  const explicit = source.title.match(/\((19\d{2}|20\d{2})\)/);
  const year = explicit ? Number(explicit[1]) : identity.year;
  const unique = [
    ...new Map(ownCandidates.map((h) => [h.id, h])).values(),
  ].filter((h) => year === null || Number(h.releaseDate.slice(0, 4)) === year);
  if (unique.length !== 1) {
    // Diagnostics only: keep the original match decision exactly as before.
    // Detect title existence independently of release date (matchHit requires one).
    const exactNameExists = own.some(h =>
      !(identity.medium === "tv" && BLOCKED_SHOWS.has(h.id)) &&
      [identity.medium === "movie" ? h.title : h.name,
        identity.medium === "movie" ? h.original_title : h.original_name]
        .some(n => n && catalogueTitle(n, candidate) === catalogueTitle(identity.title!, candidate)));
    onUnconfirmed?.(unique.length > 1 ? "catalogue_multiple_versions"
      : ownCandidates.length > 0 ? "catalogue_year_mismatch"
      : exactCandidates.length > 0 || exactNameExists ? "catalogue_release_unconfirmed"
      : "catalogue_exact_title_missing");
    return null;
  }
  const match = unique[0]!;
  // Canonical translated title can differ from title in the source; defer rather than guess.
  if (
    targetIssue(
      identity,
      source,
      match,
      transcript,
      candidate,
      allowExactEpisode,
    )
  ) {
    onUnconfirmed?.("catalogue_target_evidence_unconfirmed");
    return null;
  }
  const crossMedium = other
    .map((h) =>
      matchHit(
        h,
        opposite,
        candidate
          ? { ...identity, season: null, episode: null, scope: "whole" }
          : identity,
        candidate,
      ),
    )
    .filter((h): h is CatalogMatch => !!h)
    .some(
      (h) =>
        Number.isFinite(Date.parse(h.releaseDate)) &&
        Date.parse(h.releaseDate) <= date + 14 * 86400000,
    );
  if (crossMedium) {
    const text = [
      source.title,
      identity.evidence ?? "",
      identity.thumbnailText ?? "",
    ].join(" ");
    const titleYear = Number(match.releaseDate.slice(0, 4));
    const filmCue =
      /\b(?:movie|film)\s+(?:review|retrospective)\b/i.test(text) ||
      explicitlyYear(text, titleYear);
    const tvCue =
      televisionCue(text) || /\b(?:tv|series|season)\s+review\b/i.test(text);
    if (identity.medium === "movie" ? !filmCue || tvCue : !tvCue) {
      onUnconfirmed?.("catalogue_cross_medium_ambiguous");
      return null;
    }
  }
  return match;
}
export async function resolveTarget(
  identity: Identity,
  source: Source,
  tmdbKey: string,
  transcript?: string,
  candidate = false,
  allowExactEpisode = false,
  yearAwarePreview = false,
  onFailure?: FailureReporter,
  onUnconfirmed?: UnconfirmedReporter,
): Promise<CatalogMatch | null> {
  if (
    identityIssue(identity, source, transcript, candidate, allowExactEpisode) ||
    !identity.title ||
    !identity.medium
  )
    return null;
  if (identity.medium === "game") {
    try {
      const { searchGames } = await import("@/lib/igdb");
      const hits = await searchGames(identity.title);
      const candidates = hits.filter(
        (h: any) =>
          normalizeTitle(h.name ?? "") === normalizeTitle(identity.title!) &&
          h.first_release_date,
      );
      const candidatesById = [
        ...new Map(candidates.map((h: any) => [h.id, h])).values(),
      ];
      if (candidatesById.length !== 1) return null;
      const hit = candidatesById[0] as any;
      const match: CatalogMatch = {
        id: hit.id,
        title: hit.name,
        medium: "game",
        season: null,
        releaseDate: new Date(hit.first_release_date * 1000)
          .toISOString()
          .slice(0, 10),
        backdrop_path: null,
        poster_path: null,
        cover_image_id: hit.cover?.image_id ?? null,
      };
      return targetIssue(identity, source, match, transcript, candidate)
        ? null
        : match;
    } catch {
      return null;
    }
  }
  // Only for the experimental movie preview: a literal (year) plus explicit
  // movie-review label can bound an otherwise too-broad catalogue search.
  // Never infer year from upload date or use this for season/episode searches.
  const explicit = source.title.match(/\((19\d{2}|20\d{2})\)/);
  const year = explicit ? Number(explicit[1]) : undefined;
  const narrowed =
    yearAwarePreview &&
    candidate &&
    identity.medium === "movie" &&
    year !== undefined &&
    (identity.year === null || identity.year === year) &&
    titleMention(source.title, identity.title, true) &&
    /\b(?:movie|film)\s+(?:review|retrospective)\b/i.test(source.title) &&
    !televisionCue(source.title + " " + (identity.thumbnailText ?? ""));
  const searchYear = narrowed ? year : undefined;
  const [movies, shows] = await Promise.all([
    tmdbSearch(identity.title, "movie", tmdbKey, candidate, searchYear, onFailure, onUnconfirmed),
    tmdbSearch(identity.title, "tv", tmdbKey, candidate, searchYear, onFailure, onUnconfirmed),
  ]);
  if (!movies || !shows) return null;
  // A later-season review must use that season's own air date, not the
  // series premiere year. Unreleased or missing seasons cannot be assumed.
  if (identity.medium === "tv" && identity.season !== null) {
    const hits = shows.filter((s) =>
      [s.name, s.original_name].some(
        (n) =>
          n &&
          catalogueTitle(n, candidate) ===
            catalogueTitle(identity.title!, candidate),
      ),
    );
    let incomplete = false;
    const failSeason = (failure: CatalogueFailure) => {
      incomplete = true;
      onFailure?.(failure);
    };
    await Promise.all(
      hits.map(async (s) => {
        try {
          const q = new URLSearchParams({
            api_key: tmdbKey,
            language: "en-US",
          });
          const r = await fetch(
            `https://api.themoviedb.org/3/tv/${s.id}/season/${identity.season}${allowExactEpisode && identity.scope === "episode" ? "/episode/" + identity.episode : ""}?${q}`,
            { next: { revalidate: 86400 }, signal: AbortSignal.timeout(10000) },
          );
          // A confirmed 404 is a missing season/episode; other errors
          // cannot eliminate a competing series from consideration.
          if (r.status === 404) return;
          if (!r.ok) return failSeason(httpFailure(r.status));
          const data = await r.json();
          const exactEpisode = allowExactEpisode && identity.scope === "episode";
          if (!data || data.season_number !== identity.season ||
              (exactEpisode && data.episode_number !== identity.episode) ||
              (data.air_date !== null && typeof data.air_date !== "string"))
            return failSeason("catalogue_invalid_response");
          // Unknown or unreleased dates are not proof of a release.
          if (typeof data.air_date === "string") {
            if (exactEpisode) {
              s.episode_air_date = data.air_date;
              s.episode_number = data.episode_number;
            } else s.season_air_date = data.air_date;
          }
        } catch (error) {
          failSeason(exceptionFailure(error));
        }
      }),
    );
    if (incomplete) return null;
  }
  const match = chooseTmdbMatch(
    identity,
    source,
    movies,
    shows,
    transcript,
    candidate,
    allowExactEpisode,
    onUnconfirmed,
  );
  return match && searchYear !== undefined
    ? { ...match, yearSearch: searchYear }
    : match;
}

export type CatalogueResolution =
  | { kind: "matched"; target: CatalogMatch }
  | { kind: "unconfirmed"; reason: CatalogueUnconfirmed }
  | { kind: "error"; reason: CatalogueFailure };

// Detailed operational result for intake and new review verification.
// Preserve the legacy nullable API for existing audits and previews.
export async function resolveTargetDetailed(
  identity: Identity, source: Source, key: string, transcript?: string,
  candidate = false, allowExactEpisode = false, yearAwarePreview = false,
): Promise<CatalogueResolution> {
  const failures = new Set<CatalogueFailure>();
  let unconfirmed: CatalogueUnconfirmed = "ambiguous_catalogue_match";
  const target = await resolveTarget(identity, source, key, transcript,
    candidate, allowExactEpisode, yearAwarePreview, failure => failures.add(failure), reason => { unconfirmed = reason; });
  // Both movie and TV queries run concurrently. Select a deterministic
  // priority, preferring a provider-wide fault over a malformed response.
  const priority: CatalogueFailure[] = [
    "catalogue_access_denied", "catalogue_rate_limited", "catalogue_request_rejected",
    "catalogue_provider_error", "catalogue_timeout", "catalogue_network_error",
    "catalogue_invalid_response",
  ];
  const reason = priority.find(failure => failures.has(failure));
  if (reason) return { kind: "error", reason };
  return target ? { kind: "matched", target } : { kind: "unconfirmed", reason: unconfirmed };
}
