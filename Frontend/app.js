if (typeof window === 'undefined') { global.window = global; }
window.MindNookHistory = (function () {
  const PAGE_SIZE = 1000;

  async function fetchRows(userId, columns, limit) {
    const rows = [];
    while (rows.length < limit) {
      const { data, error } = await window.__sb
        .from('journal_entries')
        .select(columns)
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .range(rows.length, Math.min(rows.length + PAGE_SIZE, limit) - 1);
      if (error) throw error;
      if (!data || !data.length) break;
      rows.push(...data);
    }
    return rows;
  }

  async function getHistory(userId, limit = 50) {
    try {
      const token = await window.mnAccessToken();
      if (!token) throw new Error('no_session');
      const response = await fetch(`${window._env.SUPABASE_URL}/functions/v1/user-history`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ limit }),
      });
      if (!response.ok) throw new Error('history_failed');
      const data = await response.json();
      return data.history || [];
    } catch (e) {
      console.warn('History service unavailable, reading entries directly:', e);
      const consent = await window.mnGetConsent();
      const rows = await fetchRows(userId, '*', limit);
      if (!consent.sentiment) {
        rows.forEach(row => {
          delete row.sentiment_score;
          delete row.sentiment_baseline_delta;
        });
      }
      return rows;
    }
  }

  async function getEntryDates(userId) {
    try {
      return await fetchRows(userId, 'created_at', Infinity);
    } catch (e) {
      console.warn('Could not load entry dates:', e);
      return null;
    }
  }

  function computeStreak(entries) {
    const days = new Set((entries || []).map(e => new Date(e.created_at || e.t).toDateString()));
    const cursor = new Date();
    cursor.setHours(12, 0, 0, 0);
    if (!days.has(cursor.toDateString())) cursor.setDate(cursor.getDate() - 1);
    let streak = 0;
    while (days.has(cursor.toDateString())) {
      streak++;
      cursor.setDate(cursor.getDate() - 1);
    }
    return streak;
  }

  function buildEntryMetadata({ mode, wordCount } = {}) {
    return {
      mode: mode || 'journal',
      word_count: wordCount || 0,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      local_hour: new Date().getHours(),
    };
  }

  return { getHistory, getEntryDates, computeStreak, buildEntryMetadata };
})();
if (typeof module !== 'undefined' && module.exports) { module.exports = window.MindNookHistory; }
