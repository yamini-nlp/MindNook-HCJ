UPDATE user_preferences SET cfp_weight = LEAST(GREATEST(cfp_weight, 0.1), 0.9) WHERE cfp_weight NOT BETWEEN 0.1 AND 0.9;
UPDATE user_preferences SET cfn_weight = LEAST(GREATEST(cfn_weight, 0.1), 0.9) WHERE cfn_weight NOT BETWEEN 0.1 AND 0.9;
UPDATE user_preferences SET w_task = LEAST(GREATEST(w_task, 0), 1) WHERE w_task NOT BETWEEN 0 AND 1;
UPDATE user_preferences SET w_safety = LEAST(GREATEST(w_safety, 0), 1) WHERE w_safety NOT BETWEEN 0 AND 1;
UPDATE user_preferences SET lambda_privacy = LEAST(GREATEST(lambda_privacy, 0), 1) WHERE lambda_privacy NOT BETWEEN 0 AND 1;
UPDATE user_preferences SET lambda_autonomy = LEAST(GREATEST(lambda_autonomy, 0), 1) WHERE lambda_autonomy NOT BETWEEN 0 AND 1;
UPDATE user_preferences SET autonomy_preference = LEAST(GREATEST(autonomy_preference, 0), 1) WHERE autonomy_preference NOT BETWEEN 0 AND 1;
UPDATE user_preferences SET tau_goal = LEAST(GREATEST(tau_goal, 0), 1) WHERE tau_goal NOT BETWEEN 0 AND 1;

ALTER TABLE user_preferences
  DROP CONSTRAINT IF EXISTS user_preferences_cfp_range,
  DROP CONSTRAINT IF EXISTS user_preferences_cfn_range,
  DROP CONSTRAINT IF EXISTS user_preferences_w_task_range,
  DROP CONSTRAINT IF EXISTS user_preferences_w_safety_range,
  DROP CONSTRAINT IF EXISTS user_preferences_lambda_privacy_range,
  DROP CONSTRAINT IF EXISTS user_preferences_lambda_autonomy_range,
  DROP CONSTRAINT IF EXISTS user_preferences_autonomy_range,
  DROP CONSTRAINT IF EXISTS user_preferences_tau_goal_range,
  DROP CONSTRAINT IF EXISTS user_preferences_text_length;

ALTER TABLE user_preferences
  ADD CONSTRAINT user_preferences_cfp_range CHECK (cfp_weight BETWEEN 0.1 AND 0.9),
  ADD CONSTRAINT user_preferences_cfn_range CHECK (cfn_weight BETWEEN 0.1 AND 0.9),
  ADD CONSTRAINT user_preferences_w_task_range CHECK (w_task BETWEEN 0 AND 1),
  ADD CONSTRAINT user_preferences_w_safety_range CHECK (w_safety BETWEEN 0 AND 1),
  ADD CONSTRAINT user_preferences_lambda_privacy_range CHECK (lambda_privacy BETWEEN 0 AND 1),
  ADD CONSTRAINT user_preferences_lambda_autonomy_range CHECK (lambda_autonomy BETWEEN 0 AND 1),
  ADD CONSTRAINT user_preferences_autonomy_range CHECK (autonomy_preference BETWEEN 0 AND 1),
  ADD CONSTRAINT user_preferences_tau_goal_range CHECK (tau_goal BETWEEN 0 AND 1),
  ADD CONSTRAINT user_preferences_text_length CHECK (
    char_length(goals::text) <= 100000
    AND char_length(initial_emotions::text) <= 5000
    AND char_length(journaling_frequency) <= 100
    AND char_length(preferred_time) <= 100
    AND char_length(intervention_preference) <= 40
    AND char_length(country) <= 100
    AND char_length(feature_settings::text) <= 5000
    AND char_length(calibration_baseline::text) <= 2000
  ) NOT VALID;

ALTER TABLE journal_entries DROP CONSTRAINT IF EXISTS journal_entries_text_length;
ALTER TABLE journal_entries ADD CONSTRAINT journal_entries_text_length CHECK (
  char_length(content) <= 200000
  AND char_length(sentiment) <= 20
  AND char_length(mood_lifter_content) <= 5000
  AND char_length(readability) <= 40
  AND char_length(writing_style) <= 100
  AND char_length(grammar_trend) <= 100
  AND char_length(vocabulary_trend) <= 100
  AND char_length(progress_summary) <= 2000
) NOT VALID;

ALTER TABLE user_goals DROP CONSTRAINT IF EXISTS user_goals_text_length;
ALTER TABLE user_goals ADD CONSTRAINT user_goals_text_length CHECK (char_length(text) <= 500) NOT VALID;

ALTER TABLE explanation_feedback DROP CONSTRAINT IF EXISTS explanation_feedback_text_length;
ALTER TABLE explanation_feedback ADD CONSTRAINT explanation_feedback_text_length CHECK (
  char_length(comment) <= 2000 AND char_length(disagreed_layer) <= 50
) NOT VALID;

ALTER TABLE action_feedback DROP CONSTRAINT IF EXISTS action_feedback_text_length;
ALTER TABLE action_feedback ADD CONSTRAINT action_feedback_text_length CHECK (char_length(action) <= 50) NOT VALID;

DROP POLICY IF EXISTS "Users manage own escalation events" ON escalation_events;
DROP POLICY IF EXISTS "Users read own escalation events" ON escalation_events;
DROP POLICY IF EXISTS "Users insert own escalation events" ON escalation_events;
DROP POLICY IF EXISTS "Users acknowledge own escalation events" ON escalation_events;
CREATE POLICY "Users read own escalation events" ON escalation_events
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users insert own escalation events" ON escalation_events
  FOR INSERT WITH CHECK (auth.uid() = user_id AND acknowledged = false);
CREATE POLICY "Users acknowledge own escalation events" ON escalation_events
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id AND acknowledged = true);
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON escalation_events FROM anon, authenticated;
GRANT INSERT (user_id, type, confidence, acknowledged) ON escalation_events TO authenticated;
GRANT UPDATE (acknowledged) ON escalation_events TO authenticated;

DROP POLICY IF EXISTS "Users manage own explanation feedback" ON explanation_feedback;
CREATE POLICY "Users manage own explanation feedback" ON explanation_feedback
  FOR ALL USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND (entry_id IS NULL OR EXISTS (
      SELECT 1 FROM journal_entries je WHERE je.id = entry_id AND je.user_id = auth.uid()
    ))
  );

DROP POLICY IF EXISTS "Users manage own action feedback" ON action_feedback;
CREATE POLICY "Users manage own action feedback" ON action_feedback
  FOR ALL USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND (entry_id IS NULL OR EXISTS (
      SELECT 1 FROM journal_entries je WHERE je.id = entry_id AND je.user_id = auth.uid()
    ))
  );

REVOKE ALL ON FUNCTION get_user_history(UUID, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION get_user_history(UUID, INT) TO authenticated;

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
    WHEN 'temporal-lstm' THEN minute_limit := 20; day_limit := 300;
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