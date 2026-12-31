-- Owner approved: restrict only the reviews table. No review rows are modified.
-- The public app selects these explicit columns; audit and overrides are private.
BEGIN;
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.reviews FROM PUBLIC, anon, authenticated;
REVOKE ALL PRIVILEGES (
  id, movie_id, creator_id, youtube_video_id, score, recommend, headline,
  verdict_text, runtime, views, posted_at, created_at, snippet, title, show_id,
  season_number, is_manual_override, game_id, verdict_short, quality_status,
  quality_audit, episode_number, is_neutral
) ON TABLE public.reviews FROM PUBLIC, anon, authenticated;
GRANT SELECT (
  id, movie_id, creator_id, youtube_video_id, score, recommend, headline,
  verdict_text, runtime, views, posted_at, created_at, snippet, title, show_id,
  season_number, game_id, verdict_short, quality_status, episode_number, is_neutral
) ON TABLE public.reviews TO anon, authenticated;
DROP POLICY IF EXISTS reel_public_review_read ON public.reviews;
CREATE POLICY reel_public_review_read ON public.reviews
  FOR SELECT TO anon, authenticated
  USING (quality_status = 'verified' OR (quality_status = 'legacy' AND show_id IS NULL));
COMMIT;
