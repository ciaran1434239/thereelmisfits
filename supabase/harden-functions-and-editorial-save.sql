-- Only changes function definitions/permissions. No existing records are edited.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';
ALTER FUNCTION public.movie_score_stats() SET search_path = public, pg_temp;
ALTER FUNCTION public.handle_new_user() SET search_path = pg_catalog, public, pg_temp;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

-- One save transaction for metadata, entries and optional publication.
-- Caller supplies a stable UUID so retrying a lost response does not create duplicates.
CREATE OR REPLACE FUNCTION public.save_editorial_chart(
  p_id uuid, p_title text, p_subtitle text, p_image_url text,
  p_tags text[], p_featured boolean, p_entries jsonb, p_publish boolean
) RETURNS uuid
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  prior_status text;
  resulting_status text;
BEGIN
  IF p_id IS NULL OR pg_catalog.btrim(coalesce(p_title,'')) = ''
      OR pg_catalog.length(p_title)>300 OR p_featured IS NULL OR p_publish IS NULL
      OR p_entries IS NULL OR pg_catalog.jsonb_typeof(p_entries) <> 'array' THEN
    RAISE EXCEPTION 'Invalid editorial list' USING ERRCODE='22023';
  END IF;
  IF pg_catalog.jsonb_array_length(p_entries)>100 THEN
    RAISE EXCEPTION 'Too many list entries' USING ERRCODE='22023';
  END IF;
  -- Serialize editor saves, including selecting a single featured list.
  -- Ordinary public SELECT remains available while the transaction runs.
  LOCK TABLE public.charts IN SHARE ROW EXCLUSIVE MODE;
  SELECT status INTO prior_status FROM public.charts WHERE id=p_id;
  resulting_status := CASE WHEN p_publish OR prior_status='published' THEN 'published' ELSE 'draft' END;
  IF resulting_status='published' AND pg_catalog.jsonb_array_length(p_entries)=0 THEN
    RAISE EXCEPTION 'A published list must have at least one entry' USING ERRCODE='22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_catalog.jsonb_to_recordset(p_entries) AS e(rank integer,title text)
    WHERE e.rank IS NULL OR e.rank<1 OR e.rank>100 OR pg_catalog.btrim(coalesce(e.title,''))=''
  ) THEN RAISE EXCEPTION 'Invalid editorial entry' USING ERRCODE='22023'; END IF;
  IF p_featured AND resulting_status='published' THEN
    UPDATE public.charts SET is_featured=false WHERE id<>p_id AND is_featured=true AND status='published';
  END IF;
  INSERT INTO public.charts(id,title,subtitle,image_url,category_tags,is_featured,status,published_at,updated_at)
  VALUES(p_id,p_title,p_subtitle,p_image_url,coalesce(p_tags,ARRAY[]::text[]),p_featured,resulting_status,CURRENT_DATE,pg_catalog.now())
  ON CONFLICT(id) DO UPDATE SET title=EXCLUDED.title,subtitle=EXCLUDED.subtitle,image_url=EXCLUDED.image_url,
    category_tags=EXCLUDED.category_tags,is_featured=EXCLUDED.is_featured,status=EXCLUDED.status,
    published_at=CASE WHEN EXCLUDED.status='published' AND public.charts.status IS DISTINCT FROM 'published'
      THEN CURRENT_DATE ELSE public.charts.published_at END,updated_at=EXCLUDED.updated_at;
  DELETE FROM public.chart_entries WHERE chart_id=p_id;
  INSERT INTO public.chart_entries(chart_id,rank,title,year,poster_url,quote,movie_id,custom_image_url)
  SELECT p_id,e.rank,e.title,e.year,e.poster_url,e.quote,e.movie_id,e.custom_image_url
  FROM pg_catalog.jsonb_to_recordset(p_entries) AS e(rank integer,title text,year text,poster_url text,quote text,movie_id integer,custom_image_url text);
  -- Any validation, conversion or insertion failure rolls back the complete save.
  RETURN p_id;
END;
$$;
REVOKE ALL ON FUNCTION public.save_editorial_chart(uuid,text,text,text,text[],boolean,jsonb,boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_editorial_chart(uuid,text,text,text,text[],boolean,jsonb,boolean) TO service_role;
COMMIT;
