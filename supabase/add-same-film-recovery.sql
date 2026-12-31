-- Additive, service-role-only RPC. No reviews are changed by installing it.
-- All approval checks run again in the server; transaction protects against
-- a concurrent writer inserting a duplicate or editing the reviewed row.
BEGIN;
CREATE OR REPLACE FUNCTION public.reel_restore_movie_review_v2(p_request jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
SET lock_timeout = '2s'
AS $$
DECLARE
  r public.reviews%ROWTYPE;
  m public.movies%ROWTYPE;
  expected jsonb := p_request->'expected';
  target jsonb := p_request->'target';
  audit jsonb := p_request->'audit';
  snapshot jsonb;
  target_id bigint;
  source_channel text;
  verdict boolean;
  new_snippet text;
  created_movie boolean := false;
  protected_reviews boolean;
  job public.review_ingestion_jobs%ROWTYPE;
BEGIN
  -- Audit notes are private. Fail closed if direct public database access
  -- is still possible, including column-level permissions.
  SELECT relrowsecurity INTO protected_reviews FROM pg_catalog.pg_class WHERE oid='public.reviews'::regclass;
  protected_reviews := coalesce(protected_reviews,false)
    AND NOT has_column_privilege('anon','public.reviews','quality_audit','SELECT')
    AND NOT has_column_privilege('authenticated','public.reviews','quality_audit','SELECT')
    AND NOT has_any_column_privilege('anon','public.reviews','INSERT,UPDATE')
    AND NOT has_any_column_privilege('authenticated','public.reviews','INSERT,UPDATE')
    AND NOT has_table_privilege('anon','public.reviews','DELETE,TRUNCATE')
    AND NOT has_table_privilege('authenticated','public.reviews','DELETE,TRUNCATE');
  IF p_request->>'mode' = 'probe' THEN
    RETURN jsonb_build_object('status','installed','version',2,'protectedReviews',protected_reviews);
  END IF;
  IF NOT protected_reviews THEN RETURN jsonb_build_object('status','security_not_ready'); END IF;
  IF p_request->>'mode' IS DISTINCT FROM 'publish'
     OR jsonb_typeof(expected) IS DISTINCT FROM 'object'
     OR jsonb_typeof(target) IS DISTINCT FROM 'object'
     OR jsonb_typeof(audit) IS DISTINCT FROM 'object'
     OR jsonb_typeof(p_request->'recommend') IS DISTINCT FROM 'boolean'
     OR coalesce(jsonb_typeof(p_request->'snippet'),'missing') NOT IN ('string','null')
     OR coalesce(length(p_request->>'snippet'),0) > 180
     OR coalesce(length(audit->>'humanNote'),0) NOT BETWEEN 15 AND 500
     OR coalesce(length(audit->>'verdictEvidence'),0) NOT BETWEEN 3 AND 500
     OR audit->>'transcriptHash' IS NULL
     OR audit->>'transcriptHash' !~ '^[0-9a-f]{64}$'
     OR coalesce(length(p_request->>'sourceTitle'),0) NOT BETWEEN 1 AND 1000
     OR coalesce(length(p_request->>'sourcePostedAt'),0) NOT BETWEEN 1 AND 100
     OR coalesce(length(p_request->>'sourceChannel'),0) NOT BETWEEN 1 AND 128
     OR coalesce(length(target->>'title'),0) NOT BETWEEN 1 AND 200
     OR jsonb_typeof(target->'createMissing') IS DISTINCT FROM 'boolean'
     OR target->>'release_date' IS NULL
  THEN RETURN jsonb_build_object('status','invalid_request'); END IF;
  target_id := (target->>'id')::bigint;
  verdict := (p_request->>'recommend')::boolean;
  new_snippet := p_request->>'snippet';
  IF target_id IS NULL OR target_id <= 0 THEN
    RETURN jsonb_build_object('status','invalid_request');
  END IF;

  -- Use the same lock order as pending verification (job before review).
  SELECT * INTO job FROM public.review_ingestion_jobs
  WHERE video_id=expected->>'youtube_video_id' AND stage='verify' FOR UPDATE NOWAIT;
  IF FOUND AND (job.status='working' OR job.review_id IS DISTINCT FROM (expected->>'id')::uuid
    OR job.creator_id IS DISTINCT FROM (expected->>'creator_id')::uuid)
  THEN RETURN jsonb_build_object('status','active_job'); END IF;

  -- Briefly serialize all writes to reviews, including ingestion paths that
  -- do not participate in advisory locking. Plain public reads continue.
  LOCK TABLE public.reviews IN SHARE ROW EXCLUSIVE MODE NOWAIT;
  SELECT * INTO r FROM public.reviews WHERE id=(expected->>'id')::uuid FOR UPDATE;
  IF NOT FOUND OR r.quality_status <> 'needs_review' OR r.is_manual_override
     OR r.movie_id IS NULL OR r.show_id IS NOT NULL OR r.game_id IS NOT NULL
     OR r.season_number IS NOT NULL OR r.episode_number IS NOT NULL
     OR r.creator_id IS NULL
  THEN RETURN jsonb_build_object('status','stale_review'); END IF;
  IF (r.movie_id=target_id AND (target->>'createMissing'='true'
      OR coalesce(audit->>'candidateEngine','') NOT IN ('review-engine-v7.2-scope-preview','review-engine-v7.3-rematch-preview','review-engine-v7.4-refinement-preview')))
     OR (r.movie_id<>target_id AND coalesce(audit->>'candidateEngine','') NOT IN ('review-engine-v7.3-rematch-preview','review-engine-v7.4-refinement-preview'))
  THEN RETURN jsonb_build_object('status','invalid_request'); END IF;
  -- Match every editorial field inspected by the server, not just the ID or status.
  snapshot := jsonb_build_object(
    'id',r.id,'youtube_video_id',r.youtube_video_id,'title',r.title,
    'creator_id',r.creator_id,'movie_id',r.movie_id,'show_id',r.show_id,'game_id',r.game_id,
    'season_number',r.season_number,'episode_number',r.episode_number,
    'is_neutral',r.is_neutral,'recommend',r.recommend,'quality_audit',r.quality_audit,
    'quality_status',r.quality_status,'is_manual_override',r.is_manual_override,
    'score',r.score,'snippet',r.snippet,'headline',r.headline,'verdict_text',r.verdict_text,
    'verdict_short',r.verdict_short,'posted_at',r.posted_at
  );
  IF snapshot IS DISTINCT FROM expected THEN
    RETURN jsonb_build_object('status','stale_review');
  END IF;
  SELECT youtube_channel_id INTO source_channel FROM public.creators WHERE id=r.creator_id FOR SHARE;
  IF NOT FOUND OR source_channel IS DISTINCT FROM p_request->>'sourceChannel' THEN
    RETURN jsonb_build_object('status','creator_changed');
  END IF;
  IF EXISTS(SELECT 1 FROM public.reviews d WHERE d.creator_id=r.creator_id AND d.movie_id=target_id AND d.id<>r.id)
    OR EXISTS(SELECT 1 FROM public.reviews d WHERE d.youtube_video_id=r.youtube_video_id AND d.id<>r.id)
  THEN RETURN jsonb_build_object('status','duplicate'); END IF;

  SELECT * INTO m FROM public.movies WHERE id=target_id FOR SHARE;
  IF NOT FOUND THEN
    IF r.movie_id=target_id OR target->>'createMissing' IS DISTINCT FROM 'true'
       OR coalesce(length(target->>'slug'),0) NOT BETWEEN 1 AND 240
       OR target->>'release_date' IS NULL THEN
      RETURN jsonb_build_object('status','missing_target');
    END IF;
    INSERT INTO public.movies(id,title,slug,release_date,overview,poster_path,backdrop_path)
      VALUES(target_id,target->>'title',target->>'slug',(target->>'release_date')::date,
        target->>'overview',target->>'poster_path',target->>'backdrop_path')
      ON CONFLICT(id) DO NOTHING;
    created_movie := FOUND;
    SELECT * INTO m FROM public.movies WHERE id=target_id FOR SHARE;
  END IF;
  IF NOT FOUND OR m.title IS DISTINCT FROM target->>'title'
     OR m.release_date IS DISTINCT FROM (target->>'release_date')::date
  THEN
    -- If we inserted a row, any unexpected failure must roll back that insert.
    IF created_movie THEN RAISE EXCEPTION 'new catalogue row did not match'; END IF;
    RETURN jsonb_build_object('status','target_changed');
  END IF;

  UPDATE public.reviews SET
    movie_id=target_id, title=p_request->>'sourceTitle', posted_at=p_request->>'sourcePostedAt',
    recommend=verdict, score=0, is_neutral=false, snippet=new_snippet,
    headline=NULL, verdict_text=NULL, verdict_short=NULL,
    is_manual_override=true, quality_status='verified',
    quality_audit=jsonb_build_object(
      'engine','manual-recovery-v2','reason',CASE WHEN r.movie_id=target_id THEN 'human_confirmed_same_film_verdict' ELSE 'human_confirmed_film_rematch' END,
      'checkedAt',clock_timestamp(),'target',jsonb_build_object('id',target_id,'medium','movie','year',extract(year from m.release_date)),
      'sourceChannel',source_channel,'sourceVideo',r.youtube_video_id,
      'candidateEngine',audit->>'candidateEngine','humanNote',audit->>'humanNote',
      'verdictEvidence',audit->>'verdictEvidence','transcriptHash',audit->>'transcriptHash',
      'quoteIncluded',new_snippet IS NOT NULL,'catalogueCreated',created_movie,'previous',snapshot
    )
    WHERE id=r.id;
  IF NOT FOUND THEN RAISE EXCEPTION 'review update not completed'; END IF;
  UPDATE public.review_ingestion_jobs SET status='verified',reason='human_confirmed_recovery',
    next_attempt_at=NULL,lease_token=NULL,lease_until=NULL,updated_at=clock_timestamp(),
    target=jsonb_build_object('id',target_id,'title',m.title,'medium','movie','season',NULL,'year',extract(year from m.release_date))
    WHERE video_id=r.youtube_video_id AND stage='verify' AND review_id=r.id AND creator_id=r.creator_id;
  RETURN jsonb_build_object('status','published','id',r.id,'oldMovieId',r.movie_id,'movieId',target_id,'createdMovie',created_movie);
END;
$$;
REVOKE ALL ON FUNCTION public.reel_restore_movie_review_v2(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reel_restore_movie_review_v2(jsonb) TO service_role;
COMMENT ON FUNCTION public.reel_restore_movie_review_v2(jsonb) IS 'Service-only atomic single-review human recovery; same-film or rematch; rejects stale snapshots, duplicates and ambiguous targets.';
COMMIT;
