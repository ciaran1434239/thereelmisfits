import {
  needsAlternateStill,
  preferredStills,
  type Backdrop,
} from "./movie-presentation";
import { isHiddenGem, type GemSignals } from "./hidden-gem-rules";
import { hiddenGems, type Film } from "./home-rules";
import { headers, cookies } from "next/headers";
import {
  resolveRegion,
  REGION_COOKIE,
  offsetDay,
  qualifyAvailability,
  upcomingTheatricalDate,
  type Region,
  type AvailabilityShelf,
  type ReleaseEvidence,
} from "./availability-rules";
import {
  getVerdictsFeed,
  type VerdictFilter,
  type VerdictItem,
} from "@/lib/data/verdicts-feed";

export interface DiscoveryFilm extends VerdictItem {
  artwork: string | null;
  genres: number[];
  releaseDate: string | null;
  keywords: string[];
  streamingInRegion?: boolean;
}

interface TmdbResult extends ReleaseEvidence {
  id?: number;
  backdrop_path?: string | null;
  poster_path?: string | null;
  release_date?: string;
  genres?: { id: number; name: string }[];
  keywords?: { keywords?: { name: string }[] };
  title?: string;
  adult?: boolean;
  images?: { backdrops?: Backdrop[] };
}

const KEY = process.env.TMDB_API_KEY;
const AVAILABILITY_REGION = "GB"; // Legacy genre discovery only; homepage uses visitorRegion.

export function filmArtwork(
  path: string | null | undefined,
  size: "w1280" | "w780" | "w500" = "w780",
) {
  return typeof path === "string" &&
    path.startsWith("/") &&
    !path.startsWith("//")
    ? `https://image.tmdb.org/t/p/${size}${path}`
    : null;
}

