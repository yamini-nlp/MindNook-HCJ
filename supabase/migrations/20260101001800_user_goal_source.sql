ALTER TABLE user_goals DROP CONSTRAINT IF EXISTS user_goals_source_check;
ALTER TABLE user_goals ADD CONSTRAINT user_goals_source_check CHECK (source IN ('onboarding','inferred','user'));

CREATE OR REPLACE FUNCTION replace_onboarding_goals(goal_texts TEXT[])
RETURNS VOID AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;

  DELETE FROM user_goals
  WHERE user_id = auth.uid() AND source = 'onboarding' AND type = 'explicit';

  INSERT INTO user_goals (user_id, text, type, confidence, source, status)
  SELECT auth.uid(), g.goal, 'explicit', 1.0, 'onboarding', 'active'
  FROM unnest(goal_texts) AS g(goal)
  WHERE NOT EXISTS (
    SELECT 1 FROM user_goals u
    WHERE u.user_id = auth.uid() AND u.status = 'active' AND lower(u.text) = lower(g.goal)
  );
END;
$$ LANGUAGE plpgsql SECURITY INVOKER SET search_path = public;

CREATE OR REPLACE FUNCTION replace_goal_with_custom(old_goal_id UUID, custom_text TEXT)
RETURNS VOID AS $$
BEGIN
  UPDATE user_goals
  SET status = 'rejected', rejection_count = COALESCE(rejection_count, 0) + 1, updated_at = now()
  WHERE id = old_goal_id AND user_id = auth.uid();

  IF NOT FOUND THEN
    RAISE EXCEPTION 'goal not found';
  END IF;

  INSERT INTO user_goals (user_id, text, type, confidence, source, status)
  VALUES (auth.uid(), custom_text, 'explicit', 1.0, 'user', 'active');
END;
$$ LANGUAGE plpgsql SECURITY INVOKER SET search_path = public;

REVOKE ALL ON FUNCTION replace_onboarding_goals(TEXT[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION replace_goal_with_custom(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION replace_onboarding_goals(TEXT[]) TO authenticated;
GRANT EXECUTE ON FUNCTION replace_goal_with_custom(UUID, TEXT) TO authenticated;