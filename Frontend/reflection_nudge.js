window.MindNookReflectionNudge = (function () {
  const GAP_DAYS = { 'Daily': 1, 'Several times a week': 2, 'Weekly': 7 };

  function currentSlot(date) {
    const hour = date.getHours();
    if (hour >= 5 && hour < 12) return 'Morning';
    if (hour >= 12 && hour < 18) return 'Afternoon';
    if (hour >= 18 && hour < 23) return 'Night';
    return 'Late Night';
  }

  function daysBetween(earlier, later) {
    const start = new Date(earlier);
    const end = new Date(later);
    start.setHours(0, 0, 0, 0);
    end.setHours(0, 0, 0, 0);
    return Math.round((end - start) / 86400000);
  }

  function buildMessage(prefs, lastEntryAt, now) {
    const gap = GAP_DAYS[prefs && prefs.journaling_frequency];
    if (!gap) return null;
    if (lastEntryAt && daysBetween(lastEntryAt, now) < gap) return null;
    if (prefs.preferred_time && prefs.preferred_time !== currentSlot(now)) return null;
    const rhythm = prefs.journaling_frequency.toLowerCase();
    const moment = prefs.preferred_time ? ` This is your usual ${prefs.preferred_time.toLowerCase()} window.` : '';
    return `You planned to reflect ${rhythm}.${moment}`;
  }

  function renderFocus(prefs, containerEl) {
    const existing = document.getElementById('mnFocusHost');
    if (existing) existing.remove();
    const list = value => (Array.isArray(value) ? value.filter(Boolean) : []);
    const goals = list(prefs.goals);
    const emotions = list(prefs.initial_emotions);
    const rhythm = [prefs.journaling_frequency, prefs.preferred_time].filter(Boolean).join(' · ');
    const rows = [];
    if (goals.length) rows.push(['Your focus', goals.join(' · ')]);
    if (emotions.length) rows.push(['Check-in', emotions.join(', ')]);
    if (prefs.stress_level != null) rows.push(['Stress at check-in', `${prefs.stress_level}/10`]);
    if (rhythm) rows.push(['Writing rhythm', rhythm]);
    if (!rows.length) return;
    const card = window.mnEl('section');
    card.id = 'mnFocusHost';
    card.style.cssText = 'margin:18px 0;padding:18px 22px;border:1px solid var(--border);border-radius:18px;background:var(--card);font-size:0.8rem;line-height:1.9;color:var(--text2);';
    rows.forEach(([label, value]) => {
      const row = window.mnEl('div');
      const name = window.mnEl('span', '', `${label}: `);
      name.style.color = 'var(--gold2)';
      row.append(name, window.mnEl('span', '', value));
      card.appendChild(row);
    });
    const link = window.mnEl('a', '', 'Edit in Profile & Goals');
    link.href = 'settings.html';
    link.style.cssText = 'display:inline-block;margin-top:6px;color:var(--text3);';
    card.appendChild(link);
    containerEl.before(card);
  }

  async function render(supabaseClient, userId, lastEntryAt, containerEl) {
    if (!containerEl) return;
    const { data, error } = await supabaseClient
      .from('user_preferences')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();
    if (error || !data) return;
    renderFocus(data, containerEl);
    if (data.feature_settings && data.feature_settings.reminders === false) return;
    const message = buildMessage(data, lastEntryAt, new Date());
    if (!message) return;
    const card = window.mnEl('div');
    card.setAttribute('role', 'note');
    card.style.cssText = 'margin:14px 0;padding:14px 18px;border:1px solid var(--border2);border-radius:14px;background:var(--card);font-size:0.8rem;line-height:1.7;color:var(--text2);';
    const link = window.mnEl('a', '', 'Write now');
    link.href = 'canvas.html';
    link.style.cssText = 'margin-left:10px;color:var(--gold2);';
    card.append(window.mnEl('span', '', message), link);
    containerEl.replaceChildren(card);
  }

  return { buildMessage, render };
})();
if (typeof module !== 'undefined' && module.exports) { module.exports = window.MindNookReflectionNudge; }
