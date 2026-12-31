-- Additive service-only finalization; installing it changes no review rows.
-- Existing review data and the verification lease must both match.
BEGIN;
CREATE OR REPLACE FUNCTION public.reel_publish_pending_review_v1(p_job jsonb,p_expected jsonb,p_result jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='2s'
AS $$
DECLARE
  q public.review_ingestion_jobs%ROWTYPE;
  r public.reviews%ROWTYPE;
  audit jsonb := p_result->'quality_audit';
  snapshot jsonb;
  channel text;
  medium text;
  target_id bigint;
BEGIN
  IF p_job->>'mode' = 'probe' THEN RETURN jsonb_build_object('status','installed','version',1); END IF;
  IF jsonb_typeof(p_expected) IS DISTINCT FROM 'object'
    OR jsonb_typeof(p_result->'recommend') IS DISTINCT FROM 'boolean'
    OR jsonb_typeof(p_result->'score') IS DISTINCT FROM 'number'
    OR (p_result->>'score')::numeric NOT BETWEEN 0 AND 10
    OR coalesce(jsonb_typeof(p_result->'snippet'),'missing') NOT IN ('string','null')
    OR coalesce(length(p_result->>'snippet'),0)>180
    OR coalesce(length(p_result->>'targetTitle'),0) NOT BETWEEN 1 AND 300
    OR jsonb_typeof(audit) IS DISTINCT FROM 'object'
    OR audit->>'engine' IS DISTINCT FROM 'review-engine-v3.1-intake-guard'
    OR coalesce(audit->>'transcriptHash','') !~ '^[0-9a-f]{64}$'
    OR coalesce(length(audit->>'verdictEvidence'),0) NOT BETWEEN 3 AND 240
    OR coalesce(p_job->>'videoId','') !~ '^[A-Za-z0-9_-]{11}$'
    OR p_job->>'token' IS NULL
  THEN RETURN jsonb_build_object('status','invalid_request'); END IF;
  SELECT * INTO q FROM public.review_ingestion_jobs
  WHERE video_id=p_job->>'videoId' AND stage='verify' AND status='working'
    AND lease_token=(p_job->>'token')::uuid AND lease_until>clock_timestamp() FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('status','claim_changed'); END IF;
  -- Serialize against other review writes so a second video cannot add a duplicate vote.
  LOCK TABLE public.reviews IN SHARE ROW EXCLUSIVE MODE NOWAIT;
  SELECT * INTO r FROM public.reviews WHERE id=q.review_id FOR UPDATE;
  IF NOT FOUND OR r.creator_id IS DISTINCT FROM q.creator_id
    OR r.youtube_video_id IS DISTINCT FROM q.video_id
    OR r.quality_status NOT IN ('legacy','pending') OR r.recommend IS NOT NULL
    OR r.is_manual_override OR r.is_neutral OR r.episode_number IS NOT NULL
    OR num_nonnulls(r.movie_id,r.show_id,r.game_id)<>1
  THEN RETURN jsonb_build_object('status','record_changed'); END IF;
  snapshot:=jsonb_build_object('id',r.id,'videoId',r.youtube_video_id,'creatorId',r.creator_id,
    'qualityStatus',r.quality_status,'movieId',r.movie_id,'showId',r.show_id,'gameId',r.game_id,
    'season',r.season_number,'title',r.title,'postedAt',r.posted_at,'score',r.score,'snippet',r.snippet);
  IF snapshot IS DISTINCT FROM p_expected THEN RETURN jsonb_build_object('status','record_changed'); END IF;
  SELECT youtube_channel_id INTO channel FROM public.creators WHERE id=r.creator_id FOR SHARE;
  IF NOT FOUND OR channel IS DISTINCT FROM p_job->>'channelId'
  THEN RETURN jsonb_build_object('status','creator_changed'); END IF;
  medium:=CASE WHEN r.movie_id IS NOT NULL THEN 'movie' WHEN r.show_id IS NOT NULL THEN 'tv' ELSE 'game' END;
  target_id:=coalesce(r.movie_id,r.show_id,r.game_id);
  IF audit->'target'->>'medium' IS DISTINCT FROM medium
    OR audit->'target'->>'id' IS DISTINCT FROM target_id::text
    OR audit->'target'->>'season' IS DISTINCT FROM r.season_number::text
  THEN RETURN jsonb_build_object('status','target_changed'); END IF;
  IF EXISTS(SELECT 1 FROM public.reviews d WHERE d.id<>r.id AND d.creator_id=r.creator_id
    AND d.movie_id IS NOT DISTINCT FROM r.movie_id AND d.show_id IS NOT DISTINCT FROM r.show_id
    AND d.game_id IS NOT DISTINCT FROM r.game_id AND d.season_number IS NOT DISTINCT FROM r.season_number
    AND d.episode_number IS NULL AND NOT d.is_neutral AND d.recommend IS NOT NULL
    AND (d.quality_status='verified' OR (medium<>'tv' AND d.quality_status='legacy')))
  THEN RETURN jsonb_build_object('status','duplicate'); END IF;
  UPDATE public.reviews SET recommend=(p_result->>'recommend')::boolean,
    score=(p_result->>'score')::numeric,snippet=p_result->>'snippet',
    quality_status='verified',quality_audit=audit WHERE id=r.id;
  UPDATE public.review_ingestion_jobs SET status='verified',reason='verified',next_attempt_at=NULL,
    lease_token=NULL,lease_until=NULL,updated_at=clock_timestamp(),target=(audit->'target')||jsonb_build_object('title',p_result->>'targetTitle')
    WHERE video_id=q.video_id AND stage='verify' AND lease_token=q.lease_token;
  RETURN jsonb_build_object('status','verified','reviewId',r.id);
END;
$$;
REVOKE ALL ON FUNCTION public.reel_publish_pending_review_v1(jsonb,jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.reel_publish_pending_review_v1(jsonb,jsonb,jsonb) TO service_role;
COMMIT;
