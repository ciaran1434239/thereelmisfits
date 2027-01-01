BEGIN;
DO $$
DECLARE chart uuid:=gen_random_uuid(); signup uuid:=gen_random_uuid(); saved uuid; n bigint; r text;
  entries jsonb := '[{"rank":1,"title":"Temporary entry","movie_id":123},{"rank":2,"title":"Second entry"}]';
BEGIN
 IF has_function_privilege('anon','public.handle_new_user()','EXECUTE') OR has_function_privilege('authenticated','public.handle_new_user()','EXECUTE') THEN RAISE EXCEPTION 'Signup trigger publicly executable'; END IF;
 INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES(signup, signup::text || '@example.invalid','{"full_name":"Temporary signup test"}');
 IF NOT EXISTS(SELECT 1 FROM public.user_profiles WHERE id=signup AND display_name='Temporary signup test') THEN RAISE EXCEPTION 'Profile creation trigger failed'; END IF;
 EXECUTE 'SET LOCAL ROLE service_role';
 saved:=public.save_editorial_chart(chart,'Temporary draft',NULL,NULL,ARRAY[]::text[],false,entries,false);
 IF saved<>chart THEN RAISE EXCEPTION 'Wrong ID'; END IF;
 PERFORM public.save_editorial_chart(chart,'Temporary draft',NULL,NULL,ARRAY[]::text[],false,entries,false);
 IF (SELECT count(*) FROM public.charts WHERE id=chart)<>1 OR (SELECT count(*) FROM public.chart_entries WHERE chart_id=chart)<>2 THEN RAISE EXCEPTION 'Retry duplicated rows'; END IF;
 BEGIN
   PERFORM public.save_editorial_chart(chart,'Must not survive',NULL,NULL,ARRAY[]::text[],true,'[{"rank":1,"title":"A"},{"rank":1,"title":"B"}]',true);
   RAISE EXCEPTION 'Duplicate rank unexpectedly accepted';
 EXCEPTION WHEN unique_violation THEN NULL;
 END;
 IF (SELECT title FROM public.charts WHERE id=chart)<>'Temporary draft' OR (SELECT status FROM public.charts WHERE id=chart)<>'draft' OR (SELECT count(*) FROM public.chart_entries WHERE chart_id=chart)<>2 THEN RAISE EXCEPTION 'Failed save lost data'; END IF;
 EXECUTE 'RESET ROLE';
 FOREACH r IN ARRAY ARRAY['anon','authenticated'] LOOP
   EXECUTE format('SET LOCAL ROLE %I',r);
   IF EXISTS(SELECT 1 FROM public.charts WHERE id=chart) THEN RAISE EXCEPTION 'Draft exposed'; END IF;
   BEGIN
     PERFORM public.save_editorial_chart(chart,'Forbidden',NULL,NULL,ARRAY[]::text[],false,entries,true);
     RAISE EXCEPTION 'Public RPC access unexpected';
   EXCEPTION WHEN insufficient_privilege THEN NULL;
   END;
   PERFORM count(*) FROM public.movie_score_stats();
   EXECUTE 'RESET ROLE';
 END LOOP;
 EXECUTE 'SET LOCAL ROLE service_role';
 PERFORM public.save_editorial_chart(chart,'Temporary published',NULL,NULL,ARRAY[]::text[],false,entries,true);
 EXECUTE 'RESET ROLE';
 EXECUTE 'SET LOCAL ROLE anon';
 IF NOT EXISTS(SELECT 1 FROM public.charts WHERE id=chart AND status='published') OR (SELECT count(*) FROM public.chart_entries WHERE chart_id=chart)<>2 THEN RAISE EXCEPTION 'Publication not visible'; END IF;
 EXECUTE 'RESET ROLE';
END $$;
ROLLBACK;
SELECT 'Signup trigger, atomic editor, rollback, retry, public denial, and public score RPC passed' AS result;
