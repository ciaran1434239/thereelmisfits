import { PUBLIC_QUALITY_STATUSES, displayMovieTitle } from '@/lib/data/review-integrity';
import { supabase } from '@/lib/supabase';
import { durationSeconds, isShortReview } from './review-format';
import { videoId } from './home-rules';

export interface VerdictItem {
  reviewId: string;
  youtubeVideoId: string | null;
  videoTitle?: string | null;
  runtime?: string | null;
  postedAt: string;
  snippet: string | null;
  verdictShort: string | null;
  score: number | null;
  recommend: boolean;
  movieId: number;
  movieTitle: string;
  movieBackdropPath?: string | null;
  creatorId: string;
  creatorName: string;
  creatorHandle: string | null;
  creatorAvatarUrl: string | null;
  criticCount: number;
  scoredCount: number;
  recCount: number;
}

export type VerdictFilter = 'all' | 'recommend' | 'skip' | `channel:${string}`;

export interface PosterFilm {
  movieId: number;
  movieTitle: string;
  reviewCount: number;
  pctPositive: number;
}

// ── Verdict feed — widens window until the requested number of films ──────────────────────────

export async function getVerdictsFeed(
  filter: VerdictFilter = 'all',
  limit = 24,
  excludeMovieIds: number[] = [],
  options: { excludeShorts?: boolean } = {},
): Promise<VerdictItem[]> {
  // One entry per movie (its latest verdict). Widen the window until there are enough movies.
  for (const days of [7, 30, 365, null]) {
    const since = days
      ? new Date(Date.now() - days * 86_400_000).toISOString()
      : null;
    const rows = await fetchVerdicts(since, filter, 400);
    const candidates = rows.filter((v) => !excludeMovieIds.includes(v.movieId));
    // Check format before grouping so a full-length review can replace a Short.
    const eligible = options.excludeShorts
      ? await landscapeReviews(candidates, limit)
      : candidates;
    const items = groupByMovie(eligible);
    if (items.length >= limit || days === null)
      return withTotals(items.slice(0, limit));
  }
  return [];
}

// Only used on the homepage. Metadata is cached; score totals and other feeds
// continue to include all scored reviews. Do not send API keys to the browser.
async function landscapeReviews(rows: VerdictItem[], limit: number) {
  const candidates = rows.filter((r) => !isShortReview(r));
  const eligible: VerdictItem[] = [];
  const seen = new Set<number>();
  for (let i = 0; i < candidates.length; i += 50) {
    const batch = candidates.slice(i, i + 50);
    const ids = [
      ...new Set(
        batch
          .filter((r) => durationSeconds(r.runtime) === null)
          .map((r) => videoId(r.youtubeVideoId))
          .filter((id): id is string => !!id),
      ),
    ].sort();
    const durations = await youtubeDurations(ids);
    for (const review of batch) {
      if (!isShortReview(review, durations.get(review.youtubeVideoId ?? ''))) {
        eligible.push(review);
        seen.add(review.movieId);
      }
    }
    if (seen.size >= limit) break;
  }
  return eligible;
}

async function youtubeDurations(ids: string[]) {
  const durations = new Map<string, number>();
  const key = process.env.YOUTUBE_API_KEY;
  if (!key || !ids.length) return durations;
  const query = new URLSearchParams({
    part: 'contentDetails',
    id: ids.join(','),
    fields: 'items(id,contentDetails(duration))',
    key,
  });
  try {
    const response = await fetch(
      'https://www.googleapis.com/youtube/v3/videos?' + query,
      {
        next: { revalidate: 86400 },
        signal: AbortSignal.timeout(3000),
      },
    );
    if (!response.ok) return durations;
    const data = (await response.json()) as {
      items?: { id: string; contentDetails?: { duration?: string } }[];
    };
    for (const item of data.items ?? []) {
      const seconds = durationSeconds(item.contentDetails?.duration);
      if (seconds !== null) durations.set(item.id, seconds);
    }
  } catch {
    // When metadata is unavailable, title and stored runtime checks still work.
  }
  return durations;
}

// Counts every review of each film (including unscored ones) so cards match the movie page.
async function withTotals(items: VerdictItem[]): Promise<VerdictItem[]> {
  if (!items.length) return items;
  const { data } = await supabase
    .from('reviews')
    .select('movie_id, recommend').in('quality_status', PUBLIC_QUALITY_STATUSES)
    .in(
      'movie_id',
      items.map((i) => i.movieId),
    );

  const totals = new Map<
    number,
    { all: number; scored: number; rec: number }
  >();
  for (const r of data ?? []) {
    const t = totals.get(r.movie_id) ?? { all: 0, scored: 0, rec: 0 };
    t.all += 1;
    if (r.recommend !== null) {
      t.scored += 1;
      if (r.recommend) t.rec += 1;
    }
    totals.set(r.movie_id, t);
  }
  return items.map((i) => {
    const t = totals.get(i.movieId);
    return t
      ? { ...i, criticCount: t.all, scoredCount: t.scored, recCount: t.rec }
      : i;
  });
}

