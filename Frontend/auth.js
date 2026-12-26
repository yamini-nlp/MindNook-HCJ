(function () {
  var cfg = window._env || {};
  var sb = supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, {
    auth: { flowType: 'implicit' }
  });

  window.__sb = sb;
  window.__authReady = false;
  window.__session = null;
  window.__user = null;
  window.__authHeader = null;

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

  function fireAuthReady() {
    if (window.__authReady) return;
    window.__authReady = true;
    revealPage();
    window.dispatchEvent(new Event('auth-ready'));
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
          window.location.href = res.data ? 'dashboard.html' : 'onboarding.html';
        })
        .catch(function () {
          window.location.href = 'onboarding.html';
        });
      return;
    }

    if (event === 'SIGNED_OUT') {
      clearSession();
      try { localStorage.clear(); } catch (e) {}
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
    return sb.auth.signOut().then(function () {
      try { localStorage.clear(); } catch (e) {}
      window.location.href = 'login.html';
    });
  };

  async function currentUserId() {
    var res = await sb.auth.getSession();
    return res.data.session ? res.data.session.user.id : null;
  }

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
          localStorage.setItem('mindnook_country', res.data.country);
          return res.data.country;
        }
      }
    } catch (e) {
      console.warn('Could not load country:', e);
    }
    return localStorage.getItem('mindnook_country') || 'international';
  };

  window.mnRequireUser = function () {
    if (!window.__user) {
      sendToLogin();
      return null;
    }
    return window.__user;
  };
})();
