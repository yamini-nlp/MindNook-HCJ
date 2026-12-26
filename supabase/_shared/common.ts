export const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
export const DEFAULT_MODEL = "openai/gpt-oss-120b";

export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

export interface ConsentScopes {
  sentiment: boolean;
  pragmatic: boolean;
  temporal: boolean;
  goal_inference: boolean;
  ai_full_history: boolean;
}

export async function loadConsent(supabase: any, userId: string): Promise<ConsentScopes> {
  const denied = { sentiment: false, pragmatic: false, temporal: false, goal_inference: false, ai_full_history: false };
  try {
    const { data, error } = await supabase
      .from("user_consent_scopes")
      .select("sentiment,pragmatic,temporal,goal_inference,ai_full_history")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) return denied;
    return {
      sentiment: data?.sentiment !== false,
      pragmatic: data?.pragmatic !== false,
      temporal: data?.temporal !== false,
      goal_inference: data?.goal_inference !== false,
      ai_full_history: data?.ai_full_history !== false,
    };
  } catch {
    return denied;
  }
}

export function groqPayload(model: string, messages: unknown[], maxTokens: number, temperature: number, json: boolean) {
  return {
    model,
    messages,
    temperature,
    max_completion_tokens: maxTokens,
    ...(model.includes("gpt-oss") ? { reasoning_effort: "low", include_reasoning: false } : {}),
    ...(json ? { response_format: { type: "json_object" } } : {}),
  };
}
