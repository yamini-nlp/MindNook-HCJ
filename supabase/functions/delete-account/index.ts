import { createClient } from "https://esm.sh/@supabase/supabase-js@2.121.0";
import { enforceRateLimit, jsonResponse, withCors } from "../_shared/common.ts";

const CONFIRMATION_PHRASE = "DELETE MY ACCOUNT";

Deno.serve(withCors(async (req) => {
  try {
    if (req.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);

    const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
    const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

    const authHeader = req.headers.get("Authorization") || "";
    const token = authHeader.replace("Bearer ", "").trim();
    if (!token || token === ANON_KEY) return jsonResponse({ error: "Unauthorized" }, 401);

    const userClient = createClient(SUPABASE_URL, ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userError } = await userClient.auth.getUser();
    if (userError || !userData?.user) return jsonResponse({ error: "Unauthorized" }, 401);
    const userId = userData.user.id;

    const limited = await enforceRateLimit(userClient, "delete-account");
    if (limited) return limited;

    let body: { confirmationPhrase?: string } = {};
    try {
      body = await req.json();
    } catch {
      body = {};
    }
    if (String(body?.confirmationPhrase ?? "").trim() !== CONFIRMATION_PHRASE) {
      return jsonResponse({ error: "confirmation_required", message: `Type "${CONFIRMATION_PHRASE}" to confirm.` }, 400);
    }

    const adminClient = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

    const { error: dataError } = await adminClient.rpc("delete_user_data", { p_user_id: userId });
    if (dataError) throw new Error(`Failed to delete user data: ${dataError.message}`);

    const { error: deleteError } = await adminClient.auth.admin.deleteUser(userId);
    if (deleteError) {
      console.error("delete-account: auth deletion failed:", deleteError.message);
      return jsonResponse({ error: "account_delete_failed", message: "Your journal data was deleted, but the account could not be removed. Please try again." }, 500);
    }

    return jsonResponse({ success: true });
  } catch (err) {
    console.error("delete-account failed:", err);
    return jsonResponse({ error: "Unexpected server error" }, 500);
  }
}));