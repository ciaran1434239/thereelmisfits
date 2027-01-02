import { supabase } from "@/lib/supabase";
import { tvShelf, type TvShelfReview } from "./tv-shelf";

export async function getTvRecommendations(limit = 8) {
  const rows: TvShelfReview[] = [];
  for (let offset = 0; ;) {
    const { data, error, count } = await supabase
      .from("reviews")
      .select(
        "id,creator_id,show_id,movie_id,game_id,quality_status,season_number,episode_number,is_neutral,recommend,posted_at,shows!inner(id,title,backdrop_path,poster_path)",
        { count: "exact" },
      )
      .eq("quality_status", "verified")
      .not("show_id", "is", null)
      .is("movie_id", null)
      .is("game_id", null)
      .is("episode_number", null)
      .order("id")
      .range(offset, offset + 499);
    if (error) return []; // Never publish partial aggregates.
    if (!data?.length) break;
    rows.push(...data);
    offset += data.length;
    if (count != null && offset >= count) break;
  }
  return tvShelf(rows, limit);
}
