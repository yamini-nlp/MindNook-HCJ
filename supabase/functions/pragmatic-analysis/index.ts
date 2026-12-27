import { createClient } from "https://esm.sh/@supabase/supabase-js@2.121.0";
import { enforceRateLimit, withCors } from "../_shared/common.ts";

const MIN_FEEDBACK_EVENTS = 10;
const FEEDBACK_WINDOW = 20;
const STEP = 0.02;

const BOUNDS = {
  w_task: { min: 0.2, max: 0.6 },
  w_safety: { min: 0.2, max: 0.6 },
  lambda_privacy: { min: 0.05, max: 0.3 },
  lambda_autonomy: { min: 0.05, max: 0.3 },
  cfp_weight: { min: 0.15, max: 0.85 },
  cfn_weight: { min: 0.15, max: 0.85 },
};

const DEFAULT_WEIGHTS = {
  w_task: 0.4,
  w_safety: 0.35,
  lambda_privacy: 0.15,
  lambda_autonomy: 0.10,
  cfp_weight: 0.4,
  cfn_weight: 0.6,
};

const PRESET_WEIGHTS: Record<string, { cfp_weight: number; cfn_weight: number }> = {
  minimal: { cfp_weight: 0.6, cfn_weight: 0.4 },
  balanced: { cfp_weight: 0.4, cfn_weight: 0.6 },
  proactive: { cfp_weight: 0.25, cfn_weight: 0.75 },
};

function chosenCalibration(row: any) {
  const chosen: Record<string, number> = {
    ...DEFAULT_WEIGHTS,
    ...(PRESET_WEIGHTS[row?.intervention_preference] ?? {}),
  };
  for (const key of Object.keys(DEFAULT_WEIGHTS)) {
    const value = row?.calibration_baseline?.[key];
    if (typeof value === "number" && Number.isFinite(value)) chosen[key] = value;
  }
  for (const key of Object.keys(chosen)) {
    const [min, max] = key.startsWith("cf") ? [0.1, 0.9] : [0, 1];
    chosen[key] = clamp(chosen[key], min, max);
  }
  return chosen;
}

const OVER_INTERVENTION_ACTIONS = new Set(["intervene", "support"]);
const UNDER_INTERVENTION_ACTIONS = new Set(["affirm", "encourage", "reflect"]);

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

type Weights = Record<keyof typeof DEFAULT_WEIGHTS, number>;

const UTILITY_KEYS = ["w_task", "lambda_privacy", "w_safety", "lambda_autonomy"] as const;

