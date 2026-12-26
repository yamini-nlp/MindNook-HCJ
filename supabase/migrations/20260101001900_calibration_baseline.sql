ALTER TABLE user_preferences ADD COLUMN IF NOT EXISTS calibration_baseline JSONB;
ALTER TABLE user_preferences ADD COLUMN IF NOT EXISTS feedback_reset_at TIMESTAMPTZ;

UPDATE user_preferences
SET calibration_baseline = jsonb_build_object(
  'cfp_weight', cfp_weight,
  'cfn_weight', cfn_weight,
  'w_task', w_task,
  'w_safety', w_safety,
  'lambda_privacy', lambda_privacy,
  'lambda_autonomy', lambda_autonomy
)
WHERE calibration_baseline IS NULL AND weights_last_adjusted_at IS NULL;