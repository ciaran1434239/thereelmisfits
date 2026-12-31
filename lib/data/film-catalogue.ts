import {
  PUBLIC_QUALITY_STATUSES,
  displayMovieTitle,
} from "@/lib/data/review-integrity";
import { unstable_cache } from "next/cache";
import { supabase } from "@/lib/supabase";
import { summarize, type Vote } from "./home-rules";
import { summarizeCritics, selectCritics } from "./critic-roster";
// The charts must see the full catalogue, independent of the latest-review feed.
// Cache the film totals and featured-critic roster only after all pages succeed.
export const getCatalogue = unstable_cache(
  async () => {
    const votes: Vote[] = [];
    const pageSize = 500;
    for (let offset = 0; ;) {
      const { data, error, count } = await supabase
        .from("reviews")
        .select(
          "id,movie_id,creator_id,posted_at,recommend,youtube_video_id,movies!inner(title,backdrop_path),creators(id,name,handle,avatar_url)",
          { count: "exact" },
        )
        .in("quality_status", PUBLIC_QUALITY_STATUSES)
        .not("recommend", "is", null)
        .not("movie_id", "is", null)
        .order("id")
        .range(offset, offset + pageSize - 1);
      if (error) throw error;
      for (const row of data) {
        const movie = Array.isArray(row.movies) ? row.movies[0] : row.movies;
        const creator = Array.isArray(row.creators)
          ? row.creators[0]
          : row.creators;
        if (movie && creator && row.creator_id)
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
                  id: String(row.creator_id),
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
  ["critics-home-catalogue-v6-distinct"],
  { revalidate: 300, tags: ["review-scores"] },
);