function adjustWeights(current: Weights, chosen: Record<string, number>, balance: number): Weights {
  const next = { ...current };
  if (balance === 0) return next;

  const limits = (key: keyof Weights) => ({
    min: Math.min(BOUNDS[key].min, chosen[key]),
    max: Math.max(BOUNDS[key].max, chosen[key]),
  });
  const bounded = (key: keyof Weights, value: number) => clamp(value, limits(key).min, limits(key).max);
  const over = balance > 0;

  next.lambda_autonomy = bounded("lambda_autonomy", current.lambda_autonomy + (over ? STEP : -STEP / 2));
  next.w_safety = bounded("w_safety", current.w_safety + (over ? -STEP / 2 : STEP / 2));

  const costTotal = chosen.cfp_weight + chosen.cfn_weight;
  next.cfn_weight = clamp(
    current.cfn_weight + (over ? -STEP : STEP),
    Math.max(limits("cfn_weight").min, costTotal - limits("cfp_weight").max),
    Math.min(limits("cfn_weight").max, costTotal - limits("cfp_weight").min),
  );
  next.cfp_weight = costTotal - next.cfn_weight;

  const total = UTILITY_KEYS.reduce((sum, key) => sum + chosen[key], 0);
  let residual = total - UTILITY_KEYS.reduce((sum, key) => sum + next[key], 0);
  for (const key of UTILITY_KEYS) {
    const adjusted = bounded(key, next[key] + residual);
    residual -= adjusted - next[key];
    next[key] = adjusted;
  }

  for (const key of Object.keys(next) as (keyof Weights)[]) next[key] = +next[key].toFixed(6);
  return next;
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

interface FeedbackRow {
  action: string | null;
  rating: string | null;
  created_at: string;
}

Deno.serve(withCors(async (req) => {
  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
    const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

    const authHeader = req.headers.get("Authorization") || "";
    const token = authHeader.replace("Bearer ", "").trim();
    if (!token || token === ANON_KEY) {
      return jsonResponse({ error: "Unauthorized" }, 401);
    }

    const userClient = createClient(SUPABASE_URL, ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userError } = await userClient.auth.getUser();
    if (userError || !userData?.user) {
      return jsonResponse({ error: "Unauthorized" }, 401);
    }
    const userId = userData.user.id;

    const limited = await enforceRateLimit(userClient, "preference-learning");
    if (limited) return limited;

    let body: { revert?: boolean } = {};
    try {
      body = await req.json();
    } catch {
      body = {};
    }

    const adminClient = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

    const { data: stateRow, error: stateError } = await adminClient
      .from("user_preferences")
      .select("calibration_baseline, intervention_preference, feedback_reset_at, weights_last_adjusted_at")
      .eq("user_id", userId)
      .maybeSingle();
    if (stateError) {
      return jsonResponse({ error: "Failed to load current preferences" }, 500);
    }

    if (body.revert) {
      const weights = chosenCalibration(stateRow);
      const { data: reverted, error: revertError } = await adminClient
        .from("user_preferences")
        .update({ ...weights, weights_last_adjusted_at: null, feedback_reset_at: new Date().toISOString() })
        .eq("user_id", userId)
        .select("user_id");
      if (revertError) {
        return jsonResponse({ error: "Failed to revert weights" }, 500);
      }
      if (!reverted?.length) {
        return jsonResponse({ success: false, error: "preferences_missing" }, 409);
      }
      return jsonResponse({ success: true, reverted: true, weights });
    }

    let feedbackQuery = adminClient
      .from("action_feedback")
      .select("action, rating, created_at")
      .eq("user_id", userId);
    if (stateRow?.feedback_reset_at) {
      feedbackQuery = feedbackQuery.gte("created_at", stateRow.feedback_reset_at);
    }
    if (stateRow?.weights_last_adjusted_at) {
      feedbackQuery = feedbackQuery.gt("created_at", stateRow.weights_last_adjusted_at);
    }
    const { data: feedbackRows, error: feedbackError } = await feedbackQuery
      .order("created_at", { ascending: false })
      .limit(FEEDBACK_WINDOW);

    if (feedbackError) {
      return jsonResponse({ error: "Failed to load feedback" }, 500);
    }

    const events: FeedbackRow[] = feedbackRows ?? [];
    if (events.length < MIN_FEEDBACK_EVENTS) {
      return jsonResponse({
        success: true,
        adjusted: false,
        reason: "insufficient_feedback",
        feedback_count: events.length,
        required: MIN_FEEDBACK_EVENTS,
      });
    }

    if (events[0].rating !== "down") {
      return jsonResponse({ success: true, adjusted: false, reason: "no_new_complaint", feedback_count: events.length });
    }

    let overInterventionComplaints = 0;
    let underInterventionComplaints = 0;
    events.forEach((row) => {
      if (row.rating !== "down" || !row.action) return;
      if (OVER_INTERVENTION_ACTIONS.has(row.action)) overInterventionComplaints++;
      else if (UNDER_INTERVENTION_ACTIONS.has(row.action)) underInterventionComplaints++;
    });

    if (overInterventionComplaints === 0 && underInterventionComplaints === 0) {
      return jsonResponse({
        success: true,
        adjusted: false,
        reason: "no_directional_signal",
        feedback_count: events.length,
      });
    }

    const { data: prefsRow, error: prefsError } = await adminClient
      .from("user_preferences")
      .select("w_task, w_safety, lambda_privacy, lambda_autonomy, cfp_weight, cfn_weight")
      .eq("user_id", userId)
      .maybeSingle();

    if (prefsError) {
      return jsonResponse({ error: "Failed to load current preferences" }, 500);
    }

    if (!prefsRow) {
      return jsonResponse({ success: false, error: "preferences_missing" }, 409);
    }

    const chosen = chosenCalibration(stateRow);
    const current = {
      w_task: prefsRow.w_task ?? chosen.w_task,
      w_safety: prefsRow.w_safety ?? chosen.w_safety,
      lambda_privacy: prefsRow.lambda_privacy ?? chosen.lambda_privacy,
      lambda_autonomy: prefsRow.lambda_autonomy ?? chosen.lambda_autonomy,
      cfp_weight: prefsRow.cfp_weight ?? chosen.cfp_weight,
      cfn_weight: prefsRow.cfn_weight ?? chosen.cfn_weight,
    };

    const next = adjustWeights(current, chosen, overInterventionComplaints - underInterventionComplaints);

    const changed = Object.keys(next).some(
      (key) => Math.abs((next as Record<string, number>)[key] - (current as Record<string, number>)[key]) > 1e-9
    );

    if (!changed) {
      return jsonResponse({ success: true, adjusted: false, reason: "already_at_bounds", feedback_count: events.length });
    }

    const { data: updated, error: updateError } = await adminClient
      .from("user_preferences")
      .update({ ...next, weights_last_adjusted_at: events[0].created_at })
      .eq("user_id", userId)
      .select("user_id");

    if (updateError) {
      return jsonResponse({ error: "Failed to save adjusted weights" }, 500);
    }
    if (!updated?.length) {
      return jsonResponse({ success: false, error: "preferences_missing" }, 409);
    }

    return jsonResponse({
      success: true,
      adjusted: true,
      feedback_count: events.length,
      previous_weights: current,
      new_weights: next,
    });
  } catch (err) {
    console.error("preference-learning failed:", err);
    return jsonResponse({ error: "Unexpected server error" }, 500);
  }
}));