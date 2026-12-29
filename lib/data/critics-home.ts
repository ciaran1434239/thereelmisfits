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

// The charts must see the full catalogue, independent of the latest-review feed.
// Cache only the resulting movie totals, never a partial page of a failed query.
export const getCatalogue = unstable_cache(
  async () => {
    const votes: Vote[] = [];
    const pageSize = 500;
    for (let offset = 0; ;) {
      const { data, error, count } = await supabase
        .from('reviews')
        .select(
          'movie_id,posted_at,recommend,movies!inner(title,backdrop_path)',
          { count: 'exact' },
        )
        .not('recommend', 'is', null)
        .not('movie_id', 'is', null)
        .order('id')
        .range(offset, offset + pageSize - 1);
      if (error) throw error;
      for (const row of data) {
        const movie = Array.isArray(row.movies) ? row.movies[0] : row.movies;
        if (movie)
          votes.push({
            movie_id: row.movie_id,
            posted_at: row.posted_at,
            recommend: row.recommend,
            title: movie.title,
            backdrop: movie.backdrop_path,
          });
      }
      offset += data.length;
      if (!data.length || offset >= (count ?? Infinity)) break;
    }
    return summarize(votes, Date.now());
  },
  ['critics-home-catalogue-v1'],
  { revalidate: 300 },
);

export async function getHomeCharts() {
  const [films, { data: pin }] = await Promise.all([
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
  return { films, ...charts(films, active) };
}

export async function takes(id: number) {
  const { data, error } = await supabase
    .from('reviews')
    .select(
      'id,youtube_video_id,posted_at,snippet,verdict_short,score,recommend,movie_id,movies(id,title,backdrop_path),creators(id,name,handle,avatar_url)',
    )
    .eq('movie_id', id)
    .not('recommend', 'is', null)
    .order('posted_at', { ascending: false, nullsFirst: false });
  if (error) throw error;
  const rows: VerdictItem[] = data.map(mapRow).filter((r) => !!r.creatorId);
  const rank = (r: VerdictItem) =>
    excerptScore(r.snippet, r.recommend) + (videoId(r.youtubeVideoId) ? 2 : 0);
  rows.sort((a, b) => rank(b) - rank(a));
  const first = rows.find((r) => r.recommend) ?? rows[0];
  if (!first) return [];
  const others = rows.filter((r) => r.creatorId !== first.creatorId);
  const second =
    others.find((r) => r.recommend !== first.recommend) ?? others[0];
  return second ? [first, second] : [first];
}
