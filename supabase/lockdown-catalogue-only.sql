-- Prepared for owner approval; not applied.
-- This changes permissions only. Reviews, scores, audience votes, auth and
-- other tables are intentionally outside the scope.
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '20s';
DO $$
DECLARE
  relation_name text;
  column_list text;
BEGIN
  FOREACH relation_name IN ARRAY ARRAY[
    'creators','movies','shows','games','editorial_pins','box_office',
    'videos','verdict_matchups','charts','chart_entries'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',relation_name);
    -- Revoke both relation and direct column privileges (including PUBLIC).
    EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM PUBLIC, anon, authenticated',relation_name);
    SELECT string_agg(quote_ident(a.attname), ', ' ORDER BY a.attnum)
      INTO column_list FROM pg_attribute a
      WHERE a.attrelid = format('public.%I',relation_name)::regclass
        AND a.attnum > 0 AND NOT a.attisdropped;
    EXECUTE format('REVOKE ALL PRIVILEGES (%s) ON TABLE public.%I FROM PUBLIC, anon, authenticated',column_list,relation_name);
    EXECUTE format('GRANT SELECT ON TABLE public.%I TO anon, authenticated',relation_name);
    IF relation_name NOT IN ('charts','chart_entries') THEN
      EXECUTE format('DROP POLICY IF EXISTS reel_public_catalogue_read ON public.%I',relation_name);
      EXECUTE format('CREATE POLICY reel_public_catalogue_read ON public.%I FOR SELECT TO anon, authenticated USING (true)',relation_name);
    END IF;
  END LOOP;
END $$;
DROP POLICY IF EXISTS "Public insert" ON public.videos;
DROP POLICY IF EXISTS "anyone can insert verdict_matchups" ON public.verdict_matchups;
DROP POLICY IF EXISTS "anyone can update verdict_matchups" ON public.verdict_matchups;

-- Unpublished lists stay invisible, including direct entry queries.
DROP POLICY IF EXISTS reel_public_lists_read ON public.charts;
CREATE POLICY reel_public_lists_read ON public.charts
  FOR SELECT TO anon, authenticated USING (status='published');
DROP POLICY IF EXISTS reel_public_list_entries_read ON public.chart_entries;
CREATE POLICY reel_public_list_entries_read ON public.chart_entries
  FOR SELECT TO anon, authenticated
  USING (EXISTS (SELECT 1 FROM public.charts
                WHERE charts.id=chart_entries.chart_id AND charts.status='published'));
COMMIT;
