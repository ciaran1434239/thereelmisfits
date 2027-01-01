BEGIN;
DO $$
DECLARE draft uuid; live uuid; r text; t text; n bigint;
BEGIN
  EXECUTE 'SET LOCAL ROLE service_role';
  INSERT INTO public.charts(title,status) VALUES ('Temporary permissions test','draft') RETURNING id INTO draft;
  INSERT INTO public.charts(title,status) VALUES ('Temporary permissions test','published') RETURNING id INTO live;
  INSERT INTO public.chart_entries(chart_id,rank,title) VALUES (draft,1,'Temporary draft entry'),(live,1,'Temporary published entry');
  EXECUTE 'RESET ROLE';
  FOREACH r IN ARRAY ARRAY['anon','authenticated'] LOOP
    EXECUTE format('SET LOCAL ROLE %I',r);
    FOREACH t IN ARRAY ARRAY['creators','movies','shows','games','editorial_pins','box_office','videos'] LOOP
      EXECUTE format('SELECT count(*) FROM public.%I',t) INTO n;
      BEGIN
        EXECUTE format('DELETE FROM public.%I WHERE false',t);
        RAISE EXCEPTION 'Unexpected delete permission on % as %',t,r;
      EXCEPTION WHEN insufficient_privilege THEN NULL;
      END;
    END LOOP;
    IF EXISTS (SELECT 1 FROM public.charts WHERE id=draft) OR EXISTS (SELECT 1 FROM public.chart_entries WHERE chart_id=draft) THEN RAISE EXCEPTION 'Draft exposed to %',r; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.charts WHERE id=live) OR NOT EXISTS (SELECT 1 FROM public.chart_entries WHERE chart_id=live) THEN RAISE EXCEPTION 'Published list unavailable to %',r; END IF;
    BEGIN
      UPDATE public.charts SET status='published' WHERE id=draft;
      RAISE EXCEPTION 'Unexpected public publish permission';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    FOREACH t IN ARRAY ARRAY['verdict_matchups','verdict_votes','polls','poll_options','poll_votes','user_votes'] LOOP
      BEGIN
        EXECUTE format('SELECT count(*) FROM public.%I',t) INTO n;
        RAISE EXCEPTION 'Unexpected voting read permission on % as %',t,r;
      EXCEPTION WHEN insufficient_privilege THEN NULL;
      END;
    END LOOP;
    EXECUTE 'RESET ROLE';
  END LOOP;
  EXECUTE 'SET LOCAL ROLE service_role';
  UPDATE public.charts SET status='published' WHERE id=draft;
  IF NOT FOUND THEN RAISE EXCEPTION 'Server publish failed'; END IF;
  UPDATE public.charts SET status='draft' WHERE id=draft;
  IF NOT FOUND THEN RAISE EXCEPTION 'Server unpublish failed'; END IF;
  DELETE FROM public.chart_entries WHERE chart_id IN (draft,live);
  DELETE FROM public.charts WHERE id IN (draft,live);
  IF NOT FOUND THEN RAISE EXCEPTION 'Server delete failed'; END IF;
  EXECUTE 'RESET ROLE';
END $$;
ROLLBACK;
SELECT 'All role checks passed; temporary test data rolled back' AS result;
