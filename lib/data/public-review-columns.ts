// Keep private audit/evidence and manual-override metadata out of public reads.
// Must match the column-level grant in supabase/prepare-catalogue-security.sql.
export const PUBLIC_REVIEW_COLUMNS =
  "id,movie_id,creator_id,youtube_video_id,score,recommend,headline,verdict_text,runtime,views,posted_at,created_at,snippet,title,show_id,season_number,game_id,verdict_short,quality_status,episode_number,is_neutral" as const;
