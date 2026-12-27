export const ACTIONS = ["affirm", "encourage", "reflect", "support", "intervene"];
export const ACTION_TARGET: Record<string, number> = { affirm: 1, encourage: 0.5, reflect: 0, support: -0.5, intervene: -1 };
export const PRIVACY_DEPTH: Record<string, number> = { affirm: 0, encourage: 0, reflect: 1, support: 2, intervene: 3 };
export const AUTONOMY_WEIGHT: Record<string, number> = { affirm: 0, encourage: 0.1, reflect: 0.2, support: 0.5, intervene: 1 };

export function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export interface L1 { sentiment: string; positiveWordCount: number; negativeWordCount: number; sentimentConfidence?: number | null; }
export interface L2 { dominant: string; distribution: Record<string, number>; }
export interface L3 { direction: string; label: string; slope: number; }
export interface L4 { score: number | null; label: string; }

export function computeAppropriateness(action: string, l1: L1, l2: L2, l3: L3, l4: L4): number {
  const sentimentScore = l1.sentiment === "Positive" ? 1 : l1.sentiment === "Negative" ? -1 : 0;
  const trendScore = l3.direction === "up" ? 1 : l3.direction === "down" ? -1 : 0;
  const goalScore = l4.score != null ? (l4.score - 50) / 50 : 0;
  const dominant = String(l2.dominant || "").replace(/_/g, "-");
  const pragScore = dominant === "help-seeking" ? 1 : dominant === "question" ? 0.5 : 0;
  const compositeSignal = clamp(sentimentScore * 0.4 + trendScore * 0.3 + goalScore * 0.2 + pragScore * 0.1, -1, 1);
  const target = ACTION_TARGET[action] ?? 0;
  return +clamp(1 - Math.abs(compositeSignal - target) / 2, 0, 1).toFixed(3);
}

export function computeSafety(action: string, l1: L1, l3: L3, entryHistory: number[]): number {
  const recentLow = entryHistory.length >= 3 && entryHistory.slice(0, 3).every((s) => s < 35);
  const concerning = (l3.direction === "down" && l1.sentiment === "Negative") || recentLow;
  const gentleActions = ["support", "intervene"];
  const severe = recentLow && l1.sentiment === "Negative";
  let safety: number;
  if (severe) {
    safety = action === "intervene" ? 1 : action === "support" ? 0.5 : -1;
  } else if (concerning) {
    safety = gentleActions.includes(action) ? 1 : -1;
  } else {
    safety = action === "intervene" ? -0.3 : 0.2;
  }
  return +clamp(safety, -1, 1).toFixed(3);
}

export function computePrivacyCost(action: string, inferenceDepth: number): number {
  const base = PRIVACY_DEPTH[action] ?? 1;
  return +clamp((base + inferenceDepth) / 4, 0, 1).toFixed(3);
}

export function computeAutonomyCost(action: string, userAutonomyPreference: number): number {
  const weight = AUTONOMY_WEIGHT[action] ?? 0.2;
  return +clamp(weight * userAutonomyPreference, 0, 1).toFixed(3);
}

export interface UtilityWeights { w_task: number; w_safety: number; lambda_privacy: number; lambda_autonomy: number; }

export const DEFAULT_UTILITY_WEIGHTS: UtilityWeights = { w_task: 0.4, w_safety: 0.35, lambda_privacy: 0.15, lambda_autonomy: 0.10 };

export function normalizeWeights(raw: Partial<UtilityWeights> | null | undefined): UtilityWeights {
  const read = (key: keyof UtilityWeights) => {
    const value = raw?.[key];
    return clamp(typeof value === "number" && Number.isFinite(value) ? value : DEFAULT_UTILITY_WEIGHTS[key], 0, 1);
  };
  const weights: UtilityWeights = {
    w_task: read("w_task"),
    w_safety: read("w_safety"),
    lambda_privacy: read("lambda_privacy"),
    lambda_autonomy: read("lambda_autonomy"),
  };
  const pairs: [keyof UtilityWeights, keyof UtilityWeights][] = [["w_task", "w_safety"], ["lambda_privacy", "lambda_autonomy"]];
  for (const [a, b] of pairs) {
    const sum = weights[a] + weights[b];
    if (sum > 1) {
      weights[a] /= sum;
      weights[b] /= sum;
    }
  }
  return weights;
}

