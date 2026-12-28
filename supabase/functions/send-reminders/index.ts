import { createClient } from "https://esm.sh/@supabase/supabase-js@2.121.0";
import { fetchAllRows, jsonResponse } from "../_shared/common.ts";
import { signUnsubscribe } from "../_shared/unsubscribe.ts";

const SLOT_HOURS: Record<string, number> = { "Morning": 8, "Afternoon": 14, "Night": 21, "Late Night": 23 };
const SEND_DAYS: Record<string, string[]> = {
  "Daily": ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
  "Several times a week": ["Mon", "Wed", "Fri"],
  "Weekly": ["Sun"],
};

function localParts(date: Date, timeZone: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23", weekday: "short",
    }).formatToParts(date).map((p) => [p.type, p.value]),
  );
  return { day: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour), weekday: parts.weekday };
}

function safeZone(zone: unknown) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: String(zone) });
    return String(zone);
  } catch {
    return "UTC";
  }
}

Deno.serve(async (req) => {
  try {
    const secret = Deno.env.get("CRON_SECRET") ?? "";
    if (!secret || req.headers.get("x-cron-secret") !== secret) return jsonResponse({ error: "Unauthorized" }, 401);

    const resendKey = Deno.env.get("RESEND_API_KEY") ?? "";
    const from = Deno.env.get("REMINDER_FROM") ?? "";
    const appUrl = (Deno.env.get("APP_URL") || "https://mindnook-hcj.vercel.app").replace(/\/$/, "");
    const unsubscribeSecret = Deno.env.get("UNSUBSCRIBE_SECRET") ?? "";
    const functionsUrl = `${(Deno.env.get("SUPABASE_URL") ?? "").replace(/\/$/, "")}/functions/v1`;
    if (!resendKey || !from || !unsubscribeSecret) return jsonResponse({ error: "Server configuration error" }, 500);

    const admin = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");

    const { data: rows, error } = await fetchAllRows((start, end) =>
      admin
        .from("user_preferences")
        .select("user_id,journaling_frequency,preferred_time,timezone,feature_settings,last_reminder_sent_on")
        .eq("email_reminders", true)
        .order("user_id", { ascending: true })
        .range(start, end)
    );
    if (error) return jsonResponse({ error: "Failed to load preferences" }, 500);

    const now = new Date();
    let sent = 0;
    let failed = 0;

    for (const row of rows) {
      if (row.feature_settings?.reminders === false) continue;
      const zone = safeZone(row.timezone || "UTC");
      const local = localParts(now, zone);
      if (!SEND_DAYS[row.journaling_frequency]?.includes(local.weekday)) continue;
      if (local.hour !== (SLOT_HOURS[row.preferred_time] ?? SLOT_HOURS["Night"])) continue;
      if (row.last_reminder_sent_on === local.day) continue;

      const { data: latest } = await admin
        .from("journal_entries")
        .select("created_at")
        .eq("user_id", row.user_id)
        .order("created_at", { ascending: false })
        .limit(1);
      if (latest?.[0] && localParts(new Date(latest[0].created_at), zone).day === local.day) continue;

      const { data: account } = await admin.auth.admin.getUserById(row.user_id);
      const email = account?.user?.email;
      if (!email) continue;

      const query = new URLSearchParams({ u: row.user_id, t: await signUnsubscribe(unsubscribeSecret, row.user_id) }).toString();

      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${resendKey}` },
        body: JSON.stringify({
          from,
          to: [email],
          subject: "Your MindNook reflection reminder",
          text: `You planned to reflect around this time.\n\nWrite an entry: ${appUrl}/canvas.html\n\nUnsubscribe: ${appUrl}/unsubscribe.html?${query}`,
          headers: {
            "List-Unsubscribe": `<${functionsUrl}/unsubscribe?${query}>`,
            "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
          },
        }),
      });
      if (!response.ok) {
        failed++;
        console.error("reminder send failed:", response.status);
        continue;
      }
      sent++;
      const { error: markError } = await admin
        .from("user_preferences")
        .update({ last_reminder_sent_on: local.day })
        .eq("user_id", row.user_id);
      if (markError) console.error("reminder mark failed:", markError.message);
    }

    return jsonResponse({ sent, failed });
  } catch (err) {
    console.error("send-reminders failed:", err);
    return jsonResponse({ error: "Unexpected server error" }, 500);
  }
});