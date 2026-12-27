UPDATE journal_entries
SET sentiment = NULL
WHERE sentiment = 'Neutral'
  AND sentiment_score IS NULL
  AND layer5_action IS NOT NULL
  AND COALESCE(positive_word_count, 0) = 0
  AND COALESCE(negative_word_count, 0) = 0
  AND COALESCE(neutral_word_count, 0) = 0
  AND COALESCE(cardinality(emotion_words), 0) = 0;

UPDATE user_goals
SET status = 'pending_confirmation', updated_at = now()
WHERE source = 'inferred'
  AND status = 'active'
  AND COALESCE(confirmation_count, 0) = 0;