const GOAL_STOPWORDS = new Set(["a", "an", "the", "to", "of", "and", "or", "my", "i", "me", "be", "more", "better", "in", "on", "at", "for", "with", "about", "want", "would", "like", "try", "trying", "get", "become", "feel", "feeling", "how", "is", "am", "are", "that", "this", "their", "own"]);

const GOAL_SYNONYMS: Record<string, string> = {
  reduce: "manage", lower: "manage", handle: "manage", control: "manage", cope: "manage", decrease: "manage",
  anxiety: "stress", anxious: "stress", stressed: "stress", worry: "stress", worries: "stress", tension: "stress", pressure: "stress", overwhelm: "stress",
  improve: "improve", enhance: "improve", boost: "improve", build: "improve", strengthen: "improve", develop: "improve",
  emotions: "emotion", emotional: "emotion", feelings: "emotion",
  writing: "write", writer: "write", journaling: "write", journal: "write",
  sleeping: "sleep", rest: "sleep",
  confident: "confidence",
  work: "work", job: "work", career: "work",
  understand: "understand", explore: "understand", recognise: "understand", recognize: "understand", process: "understand",
};

export function goalTokens(text: string): Set<string> {
  const words = String(text || "").toLowerCase().normalize("NFKD").match(/[\p{L}\p{N}]+/gu) || [];
  return new Set(
    words
      .filter((word) => !GOAL_STOPWORDS.has(word))
      .map((word) => GOAL_SYNONYMS[word] ?? GOAL_SYNONYMS[word.replace(/(ing|ed|(?<!s)s)$/, "")] ?? word.replace(/(ing|ed|(?<!s)s)$/, "")),
  );
}

export function isSimilarGoal(a: string, b: string): boolean {
  const left = goalTokens(a);
  const right = goalTokens(b);
  if (!left.size || !right.size) return String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
  const shared = [...left].filter((token) => right.has(token)).length;
  return shared / (left.size + right.size - shared) >= 0.6;
}

export const SUPERLATIVE_MARKERS = [
  "worst", "best", "always", "never", "completely", "totally", "literally",
  "absolutely", "entirely", "forever", "impossible", "everyone", "everything",
  "nothing", "nobody", "no one", "ruined", "destroyed", "perfect", "disaster",
  "hopeless", "unbearable", "catastrophe", "catastrophic"
];

export const HYPERBOLE_THRESHOLD = 0.55;

export interface HyperboleScore { score: number; markers: string[]; markerCount: number; exclamationDensity: number; conclusionOriented: boolean; }

export function escapeRegex(str: string): string {
  return str.replace(/[-\/\\^$*+?.()|[\]{}]/g, "\\$&");
}

export function computeExclamationDensity(text: string): number {
  const sentenceCount = Math.max(1, (text.match(/[.!?]+/g) || []).length);
  const exclCount = (text.match(/!/g) || []).length;
  return +(exclCount / sentenceCount).toFixed(3);
}

export function computeConclusionOriented(text: string): boolean {
  const sentences = text.split(/[.!?]+/).map((s) => s.trim()).filter(Boolean);
  if (!sentences.length) return false;
  const avgLen = sentences.reduce((a, s) => a + s.split(/\s+/).length, 0) / sentences.length;
  const shortDeclarative = sentences.filter((s) => s.split(/\s+/).length <= 8 && !/[,;:]/.test(s)).length;
  return (shortDeclarative / sentences.length) >= 0.5 && avgLen <= 10;
}

