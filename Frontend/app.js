window.MindNookHistory = (function () {
  function timeOfDayBucket(date) {
    const h = date.getHours();
    if (h >= 5 && h < 12) return 'morning';
    if (h >= 12 && h < 17) return 'afternoon';
    if (h >= 17 && h < 21) return 'evening';
    return 'night';
  }

  function wordCountBucket(count) {
    if (!count || count <= 0) return 'unknown';
    if (count < 80) return 'short';
    if (count < 300) return 'medium';
    return 'long';
  }

  function detectDevice() {
    const ua = (navigator.userAgent || '').toLowerCase();
    if (!ua) return 'desktop';
    if (/ipad|android(?!.*mobile)|tablet/.test(ua)) return 'mobile';
    if (/mobile|iphone|ipod|blackberry|windows phone/.test(ua)) return 'mobile';
    return 'desktop';
  }

  function buildEntryMetadata(opts) {
    opts = opts || {};
    return {
      mode: opts.mode || 'journal',
      device: detectDevice(),
      time_of_day_bucket: timeOfDayBucket(new Date()),
      word_count_bucket: wordCountBucket(opts.wordCount || 0)
    };
  }

  async function fallbackFetch(userId, limit) {
    const { data, error } = await window.__sb
      .from('journal_entries')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(limit || 50);
    if (error) throw error;
    return (data || []).map(function (row) {
      return Object.assign({}, row, {
        x: row.id,
        t: row.created_at,
        s: row.sentiment_score != null ? row.sentiment_score : null,
        m: row.metadata || {}
      });
    });
  }

  async function getHistory(userId, limit) {
    if (!userId || !window.__sb) return [];
    try {
      const { data, error } = await window.__sb.functions.invoke('user-history', {
        body: { limit: limit || 50 }
      });
      if (error) throw error;
      if (!data || !data.history) throw new Error('empty_history_response');
      return data.history;
    } catch (err) {
      console.warn('getHistory: edge function failed, falling back to direct query.', err && err.message);
      try {
        return await fallbackFetch(userId, limit);
      } catch (fallbackErr) {
        console.error('getHistory: fallback query failed.', fallbackErr);
        return [];
      }
    }
  }

  function computeStreak(entries) {
    if (!entries || !entries.length) return 0;
    var days = new Set(entries.map(function (e) { return new Date(e.created_at).toDateString(); }));
    var day = new Date();
    if (!days.has(day.toDateString())) day.setDate(day.getDate() - 1);
    var streak = 0;
    while (days.has(day.toDateString())) {
      streak++;
      day.setDate(day.getDate() - 1);
    }
    return streak;
  }

  async function getEntryDates(userId) {
    var rows = [];
    for (;;) {
      var res = await window.__sb
        .from('journal_entries')
        .select('created_at')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .range(rows.length, rows.length + 999);
      if (res.error) {
        console.warn('Could not load entry dates:', res.error);
        return null;
      }
      if (!res.data || !res.data.length) return rows;
      rows = rows.concat(res.data);
    }
  }

  return { getHistory: getHistory, buildEntryMetadata: buildEntryMetadata, computeStreak: computeStreak, getEntryDates: getEntryDates };
})();
