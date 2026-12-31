-- Additive, service-only operational ledger and due queue. Installation does
-- not start ingestion, change a review, or create a schedule.
BEGIN;
CREATE TABLE IF NOT EXISTS public.review_automation_runs (
  id uuid PRIMARY KEY,
  stage text NOT NULL CHECK (stage IN ('intake','verify')),
  window_start timestamptz NOT NULL,
  status text NOT NULL CHECK (status IN ('running','completed','stopped','failed')),
  started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  finished_at timestamptz,
  summary jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(summary)='object'),
  UNIQUE(stage,window_start)
);
ALTER TABLE public.review_automation_runs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.review_automation_runs FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON public.review_automation_runs TO service_role;
CREATE INDEX IF NOT EXISTS review_automation_runs_started_idx ON public.review_automation_runs(started_at DESC);

CREATE OR REPLACE FUNCTION public.reel_claim_automation_run_v1(p_stage text,p_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=''
AS $$
DECLARE
  bucket timestamptz := date_bin(interval '6 hours',clock_timestamp(),'2000-01-01 00:00:00+00'::timestamptz);
BEGIN
  IF p_id IS NULL OR p_stage IS NULL OR p_stage NOT IN ('intake','verify') THEN
    RETURN jsonb_build_object('claimed',false,'reason','invalid_request');
  END IF;
  IF NOT pg_try_advisory_xact_lock(184628,CASE WHEN p_stage='intake' THEN 1 ELSE 2 END) THEN
    RETURN jsonb_build_object('claimed',false,'reason','run_in_progress');
  END IF;
  -- Interrupted invocations never reopen their six-hour spend window.
  UPDATE public.review_automation_runs SET status='failed',finished_at=clock_timestamp(),
    summary=jsonb_build_object('reason','run_interrupted')
    WHERE stage=p_stage AND status='running' AND started_at<clock_timestamp()-interval '10 minutes';
  IF EXISTS(SELECT 1 FROM public.review_automation_runs WHERE stage=p_stage AND status='running')
  THEN RETURN jsonb_build_object('claimed',false,'reason','run_in_progress'); END IF;
  INSERT INTO public.review_automation_runs(id,stage,window_start,status)
    VALUES(p_id,p_stage,bucket,'running') ON CONFLICT(stage,window_start) DO NOTHING;
  IF FOUND THEN RETURN jsonb_build_object('claimed',true,'id',p_id); END IF;
  RETURN jsonb_build_object('claimed',false,'reason','window_already_used');
END;
$$;
REVOKE ALL ON FUNCTION public.reel_claim_automation_run_v1(text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.reel_claim_automation_run_v1(text,uuid) TO service_role;

-- Only freshly staged, still-unscored whole films. Skip backoff, terminal,
-- stale identity and old legacy rows before they consume the batch limit.
CREATE OR REPLACE FUNCTION public.reel_due_automation_movies_v1()
RETURNS TABLE(review_id uuid) LANGUAGE sql STABLE SECURITY INVOKER SET search_path=''
AS $$
  SELECT r.id
  FROM public.reviews r
  JOIN public.review_ingestion_jobs i ON i.video_id=r.youtube_video_id AND i.stage='intake'
    AND i.status='queued' AND i.review_id=r.id AND i.creator_id=r.creator_id
  JOIN public.creators c ON c.id=r.creator_id AND 'review'=ANY(c.content_types)
  LEFT JOIN public.review_ingestion_jobs v ON v.video_id=r.youtube_video_id AND v.stage='verify'
  WHERE r.quality_status='pending' AND r.recommend IS NULL
    AND NOT r.is_manual_override AND NOT r.is_neutral
    AND r.movie_id IS NOT NULL AND r.show_id IS NULL AND r.game_id IS NULL
    AND r.season_number IS NULL AND r.episode_number IS NULL
    AND (v.video_id IS NULL OR
      (v.review_id=r.id AND v.creator_id=r.creator_id AND v.attempts<3 AND
        ((v.status='retry' AND v.next_attempt_at<=now()) OR
         (v.status='working' AND v.lease_until<=now()))))
  ORDER BY (v.video_id IS NULL),coalesce(v.next_attempt_at,v.lease_until,i.created_at),r.id
  LIMIT 3;
$$;
REVOKE ALL ON FUNCTION public.reel_due_automation_movies_v1() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.reel_due_automation_movies_v1() TO service_role;
COMMIT;
