CREATE TABLE IF NOT EXISTS user_consent_scopes (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  sentiment BOOLEAN DEFAULT true,
  pragmatic BOOLEAN DEFAULT true,
  temporal BOOLEAN DEFAULT true,
  goal_inference BOOLEAN DEFAULT true,
  ai_full_history BOOLEAN DEFAULT true,
  updated_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE user_consent_scopes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users manage own consent scopes" ON user_consent_scopes;
CREATE POLICY "Users manage own consent scopes" ON user_consent_scopes
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);