CREATE OR REPLACE FUNCTION consume_scoped_rate_limit(p_scope TEXT)
RETURNS BOOLEAN AS $$
DECLARE
  minute_limit INT;
  day_limit INT;
  minute_hits INT;
  day_hits INT;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN false;
  END IF;

  CASE p_scope
    WHEN 'user-history' THEN minute_limit := 60; day_limit := 2000;
    WHEN 'privacy-export' THEN minute_limit := 3; day_limit := 20;
    WHEN 'privacy-delete' THEN minute_limit := 3; day_limit := 10;
    WHEN 'research-metrics' THEN minute_limit := 15; day_limit := 200;
    WHEN 'preference-learning' THEN minute_limit := 20; day_limit := 300;
    WHEN 'delete-account' THEN minute_limit := 3; day_limit := 10;
    WHEN 'crisis-check' THEN minute_limit := 60; day_limit := 1500;
    ELSE RETURN false;
  END CASE;

  INSERT INTO api_rate_limits AS r (user_id, bucket, window_start, hits)
  VALUES (auth.uid(), p_scope || ':minute', now(), 1)
  ON CONFLICT (user_id, bucket) DO UPDATE SET
    hits = CASE WHEN r.window_start < now() - interval '1 minute' THEN 1 ELSE r.hits + 1 END,
    window_start = CASE WHEN r.window_start < now() - interval '1 minute' THEN now() ELSE r.window_start END
  RETURNING hits INTO minute_hits;

  INSERT INTO api_rate_limits AS r (user_id, bucket, window_start, hits)
  VALUES (auth.uid(), p_scope || ':day', now(), 1)
  ON CONFLICT (user_id, bucket) DO UPDATE SET
    hits = CASE WHEN r.window_start < now() - interval '1 day' THEN 1 ELSE r.hits + 1 END,
    window_start = CASE WHEN r.window_start < now() - interval '1 day' THEN now() ELSE r.window_start END
  RETURNING hits INTO day_hits;

  RETURN minute_hits <= minute_limit AND day_hits <= day_limit;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

REVOKE ALL ON FUNCTION consume_scoped_rate_limit(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION consume_scoped_rate_limit(TEXT) TO authenticated;