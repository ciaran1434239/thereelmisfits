-- Additive private queue, no changes to existing reviews or scores.
BEGIN;
CREATE TABLE IF NOT EXISTS public.review_ingestion_jobs (
  video_id text NOT NULL CHECK (video_id ~ '^[A-Za-z0-9_-]{11}$'),
  stage text NOT NULL CHECK (stage IN ('intake','verify')),
  creator_id uuid NOT NULL REFERENCES public.creators(id) ON DELETE CASCADE,
  review_id uuid REFERENCES public.reviews(id) ON DELETE SET NULL,
  title text NOT NULL DEFAULT '',
  status text NOT NULL CHECK (status IN ('working','retry','attention','held','not_review','duplicate','queued','verified')),
  reason text NOT NULL,
  attempts integer NOT NULL CHECK (attempts >= 1),
  lease_token uuid,
  lease_until timestamptz,
  next_attempt_at timestamptz,
  target jsonb,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(video_id,stage)
);
ALTER TABLE public.review_ingestion_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.review_ingestion_jobs FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.review_ingestion_jobs TO service_role;
CREATE INDEX IF NOT EXISTS review_ingestion_jobs_status_updated_idx ON public.review_ingestion_jobs(status,updated_at DESC);
CREATE INDEX IF NOT EXISTS review_ingestion_jobs_creator_idx ON public.review_ingestion_jobs(creator_id,updated_at DESC);
CREATE INDEX IF NOT EXISTS review_ingestion_jobs_review_idx ON public.review_ingestion_jobs(review_id) WHERE review_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.reel_claim_review_job_v1(
  p_video text,p_stage text,p_creator uuid,p_review uuid,p_title text,p_token uuid,p_manual boolean DEFAULT false
) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path=''
AS $$
DECLARE j public.review_ingestion_jobs%ROWTYPE;
BEGIN
  IF p_video IS NULL OR p_video !~ '^[A-Za-z0-9_-]{11}$' OR p_stage IS NULL
     OR p_stage NOT IN ('intake','verify') OR p_creator IS NULL OR p_token IS NULL
     OR (p_stage='verify' AND NOT EXISTS(SELECT 1 FROM public.reviews r WHERE r.id=p_review AND r.youtube_video_id=p_video AND r.creator_id=p_creator AND r.quality_status IN ('legacy','pending') AND r.recommend IS NULL AND NOT r.is_neutral AND NOT r.is_manual_override))
  THEN RETURN jsonb_build_object('claimed',false,'status','ineligible'); END IF;
  INSERT INTO public.review_ingestion_jobs AS q(video_id,stage,creator_id,review_id,title,status,reason,attempts,lease_token,lease_until)
  VALUES(p_video,p_stage,p_creator,p_review,left(coalesce(p_title,''),1000),'working','checking_source',1,p_token,clock_timestamp()+interval '10 minutes')
  ON CONFLICT(video_id,stage) DO UPDATE SET
    status='working', reason='checking_source', attempts=CASE WHEN p_manual THEN 1 ELSE q.attempts+1 END,
    lease_token=p_token,lease_until=clock_timestamp()+interval '10 minutes',
    next_attempt_at=NULL,review_id=coalesce(p_review,q.review_id),title=coalesce(nullif(left(p_title,1000),''),q.title),updated_at=clock_timestamp()
  WHERE q.creator_id=p_creator
    AND (q.status='retry' AND (p_manual OR (q.attempts<3 AND q.next_attempt_at<=clock_timestamp()))
      OR q.status='working' AND q.lease_until<=clock_timestamp() AND (p_manual OR q.attempts<3)
      OR p_manual AND (q.status='attention' OR (q.status='held' AND p_stage='intake')))
  RETURNING * INTO j;
  IF FOUND THEN RETURN jsonb_build_object('claimed',true,'attempts',j.attempts); END IF;
  UPDATE public.review_ingestion_jobs SET status='attention',reason='interrupted_attempt_limit',lease_token=NULL,lease_until=NULL,updated_at=clock_timestamp()
  WHERE video_id=p_video AND stage=p_stage AND creator_id=p_creator AND status='working' AND lease_until<=clock_timestamp() AND attempts>=3;
  SELECT * INTO j FROM public.review_ingestion_jobs WHERE video_id=p_video AND stage=p_stage;
  RETURN jsonb_build_object('claimed',false,'status',coalesce(j.status,'ineligible'));
