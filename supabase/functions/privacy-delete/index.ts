import { createClient } from "https://esm.sh/@supabase/supabase-js@2.121.0";
import { enforceRateLimit, withCors } from "../_shared/common.ts";

const CONFIRMATION_PHRASE = "DELETE MY DATA";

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

    const limited = await enforceRateLimit(userClient, "privacy-delete");
    if (limited) return limited;

    let body: { confirmationPhrase?: string } = {};
    try {
      body = await req.json();
    } catch {
      body = {};
    }

    if (String(body?.confirmationPhrase ?? "").trim() !== CONFIRMATION_PHRASE) {
      return jsonResponse({
        error: "confirmation_required",
        message: `Type "${CONFIRMATION_PHRASE}" to confirm.`,
      }, 400);
    }

    const adminClient = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

    const deletionResults: Record<string, number> = {};

    async function deleteByUser(table: string) {
      const { error, count } = await adminClient
        .from(table)
        .delete({ count: "exact" })
        .eq("user_id", userId);
      if (error) throw new Error(`Failed to delete from ${table}: ${error.message}`);
      deletionResults[table] = count ?? 0;
    }

    await deleteByUser("moderation_events");
    await deleteByUser("explanation_feedback");
    await deleteByUser("action_feedback");
    await deleteByUser("escalation_events");
    await deleteByUser("user_temporal_state");
    await deleteByUser("user_goals");
    await deleteByUser("journal_entries");
    await deleteByUser("user_preferences");

    return jsonResponse({
      success: true,
      user_id: userId,
      deleted: deletionResults,
      account_preserved: true,
      retained: ["user_consent_scopes", "api_rate_limits"],
    });
  } catch (err) {
    console.error("privacy-delete failed:", err);
    return jsonResponse({ error: "Unexpected server error" }, 500);
  }
}));
