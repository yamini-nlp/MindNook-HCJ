window.MindNookEntryLayers = (function () {
  function storedNumber(name, fallback) {
    const value = parseFloat(window.mnStore.getItem(name));
    return Number.isFinite(value) ? value : fallback;
  }

  function storedPreferences() {
    return {
      cfp_weight: storedNumber('mindnook_cfp', 0.4),
      cfn_weight: storedNumber('mindnook_cfn', 0.6),
      w_task: storedNumber('mindnook_w_task', 0.4),
      w_safety: storedNumber('mindnook_w_safety', 0.35),
      lambda_privacy: storedNumber('mindnook_lambda_privacy', 0.15),
      lambda_autonomy: storedNumber('mindnook_lambda_autonomy', 0.10),
      autonomy_preference: storedNumber('mindnook_autonomy_pref', 0.5),
    };
  }

  async function requestAnalysis(supabaseUrl, accessToken, text) {
    const response = await fetch(`${supabaseUrl}/functions/v1/analyze-journal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${accessToken}` },
      body: JSON.stringify({ text }),
    });
    const raw = await response.json().catch(() => null);
    if (!response.ok || !raw) {
      const failure = new Error('edge_function_failed');
      failure.safety = raw?.safety === true;
      failure.safetyUnknown = !raw || raw.safety === undefined || raw.safetyUnknown === true;
      throw failure;
    }
    return {
      sentiment: raw.sentiment === null ? null : raw.sentiment || 'Neutral',
      wordCount: raw.wordCount ?? text.split(/\s+/).length,
      sentenceCount: raw.sentenceCount ?? text.split(/[.!?]+/).filter(s => s.trim()).length,
      uniqueWords: raw.uniqueWords || 0,
      mistakeCount: raw.mistakeCount || 0,
      readability: raw.readability ?? 50,
      positiveWordCount: raw.positiveWordCount || 0,
      negativeWordCount: raw.negativeWordCount || 0,
      neutralWordCount: raw.neutralWordCount || 0,
      lexicalDiversity: raw.lexicalDiversity || 0,
      sentimentScore: raw.sentimentScore ?? 50,
      sentimentConfidence: raw.sentimentConfidence ?? 0.5,
      emotionWords: raw.emotionWords || [],
      repeatedWords: raw.repeatedWords || [],
      writingStyle: raw.writingStyle || '',
      grammarTrend: raw.grammarTrend || '',
      vocabularyTrend: raw.vocabularyTrend || '',
      progressSummary: raw.progressSummary || '',
      moodLifter: raw.moodLifter || '',
      vocabularySuggestions: raw.vocabularySuggestions || [],
      safety: raw.safety === true,
      safetyUnknown: raw.safetyUnknown === true,
      truncated: !!raw.truncated,
      analysisLimit: raw.analysisLimit,
    };
  }

  function applyConsent(analysis, consent) {
    if (!consent.sentiment) {
      Object.assign(analysis, { sentiment: null, sentimentScore: null, sentimentConfidence: 0, positiveWordCount: 0, negativeWordCount: 0, neutralWordCount: 0, emotionWords: [] });
    }
    return analysis;
  }

  async function compute({ supabaseClient, userId, analysis, text, entries, consent }) {
    const baseline = window.MindNookBaseline;
    const pragmatic = baseline.classifyPragmatic(text);
    analysis.pragmatic = pragmatic;
    const temporalTrend = await baseline.classifyTemporalTrend(entries, { consent });
    const typedGoals = consent.goal_inference ? await baseline.fetchTypedGoals(supabaseClient, userId) : null;
    const current = { created_at: new Date().toISOString(), sentiment: analysis.sentiment, sentiment_score: analysis.sentimentScore ?? null };
    const timeline = [current, ...(entries || [])];
    const goalAlignment = baseline.computeGoalAlignment(analysis, timeline, typedGoals, consent);
    analysis.temporalTrend = temporalTrend;
    analysis.goalAlignment = goalAlignment;

    const sentimentBaseline = baseline.computeSentimentBaseline(timeline);
    if (consent.sentiment && sentimentBaseline) {
      analysis.sentimentBaseline = sentimentBaseline;
      analysis.sentimentBaselineDelta = baseline.computePersonalBaselineDelta(analysis.sentimentScore ?? 50, sentimentBaseline);
    }

    const utilityScore = baseline.buildUtilityScore(
      { sentiment: analysis.sentiment, positiveWordCount: analysis.positiveWordCount, negativeWordCount: analysis.negativeWordCount },
      pragmatic, temporalTrend, goalAlignment, storedPreferences(), entries
    );
    const filtered = baseline.applyEthicalFilter(utilityScore.action, entries, analysis, {
      l3: temporalTrend, rawText: text, typedGoals, returnDetails: true,
    });
    const chosen = utilityScore.allActions.find(result => result.action === filtered.action);
    if (chosen && filtered.action !== utilityScore.action) {
      utilityScore.utility = chosen.utility;
      utilityScore.breakdown = chosen.breakdown;
    }
    utilityScore.action = filtered.action;
    utilityScore.hyperboleScore = filtered.hyperboleScore;
    utilityScore.contextCollapseGuard = filtered.contextCollapseGuard;

    return { pragmatic, temporalTrend, goalAlignment, utilityScore };
  }

  function toColumns(analysis, layers, consent) {
    const { pragmatic, temporalTrend, goalAlignment, utilityScore } = layers;
    return {
      sentiment: analysis.sentiment,
      word_count: analysis.wordCount || 0,
      sentence_count: analysis.sentenceCount || 0,
      mistake_count: analysis.mistakeCount || 0,
      lexical_feedback: analysis.vocabularySuggestions || [],
      unique_words: analysis.uniqueWords || 0,
      readability: analysis.readability || 0,
      writing_style: analysis.writingStyle || '',
      grammar_trend: analysis.grammarTrend || '',
      vocabulary_trend: analysis.vocabularyTrend || '',
      progress_summary: analysis.progressSummary || '',
      emotion_words: analysis.emotionWords || [],
      repeated_words: analysis.repeatedWords || [],
      positive_word_count: analysis.positiveWordCount || 0,
      negative_word_count: analysis.negativeWordCount || 0,
      neutral_word_count: analysis.neutralWordCount || 0,
      lexical_diversity: analysis.lexicalDiversity || 0,
      sentiment_score: analysis.sentimentScore ?? null,
      sentiment_baseline_delta: analysis.sentimentBaselineDelta?.delta ?? null,
      layer2_pragmatic: consent.pragmatic ? pragmatic : null,
      layer3_temporal: consent.temporal && consent.sentiment ? temporalTrend : null,
      layer4_goal: consent.goal_inference ? goalAlignment : null,
      layer5_action: utilityScore || null,
    };
  }

  async function enrich({ supabaseUrl, accessToken, text, analysis, temporalTrend, entryId, consent }) {
    if (!consent.pragmatic && !consent.goal_inference) return null;
    const response = await fetch(`${supabaseUrl}/functions/v1/pragmatic-analysis`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${accessToken}` },
      body: JSON.stringify({
        type: 'combined', content: text, sentiment: analysis.sentiment,
        sentiment_score: analysis.sentimentScore ?? 50,
        sentiment_confidence: analysis.sentimentConfidence ?? null,
        entry_id: entryId,
        trend_direction: temporalTrend?.direction || 'neutral',
        trend_label: temporalTrend?.label || 'stable',
        trend_slope: temporalTrend?.slope || 0,
        positive_word_count: analysis.positiveWordCount || 0,
        negative_word_count: analysis.negativeWordCount || 0,
        mu_user: analysis.sentimentBaseline?.muUser ?? null,
      }),
    });
    return response.ok ? response.json() : null;
  }

  function canEnrich(consent) {
    return !!(consent.pragmatic || consent.goal_inference);
  }

  async function enrichAndTrack({ supabaseClient, userId, ...request }) {
    if (!canEnrich(request.consent)) return null;
    let enriched = null;
    try {
      enriched = await enrich(request);
    } catch (e) {
      console.warn('Enrichment failed:', e);
    }
    const succeeded = !!enriched?.layer5_action && enriched.saved !== false;
    if (!succeeded) {
      try {
        const { error } = await supabaseClient
          .from('journal_entries')
          .update({ layer_enrichment_status: 'failed' })
          .eq('id', request.entryId)
          .eq('user_id', userId)
          .eq('layer_enrichment_status', 'pending');
        if (error) console.warn('Could not record the enrichment failure:', error.message);
      } catch (e) {
        console.warn('Could not record the enrichment failure:', e);
      }
    }
    return { succeeded, data: enriched };
  }

  return { requestAnalysis, applyConsent, compute, toColumns, enrich, canEnrich, enrichAndTrack };
})();