function groupByMovie(rows: VerdictItem[]): VerdictItem[] {
  const byMovie = new Map<number, VerdictItem>();
  for (const r of rows) {
    const g = byMovie.get(r.movieId);
    if (g) {
      g.criticCount += 1;
      g.scoredCount += 1;
      g.recCount += r.recommend ? 1 : 0;
    } else {
      byMovie.set(r.movieId, {
        ...r,
        criticCount: 1,
        scoredCount: 1,
        recCount: r.recommend ? 1 : 0,
      });
    }
  }
  return [...byMovie.values()];
}

async function fetchVerdicts(
  since: string | null,
  filter: VerdictFilter,
  limit: number,
): Promise<VerdictItem[]> {
  let query = supabase
    .from('reviews')
    .select(
      'id, youtube_video_id, title, runtime, posted_at, snippet, verdict_short, score, recommend, movie_id, movies(id, title, backdrop_path), creators(id, name, handle, avatar_url)',
    ).in('quality_status', PUBLIC_QUALITY_STATUSES)
    .not('recommend', 'is', null)
    .not('movie_id', 'is', null)
    .order('posted_at', { ascending: false, nullsFirst: false })
    .limit(limit);

  if (since) query = (query as any).gte('posted_at', since);
  if (filter === 'recommend') query = (query as any).eq('recommend', true);
  if (filter === 'skip') query = (query as any).eq('recommend', false);
  if (filter.startsWith('channel:')) {
    query = (query as any).eq('creator_id', filter.slice(8));
  }

  const { data } = await query;
  return (data ?? []).map((r) => mapRow(r as any));
}

export function mapRow(r: any): VerdictItem {
  const movie = Array.isArray(r.movies) ? r.movies[0] : r.movies;
  const creator = Array.isArray(r.creators) ? r.creators[0] : r.creators;
  return {
    reviewId: String(r.id),
    youtubeVideoId: r.youtube_video_id ?? null,
    videoTitle: r.title ?? null,
    runtime: r.runtime ?? null,
    postedAt: r.posted_at,
    snippet: r.snippet ?? null,
    verdictShort: r.verdict_short ?? null,
    score: r.score ?? null,
    recommend: !!r.recommend,
    movieId: r.movie_id,
    movieTitle: displayMovieTitle(movie?.title ?? 'Unknown'),
    movieBackdropPath: movie?.backdrop_path ?? null,
    creatorId: String(creator?.id ?? ''),
    creatorName: creator?.name ?? 'Unknown',
    creatorHandle: creator?.handle ?? null,
    creatorAvatarUrl: creator?.avatar_url ?? null,
    criticCount: 1,
    scoredCount: 1,
    recCount: r.recommend ? 1 : 0,
  };
}

// ── Poster rail — 6 most-reviewed films in last 30 days ─────────────────────

export async function getPosterRailFilms(limit = 6): Promise<PosterFilm[]> {
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();

  const { data } = await supabase
    .from('reviews')
    .select('movie_id, recommend, movies(id, title)').in('quality_status', PUBLIC_QUALITY_STATUSES)
    .not('movie_id', 'is', null)
    .not('recommend', 'is', null)
    .gte('posted_at', since);

  if (!data?.length) return [];

  const byFilm = new Map<
    number,
    { title: string; count: number; recs: number }
  >();
  for (const r of data) {
    if (!r.movie_id) continue;
    const movie = (Array.isArray(r.movies) ? r.movies[0] : r.movies) as {
      title?: string;
    } | null;
    const b = byFilm.get(r.movie_id);
    if (b) {
      b.count++;
      if (r.recommend) b.recs++;
    } else
      byFilm.set(r.movie_id, {
        title: displayMovieTitle(movie?.title ?? 'Unknown'),
        count: 1,
        recs: r.recommend ? 1 : 0,
      });
  }

  return [...byFilm.entries()]
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, limit)
    .map(([movieId, b]) => ({
      movieId,
      movieTitle: b.title,
      reviewCount: b.count,
      pctPositive: Math.round((b.recs / b.count) * 100),
    }));
}
