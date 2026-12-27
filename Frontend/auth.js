(function () {
  var cfg = window._env || {};
  var sb = supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, {
    auth: { flowType: 'pkce' }
  });

  window.__sb = sb;
  window.__authReady = false;
  window.__session = null;
  window.__user = null;
  window.__authHeader = null;

  window.mnEl = function (tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  };

  function scopedKey(name) {
    var user = window.__user || (window.__session && window.__session.user);
    return user && user.id ? 'mn:' + user.id + ':' + name : null;
  }

  window.mnStore = {
    getItem: function (name) {
      var key = scopedKey(name);
      return key ? localStorage.getItem(key) : null;
    },
    setItem: function (name, value) {
      var key = scopedKey(name);
      if (key) localStorage.setItem(key, value);
    },
    removeItem: function (name) {
      var key = scopedKey(name);
      if (key) localStorage.removeItem(key);
    },
    clearUser: function (keep) {
      var prefix = scopedKey('');
      if (!prefix) return;
      var kept = (keep || []).map(function (name) { return prefix + name; });
      Object.keys(localStorage)
        .filter(function (key) { return key.indexOf(prefix) === 0 && kept.indexOf(key) === -1; })
        .forEach(function (key) { localStorage.removeItem(key); });
    }
  };

  try {
    [
      'mindnook_canvas_draft', 'mindnook_canvas_name', 'mindnook_canvas_id', 'latestAnalysis', 'latestJournalText',
      'mindnook_last_entry_id', 'mindnook_last_entry_content', 'mindnook_last_entry_sentiment', 'lastContentType',
      'mindnook_goals', 'mindnook_emotions', 'mindnook_stress', 'mindnook_country', 'mindnook_cfp', 'mindnook_cfn',
      'mindnook_w_task', 'mindnook_w_safety', 'mindnook_lambda_privacy', 'mindnook_lambda_autonomy',
      'mindnook_autonomy_pref', 'mindnook_tau_goal', 'mindnook_last_seen_adjustment'
    ].forEach(function (name) { localStorage.removeItem(name); });
  } catch (e) {}

  var DRAFT_KEYS = ['mindnook_canvas_draft', 'mindnook_canvas_name', 'mindnook_canvas_id'];
  var SIGNOUT_FLAG = 'mn_explicit_signout';

  function signedOutOnPurpose() {
    var user = window.__user;
    if (!user) return false;
    try {
      var flag = JSON.parse(localStorage.getItem(SIGNOUT_FLAG) || 'null');
      return !!flag && flag.id === user.id && Date.now() - flag.at < 60000;
    } catch (e) {
      return false;
    }
  }

  var PUBLIC_PAGES = ['login.html', 'index.html', ''];

  function currentPage() {
    var parts = window.location.pathname.split('/');
    return parts[parts.length - 1] || '';
  }

  function isPublicPage() {
    return PUBLIC_PAGES.indexOf(currentPage()) !== -1;
  }

  function isLoginPage() {
    var page = currentPage();
    return page === 'login.html' || page === '';
  }

  function revealPage() {
    document.documentElement.classList.remove('mn-auth-pending');
    document.documentElement.classList.add('mn-auth-ready');
  }

  function ensureCrisisBanner() {
    if (!window.__user || isPublicPage()) return;
    var load = function () {
      if (window.MindNookCrisisBanner) return;
      var script = document.createElement('script');
      script.src = 'crisis_banner.js';
      document.head.appendChild(script);
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', load);
    else load();
  }

  function fireAuthReady() {
    if (window.__authReady) return;
    window.__authReady = true;
    revealPage();
    window.dispatchEvent(new Event('auth-ready'));
    ensureCrisisBanner();
  }

  function sendToLogin() {
    var target = 'login.html';
    var here = window.location.pathname + window.location.search;
    window.location.href = target + '?redirect=' + encodeURIComponent(here);
  }

  function setSession(session) {
    window.__session = session;
    window.__user = session.user;
    window.__authHeader = 'Bearer ' + session.access_token;
  }

  function clearSession() {
    window.__session = null;
    window.__user = null;
    window.__authHeader = null;
  }

  function resolveSession(session) {
    if (!session) {
      clearSession();
      if (!isPublicPage()) {
        sendToLogin();
        return;
      }
      fireAuthReady();
      return;
    }
    setSession(session);
    fireAuthReady();
  }

  sb.auth.onAuthStateChange(function (event, session) {
    if (event === 'SIGNED_IN' && session) {
      setSession(session);

      if (!isLoginPage()) {
        fireAuthReady();
        return;
      }

      sb.from('user_preferences').select('user_id').eq('user_id', session.user.id).maybeSingle()
        .then(function (res) {
          if (res.error) {
            window.location.href = 'login.html';
            return;
          }
          window.location.href = res.data ? 'dashboard.html' : 'onboarding.html';
        })
        .catch(function () {
          window.location.href = 'login.html';
        });
      return;
    }

    if (event === 'SIGNED_OUT') {
      try {
        if (signedOutOnPurpose()) {
          window.mnStore.clearUser();
        } else {
          window.dispatchEvent(new Event('mn-session-ending'));
          window.mnStore.clearUser(DRAFT_KEYS);
        }
      } catch (e) {}
      clearSession();
      if (!isPublicPage()) {
        sendToLogin();
        return;
      }
      fireAuthReady();
      return;
    }

    if (event === 'TOKEN_REFRESHED' && session) {
      setSession(session);
      return;
    }

    if (event === 'USER_UPDATED' && session) {
      setSession(session);
    }
  });

  var authTimedOut = false;
  var authTimeout = setTimeout(function () {
    authTimedOut = true;
    if (!window.__authReady && !isPublicPage()) {
      sendToLogin();
    } else if (!window.__authReady) {
      fireAuthReady();
    }
  }, 8000);

  sb.auth.getSession().then(function (res) {
    clearTimeout(authTimeout);
    if (authTimedOut) return;
    resolveSession(res.data.session);
  }).catch(function () {
    clearTimeout(authTimeout);
    if (authTimedOut) return;
    if (!isPublicPage()) {
      sendToLogin();
    } else {
      fireAuthReady();
    }
  });

  window.signOut = function () {
    try {
      if (window.__user) {
        localStorage.setItem(SIGNOUT_FLAG, JSON.stringify({ id: window.__user.id, at: Date.now() }));
        window.mnStore.clearUser();
      }
    } catch (e) {}
    return sb.auth.signOut().then(function () {
      window.location.href = 'login.html';
    });
  };

  async function currentUserId() {
    var res = await sb.auth.getSession();
    return res.data.session ? res.data.session.user.id : null;
  }

  window.mnAccessToken = async function () {
    try {
      var res = await sb.auth.getSession();
      return res.data.session ? res.data.session.access_token : null;
    } catch (e) {
      return null;
    }
  };

  window.mnFeatureKeys = ['reminders', 'weekly_summary', 'mood_tracking', 'vocab_growth', 'recommendations'];

  window.mnGetFeatures = async function () {
    var stored = {};
    try {
      var userId = await currentUserId();
      if (userId) {
        var res = await sb.from('user_preferences').select('*').eq('user_id', userId).maybeSingle();
        if (res.data && res.data.feature_settings) stored = res.data.feature_settings;
      }
    } catch (e) {
      console.warn('Could not load feature settings:', e);
    }
    var features = {};
    window.mnFeatureKeys.forEach(function (key) { features[key] = stored[key] !== false; });
    return features;
  };

  window.mnMarkFeatureOff = function (container, label) {
    if (!container || container.querySelector('.mn-feature-off')) return;
    Array.prototype.forEach.call(container.children, function (child) { child.style.display = 'none'; });
    var note = window.mnEl('div', 'mn-feature-off', label + ' is turned off. ');
    note.style.cssText = 'padding:18px 22px;font-size:0.8rem;line-height:1.7;color:var(--text2);';
    var link = window.mnEl('a', '', 'Turn it on');
    link.href = 'settings.html';
    link.style.color = 'var(--gold2)';
    note.appendChild(link);
    container.appendChild(note);
  };

  window.mnGetConsent = async function () {
    var keys = ['sentiment', 'pragmatic', 'temporal', 'goal_inference', 'ai_full_history'];
    var scopes = {};
    try {
      var userId = await currentUserId();
      if (!userId) throw new Error('no_session');
      var res = await sb.from('user_consent_scopes').select(keys.join(',')).eq('user_id', userId).maybeSingle();
      if (res.error) throw res.error;
      keys.forEach(function (key) { scopes[key] = !res.data || res.data[key] !== false; });
    } catch (e) {
      keys.forEach(function (key) { scopes[key] = false; });
    }
    window.MindNookConsentScopes = scopes;
    return scopes;
  };

  window.mnGetCountry = async function () {
    try {
      var userId = await currentUserId();
      if (userId) {
        var res = await sb.from('user_preferences').select('country').eq('user_id', userId).maybeSingle();
        if (res.data && res.data.country) {
          window.mnStore.setItem('mindnook_country', res.data.country);
          return res.data.country;
        }
      }
    } catch (e) {
      console.warn('Could not load country:', e);
    }
    return window.mnStore.getItem('mindnook_country') || 'international';
  };

  window.mnRequireUser = function () {
    if (!window.__user) {
      sendToLogin();
      return null;
    }
    return window.__user;
  };
})();