-- Tighten the existing private runner. No review changes or scheduler activation.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';
CREATE OR REPLACE FUNCTION public.reel_claim_automation_run_v1(p_stage text,p_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=''
AS $$
DECLARE
  bucket timestamptz;
  prior_status text;
BEGIN
  IF p_id IS NULL OR p_stage IS NULL OR p_stage NOT IN ('intake','verify') THEN
    RETURN jsonb_build_object('claimed',false,'reason','invalid_request');
  END IF;
  -- One lock for both stages. A new stage cannot overlap an earlier active run.
  IF NOT pg_try_advisory_xact_lock(184628,0) THEN
    RETURN jsonb_build_object('claimed',false,'reason','run_in_progress');
  END IF;
  bucket := date_bin(interval '6 hours',clock_timestamp(),'2000-01-01 00:00:00+00'::timestamptz);
  -- An interrupted invocation never reopens its spend window.
  UPDATE public.review_automation_runs SET status='failed',finished_at=clock_timestamp(),
    summary=jsonb_build_object('reason','run_interrupted')
    WHERE status='running' AND started_at<clock_timestamp()-interval '10 minutes';
  IF EXISTS(SELECT 1 FROM public.review_automation_runs WHERE status='running') THEN
    RETURN jsonb_build_object('claimed',false,'reason','run_in_progress');
  END IF;
  SELECT status INTO prior_status FROM public.review_automation_runs WHERE stage=p_stage AND window_start=bucket;
  IF FOUND THEN
    RETURN jsonb_build_object('claimed',false,'reason','window_already_used','previousStatus',prior_status);
  END IF;
  -- Only a successfully completed intake in the SAME window can unlock verification.
  -- Direct machine calls and replay of failed/stopped intake cannot bypass this.
  IF p_stage='verify' AND NOT EXISTS (
    SELECT 1 FROM public.review_automation_runs
      WHERE stage='intake' AND window_start=bucket AND status='completed'
  ) THEN RETURN jsonb_build_object('claimed',false,'reason','intake_not_completed'); END IF;
  INSERT INTO public.review_automation_runs(id,stage,window_start,status)
    VALUES(p_id,p_stage,bucket,'running') ON CONFLICT(stage,window_start) DO NOTHING;
  IF FOUND THEN RETURN jsonb_build_object('claimed',true,'id',p_id); END IF;
  -- Defensive fallback if a legacy worker inserted a claim concurrently.
  SELECT status INTO prior_status FROM public.review_automation_runs WHERE stage=p_stage AND window_start=bucket;
  RETURN jsonb_build_object('claimed',false,'reason','window_already_used','previousStatus',prior_status);
END;
$$;
REVOKE ALL ON FUNCTION public.reel_claim_automation_run_v1(text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.reel_claim_automation_run_v1(text,uuid) TO service_role;
COMMIT;
