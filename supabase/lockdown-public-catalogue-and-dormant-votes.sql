-- Pending deployment. Permission-only change: no existing records are edited.
-- Do not run lockdown-catalogue-only.sql afterwards; it would reopen legacy matchups.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';
DO $$
DECLARE rel text; cols text; p text; r text; priv text; dormant boolean;
BEGIN
  FOREACH rel IN ARRAY ARRAY['creators','movies','shows','games','editorial_pins','box_office','videos','charts','chart_entries','verdict_matchups','verdict_votes','polls','poll_options','poll_votes','user_votes'] LOOP
    dormant := rel IN ('verdict_matchups','verdict_votes','polls','poll_options','poll_votes','user_votes');
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',rel);
    EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM PUBLIC, anon, authenticated',rel);
    SELECT string_agg(quote_ident(attname),', ') INTO cols FROM pg_attribute WHERE attrelid=format('public.%I',rel)::regclass AND attnum>0 AND NOT attisdropped;
    EXECUTE format('REVOKE ALL PRIVILEGES (%s) ON TABLE public.%I FROM PUBLIC, anon, authenticated',cols,rel);
    FOR p IN SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename=rel LOOP
      EXECUTE format('DROP POLICY %I ON public.%I',p,rel);
    END LOOP;
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO service_role',rel);
    IF NOT dormant THEN
      EXECUTE format('GRANT SELECT ON TABLE public.%I TO anon, authenticated',rel);
      IF rel='charts' THEN
        CREATE POLICY reel_public_lists_read ON public.charts FOR SELECT TO anon, authenticated USING(status='published');
      ELSIF rel='chart_entries' THEN
        CREATE POLICY reel_public_list_entries_read ON public.chart_entries FOR SELECT TO anon, authenticated USING(EXISTS(SELECT 1 FROM public.charts WHERE charts.id=chart_entries.chart_id AND charts.status='published'));
      ELSE
        EXECUTE format('CREATE POLICY reel_public_catalogue_read ON public.%I FOR SELECT TO anon, authenticated USING(true)',rel);
      END IF;
    END IF;
    FOREACH r IN ARRAY ARRAY['anon','authenticated'] LOOP
      FOREACH priv IN ARRAY ARRAY['INSERT','UPDATE','REFERENCES'] LOOP
        IF has_table_privilege(r,format('public.%I',rel),priv) OR has_any_column_privilege(r,format('public.%I',rel),priv) THEN
          RAISE EXCEPTION 'Unexpected % grant for % on %',priv,r,rel;
        END IF;
      END LOOP;
      IF has_table_privilege(r,format('public.%I',rel),'DELETE,TRUNCATE,TRIGGER') THEN
        RAISE EXCEPTION 'Unexpected write grant for % on %',r,rel;
      END IF;
      IF dormant AND has_any_column_privilege(r,format('public.%I',rel),'SELECT') THEN
        RAISE EXCEPTION 'Unexpected vote access for % on %',r,rel;
      END IF;
      IF NOT dormant AND NOT has_table_privilege(r,format('public.%I',rel),'SELECT') THEN
        RAISE EXCEPTION 'Missing catalogue read grant for % on %',r,rel;
      END IF;
    END LOOP;
  END LOOP;
END $$;
COMMIT;
