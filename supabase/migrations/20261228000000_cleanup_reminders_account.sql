ALTER TABLE user_preferences
  ADD COLUMN IF NOT EXISTS timezone TEXT,
  ADD COLUMN IF NOT EXISTS email_reminders BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS last_reminder_sent_on DATE;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'journal_entries' AND column_name = 'layer5_breakdown'
  ) THEN
    UPDATE journal_entries
    SET layer5_action = jsonb_set(layer5_action, '{breakdown}', layer5_breakdown)
    WHERE layer5_breakdown IS NOT NULL
      AND jsonb_typeof(layer5_action) = 'object'
      AND NOT layer5_action ? 'breakdown';
  END IF;
END $$;

ALTER TABLE journal_entries DROP CONSTRAINT IF EXISTS journal_entries_text_length;
ALTER TABLE journal_entries
  DROP COLUMN IF EXISTS mood_lifter_content,
  DROP COLUMN IF EXISTS layer5_breakdown,
  DROP COLUMN IF EXISTS layer3_probabilities,
  DROP COLUMN IF EXISTS layer3_attention,
  DROP COLUMN IF EXISTS layer3_method;
ALTER TABLE journal_entries DROP CONSTRAINT IF EXISTS journal_entries_text_length;
ALTER TABLE journal_entries ADD CONSTRAINT journal_entries_text_length CHECK (
  char_length(content) <= 200000
  AND char_length(sentiment) <= 20
  AND char_length(readability) <= 40
  AND char_length(writing_style) <= 100
  AND char_length(grammar_trend) <= 100
  AND char_length(vocabulary_trend) <= 100
  AND char_length(progress_summary) <= 2000
) NOT VALID;

DROP INDEX IF EXISTS idx_created;

CREATE OR REPLACE FUNCTION delete_user_data(p_user_id UUID)
RETURNS JSONB AS $$
DECLARE
  result JSONB := '{}'::jsonb;
  target TEXT;
  removed BIGINT;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'user id required';
  END IF;

  FOREACH target IN ARRAY ARRAY[
    'moderation_events',
    'explanation_feedback',
    'action_feedback',
    'escalation_events',
    'user_goals',
    'journal_entries',
    'user_preferences'
  ] LOOP
    EXECUTE format('DELETE FROM public.%I WHERE user_id = $1', target) USING p_user_id;
    GET DIAGNOSTICS removed = ROW_COUNT;
    result := result || jsonb_build_object(target, removed);
  END LOOP;

  RETURN result;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

REVOKE ALL ON FUNCTION delete_user_data(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION delete_user_data(UUID) TO service_role;

DROP TABLE IF EXISTS user_temporal_state;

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