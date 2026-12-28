CREATE TABLE IF NOT EXISTS chat_messages (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content TEXT NOT NULL CHECK (char_length(content) BETWEEN 1 AND 20000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_chat_messages_user ON chat_messages (user_id, id DESC);

ALTER TABLE chat_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS chat_messages_select_own ON chat_messages;
CREATE POLICY chat_messages_select_own ON chat_messages FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS chat_messages_insert_own ON chat_messages;
CREATE POLICY chat_messages_insert_own ON chat_messages FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS chat_messages_delete_own ON chat_messages;
CREATE POLICY chat_messages_delete_own ON chat_messages FOR DELETE TO authenticated USING (auth.uid() = user_id);

REVOKE ALL ON chat_messages FROM anon;
GRANT SELECT, INSERT, DELETE ON chat_messages TO authenticated;
GRANT ALL ON chat_messages TO service_role;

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
    'chat_messages',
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