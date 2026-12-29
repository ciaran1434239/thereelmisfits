import { PUBLIC_QUALITY_STATUSES, displayMovieTitle, displayQuote } from '@/lib/data/review-integrity';
import { unstable_cache } from 'next/cache';
import { supabase } from '@/lib/supabase';
import {
  charts,
  summarize,
  excerptScore,
  videoId,
  type Vote,
} from './home-rules';
import { mapRow, type VerdictItem } from './verdicts-feed';
import { summarizeCritics, selectCritics } from './critic-roster';

// The charts must see the full catalogue, independent of the latest-review feed.
// Cache the film totals and featured-critic roster only after all pages succeed.
export const getCatalogue = unstable_cache(
  async () => {
    const votes: Vote[] = [];
    const pageSize = 500;
    for (let offset = 0; ;) {
      const { data, error, count } = await supabase
        .from('reviews')
        .select(
          'id,movie_id,posted_at,recommend,youtube_video_id,movies!inner(title,backdrop_path),creators(id,name,handle,avatar_url)',
          { count: 'exact' },
        ).in('quality_status', PUBLIC_QUALITY_STATUSES)
        .not('recommend', 'is', null)
        .not('movie_id', 'is', null)
        .order('id')
        .range(offset, offset + pageSize - 1);
      if (error) throw error;
      for (const row of data) {
        const movie = Array.isArray(row.movies) ? row.movies[0] : row.movies;
        const creator = Array.isArray(row.creators)
          ? row.creators[0]
          : row.creators;
        if (movie)
          votes.push({
            movie_id: row.movie_id,
            posted_at: row.posted_at,
            recommend: row.recommend,
            title: displayMovieTitle(movie.title),
            backdrop: movie.backdrop_path,
            reviewId: String(row.id),
            youtubeVideoId: row.youtube_video_id ?? null,
            creator: creator
              ? {
                  id: String(creator.id),
                  name: creator.name,
                  handle: creator.handle ?? null,
                  avatarUrl: creator.avatar_url ?? null,
                }
              : null,
          });
      }
      offset += data.length;
      if (!data.length || offset >= (count ?? Infinity)) break;
    }
    const now = Date.now();
    return {
      films: summarize(votes, now),
      votes,
      critics: selectCritics(summarizeCritics(votes, now)),
    };
  },
  ['critics-home-catalogue-v5-quality'],
  { revalidate: 300 },
);

export async function getHomeCharts() {
  const [{ films, critics, votes }, { data: pin }] = await Promise.all([
    getCatalogue(),
    supabase
      .from('editorial_pins')
      .select('movie_id,pinned_until')
      .maybeSingle(),
  ]);
  const active =
    pin?.pinned_until && Date.parse(pin.pinned_until) > Date.now()
      ? pin.movie_id
      : undefined;
  return { films, critics, votes, ...charts(films, active) };
}

export async function takes(id: number) {
  const { data, error } = await supabase
    .from('reviews')
    .select(
      'id,youtube_video_id,posted_at,snippet,verdict_short,score,recommend,movie_id,movies(id,title,backdrop_path),creators(id,name,handle,avatar_url)',
    ).in('quality_status', PUBLIC_QUALITY_STATUSES)
    .eq('movie_id', id)
    .not('recommend', 'is', null)
    .order('posted_at', { ascending: false, nullsFirst: false });
  if (error) throw error;
  const rows: VerdictItem[] = data.map(mapRow).filter((r) => !!r.creatorId);
  const rank = (r: VerdictItem) =>
    excerptScore(displayQuote(r.snippet, r.recommend, 180), r.recommend) + (videoId(r.youtubeVideoId) ? 2 : 0);
  rows.sort((a, b) => rank(b) - rank(a));
  const first = rows.find((r) => r.recommend) ?? rows[0];
  if (!first) return [];
  const others = rows.filter((r) => r.creatorId !== first.creatorId);
  const second =
    others.find((r) => r.recommend !== first.recommend) ?? others[0];
  return second ? [first, second] : [first];
}