async function tmdb<T>(path: string): Promise<T | null> {
  if (!KEY) return null;
  const sep = path.includes("?") ? "&" : "?";
  try {
    const res = await fetch(
      `https://api.themoviedb.org/3/${path}${sep}api_key=${encodeURIComponent(KEY)}&language=en-US`,
      {
        next: { revalidate: 3600 },
        signal: AbortSignal.timeout(8000),
      },
    );
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

async function details(item: VerdictItem): Promise<DiscoveryFilm> {
  const d = await tmdb<TmdbResult>(
    `movie/${item.movieId}?append_to_response=keywords,watch/providers`,
  );
  return {
    ...item,
    artwork:
      filmArtwork(d?.backdrop_path) ??
      filmArtwork(item.movieBackdropPath) ??
      filmArtwork(d?.poster_path, "w500"),
    genres: Array.isArray(d?.genres) ? d.genres.map((g) => g.id) : [],
    releaseDate: d?.release_date || null,
    streamingInRegion:
      !!d?.["watch/providers"]?.results?.[AVAILABILITY_REGION]?.flatrate
        ?.length,
    keywords: Array.isArray(d?.keywords?.keywords)
      ? d.keywords.keywords.map((k) => k.name.toLowerCase())
      : [],
  };
}

export async function getDiscoveryFilms(
  filter: VerdictFilter = "all",
  exclude: number[] = [],
): Promise<DiscoveryFilm[]> {
  const films = await getVerdictsFeed(filter, 60, exclude);
  // Cap concurrency; TMDB responses are cached for an hour. One details
  // request supplies the artwork, release date, genres, keywords and subscription availability.
  const enriched: DiscoveryFilm[] = [];
  for (let i = 0; i < films.length; i += 15) {
    enriched.push(...(await Promise.all(films.slice(i, i + 15).map(details))));
  }
  return enriched;
}

export interface GenreShelf {
  title: string;
  href: string;
  films: DiscoveryFilm[];
}

type GenreRule = {
  title: string;
  href: string;
  matches: (f: DiscoveryFilm) => boolean;
};
const has = (id: number) => (f: DiscoveryFilm) => f.genres.includes(id);
export function isSuperhero(keywords: string[]): boolean {
  return keywords.some((k) =>
    /\bsuper[ -]?hero(?:es)?\b|\bsupervillain\b/.test(k.toLowerCase()),
  );
}

const genreRules: GenreRule[] = [
  {
    title: "Horror",
    href: "/reviews?type=movie&genre=Horror",
    matches: has(27),
  },
  {
    title: "Superhero films",
    href: "/reviews?type=movie&keyword=superhero",
    matches: (f) => isSuperhero(f.keywords),
  },
  {
    title: "Science fiction",
    href: "/reviews?type=movie&genre=Science%20Fiction",
    matches: has(878),
  },
  {
    title: "Fantasy",
    href: "/reviews?type=movie&genre=Fantasy",
    matches: has(14),
  },
  {
    title: "Action",
    href: "/reviews?type=movie&genre=Action",
    matches: has(28),
  },
  {
    title: "Comedy",
    href: "/reviews?type=movie&genre=Comedy",
    matches: has(35),
  },
  { title: "Drama", href: "/reviews?type=movie&genre=Drama", matches: has(18) },
];

export function buildGenreShelves(
  films: DiscoveryFilm[],
  excluded: Set<number>,
): { shelves: GenreShelf[]; used: Set<number> } {
  const used = new Set(excluded);
  const shelves: GenreShelf[] = [];
  for (const rule of genreRules) {
    const selected = films
      .filter((f) => !used.has(f.movieId) && rule.matches(f))
      .slice(0, 3);
    // Don't present an empty section or an isolated thumbnail.
    if (selected.length < 2) continue;
    selected.forEach((f) => used.add(f.movieId));
    shelves.push({ title: rule.title, href: rule.href, films: selected });
  }
  return { shelves, used };
}

export async function homeArtwork(
  movieId: number,
  backdrop: string | null,
  hero = false,
) {
  const size = hero ? "w1280" : "w780";
  if (needsAlternateStill(movieId)) {
    const d = await tmdb<TmdbResult>(
      "movie/" +
        movieId +
        "?append_to_response=images&include_image_language=en,null",
    );
    if (d?.id === movieId) {
      const alternative = preferredStills(
        movieId,
        d.backdrop_path,
        d.images?.backdrops,
      )[0];
      return (
        filmArtwork(alternative, size) ?? filmArtwork(d.poster_path, "w500")
      );
    }
    // Preserve the known artwork if the API is temporarily unavailable.
  }
  const path =
    backdrop || (await tmdb<TmdbResult>("movie/" + movieId))?.backdrop_path;
  return filmArtwork(path, size);
}

export async function visitorRegion(requested?: string) {
  const [h, preferences] = await Promise.all([headers(), cookies()]);
  // Hosting infrastructure can supply a country-level header. Local dev has
  // no geolocation header. Store only an explicit country preference, not IP.
  return resolveRegion(
    requested,
    h.get("x-vercel-ip-country") ?? h.get("cf-ipcountry"),
    preferences.get(REGION_COOKIE)?.value,
  );
}

type CatalogueCandidate = {
  id: number;
  title: string;
  backdrop_path?: string | null;
  poster_path?: string | null;
};
type MovieList = { results?: CatalogueCandidate[]; total_pages?: number };
export type AvailabilityCardFilm = {
  id: number;
  title: string;
  artwork: string | null;
  date: string;
  providers: string[];
  score?: Film;
};

async function listCandidates(path: string) {
  const first = await tmdb<MovieList>(path + "&page=1");
  if (!Array.isArray(first?.results)) return [];
  const second =
    (first.total_pages ?? 1) > 1
      ? await tmdb<MovieList>(path + "&page=2")
      : null;
  const unique = new Map<number, CatalogueCandidate>();
  for (const f of [...first.results, ...(second?.results ?? [])]) {
    if (
      Number.isSafeInteger(f.id) &&
      f.id > 0 &&
      typeof f.title === "string" &&
      !unique.has(f.id)
    )
      unique.set(f.id, f);
  }
  return [...unique.values()];
}

const releaseDetails = (id: number) =>
  tmdb<TmdbResult>(
    "movie/" + id + "?append_to_response=release_dates,watch/providers",
  );

function availabilityPath(
  kind: AvailabilityShelf | "upcoming",
  region: Region,
  today: string,
) {
  const makeQuery = (p: Record<string, string>) =>
    "discover/movie?" +
    new URLSearchParams({
      include_adult: "false",
      include_video: "false",
      sort_by: "popularity.desc",
      ...p,
    }).toString();
  if (kind === "cinemas") return "movie/now_playing?region=" + region;
  if (kind === "upcoming") return "movie/upcoming?region=" + region;
  if (kind === "new")
    return makeQuery({
      region,
      with_release_type: "2|3|4",
      "release_date.gte": offsetDay(today, -30),
      "release_date.lte": today,
      "primary_release_date.gte": offsetDay(today, -30),
      "primary_release_date.lte": today,
    });
  return makeQuery({
    watch_region: region,
    with_watch_monetization_types: "flatrate",
    "primary_release_date.lte": today,
  });
}
async function qualifiedCard(
  f: CatalogueCandidate,
  d: TmdbResult | null,
  kind: AvailabilityShelf | "upcoming",
  region: Region,
  today: string,
  score?: Film,
): Promise<AvailabilityCardFilm | null> {
  if (!d || d.id !== f.id || d.adult === true) return null;
  const evidence =
    kind === "upcoming"
      ? (() => {
          const date = upcomingTheatricalDate(d, region, today);
          return date ? { date, providers: [] } : null;
        })()
      : qualifyAvailability(d, kind, region, today, kind === "cinemas");
  if (!evidence || (kind === "new" && (!score || score.count < 5))) return null;
  const artwork =
    (needsAlternateStill(f.id)
      ? await homeArtwork(f.id, d.backdrop_path ?? null)
      : null) ??
    filmArtwork(d.backdrop_path) ??
    filmArtwork(f.backdrop_path) ??
    filmArtwork(d.poster_path, "w500") ??
    filmArtwork(f.poster_path, "w500");
  if (!artwork && kind !== "upcoming") return null;
  return { id: f.id, title: d.title || f.title, artwork, ...evidence, score };
}
// Browse provider catalogue pages independently of homepage editorial exclusions.
// A provider page can contain fewer verified entries; navigation is by candidate page, not a fictional verified total.
export async function getRegionalCollection(
  films: Film[],
  kind: AvailabilityShelf | "upcoming",
  region: Region,
  page: number,
) {
  const today = new Date().toISOString().slice(0, 10);
  const listings = await tmdb<MovieList>(
    availabilityPath(kind, region, today) + "&page=" + page,
  );
  if (!Array.isArray(listings?.results))
    return {
      items: [] as AvailabilityCardFilm[],
      hasNext: false,
      unavailable: true,
    };
  const scores = new Map(films.map((f) => [f.id, f])),
    seen = new Set<number>();
  const candidates = listings.results
    .filter(
      (f) =>
        Number.isSafeInteger(f.id) &&
        f.id > 0 &&
        typeof f.title === "string" &&
        !seen.has(f.id) &&
        (seen.add(f.id), true) &&
        (kind !== "new" || (scores.get(f.id)?.count ?? 0) >= 5),
    )
    .slice(0, 20);
  const items: AvailabilityCardFilm[] = [];
  for (let i = 0; i < candidates.length; i += 8) {
    const checked = await Promise.all(
      candidates
        .slice(i, i + 8)
        .map(async (f) =>
          qualifiedCard(
            f,
            await releaseDetails(f.id),
            kind,
            region,
            today,
            scores.get(f.id),
          ),
        ),
    );
    items.push(...checked.filter((f): f is AvailabilityCardFilm => f !== null));
  }
  if (kind === "upcoming")
    items.sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
  return {
    items,
    hasNext: page < Math.min(500, Math.max(1, listings.total_pages ?? 1)),
    unavailable: false,
  };
}
export async function getAvailabilityShelves(
  films: Film[],
  region: Region,
  limit = 4,
) {
  const today = new Date().toISOString().slice(0, 10);
  const [cinemaList, newList, streamList] = await Promise.all([
    listCandidates(availabilityPath("cinemas", region, today)),
    listCandidates(availabilityPath("new", region, today)),
    listCandidates(availabilityPath("streaming", region, today)),
  ]);
  // Availability is a separate browsing intent from editorial rows.
  const used = new Set<number>();
  const scores = new Map(films.map((f) => [f.id, f]));
  const checked = new Map<number, Promise<TmdbResult | null>>();
  const getDetails = (id: number) => {
    const existing = checked.get(id);
    if (existing) return existing;
    const pending = releaseDetails(id);
    checked.set(id, pending);
    return pending;
  };
  async function select(list: CatalogueCandidate[], kind: AvailabilityShelf) {
    // Keep TMDB relevance order, but don't duplicate a film from another row.
    const reviewRank = (id: number) => scores.get(id)?.count ?? 0;
    const candidates = list
      .filter(
        (f) => !used.has(f.id) && (kind !== "new" || reviewRank(f.id) >= 5),
      )
      .sort((a, b) =>
        kind === "cinemas"
          ? // Within now playing, preserve TMDB's relevance order for films with
            // any reviews, including recent releases with a score still pending.
            Number(scores.has(b.id)) - Number(scores.has(a.id))
          : reviewRank(b.id) - reviewRank(a.id),
      )
      .slice(0, 32);
    const selected: AvailabilityCardFilm[] = [];
    for (let i = 0; i < candidates.length && selected.length < limit; i += 8) {
      const batch = candidates.slice(i, i + 8);
      const details = await Promise.all(batch.map((f) => getDetails(f.id)));
      for (let j = 0; j < batch.length && selected.length < limit; j++) {
        const f = batch[j]!,
          d = details[j];
        const card = await qualifiedCard(
          f,
          d ?? null,
          kind,
          region,
          today,
          scores.get(f.id),
        );
        if (!card) continue;
        selected.push(card);
        if (kind !== "new") used.add(f.id);
      }
    }
    return selected;
  }
  const cinemas = await select(cinemaList, "cinemas");
  const newScored = await select(newList, "new");
  // A shelf of pending scores does not add useful review content.
  const recent = newScored.length >= 2 ? newScored : [];
  recent.forEach((f) => used.add(f.id));
  const streaming = await select(streamList, "streaming");
  return { cinemas, recent, streaming };
}

export async function comingSoon(
  region: Region,
  excluded: Set<number>,
  limit = 4,
) {
  const today = new Date().toISOString().slice(0, 10);
  const list = await listCandidates(
    availabilityPath("upcoming", region, today),
  );
  const results: AvailabilityCardFilm[] = [];
  const candidates = list.filter((f) => !excluded.has(f.id)).slice(0, 24);
  for (let i = 0; i < candidates.length; i += 8) {
    const checked = await Promise.all(
      candidates
        .slice(i, i + 8)
        .map(async (f) =>
          qualifiedCard(
            f,
            await releaseDetails(f.id),
            "upcoming",
            region,
            today,
          ),
        ),
    );
    results.push(
      ...checked.filter((f): f is AvailabilityCardFilm => f !== null),
    );
  }
  return results
    .sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id)
    .slice(0, limit);
}

// Reserve gems only after validating their broader audience reach. Fetch at most
// 48 candidates in bounded parallel batches, with TMDB's one-hour cache.
export async function selectHiddenGems(
  films: Film[],
  used: Set<number>,
  limit = 4,
) {
  const candidates = hiddenGems(films, used, 48);
  const selected: Film[] = [];
  const now = Date.now();
  for (let i = 0; i < candidates.length && selected.length < limit; i += 12) {
    const batch = candidates.slice(i, i + 12);
    const reach = await Promise.all(
      batch.map((f) => tmdb<GemSignals>("movie/" + f.id)),
    );
    selected.push(
      ...batch.filter((f, index) =>
        isHiddenGem(reach[index] ?? null, f.id, now),
      ),
    );
  }
  // Prefer no shelf at all to one title or a padded row of blockbusters.
  return selected.length >= 2 ? selected.slice(0, limit) : [];
}

// Independent full-list gem pages: check every candidate in the requested page, even if only one qualifies. Home shelf retains the two-film minimum.
export async function getHiddenGemCollection(films: Film[], page: number) {
  const ranked = hiddenGems(films, new Set(), films.length);
  const size = 24,
    candidates = ranked.slice((page - 1) * size, page * size),
    items: Film[] = [];
  const now = Date.now();
  for (let i = 0; i < candidates.length; i += 8) {
    const batch = candidates.slice(i, i + 8);
    const signals = await Promise.all(
      batch.map((f) => tmdb<GemSignals>("movie/" + f.id)),
    );
    items.push(
      ...batch.filter((f, j) => isHiddenGem(signals[j] ?? null, f.id, now)),
    );
  }
  return { items, hasNext: page * size < ranked.length };
}
