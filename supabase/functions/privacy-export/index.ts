import { createClient } from "https://esm.sh/@supabase/supabase-js@2.121.0";
import { enforceRateLimit, fetchAllRows, jsonResponse, withCors } from "../_shared/common.ts";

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

    const limited = await enforceRateLimit(userClient, "privacy-export");
    if (limited) return limited;

    const tables = [
      "journal_entries",
      "user_goals",
      "user_preferences",
      "user_consent_scopes",
      "action_feedback",
      "explanation_feedback",
      "escalation_events",
      "moderation_events",
      "chat_messages",
    ];

    const [
      journalEntriesRes,
      userGoalsRes,
      userPreferencesRes,
      consentScopesRes,
      actionFeedbackRes,
      explanationFeedbackRes,
      escalationEventsRes,
      moderationEventsRes,
      chatMessagesRes,
    ] = await Promise.all(
      tables.map((table) => {
        const key = table === "user_consent_scopes" ? "user_id" : "id";
        return fetchAllRows((from, to) =>
          userClient.from(table).select("*").eq("user_id", userId).order(key, { ascending: true }).range(from, to)
        );
      })
    );

    const results = [
      journalEntriesRes, userGoalsRes, userPreferencesRes,
      consentScopesRes, actionFeedbackRes, explanationFeedbackRes,
      escalationEventsRes, moderationEventsRes, chatMessagesRes,
    ];
    const firstErrorIndex = results.findIndex((r) => r.error);
    if (firstErrorIndex !== -1) {
      const failedTable = tables[firstErrorIndex];
      const dbMessage = results[firstErrorIndex].error?.message || "Unknown database error";
      console.error(`privacy-export: query failed for table "${failedTable}":`, dbMessage);
      return jsonResponse({ error: "Failed to gather export data" }, 500);
    }

    const exportPayload = {
      exported_at: new Date().toISOString(),
      user_id: userId,
      journal_entries: journalEntriesRes.data ?? [],
      user_goals: userGoalsRes.data ?? [],
      user_preferences: userPreferencesRes.data ?? [],
      consent_scopes: consentScopesRes.data ?? [],
      action_feedback: actionFeedbackRes.data ?? [],
      explanation_feedback: explanationFeedbackRes.data ?? [],
      escalation_events: escalationEventsRes.data ?? [],
      moderation_events: moderationEventsRes.data ?? [],
      chat_messages: chatMessagesRes.data ?? [],
    };

    return jsonResponse(exportPayload, 200, {
      "Content-Disposition": `attachment; filename="mindnook-export-${userId}.json"`,
    });
  } catch (err) {
    console.error("privacy-export failed:", err);
    return jsonResponse({ error: "Unexpected server error" }, 500);
  }
}));
