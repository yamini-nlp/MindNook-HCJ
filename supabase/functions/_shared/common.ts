export const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
export const DEFAULT_MODEL = "openai/gpt-oss-120b";

const DEFAULT_ORIGINS = "https://mindnook-hcj.vercel.app";

export function corsFor(req: Request): Record<string, string> {
  const configured = (globalThis as any).Deno?.env.get("ALLOWED_ORIGINS") || DEFAULT_ORIGINS;
  const allowed = String(configured).split(",").map((o) => o.trim()).filter(Boolean);
  const origin = req.headers.get("Origin") || "";
  const headers: Record<string, string> = {
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
  if (allowed.includes(origin)) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}

export function withCors(handler: (req: Request) => Promise<Response>) {
  return async (req: Request): Promise<Response> => {
    const res = req.method === "OPTIONS" ? new Response("ok") : await handler(req);
    const headers = new Headers(res.headers);
    for (const [name, value] of Object.entries(corsFor(req))) headers.set(name, value);
    return new Response(res.body, { status: res.status, headers });
  };
}

export function jsonResponse(body: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...extraHeaders },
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

export async function enforceRateLimit(supabase: any, scope: string): Promise<Response | null> {
  const { data: allowed, error } = await supabase.rpc("consume_scoped_rate_limit", { p_scope: scope });
  if (error) return jsonResponse({ error: "Rate limiter unavailable" }, 503);
  if (!allowed) return jsonResponse({ error: "Too many requests" }, 429);
  return null;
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

const PAGE_SIZE = 1000;

export async function fetchAllRows(build: (from: number, to: number) => any, max = Infinity): Promise<{ data: any[]; error: any }> {
  const rows: any[] = [];
  while (rows.length < max) {
    const { data, error } = await build(rows.length, Math.min(rows.length + PAGE_SIZE, max) - 1);
    if (error) return { data: rows, error };
    if (!data?.length) break;
    rows.push(...data);
  }
  return { data: rows, error: null };
}

function apiKey(dictionary: string, legacy: string): string {
  const env = (globalThis as any).Deno?.env;
  try {
    const key = JSON.parse(env?.get(dictionary) || "{}").default;
    if (key) return key;
  } catch {
    console.error(`${dictionary} is not valid JSON`);
  }
  return env?.get(legacy) ?? "";
}

export const publishableKey = () => apiKey("SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_ANON_KEY");
export const secretKey = () => apiKey("SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY");
