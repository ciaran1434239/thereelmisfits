import { supabase } from "@/lib/supabase";
import { qualityFields } from "./quality.ts";
import type { Source } from "./policy.ts";
import type { CatalogMatch } from "./resolve.ts";

export async function storePending(
  source: Source,
  target: CatalogMatch,
  creatorId: string,
) {
  let existing = supabase
    .from("reviews")
    .select("id")
    .eq("creator_id", creatorId);
  if (target.medium === "movie") existing = existing.eq("movie_id", target.id);
  else if (target.medium === "game")
    existing = existing.eq("game_id", target.id);
  else {
    existing = existing.eq("show_id", target.id).is("episode_number", null);
    existing =
      target.season === null
        ? existing.is("season_number", null)
        : existing.eq("season_number", target.season);
  }
  const dup = await existing.limit(1);
  if (dup.error || dup.data?.length) return false;
  const slug =
    target.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "") +
    "-" +
    target.id;
  const common = { id: target.id, title: target.title, slug };
  const item =
    target.medium === "movie"
      ? await supabase
          .from("movies")
          .upsert({
            ...common,
            backdrop_path: target.backdrop_path,
            poster_path: target.poster_path,
            release_date: target.releaseDate,
          })
      : target.medium === "tv"
        ? await supabase
            .from("shows")
            .upsert({
              ...common,
              backdrop_path: target.backdrop_path,
              poster_path: target.poster_path,
              first_air_date: target.showFirstAirDate ?? target.releaseDate,
            })
        : await supabase
            .from("games")
            .upsert({
              ...common,
              cover_image_id: target.cover_image_id ?? null,
            });
  if (item.error) return false;
  const targetFields =
    target.medium === "movie"
      ? { movie_id: target.id }
      : target.medium === "tv"
        ? { show_id: target.id, season_number: target.season }
        : { game_id: target.id };
  const result = await supabase
    .from("reviews")
    .insert({
      ...targetFields,
      creator_id: creatorId,
      youtube_video_id: source.videoId,
      title: source.title,
      posted_at: source.publishedAt,
      score: 0,
      recommend: null,
      snippet: null,
      ...qualityFields("pending", "awaiting_transcript", target),
    });
  return !result.error;
}
