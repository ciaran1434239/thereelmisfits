-- Private, additive discovery ledger. No changes to existing reviews or scores.
BEGIN;
CREATE TABLE IF NOT EXISTS public.review_channel_scan_state (
  creator_id uuid PRIMARY KEY REFERENCES public.creators(id) ON DELETE CASCADE,
  last_attempt_at timestamptz NOT NULL,
  last_complete_at timestamptz,
  pages_read integer NOT NULL CHECK (pages_read BETWEEN 0 AND 12),
  failed boolean NOT NULL
);
CREATE TABLE IF NOT EXISTS public.review_discovered_sources (
  video_id text PRIMARY KEY CHECK (video_id ~ '^[A-Za-z0-9_-]{11}$'),
  creator_id uuid NOT NULL REFERENCES public.creators(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (length(title)<=1000),
  published_at timestamptz NOT NULL,
  discovered_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS review_discovered_sources_creator_date_idx ON public.review_discovered_sources(creator_id,published_at DESC);
CREATE INDEX IF NOT EXISTS review_discovered_sources_date_idx ON public.review_discovered_sources(published_at);
ALTER TABLE public.review_channel_scan_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.review_discovered_sources ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.review_channel_scan_state,public.review_discovered_sources FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.review_channel_scan_state,public.review_discovered_sources TO service_role;

CREATE OR REPLACE FUNCTION public.reel_select_discovery_channels_v1(p_limit integer)
RETURNS TABLE(creator_id uuid) LANGUAGE sql STABLE SECURITY INVOKER SET search_path=''
AS $$
  SELECT c.id FROM public.creators c
  LEFT JOIN public.review_channel_scan_state s ON s.creator_id=c.id
  WHERE 'review'=ANY(c.content_types) AND c.youtube_channel_id ~ '^UC[A-Za-z0-9_-]{22}$'
  ORDER BY s.last_attempt_at NULLS FIRST,c.id
  LIMIT greatest(0,least(coalesce(p_limit,0),24))
$$;

-- Write candidate sources and scan checkpoints together, including partial scans.
-- The ledger is not a review, and never modifies a review or a verdict.
CREATE OR REPLACE FUNCTION public.reel_record_discovery_pass_v1(p_scans jsonb,p_sources jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path=''
AS $$
DECLARE inserted integer;
BEGIN
  IF jsonb_typeof(p_scans) IS DISTINCT FROM 'array' OR jsonb_typeof(p_sources) IS DISTINCT FROM 'array'
    OR jsonb_array_length(p_scans)>24 OR jsonb_array_length(p_sources)>2400 THEN
    RAISE EXCEPTION 'Invalid discovery batch';
  END IF;
  INSERT INTO public.review_channel_scan_state AS s(creator_id,last_attempt_at,last_complete_at,pages_read,failed)
  SELECT x.creator_id,now(),CASE WHEN x.complete AND NOT x.failed THEN now() END,x.pages_read,x.failed
  FROM jsonb_to_recordset(p_scans) AS x(creator_id uuid,pages_read integer,complete boolean,failed boolean)
  JOIN public.creators c ON c.id=x.creator_id AND 'review'=ANY(c.content_types)
  WHERE x.pages_read>0 OR x.failed
  ON CONFLICT(creator_id) DO UPDATE SET last_attempt_at=excluded.last_attempt_at,
    last_complete_at=coalesce(excluded.last_complete_at,s.last_complete_at),
    pages_read=excluded.pages_read,failed=excluded.failed;
  INSERT INTO public.review_discovered_sources(video_id,creator_id,title,published_at)
  SELECT DISTINCT ON (x.video_id) x.video_id,x.creator_id,left(coalesce(x.title,''),1000),x.published_at
  FROM jsonb_to_recordset(p_sources) AS x(video_id text,creator_id uuid,title text,published_at timestamptz)
  JOIN public.creators c ON c.id=x.creator_id AND 'review'=ANY(c.content_types)
  WHERE x.video_id ~ '^[A-Za-z0-9_-]{11}$'
    AND x.published_at BETWEEN now()-interval '8 days' AND now()
    AND EXISTS (SELECT 1 FROM jsonb_to_recordset(p_scans) AS s(creator_id uuid,pages_read integer) WHERE s.creator_id=x.creator_id AND s.pages_read>0)
    AND NOT EXISTS (SELECT 1 FROM public.reviews r WHERE r.youtube_video_id=x.video_id)
    AND NOT EXISTS (SELECT 1 FROM public.review_ingestion_jobs j WHERE j.video_id=x.video_id AND j.stage='intake')
  ORDER BY x.video_id,x.creator_id
  ON CONFLICT(video_id) DO NOTHING;
  GET DIAGNOSTICS inserted=ROW_COUNT;
  RETURN inserted;
END;
$$;

-- Unattempted recent sources survive the seven-day discovery window for up
-- to 30 days. Due retry jobs remain eligible independently of upload age.
CREATE OR REPLACE FUNCTION public.reel_due_discovery_sources_v1(p_limit integer)
RETURNS TABLE(creator_id uuid,video_id text,title text,due boolean)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=''
AS $$
WITH eligible AS (
  SELECT d.creator_id,d.video_id,d.title,false AS due,d.published_at AS priority_at
  FROM public.review_discovered_sources d
  WHERE d.published_at BETWEEN now()-interval '30 days' AND now()
    AND NOT EXISTS(SELECT 1 FROM public.review_ingestion_jobs j WHERE j.video_id=d.video_id AND j.stage='intake')
  UNION ALL
  SELECT j.creator_id,j.video_id,j.title,true,coalesce(j.next_attempt_at,j.lease_until,j.created_at)
  FROM public.review_ingestion_jobs j
  WHERE j.stage='intake' AND j.attempts<3
    AND ((j.status='retry' AND j.next_attempt_at<=now()) OR (j.status='working' AND j.lease_until<=now()))
), last_work AS (
  SELECT j.creator_id,max(j.updated_at) AS attempted_at FROM public.review_ingestion_jobs j WHERE j.stage='intake' GROUP BY j.creator_id
), ranked AS (
  SELECT e.*,w.attempted_at,row_number() OVER(PARTITION BY e.creator_id ORDER BY e.due DESC,e.priority_at DESC,e.video_id) AS slot
  FROM eligible e JOIN public.creators c ON c.id=e.creator_id AND 'review'=ANY(c.content_types)
  LEFT JOIN last_work w ON w.creator_id=e.creator_id
  WHERE NOT EXISTS(SELECT 1 FROM public.reviews r WHERE r.youtube_video_id=e.video_id)
)
SELECT r.creator_id,r.video_id,r.title,r.due FROM ranked r
ORDER BY r.slot,r.attempted_at NULLS FIRST,r.creator_id,r.priority_at DESC,r.video_id
LIMIT greatest(0,least(coalesce(p_limit,0),180))
$$;

CREATE OR REPLACE FUNCTION public.reel_channel_discovery_status_v1()
RETURNS TABLE(creator_id uuid,last_attempt_at timestamptz,last_complete_at timestamptz,failed boolean,pending bigint)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=''
AS $$
WITH backlog AS (
  SELECT d.creator_id,count(*) AS pending FROM public.review_discovered_sources d
  WHERE d.published_at BETWEEN now()-interval '30 days' AND now()
    AND NOT EXISTS(SELECT 1 FROM public.reviews r WHERE r.youtube_video_id=d.video_id)
    AND NOT EXISTS(SELECT 1 FROM public.review_ingestion_jobs j WHERE j.video_id=d.video_id AND j.stage='intake')
  GROUP BY d.creator_id
)
SELECT c.id,s.last_attempt_at,s.last_complete_at,coalesce(s.failed,false),coalesce(b.pending,0)
FROM public.creators c
LEFT JOIN public.review_channel_scan_state s ON s.creator_id=c.id
LEFT JOIN backlog b ON b.creator_id=c.id
WHERE 'review'=ANY(c.content_types)
$$;
REVOKE ALL ON FUNCTION public.reel_select_discovery_channels_v1(integer),public.reel_record_discovery_pass_v1(jsonb,jsonb),public.reel_due_discovery_sources_v1(integer),public.reel_channel_discovery_status_v1() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.reel_select_discovery_channels_v1(integer),public.reel_record_discovery_pass_v1(jsonb,jsonb),public.reel_due_discovery_sources_v1(integer),public.reel_channel_discovery_status_v1() TO service_role;
COMMIT;