END;
$$;
REVOKE ALL ON FUNCTION public.reel_claim_review_job_v1(text,text,uuid,uuid,text,uuid,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.reel_claim_review_job_v1(text,text,uuid,uuid,text,uuid,boolean) TO service_role;

-- Atomic intake: never overwrite existing catalogue artwork or editorial metadata.
-- Lock review writes briefly; reject a duplicate critic/film or exact TV scope.
CREATE OR REPLACE FUNCTION public.reel_stage_pending_review_v1(p_job jsonb,p_target jsonb)
RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='2s'
AS $$
DECLARE
  q public.review_ingestion_jobs%ROWTYPE;
  creator_channel text;
  target_id bigint := (p_target->>'id')::bigint;
  medium text := p_target->>'medium';
  season integer := (p_target->>'season')::integer;
  display_title text := p_target->>'title';
  release_date text := p_target->>'releaseDate';
  catalogue_title text;
  catalogue_date text;
  slug text;
  new_id uuid;
BEGIN
  IF target_id IS NULL OR target_id<=0 OR medium IS NULL OR medium NOT IN ('movie','tv','game')
    OR coalesce(length(display_title),0) NOT BETWEEN 1 AND 300
    OR (medium<>'tv' AND season IS NOT NULL) OR (season IS NOT NULL AND season<1)
    OR p_target->>'episode' IS NOT NULL OR p_job->>'publishedAt' IS NULL
    OR coalesce(length(p_job->>'title'),0) NOT BETWEEN 1 AND 1000
  THEN RETURN jsonb_build_object('status','held','reason','invalid_catalogue_target'); END IF;
  SELECT * INTO q FROM public.review_ingestion_jobs WHERE video_id=p_job->>'videoId' AND stage='intake' AND status='working' AND lease_token=(p_job->>'token')::uuid AND lease_until>clock_timestamp() FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('status','retry','reason','intake_claim_changed'); END IF;
  SELECT youtube_channel_id INTO creator_channel FROM public.creators WHERE id=q.creator_id FOR SHARE;
  IF NOT FOUND OR creator_channel IS DISTINCT FROM p_job->>'channelId' THEN
    RETURN jsonb_build_object('status','held','reason','wrong_creator');
  END IF;
  LOCK TABLE public.reviews IN SHARE ROW EXCLUSIVE MODE NOWAIT;
  IF EXISTS(SELECT 1 FROM public.reviews WHERE youtube_video_id=q.video_id)
  THEN RETURN jsonb_build_object('status','duplicate','reason','video_already_imported'); END IF;
  IF EXISTS(SELECT 1 FROM public.reviews r WHERE r.creator_id=q.creator_id AND
      ((medium='movie' AND r.movie_id=target_id) OR
       (medium='game' AND r.game_id=target_id) OR
       (medium='tv' AND r.show_id=target_id AND r.episode_number IS NULL AND r.season_number IS NOT DISTINCT FROM season)))
  THEN RETURN jsonb_build_object('status','duplicate','reason','critic_already_reviews_target'); END IF;
  slug := trim(both '-' from regexp_replace(lower(display_title),'[^a-z0-9]+','-','g'))||'-'||target_id;
  IF medium='movie' THEN
    INSERT INTO public.movies(id,title,slug,release_date,backdrop_path,poster_path)
    VALUES(target_id,display_title,slug,release_date::date,p_target->>'backdrop_path',p_target->>'poster_path') ON CONFLICT(id) DO NOTHING;
    SELECT title,m.release_date::text INTO catalogue_title,catalogue_date FROM public.movies m WHERE id=target_id FOR SHARE;
  ELSIF medium='tv' THEN
    release_date := coalesce(p_target->>'showFirstAirDate',release_date);
    INSERT INTO public.shows(id,title,slug,first_air_date,backdrop_path,poster_path)
    VALUES(target_id,display_title,slug,release_date,p_target->>'backdrop_path',p_target->>'poster_path') ON CONFLICT(id) DO NOTHING;
    SELECT title,first_air_date INTO catalogue_title,catalogue_date FROM public.shows WHERE id=target_id FOR SHARE;
  ELSE
    INSERT INTO public.games(id,title,slug,cover_image_id)
    VALUES(target_id,display_title,slug,p_target->>'cover_image_id') ON CONFLICT(id) DO NOTHING;
    SELECT title INTO catalogue_title FROM public.games WHERE id=target_id FOR SHARE;
  END IF;
  IF catalogue_title IS NULL OR lower(trim(catalogue_title)) IS DISTINCT FROM lower(trim(display_title))
     OR (medium<>'game' AND (catalogue_date IS NULL OR left(catalogue_date,4) IS DISTINCT FROM left(release_date,4)))
  THEN RETURN jsonb_build_object('status','held','reason','catalogue_row_conflict'); END IF;
  INSERT INTO public.reviews(movie_id,show_id,game_id,season_number,creator_id,youtube_video_id,title,posted_at,score,recommend,snippet,quality_status,quality_audit)
  VALUES(CASE WHEN medium='movie' THEN target_id END,CASE WHEN medium='tv' THEN target_id END,CASE WHEN medium='game' THEN target_id END,season,q.creator_id,q.video_id,p_job->>'title',p_job->>'publishedAt',0,NULL,NULL,'pending',
    jsonb_build_object('engine','review-intake-v1','model','gpt-4o-mini','checkedAt',clock_timestamp(),'reason','awaiting_transcript','target',jsonb_build_object('id',target_id,'medium',medium,'season',season,'year',left(release_date,4))))
  RETURNING id INTO new_id;
  -- Completion is in the same transaction as the pending insert.
  UPDATE public.review_ingestion_jobs SET status='queued',reason='awaiting_transcript',title=p_job->>'title',review_id=new_id,
    target=jsonb_build_object('id',target_id,'title',display_title,'medium',medium,'season',season,'year',left(release_date,4)),
    lease_token=NULL,lease_until=NULL,next_attempt_at=NULL,updated_at=clock_timestamp()
  WHERE video_id=q.video_id AND stage='intake' AND lease_token=q.lease_token;
  RETURN jsonb_build_object('status','queued','reason','awaiting_transcript','reviewId',new_id);
END;
$$;
REVOKE ALL ON FUNCTION public.reel_stage_pending_review_v1(jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.reel_stage_pending_review_v1(jsonb,jsonb) TO service_role;
COMMIT;
