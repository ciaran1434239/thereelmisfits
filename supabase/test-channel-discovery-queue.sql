-- Rollback-only integration test: never stores a synthetic channel or source.
BEGIN;
DO $$
DECLARE
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  first_channel uuid;
  n integer;
  test_id text := substr(replace(gen_random_uuid()::text,'-',''),1,11);
  older_id text := substr(replace(gen_random_uuid()::text,'-',''),1,11);
  done_id text := substr(replace(gen_random_uuid()::text,'-',''),1,11);
  retry_id text := substr(replace(gen_random_uuid()::text,'-',''),1,11);
  scans jsonb;
  sources jsonb;
BEGIN
  IF has_table_privilege('anon','public.review_discovered_sources','SELECT') OR
     has_table_privilege('authenticated','public.review_channel_scan_state','INSERT') OR
     has_function_privilege('anon','public.reel_due_discovery_sources_v1(integer)','EXECUTE') OR
     has_function_privilege('authenticated','public.reel_record_discovery_pass_v1(jsonb,jsonb)','EXECUTE') THEN
    RAISE EXCEPTION 'Public access to private discovery ledger';
  END IF;
  INSERT INTO public.creators(id,name,handle,youtube_channel_id,content_types)
  VALUES(a,'Rollback test A','rollback-'||a,'UC'||substr(replace(a::text,'-',''),1,22),ARRAY['review']),
        (b,'Rollback test B','rollback-'||b,'UC'||substr(replace(b::text,'-',''),1,22),ARRAY['review']);
  scans := jsonb_build_array(jsonb_build_object('creator_id',a,'pages_read',1,'complete',true,'failed',false));
  sources := jsonb_build_array(jsonb_build_object('creator_id',a,'video_id',test_id,'title','Review fixture','published_at',now()-interval '1 day'));
  n := public.reel_record_discovery_pass_v1(scans,sources);
  IF n<>1 THEN RAISE EXCEPTION 'Missing recorded source'; END IF;
  IF public.reel_record_discovery_pass_v1(scans,sources)<>0 THEN RAISE EXCEPTION 'Duplicate candidate'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.review_channel_scan_state WHERE creator_id=a AND last_complete_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Missing checkpoint';
  END IF;
  IF NOT EXISTS(SELECT 1 FROM public.reel_channel_discovery_status_v1() WHERE creator_id=a AND pending=1) THEN
    RAISE EXCEPTION 'Wrong channel pending count';
  END IF;
  INSERT INTO public.review_discovered_sources(video_id,creator_id,title,published_at)
  VALUES(older_id,b,'Previously discovered review',now()-interval '12 days'),(done_id,b,'Already processed upload',now()-interval '1 day');
  INSERT INTO public.review_ingestion_jobs(video_id,stage,creator_id,title,status,reason,attempts,next_attempt_at)
  VALUES(done_id,'intake',b,'Already processed','not_review','fixture',1,NULL),
        (retry_id,'intake',a,'Due retry','retry','fixture',1,now()-interval '1 hour');
  IF NOT EXISTS(SELECT 1 FROM public.reel_due_discovery_sources_v1(180) WHERE video_id=older_id AND NOT due) OR
     NOT EXISTS(SELECT 1 FROM public.reel_due_discovery_sources_v1(180) WHERE video_id=retry_id AND due) OR
     EXISTS(SELECT 1 FROM public.reel_due_discovery_sources_v1(180) WHERE video_id=done_id) THEN
    RAISE EXCEPTION 'Queue eligibility failed';
  END IF;
  -- New channels are chosen before a successfully checked channel.
  IF EXISTS(SELECT 1 FROM public.reel_select_discovery_channels_v1(24) WHERE creator_id=a)
     AND NOT EXISTS(SELECT 1 FROM public.reel_select_discovery_channels_v1(24) WHERE creator_id=b) THEN
    RAISE EXCEPTION 'Channel rotation failed';
  END IF;
  IF NOT EXISTS(SELECT 1 FROM public.reel_channel_discovery_status_v1() WHERE creator_id=b AND pending=1) THEN
    RAISE EXCEPTION 'Processed upload included in backlog';
  END IF;
END;
$$;
SELECT 'Discovery persistence, deduplication, retry, channel rotation and private access verified' AS result;
ROLLBACK;
