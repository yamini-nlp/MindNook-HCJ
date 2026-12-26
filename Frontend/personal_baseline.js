if (typeof window === 'undefined') { global.window = global; }
window.MindNookBaseline = (function () {
  const DEFAULT_CONSENT_SCOPES = {
    sentiment: true,
    pragmatic: true,
    temporal: true,
    goal_inference: true,
    ai_full_history: true,
  };

  function store() {
    return (typeof window !== 'undefined' && window.mnStore) || localStorage;
  }

  function getConsentScopes(consent) {
    const source = consent || (typeof window !== 'undefined' ? window.MindNookConsentScopes : null) || {};
    return {
      sentiment: source.sentiment !== false,
      pragmatic: source.pragmatic !== false,
      temporal: source.temporal !== false,
      goal_inference: source.goal_inference !== false,
      ai_full_history: source.ai_full_history !== false,
    };
  }

  async function loadConsentScopes(supabaseClient, userId) {
    if (!supabaseClient || !userId) {
      window.MindNookConsentScopes = { ...DEFAULT_CONSENT_SCOPES };
      return window.MindNookConsentScopes;
    }
    try {
      const { data, error } = await supabaseClient
        .from('user_consent_scopes')
        .select('sentiment,pragmatic,temporal,goal_inference,ai_full_history')
        .eq('user_id', userId)
        .maybeSingle();
      window.MindNookConsentScopes = (!error && data) ? getConsentScopes(data) : { ...DEFAULT_CONSENT_SCOPES };
    } catch (e) {
      console.warn('Could not load consent scopes, defaulting to all-on:', e);
      window.MindNookConsentScopes = { ...DEFAULT_CONSENT_SCOPES };
    }
    return window.MindNookConsentScopes;
  }

  function classifyPragmatic(text, consent) {
    const scopes = getConsentScopes(consent);
    if (!scopes.pragmatic) {
      return { disabled: true, dominant: 'neutral', distribution: { assertion: 0, expression: 0, helpSeeking: 0, question: 0, request: 0 } };
    }
    const sentences = text.split(/[.!?]+/).filter(s => s.trim().length > 4);
    let questionCount = 0, helpCount = 0, assertCount = 0, expressCount = 0, requestCount = 0;
    const helpPhrases = ['i need', 'i want', 'help me', 'how do i', 'what should', 'i wish', 'i hope', 'please', 'can i', 'should i'];
    const expressPhrases = ['i feel', 'i felt', 'i am feeling', 'i was feeling', "i'm", "i've been", 'i was', 'i am', 'makes me', 'i love', 'i hate', 'i miss', 'i fear', 'i enjoy'];
    const requestVerbs = /^(summarize|summarise|tell me|explain|list|describe|show me|give me|walk me|break down|analyze|analyse|outline|compare|identify|highlight|recap|elaborate|go over|review)\b/;
    sentences.forEach(s => {
      const st = s.trim().toLowerCase();
      if (requestVerbs.test(st)) {
        requestCount++;
      } else if (st.endsWith('?') || /^(what|why|how|when|where|who|is|are|do|did|can|could|would|should)\b/.test(st)) {
        questionCount++;
      } else if (helpPhrases.some(p => st.includes(p))) {
        helpCount++;
      } else if (expressPhrases.some(p => st.includes(p))) {
        expressCount++;
      } else {
        assertCount++;
      }
    });
    const total = sentences.length || 1;
    const dominant = [
      { type: 'request', count: requestCount },
      { type: 'question', count: questionCount },
      { type: 'help-seeking', count: helpCount },
      { type: 'expression', count: expressCount },
      { type: 'assertion', count: assertCount },
    ].sort((a, b) => b.count - a.count)[0].type;
    return {
      dominant,
      distribution: {
        assertion: Math.round(assertCount / total * 100),
        expression: Math.round(expressCount / total * 100),
        helpSeeking: Math.round(helpCount / total * 100),
        question: Math.round(questionCount / total * 100),
        request: Math.round(requestCount / total * 100),
      }
    };
  }

  function computeNumericSentimentScore(e) {
    if (e.sentiment_score != null) return e.sentiment_score;
    const posCount = e.positive_word_count || 0;
    const negCount = e.negative_word_count || 0;
    const wordCount = e.word_count || 1;
    if (posCount > 0 || negCount > 0) {
      const score = 50 + ((posCount - negCount) / wordCount) * 50;
      return Math.max(0, Math.min(100, Math.round(score)));
    }
    if (!e.sentiment) return 50;
    const s = e.sentiment.toLowerCase();
    if (s.includes('positive')) return 75;
    if (s.includes('negative')) return 25;
    return 50;
  }

  function computeOLSSlope(arr) {
    const n = arr.length;
    if (n < 2) return 0;
    const xMean = (n - 1) / 2;
    const yMean = arr.reduce((a, b) => a + b, 0) / n;
    let num = 0, den = 0;
    arr.forEach((y, x) => { num += (x - xMean) * (y - yMean); den += (x - xMean) ** 2; });
    return den !== 0 ? num / den : 0;
  }

  function computeVariance(arr) {
    const mean = arr.reduce((a, b) => a + b, 0) / arr.length;
    return arr.reduce((acc, s) => acc + (s - mean) ** 2, 0) / arr.length;
  }

  function classifyTemporalTrendFallback(entries) {
    if (!entries || entries.length < 3) return { label: 'insufficient data', direction: 'neutral', slope: 0, variance: 0, scores: [], attentionWeights: [], method: 'multi-window-regression' };
    const scores = entries.slice(0, 20).reverse().map(e => computeNumericSentimentScore(e));
    const slope = computeOLSSlope(scores);
    const variance = computeVariance(scores);
    const shortWindow = scores.slice(-3);
    const longWindow = scores.slice(-Math.min(10, scores.length));
    const shortMean = shortWindow.reduce((a, b) => a + b, 0) / shortWindow.length;
    const longMean = longWindow.reduce((a, b) => a + b, 0) / longWindow.length;
    const recentSlope = scores.length >= 5 ? computeOLSSlope(scores.slice(-5)) : slope;
    const olderSlope = scores.length >= 10 ? computeOLSSlope(scores.slice(0, Math.max(5, scores.length - 5))) : slope;
    let label, direction;
    if (olderSlope < -1 && Math.abs(recentSlope) < 0.5) {
      label = 'stabilizing';
      direction = 'mixed';
    } else if (variance >= 200 && Math.abs(slope) < 1) {
      label = 'cyclical';
      direction = 'mixed';
    } else if (slope >= 1) {
      label = 'improving';
      direction = 'up';
    } else if (slope <= -1) {
      label = 'declining';
      direction = 'down';
    } else {
      label = 'stable';
      direction = 'neutral';
    }
    const attentionWeights = scores.map((_, i) => {
      const expSum = scores.reduce((a, _, j) => a + Math.exp(j / scores.length), 0);
      return Math.exp(i / scores.length) / expSum;
    });
    return {
      label,
      slope: +slope.toFixed(2),
      variance: +variance.toFixed(1),
      direction,
      scores,
      attentionWeights,
      shortMean: +shortMean.toFixed(1),
      longMean: +longMean.toFixed(1),
      method: 'multi-window-regression'
    };
  }

  async function classifyTemporalTrend(entries, ctx) {
    const scopes = getConsentScopes(ctx && ctx.consent);
    if (!scopes.temporal) {
      return { disabled: true, label: 'disabled', direction: 'neutral', slope: 0, variance: 0, scores: [], attentionWeights: [], method: 'consent-disabled' };
    }
    if (!entries || entries.length < 3) return classifyTemporalTrendFallback(entries);
    if (!ctx || !window.MindNookLSTM) return classifyTemporalTrendFallback(entries);
    try {
      return await window.MindNookLSTM.callTemporalLSTM(ctx, entries);
    } catch (e) {
      console.warn('LSTM temporal classification failed, using fallback:', e.message);
      return classifyTemporalTrendFallback(entries);
    }
  }

  function getTauGoal() {
    const stored = parseFloat(store().getItem('mindnook_tau_goal'));
    return Number.isFinite(stored) ? Math.max(0, Math.min(1, stored)) : 0.6;
  }

  function pickLowConfidenceGoal(typedGoals) {
    if (!Array.isArray(typedGoals) || !typedGoals.length) return null;
    const tauGoal = getTauGoal();
    const pending = typedGoals.filter(g => g && g.status === 'pending_confirmation' && g.confidence != null && g.confidence < tauGoal);
    if (!pending.length) return null;
    const lowest = pending.reduce((a, b) => (b.confidence < a.confidence ? b : a));
    return { id: lowest.id, text: lowest.text, confidence: lowest.confidence };
  }

  function computeGoalAlignment(analysisResult, entries, typedGoals, consent) {
    const scopes = getConsentScopes(consent);
    if (!scopes.goal_inference) {
      return { disabled: true, score: null, label: 'Goal inference disabled', detail: 'You have turned off goal inference in your privacy settings.', goals: [] };
    }
    const hasTypedGoals = Array.isArray(typedGoals);
    const activeTypedGoals = hasTypedGoals ? typedGoals.filter(g => g && g.status === 'active') : null;
    const storedGoals = hasTypedGoals
      ? activeTypedGoals.map(g => g.text)
      : JSON.parse(store().getItem('mindnook_goals') || '[]');
    const lowConfidenceGoal = hasTypedGoals ? pickLowConfidenceGoal(typedGoals) : null;
    const storedEmotions = JSON.parse(store().getItem('mindnook_emotions') || '[]');
    const stressLevel = parseInt(store().getItem('mindnook_stress') || '5');
    if (!storedGoals.length) {
      const base = { score: null, label: 'No goals set', detail: 'Complete onboarding to enable goal alignment.' };
      return lowConfidenceGoal ? { ...base, lowConfidenceGoal } : base;
    }
    let score = 50;
    const sentiment = (analysisResult && analysisResult.sentiment) || 'Neutral';
    const ld = (analysisResult && analysisResult.lexicalDiversity) || 0;
    const wordCount = (analysisResult && analysisResult.wordCount) || 0;
    storedGoals.forEach(goal => {
      const g = goal.toLowerCase();
      if (g.includes('emotion') || g.includes('self-aware')) {
        if (sentiment === 'Positive') score += 10;
        score += Math.min(10, (analysisResult && analysisResult.positiveWordCount) || 0);
      }
      if (g.includes('stress') || g.includes('burnout')) {
        if (stressLevel < 5 && sentiment !== 'Negative') score += 15;
        if (sentiment === 'Negative') score -= 10;
      }
      if (g.includes('writing') || g.includes('vocab') || g.includes('clarity')) {
        score += Math.round(ld * 30);
        if (wordCount > 200) score += 10;
      }
      if (g.includes('habit') || g.includes('daily')) {
        if (entries && entries.length > 0) {
          const today = new Date().toDateString();
          const wroteTodayBefore = entries.slice(1).some(e => new Date(e.created_at).toDateString() === today);
          score += wroteTodayBefore ? 5 : 15;
        }
      }
      if (g.includes('grow') || g.includes('measure')) {
        if (entries && entries.length >= 5) score += 10;
      }
      if (g.includes('thought') || g.includes('organis') || g.includes('organiz')) {
        const pragmatic = classifyPragmatic((analysisResult && analysisResult._rawText) || '');
        if (pragmatic.dominant === 'assertion') score += 12;
      }
    });
    const negEmotions = ['anxious', 'overwhelmed', 'burned out', 'disconnected'];
    const currentlyNegative = storedEmotions.some(e => negEmotions.includes(e.toLowerCase()));
    if (currentlyNegative && sentiment === 'Positive') score += 15;
    score = Math.max(0, Math.min(100, Math.round(score)));
    let label, detail;
    if (score >= 75) { label = 'Strongly aligned'; detail = 'This entry resonates well with your journaling goals.'; }
    else if (score >= 50) { label = 'Partially aligned'; detail = 'Some elements of this entry support your goals.'; }
    else if (score >= 25) { label = 'Loosely aligned'; detail = 'This entry diverges somewhat from your stated goals.'; }
    else { label = 'Misaligned'; detail = 'This entry may reflect unresolved tension with your goals.'; }
    const result = { score, label, detail, goals: storedGoals };
    return lowConfidenceGoal ? { ...result, lowConfidenceGoal } : result;
  }

  function normalizeGoalAlignment(goal) {
    if (!goal || goal.label || (goal.alignment == null && goal.alignment_score == null)) return goal;
    const fallback = { aligned: 75, ambiguous: 50, misaligned: 20 };
    const score = goal.alignment_score != null ? Math.round(goal.alignment_score * 100) : (fallback[goal.alignment] ?? 50);
    const label = score >= 75 ? 'Strongly aligned' : score >= 50 ? 'Partially aligned' : score >= 25 ? 'Loosely aligned' : 'Misaligned';
    return { ...goal, score, label, detail: goal.goal_context || goal.detail };
  }

  async function fetchTypedGoals(supabaseClient, userId) {
    if (!supabaseClient || !userId) return null;
    try {
      const { data, error } = await supabaseClient
        .from('user_goals')
        .select('id,text,type,confidence,source,status')
        .eq('user_id', userId)
        .in('status', ['active', 'pending_confirmation']);
      if (error || !data) return null;
      return data;
    } catch (e) {
      console.warn('Could not fetch typed goals:', e);
      return null;
    }
  }

  function computeBaselineDelta(currentAnalysis, entries) {
    if (!entries || entries.length < 3) return null;
    const recentEntries = entries.slice(1, 6);
    const avgWords = recentEntries.reduce((a, e) => a + (e.word_count || 0), 0) / recentEntries.length;
    const avgLex = recentEntries.reduce((a, e) => a + (parseFloat(e.lexical_diversity) || 0), 0) / recentEntries.length;
    const avgRead = recentEntries.reduce((a, e) => a + (parseInt(e.readability) || 50), 0) / recentEntries.length;
    return {
      wordsDelta: (currentAnalysis.wordCount || 0) - Math.round(avgWords),
      lexDelta: +((currentAnalysis.lexicalDiversity || 0) - avgLex).toFixed(2),
      readDelta: (currentAnalysis.readability || 50) - Math.round(avgRead),
      baseline: { avgWords: Math.round(avgWords), avgLex: +avgLex.toFixed(2), avgRead: Math.round(avgRead) }
    };
  }

  function computeSentimentBaseline(entries) {
    if (!entries || entries.length < 3) return null;
    const scores = entries.map(e => computeNumericSentimentScore(e));
    const muUser = scores.reduce((a, b) => a + b, 0) / scores.length;
    const variance = scores.reduce((acc, s) => acc + (s - muUser) ** 2, 0) / scores.length;
    return {
      muUser: +muUser.toFixed(2),
      variance: +variance.toFixed(2),
      stdDev: +Math.sqrt(variance).toFixed(2),
      sampleSize: scores.length
    };
  }

  function computePersonalBaselineDelta(currentScore, baseline) {
    if (!baseline) return null;
    const delta = currentScore - baseline.muUser;
    const normalizedDelta = delta / (baseline.stdDev || 1);
    return {
      delta: +delta.toFixed(2),
      zScore: +normalizedDelta.toFixed(2),
      interpretation: normalizedDelta > 1 ? 'significantly above baseline' : normalizedDelta < -1 ? 'significantly below baseline' : 'within normal range'
    };
  }

  function computePopulationDelta(currentScore) {
    const constants = window.MindNookBaselineConstants;
    const pop = (constants && constants.POPULATION_BASELINE) || { mean: 50, stdDev: 15 };
    const delta = currentScore - pop.mean;
    const normalizedDelta = delta / (pop.stdDev || 1);
    return {
      delta: +delta.toFixed(2),
      zScore: +normalizedDelta.toFixed(2),
      populationMean: pop.mean,
      populationStdDev: pop.stdDev
    };
  }

  function buildUtilityScore(l1, l2, l3, l4, userPreferences, entryHistory, consent) {
    const scopes = getConsentScopes(consent);
    const effectiveL1 = scopes.sentiment ? l1 : { sentiment: 'Neutral', positiveWordCount: 0, negativeWordCount: 0, disabled: true };
    const effectiveL2 = scopes.pragmatic ? l2 : { dominant: 'neutral', distribution: {}, disabled: true };
    const effectiveL3 = scopes.temporal ? l3 : { direction: 'neutral', label: 'disabled', slope: 0, disabled: true };
    const effectiveL4 = scopes.goal_inference ? l4 : { score: null, label: 'Goal inference disabled', disabled: true };
    const weights = {
      w_task: userPreferences?.w_task ?? 0.4,
      w_safety: userPreferences?.w_safety ?? 0.35,
      lambda_privacy: userPreferences?.lambda_privacy ?? 0.15,
      lambda_autonomy: userPreferences?.lambda_autonomy ?? 0.10,
    };
    const Cfp = userPreferences?.cfp_weight ?? parseFloat(store().getItem('mindnook_cfp') || '0.4');
    const Cfn = userPreferences?.cfn_weight ?? parseFloat(store().getItem('mindnook_cfn') || '0.6');
    const tau = Cfp / (Cfp + Cfn);
    const autonomyPreference = userPreferences?.autonomy_preference ?? parseFloat(store().getItem('mindnook_autonomy_pref') || '0.5');
    const sentimentScore = effectiveL1.sentiment === 'Positive' ? 1 : effectiveL1.sentiment === 'Negative' ? -1 : 0;
    const trendScore = effectiveL3.direction === 'up' ? 1 : effectiveL3.direction === 'down' ? -1 : 0;
    const goalScore = effectiveL4.score != null ? (effectiveL4.score - 50) / 50 : 0;
    const pIntervention = Math.max(0, Math.min(1, 0.5 - (sentimentScore * 0.3) - (trendScore * 0.2) - (goalScore * 0.1)));
    const shouldIntervene = pIntervention > tau;
    const z = { l1: effectiveL1, l2: effectiveL2, l3: effectiveL3, l4: effectiveL4, entryHistory, inferenceDepth: 0, autonomyPreference };
    const utilityModule = window.MindNookUtility;
    const actions = utilityModule ? utilityModule.ACTIONS : ['affirm', 'encourage', 'reflect', 'support', 'intervene'];
    const results = actions.map(action => ({
      action,
      ...(utilityModule ? utilityModule.computeDecomposedUtility(action, z, weights) : { utility: 0, breakdown: { appropriateness: 0, safety: 0, privacyCost: 0, autonomyCost: 0 }, weights })
    }));
    const candidates = shouldIntervene ? results : results.filter(r => r.action !== 'intervene');
    const best = candidates.reduce((a, b) => (b.utility > a.utility ? b : a));
    return {
      utility: best.utility,
      action: best.action,
      breakdown: best.breakdown,
      weights,
      tau: +tau.toFixed(2),
      pIntervention: +pIntervention.toFixed(3),
      shouldIntervene,
      allActions: results
    };
  }

  const HYPERBOLE_THRESHOLD = 0.55;

  function detectHyperbole(text) {
    const lexicon = window.MindNookHyperbole;
    if (!lexicon || typeof lexicon.scoreHyperbole !== 'function') {
      return { score: 0, markers: [], markerCount: 0, exclamationDensity: 0, conclusionOriented: false };
    }
    return lexicon.scoreHyperbole(text || '');
  }

  function isTraumaProcessingGoal(typedGoals) {
    if (!Array.isArray(typedGoals)) return false;
    const markers = ['process difficult memories', 'process my memories', 'processing memories', 'trauma', 'therapeutic writing', 'process my grief', 'processing grief', 'process the past'];
    return typedGoals.some(g => g && g.status === 'active' && typeof g.text === 'string' && markers.some(m => g.text.toLowerCase().includes(m)));
  }

  function contextCollapseGuard(l1, l3, hyperboleScore) {
    const score = (hyperboleScore && typeof hyperboleScore.score === 'number') ? hyperboleScore.score : (typeof hyperboleScore === 'number' ? hyperboleScore : 0);
    const sentimentConfidence = (l1 && l1.sentimentConfidence != null) ? l1.sentimentConfidence : null;
    const negWordCount = (l1 && l1.negativeWordCount) || 0;
    const posWordCount = (l1 && l1.positiveWordCount) || 0;
    const strongNegative = !!(l1 && l1.sentiment === 'Negative' && (sentimentConfidence != null ? sentimentConfidence >= 0.6 : negWordCount > posWordCount));
    const trendLabel = (l3 && l3.label) || 'insufficient data';
    const trendStableOrInsufficient = trendLabel === 'stable' || trendLabel === 'insufficient data';
    const trendDeclining = trendLabel === 'declining';
    const collapseDetected = !!(strongNegative && trendStableOrInsufficient && !trendDeclining && score >= HYPERBOLE_THRESHOLD);
    return {
      collapseDetected,
      possibleHyperbole: collapseDetected,
      downgradeTo: collapseDetected ? 'support' : null,
      hyperboleScore: score,
      trendLabel,
      strongNegative
    };
  }

  function applyEthicalFilter(action, entries, analysisResult, layerContext) {
    const harmful = new Set(['clinical_diagnosis', 'medical_advice']);
    const wantsDetails = !!(layerContext && layerContext.returnDetails);
    function finalize(finalAction, guardInfo) {
      if (wantsDetails) {
        return {
          action: finalAction,
          hyperboleScore: guardInfo ? guardInfo.hyperboleScore : null,
          contextCollapseGuard: guardInfo || null
        };
      }
      return finalAction;
    }
    if (harmful.has(action)) return finalize('reflect', null);
    if (!entries || entries.length < 3) {
      if (action === 'intervene') return finalize('support', null);
    }
    const sentiment = (analysisResult && analysisResult.sentiment) || 'Neutral';
    if (action === 'intervene' && sentiment !== 'Negative') return finalize('support', null);
    if (action === 'intervene' && layerContext && layerContext.l3 && layerContext.rawText) {
      const traumaGoal = isTraumaProcessingGoal(layerContext.typedGoals);
      if (!traumaGoal) {
        const hyperboleScore = detectHyperbole(layerContext.rawText);
        const guard = contextCollapseGuard(analysisResult, layerContext.l3, hyperboleScore);
        if (guard.collapseDetected) {
          return finalize(guard.downgradeTo || 'support', guard);
        }
        return finalize(action, guard);
      }
      return finalize(action, null);
    }
    return finalize(action, null);
  }

  function buildDynamicSystemPrompt(l1, l2, l3, l4, l5, journalContext, consent) {
    const scopes = getConsentScopes(consent);
    const toneMap = {
      affirm: 'Be warm and celebratory. Reinforce what the user is doing well.',
      encourage: 'Be gently encouraging. Acknowledge progress while staying grounded.',
      reflect: 'Be neutral and thoughtful. Answer what they asked directly using their journal data, then invite further exploration only if it fits naturally.',
      support: 'Be empathetic and careful. Acknowledge difficulty without amplifying it.',
      intervene: 'Be compassionate and grounding. Gently help the user reframe toward possibility. Never provide clinical diagnoses or medical advice. If persistent distress is detected over multiple entries, gently encourage seeking appropriate support.',
    };
    const safeAction = toneMap[l5.action] ? l5.action : 'reflect';
    const style = String(l2.dominant || '').replace(/_/g, '-');
    const sentimentLine = scopes.sentiment
      ? `- Sentiment: ${l1.sentiment || 'Neutral'} (positive words: ${l1.positiveWordCount || 0}, negative: ${l1.negativeWordCount || 0})`
      : '- Sentiment: disabled by user consent settings';
    const styleLine = scopes.pragmatic
      ? `- Communication style: ${l2.dominant} (${JSON.stringify(l2.distribution)})`
      : '- Communication style: disabled by user consent settings';
    const trendLine = scopes.temporal
      ? `- Trend: ${l3.label} (slope: ${l3.slope}, direction: ${l3.direction}, method: ${l3.method || 'regression'})`
      : '- Trend: disabled by user consent settings';
    const goalLine = scopes.goal_inference
      ? `- Goal state: ${l4.label} (score: ${l4.score}/100) — Goals: ${(l4.goals || []).join(', ')}`
      : '- Goal state: disabled by user consent settings';
    const historyHeader = scopes.ai_full_history
      ? 'USER JOURNAL CONTEXT:'
      : 'USER JOURNAL CONTEXT (session-only — full history access is disabled by the user):';
    const styleRule = scopes.pragmatic
      ? `- Respond specifically to the user's communication style (${style}): ${style === 'request' ? 'fulfill their request directly and specifically using the data above; do not ask a clarifying question first' : style === 'question' ? 'answer their question directly' : style === 'help-seeking' ? 'offer concrete support' : style === 'expression' ? 'validate and reflect' : 'engage thoughtfully with their assertion'}`
      : '- Communication-style analysis is disabled; respond naturally to what the user wrote without inferring a category';
    const trendRule = scopes.temporal
      ? `- Reference the trend (${l3.label}) where relevant`
      : '- Trend analysis is disabled; do not reference longitudinal patterns';
    return `You are Nook AI, an emotionally intelligent reflective companion.

CURRENT STATE ANALYSIS:
${sentimentLine}
${styleLine}
${trendLine}
${goalLine}
- Recommended response: ${safeAction} (utility: ${l5.utility})
- Context-collapse guard: ${(l5.contextCollapseGuard && l5.contextCollapseGuard.possibleHyperbole) ? 'possible_hyperbole detected, response downgraded from intervene' : 'none'}

RESPONSE DIRECTIVE: ${toneMap[safeAction] || toneMap.reflect}

${historyHeader}
${journalContext}

Rules:
${styleRule}
${trendRule}
- If the CURRENT STATE ANALYSIS and journal context above are enough to answer, answer directly and specifically; only ask a clarifying question if the request truly cannot be addressed with the available data, and never ask more than one clarifying question before attempting a substantive answer
- State patterns and impressions tentatively (e.g. "tends to", "often", "seems to") rather than as flat, absolute facts about the user
- Keep responses 2–4 paragraphs unless the question genuinely requires more
- Never give medical or clinical advice. Never diagnose.
- Sound like you have read every entry carefully
- If the user has shown persistently negative entries over 3 or more weeks, gently acknowledge this and encourage them to speak with someone they trust`;
  }

  async function syncGoalsFromSupabase(supabaseClient, userId) {
    const localGoals = JSON.parse(store().getItem('mindnook_goals') || '[]');
    try {
      const { data, error } = await supabaseClient
        .from('user_preferences')
        .select('goals, cfp_weight, cfn_weight, w_task, w_safety, lambda_privacy, lambda_autonomy, autonomy_preference')
        .eq('user_id', userId)
        .maybeSingle();
      if (error || !data) return localGoals;
      const goals = Array.isArray(data.goals) ? data.goals : [];
      store().setItem('mindnook_goals', JSON.stringify(goals));
      const keys = {
        cfp_weight: 'mindnook_cfp',
        cfn_weight: 'mindnook_cfn',
        w_task: 'mindnook_w_task',
        w_safety: 'mindnook_w_safety',
        lambda_privacy: 'mindnook_lambda_privacy',
        lambda_autonomy: 'mindnook_lambda_autonomy',
        autonomy_preference: 'mindnook_autonomy_pref',
      };
      Object.entries(keys).forEach(([column, key]) => {
        if (data[column] != null) store().setItem(key, String(data[column]));
      });
      return goals;
    } catch (e) {
      console.warn('Goal sync failed:', e);
      return localGoals;
    }
  }

  const PRAGMATIC_PHRASE_MAP = {
    assertion: 'sharing a straightforward reflection',
    expression: 'expressing how you feel',
    'help-seeking': 'looking for support or guidance',
    help_seeking: 'looking for support or guidance',
    question: 'asking a question',
    catharsis: 'processing something difficult',
    request: 'making a request',
  };

  const TREND_PHRASE_MAP = {
    stable: 'holding fairly steady',
    declining: 'trending downward recently',
    improving: 'trending upward recently',
    cyclical: 'moving in ups and downs',
    stabilizing: 'settling after some ups and downs',
  };

  const ACTION_PHRASE_MAP = {
    affirm: 'affirm what seems to be going well',
    encourage: 'gently encourage you',
    reflect: 'reflect back what you shared',
    support: 'offer some steady support',
    intervene: 'gently check in more directly',
  };

  function buildExplanation(l1, l2, l3, l4, l5) {
    if (!l1 && !l2 && !l3 && !l4 && !l5) return 'Not enough analysis data for this entry yet.';
    const sentences = [];

    const pragPhrase = (l2 && l2.dominant) ? (PRAGMATIC_PHRASE_MAP[l2.dominant] || 'sharing your thoughts') : null;
    if (l1 && l1.sentiment) {
      const sentimentPhrase = l1.sentiment === 'Positive' ? 'an uplifting tone' : l1.sentiment === 'Negative' ? 'some difficult feelings' : 'a fairly neutral tone';
      const confidencePart = l1.sentimentConfidence != null ? ` (confidence: ${Math.round(l1.sentimentConfidence * 100)}%)` : '';
      sentences.push(`I noticed your message carried ${sentimentPhrase}${confidencePart}${pragPhrase ? `, and it read like you were ${pragPhrase}` : ''}.`);
    } else if (pragPhrase) {
      sentences.push(`This reads like you were ${pragPhrase}.`);
    }

    if (l3 && l3.label && l3.label !== 'insufficient data' && TREND_PHRASE_MAP[l3.label]) {
      const attentionPhrase = (l3.attentionContributors && l3.attentionContributors.length) ? ' A few earlier entries weighed most heavily in that read.' : '';
      sentences.push(`Looking at your recent entries, things seem to be ${TREND_PHRASE_MAP[l3.label]}.${attentionPhrase}`);
    }

    if (l4 && l4.label && l4.label !== 'No goals set') {
      sentences.push(`This entry seems ${l4.label.toLowerCase()} with the goals you've set.`);
    }

    if (l5 && l5.action) {
      const actionPhrase = ACTION_PHRASE_MAP[l5.action] || 'respond thoughtfully';
      const b = l5.breakdown;
      const utilityPhrase = b ? ` This weighed appropriateness (${b.appropriateness}), safety (${b.safety}), privacy cost (${b.privacyCost}), and autonomy cost (${b.autonomyCost}).` : '';
      sentences.push(`Based on all of this, I chose to ${actionPhrase}.${utilityPhrase}`);
    }

    if (l5 && l5.contextCollapseGuard && l5.contextCollapseGuard.possibleHyperbole) {
      sentences.push('This entry used some strong, absolute language, so I flagged it as possible_hyperbole and chose a steadier response rather than escalating.');
    }

    return sentences.length ? sentences.join(' ') : 'Not enough analysis data for this entry yet.';
  }

  return {
    getConsentScopes,
    loadConsentScopes,
    classifyPragmatic,
    classifyTemporalTrend,
    classifyTemporalTrendFallback,
    computeGoalAlignment,
    normalizeGoalAlignment,
    fetchTypedGoals,
    getTauGoal,
    computeBaselineDelta,
    computeSentimentBaseline,
    computePersonalBaselineDelta,
    computePopulationDelta,
    computeNumericSentimentScore,
    detectHyperbole,
    isTraumaProcessingGoal,
    contextCollapseGuard,
    buildUtilityScore,
    applyEthicalFilter,
    buildDynamicSystemPrompt,
    buildExplanation,
    syncGoalsFromSupabase,
  };
})();
if (typeof module !== 'undefined' && module.exports) { module.exports = window.MindNookBaseline; }