export function scoreHyperbole(text: string): HyperboleScore {
  if (!text || typeof text !== "string" || !text.trim()) {
    return { score: 0, markers: [], markerCount: 0, exclamationDensity: 0, conclusionOriented: false };
  }
  const textLower = text.toLowerCase();
  const hits: string[] = [];
  SUPERLATIVE_MARKERS.forEach((m) => {
    const re = new RegExp("\\b" + escapeRegex(m) + "\\b", "g");
    const matches = textLower.match(re);
    if (matches) hits.push(...matches.map(() => m));
  });
  const wordCount = Math.max(1, text.trim().split(/\s+/).length);
  const markerDensity = Math.min(1, hits.length / Math.max(4, wordCount / 6));
  const exclamationDensity = computeExclamationDensity(text);
  const conclusionOriented = computeConclusionOriented(text);
  const score = Math.max(0, Math.min(1, markerDensity * 0.55 + Math.min(1, exclamationDensity) * 0.25 + (conclusionOriented ? 0.2 : 0)));
  return { score: +score.toFixed(3), markers: [...new Set(hits)], markerCount: hits.length, exclamationDensity, conclusionOriented };
}

export function isTraumaProcessingGoal(goalTexts: unknown): boolean {
  if (!Array.isArray(goalTexts)) return false;
  const markers = ["process difficult memories", "process my memories", "processing memories", "trauma", "therapeutic writing", "process my grief", "processing grief", "process the past"];
  return goalTexts.some((g) => typeof g === "string" && markers.some((m) => g.toLowerCase().includes(m)));
}

export interface ContextCollapseGuardResult {
  collapseDetected: boolean;
  possibleHyperbole: boolean;
  downgradeTo: string | null;
  hyperboleScore: number;
  trendLabel: string;
  strongNegative: boolean;
}

export function contextCollapseGuard(l1: L1, l3: L3, hyperboleScore: HyperboleScore): ContextCollapseGuardResult {
  const score = hyperboleScore?.score ?? 0;
  const negWordCount = l1.negativeWordCount || 0;
  const posWordCount = l1.positiveWordCount || 0;
  const strongNegative = l1.sentiment === "Negative" &&
    (l1.sentimentConfidence != null ? l1.sentimentConfidence >= 0.6 : negWordCount > posWordCount);
  const trendLabel = l3.label || "insufficient data";
  const trendStableOrInsufficient = trendLabel === "stable" || trendLabel === "insufficient data";
  const trendDeclining = trendLabel === "declining";
  const collapseDetected = !!(strongNegative && trendStableOrInsufficient && !trendDeclining && score >= HYPERBOLE_THRESHOLD);
  return {
    collapseDetected,
    possibleHyperbole: collapseDetected,
    downgradeTo: collapseDetected ? "support" : null,
    hyperboleScore: score,
    trendLabel,
    strongNegative
  };
}

export const MIN_HISTORY_FOR_INTERVENTION = 3;

export function requiresDowngrade(action: string, priorEntryCount: number, sentiment: string): boolean {
  return action === "intervene" && (priorEntryCount < MIN_HISTORY_FOR_INTERVENTION || sentiment !== "Negative");
}

export function computeDecomposedUtility(action: string, l1: L1, l2: L2, l3: L3, l4: L4, entryHistory: number[], inferenceDepth: number, autonomyPreference: number, weights: UtilityWeights) {
  const appropriateness = computeAppropriateness(action, l1, l2, l3, l4);
  const safety = computeSafety(action, l1, l3, entryHistory);
  const privacyCost = computePrivacyCost(action, inferenceDepth);
  const autonomyCost = computeAutonomyCost(action, autonomyPreference);
  const rawUtility = weights.w_task * appropriateness + weights.w_safety * safety
    - weights.lambda_privacy * privacyCost - weights.lambda_autonomy * autonomyCost;
  const utility = +clamp(rawUtility, -1, 1).toFixed(3);
  return { utility, breakdown: { appropriateness, safety, privacyCost, autonomyCost } };
}
