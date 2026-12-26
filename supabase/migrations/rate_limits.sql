CREATE TABLE IF NOT EXISTS api_rate_limits (
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  bucket TEXT NOT NULL,
  window_start TIMESTAMPTZ NOT NULL DEFAULT now(),
  hits INT NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, bucket)
);
ALTER TABLE api_rate_limits ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION consume_rate_limit()
RETURNS BOOLEAN AS $$
DECLARE
  minute_hits INT;
  day_hits INT;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN false;
  END IF;

  INSERT INTO api_rate_limits AS r (user_id, bucket, window_start, hits)
  VALUES (auth.uid(), 'minute', now(), 1)
  ON CONFLICT (user_id, bucket) DO UPDATE SET
    hits = CASE WHEN r.window_start < now() - interval '1 minute' THEN 1 ELSE r.hits + 1 END,
    window_start = CASE WHEN r.window_start < now() - interval '1 minute' THEN now() ELSE r.window_start END
  RETURNING hits INTO minute_hits;

  INSERT INTO api_rate_limits AS r (user_id, bucket, window_start, hits)
  VALUES (auth.uid(), 'day', now(), 1)
  ON CONFLICT (user_id, bucket) DO UPDATE SET
    hits = CASE WHEN r.window_start < now() - interval '1 day' THEN 1 ELSE r.hits + 1 END,
    window_start = CASE WHEN r.window_start < now() - interval '1 day' THEN now() ELSE r.window_start END
  RETURNING hits INTO day_hits;

  RETURN minute_hits <= 30 AND day_hits <= 600;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

REVOKE ALL ON FUNCTION consume_rate_limit() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION consume_rate_limit() TO authenticated;