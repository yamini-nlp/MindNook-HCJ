import { createClient } from "https://esm.sh/@supabase/supabase-js@2.121.0";
import { jsonResponse, withCors } from "../_shared/common.ts";
import { verifyUnsubscribe } from "../_shared/unsubscribe.ts";

Deno.serve(withCors(async (req) => {
  try {
    const url = new URL(req.url);
    const userId = url.searchParams.get("u") ?? "";
    const token = url.searchParams.get("t") ?? "";

    if (req.method === "GET") {
      const appUrl = (Deno.env.get("APP_URL") || "https://mindnook-hcj.vercel.app").replace(/\/$/, "");
      const query = new URLSearchParams({ u: userId, t: token }).toString();
      return new Response(null, { status: 303, headers: { "Location": `${appUrl}/unsubscribe.html?${query}` } });
    }
    if (req.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);

    const valid = await verifyUnsubscribe(Deno.env.get("UNSUBSCRIBE_SECRET") ?? "", userId, token);
    if (!valid) return jsonResponse({ error: "Invalid unsubscribe link" }, 403);

    const admin = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");
    const { error } = await admin.from("user_preferences").update({ email_reminders: false }).eq("user_id", userId);
    if (error) return jsonResponse({ error: "Could not unsubscribe" }, 500);

    return jsonResponse({ success: true });
  } catch (err) {
    console.error("unsubscribe failed:", err);
    return jsonResponse({ error: "Unexpected server error" }, 500);
  }
}));
