import { createClient } from "https://esm.sh/@supabase/supabase-js@2.121.0";
import { enforceRateLimit, fetchAllRows, withCors } from "../_shared/common.ts";

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

Deno.serve(withCors(async (req) => {
  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
    const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";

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

    const limited = await enforceRateLimit(userClient, "user-history");
    if (limited) return limited;

    let limit = 50;
    try {
      const body = await req.json();
      if (body && Number.isFinite(body.limit)) {
        limit = Math.max(1, Math.min(100000, Math.floor(body.limit)));
      }
    } catch (_e) {
      limit = 50;
    }

    const { data: scopeRow, error: scopeError } = await userClient
      .from("user_consent_scopes")
      .select("sentiment")
      .eq("user_id", userId)
      .maybeSingle();
    const sentimentAllowed = !scopeError && (!scopeRow || scopeRow.sentiment !== false);

    const { data, error } = await fetchAllRows(
      (from, to) => userClient.rpc("get_user_history", { uid: userId, lim: limit }).range(from, to),
      limit,
    );
    if (error) {
      return jsonResponse({ error: "Failed to load history" }, 500);
    }

    const history = data.map((row: { x: number; t: string; s: number | null; m: Record<string, unknown>; entry: Record<string, unknown> }) => {
      const entry = { ...(row.entry || {}) };
      if (!sentimentAllowed) {
        delete entry.sentiment_score;
        delete entry.sentiment_baseline_delta;
      }
      return {
        ...entry,
        x: row.x,
        t: row.t,
        s: sentimentAllowed ? row.s : null,
        m: row.m || {},
      };
    });

    return jsonResponse({ history });
  } catch (err) {
    console.error("user-history failed:", err);
    return jsonResponse({ error: "Unexpected server error" }, 500);
  }
}));
