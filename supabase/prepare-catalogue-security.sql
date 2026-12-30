-- STAGED, NOT APPLIED. First set SUPABASE_SERVICE_ROLE_KEY on the
-- server and verify the protected Review Desk can read and write.
-- This migration protects editorial catalogue data, not audience vote tables.
BEGIN;

ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.reviews FROM anon, authenticated;
GRANT SELECT (
  id, movie_id, creator_id, youtube_video_id, score, recommend, headline,
  verdict_text, runtime, views, posted_at, created_at, snippet, title, show_id,
  season_number, game_id, verdict_short, quality_status, episode_number, is_neutral
) ON public.reviews TO anon, authenticated;
DROP POLICY IF EXISTS reel_public_review_read ON public.reviews;
CREATE POLICY reel_public_review_read ON public.reviews
  FOR SELECT TO anon, authenticated
  USING (quality_status = 'verified' OR (quality_status = 'legacy' AND show_id IS NULL));

-- These catalogue tables are intended for public reading; publish data
-- read-only. Service-role writes remain possible, never public writes.
DO $$
DECLARE relation_name text;
BEGIN
  FOREACH relation_name IN ARRAY ARRAY['creators','movies','shows','games','editorial_pins','box_office','videos','verdict_matchups'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',relation_name);
    EXECUTE format('REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.%I FROM anon, authenticated',relation_name);
    EXECUTE format('GRANT SELECT ON public.%I TO anon, authenticated',relation_name);
    EXECUTE format('DROP POLICY IF EXISTS reel_public_catalogue_read ON public.%I',relation_name);
    EXECUTE format('CREATE POLICY reel_public_catalogue_read ON public.%I FOR SELECT TO anon, authenticated USING (true)',relation_name);
  END LOOP;
END $$;
-- Remove former permissive insert/update policies, in addition to revoking grants.
DROP POLICY IF EXISTS "Public insert" ON public.videos;
DROP POLICY IF EXISTS "anyone can insert verdict_matchups" ON public.verdict_matchups;
DROP POLICY IF EXISTS "anyone can update verdict_matchups" ON public.verdict_matchups;

-- Lists must expose published content only, not admin drafts.
ALTER TABLE public.charts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chart_entries ENABLE ROW LEVEL SECURITY;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.charts, public.chart_entries FROM anon, authenticated;
GRANT SELECT ON public.charts, public.chart_entries TO anon, authenticated;
DROP POLICY IF EXISTS reel_public_lists_read ON public.charts;
CREATE POLICY reel_public_lists_read ON public.charts FOR SELECT TO anon,authenticated USING (status='published');
DROP POLICY IF EXISTS reel_public_list_entries_read ON public.chart_entries;
CREATE POLICY reel_public_list_entries_read ON public.chart_entries FOR SELECT TO anon,authenticated
  USING (EXISTS (SELECT 1 FROM public.charts WHERE charts.id=chart_entries.chart_id AND charts.status='published'));
COMMIT;
