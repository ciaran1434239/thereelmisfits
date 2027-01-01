BEGIN;
DO $$
DECLARE i uuid:=gen_random_uuid(); v uuid:=gen_random_uuid(); response jsonb;
BEGIN
  IF EXISTS(SELECT 1 FROM public.review_automation_runs WHERE window_start=date_bin(interval '6 hours',clock_timestamp(),'2000-01-01 00:00:00+00'::timestamptz)) THEN
     RAISE EXCEPTION 'Current window already occupied; do not test against actual runs';
  END IF;
  IF has_function_privilege('anon','public.reel_claim_automation_run_v1(text,uuid)','EXECUTE') OR has_function_privilege('authenticated','public.reel_claim_automation_run_v1(text,uuid)','EXECUTE') THEN RAISE EXCEPTION 'Public claim access'; END IF;
  EXECUTE 'SET LOCAL ROLE service_role';
  response:=public.reel_claim_automation_run_v1('verify',v);
  IF response->>'reason' IS DISTINCT FROM 'intake_not_completed' THEN RAISE EXCEPTION 'Direct verify was not rejected: %',response; END IF;
  response:=public.reel_claim_automation_run_v1('intake',i);
  IF response->>'claimed' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'Intake claim failed'; END IF;
  response:=public.reel_claim_automation_run_v1('verify',v);
  IF response->>'reason' IS DISTINCT FROM 'run_in_progress' THEN RAISE EXCEPTION 'Overlap not rejected'; END IF;
  UPDATE public.review_automation_runs SET status='failed' WHERE id=i;
  response:=public.reel_claim_automation_run_v1('intake',gen_random_uuid());
  IF response->>'previousStatus' IS DISTINCT FROM 'failed' OR response->>'reason' IS DISTINCT FROM 'window_already_used' THEN RAISE EXCEPTION 'Failed intake replay not blocked'; END IF;
  response:=public.reel_claim_automation_run_v1('verify',v);
  IF response->>'reason' IS DISTINCT FROM 'intake_not_completed' THEN RAISE EXCEPTION 'Failed intake unlocked verify'; END IF;
  UPDATE public.review_automation_runs SET status='stopped' WHERE id=i;
  response:=public.reel_claim_automation_run_v1('verify',v);
  IF response->>'reason' IS DISTINCT FROM 'intake_not_completed' THEN RAISE EXCEPTION 'Stopped intake unlocked verify'; END IF;
  UPDATE public.review_automation_runs SET status='completed' WHERE id=i;
  response:=public.reel_claim_automation_run_v1('intake',gen_random_uuid());
  IF response->>'previousStatus' IS DISTINCT FROM 'completed' THEN RAISE EXCEPTION 'Completed replay missing status'; END IF;
  response:=public.reel_claim_automation_run_v1('verify',v);
  IF response->>'claimed' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'Verify after success failed'; END IF;
  UPDATE public.review_automation_runs SET status='stopped' WHERE id=v;
  response:=public.reel_claim_automation_run_v1('verify',gen_random_uuid());
  IF response->>'previousStatus' IS DISTINCT FROM 'stopped' THEN RAISE EXCEPTION 'Stopped verify replay missing status'; END IF;
  EXECUTE 'RESET ROLE';
END $$;
ROLLBACK;
SELECT 'Stage order, overlapping claims, and failed/stopped/completed replays passed; fixtures rolled back' AS result;
