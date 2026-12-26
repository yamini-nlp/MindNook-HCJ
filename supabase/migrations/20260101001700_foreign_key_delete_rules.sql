DO $$
DECLARE
  rule RECORD;
  old_fk RECORD;
BEGIN
  FOR rule IN
    SELECT * FROM (VALUES
      ('journal_entries', 'user_id', 'auth.users', 'CASCADE'),
      ('user_preferences', 'user_id', 'auth.users', 'CASCADE'),
      ('user_goals', 'user_id', 'auth.users', 'CASCADE'),
      ('user_temporal_state', 'user_id', 'auth.users', 'CASCADE'),
      ('escalation_events', 'user_id', 'auth.users', 'CASCADE'),
      ('moderation_events', 'user_id', 'auth.users', 'CASCADE'),
      ('explanation_feedback', 'user_id', 'auth.users', 'CASCADE'),
      ('action_feedback', 'user_id', 'auth.users', 'CASCADE'),
      ('user_consent_scopes', 'user_id', 'auth.users', 'CASCADE'),
      ('api_rate_limits', 'user_id', 'auth.users', 'CASCADE'),
      ('explanation_feedback', 'entry_id', 'public.journal_entries', 'CASCADE'),
      ('action_feedback', 'entry_id', 'public.journal_entries', 'SET NULL'),
      ('moderation_events', 'entry_id', 'public.journal_entries', 'SET NULL'),
      ('user_temporal_state', 'last_entry_id', 'public.journal_entries', 'SET NULL')
    ) AS r(table_name, column_name, target, on_delete)
  LOOP
    FOR old_fk IN
      SELECT c.conname
      FROM pg_constraint c
      JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
      WHERE c.contype = 'f'
        AND c.conrelid = format('public.%I', rule.table_name)::regclass
        AND a.attname = rule.column_name
    LOOP
      EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT %I', rule.table_name, old_fk.conname);
    END LOOP;
    EXECUTE format(
      'ALTER TABLE public.%I ADD CONSTRAINT %I FOREIGN KEY (%I) REFERENCES %s(id) ON DELETE %s',
      rule.table_name, rule.table_name || '_' || rule.column_name || '_fkey', rule.column_name, rule.target, rule.on_delete
    );
  END LOOP;
END $$;