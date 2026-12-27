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
    'user_temporal_state',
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