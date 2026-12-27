(function(){
  var saved=(function(){try{return localStorage.getItem('mindnook_theme')||'dark';}catch(e){return 'dark';}})();
  document.documentElement.setAttribute('data-theme',saved);
  document.getElementById('mnThemeBtn').addEventListener('click',function(){
    var current=document.documentElement.getAttribute('data-theme');
    var next=current==='dark'?'light':'dark';
    document.documentElement.setAttribute('data-theme',next);
    try{localStorage.setItem('mindnook_theme',next);}catch(e){}
  });
})();
let sb = null;
let configError = false;
let recoveryMode = false;
const startParams = new URLSearchParams(window.location.search);
const startHash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
const hasAuthCode = startParams.has('code');
const authError = startParams.get('error_description') || startHash.get('error_description');
const TERMS_FLAG = 'mindnook_oauth_terms';
const TERMS_FLAG_TTL = 10 * 60 * 1000;
try {
  if (!window._env || !window._env.SUPABASE_URL || !window._env.SUPABASE_ANON_KEY) {
    throw new Error('env.js did not load, or SUPABASE_URL / SUPABASE_ANON_KEY are missing.');
  }
  const { createClient } = supabase;
  sb = createClient(
    window._env.SUPABASE_URL,
    window._env.SUPABASE_ANON_KEY,
    { auth: { flowType: 'pkce' } }
  );
} catch (e) {
  configError = true;
  console.error('MindNook: Supabase client failed to initialize —', e.message);
}

let googleAuthInProgress = false;

if (sb) {
  sb.auth.onAuthStateChange((event) => {
    if (event === 'PASSWORD_RECOVERY') {
      recoveryMode = true;
      show('reset-view');
    }
  });
}

function getSafeRedirectTarget() {
  const params = new URLSearchParams(window.location.search);
  const target = params.get('redirect');
  if (!target) return null;
  if (!/^\/?[a-zA-Z0-9_-]+\.html(\?[^\s]*)?$/.test(target)) return null;
  if (target === 'login.html' || target === '/login.html') return null;
  return target;
}

function takeSignupConsent() {
  try {
    const stamp = Number(sessionStorage.getItem(TERMS_FLAG));
    sessionStorage.removeItem(TERMS_FLAG);
    return stamp > 0 && Date.now() - stamp < TERMS_FLAG_TTL;
  } catch (e) {
    return false;
  }
}

function recordTermsAcceptance() {
  return sb.auth.updateUser({ data: { terms_accepted_at: new Date().toISOString() } });
}

async function redirectAfterAuth(session) {
  try {
    const acceptedAtSignup = takeSignupConsent();
    const { data: prefs, error } = await sb
      .from('user_preferences')
      .select('user_id')
      .eq('user_id', session.user.id)
      .maybeSingle();
    if (error) throw error;
    if (prefs) {
      window.location.href = getSafeRedirectTarget() || 'dashboard.html';
      return;
    }
    if (!session.user.user_metadata?.terms_accepted_at) {
      if (!acceptedAtSignup) {
        show('consent-view');
        return;
      }
      const { error: saveError } = await recordTermsAcceptance();
      if (saveError) {
        show('consent-view');
        return;
      }
    }
    window.location.href = 'onboarding.html';
  } catch (e) {
    console.error('MindNook: could not finish sign in —', e.message);
    show('login-view');
    showMsg('login-msg', 'Could not finish signing in. ', 'error');
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.textContent = 'Retry';
    retry.style.cssText = 'background:none;border:none;color:inherit;text-decoration:underline;cursor:pointer;font:inherit';
    retry.addEventListener('click', () => { hideMsg('login-msg'); redirectAfterAuth(session); });
    document.getElementById('login-msg').appendChild(retry);
  }
}

function clearAuthParams() {
  window.history.replaceState(null, '', window.location.pathname);
}

(async function init() {
  if (!sb) { showConfigError(); return; }
  const { data: { session } } = await sb.auth.getSession();
  if (authError) {
    clearAuthParams();
    showMsg('login-msg', authError, 'error');
    return;
  }
  if (hasAuthCode) clearAuthParams();
  if (recoveryMode) {
    show('reset-view');
    return;
  }
  if (session) {
    await redirectAfterAuth(session);
    return;
  }
  if (hasAuthCode) {
    showMsg('login-msg', 'That link could not be completed in this browser. If you were confirming your email, sign in below. To reset a password, request a new link and open it in this browser.', 'info');
  }
})();

function show(id) {
  ['login-view','signup-view','forgot-view','verify-view','reset-view','consent-view'].forEach(v => {
    document.getElementById(v).style.display = v === id ? 'block' : 'none';
  });
}
function showMsg(id, text, type) {
  const el = document.getElementById(id);
  el.textContent = text;
  el.className = 'msg-box ' + type;
  el.style.display = 'block';
}
function hideMsg(id) { document.getElementById(id).style.display = 'none'; }
function setLoading(btnId, loading, text) {
  const btn = document.getElementById(btnId);
  btn.disabled = loading;
  btn.innerHTML = loading ? '<span class="spinner"></span>' + text : text;
}
function showConfigError() {
  const text = 'Unable to connect right now. Please refresh the page, or contact support if this continues.';
  showMsg('login-msg', text, 'error');
  showMsg('signup-msg', text, 'error');
  showMsg('forgot-msg', text, 'error');
  ['login-btn','signup-btn','forgot-btn','google-login-btn','google-signup-btn','resend-btn'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.disabled = true;
  });
}
function isValidEmail(e) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e); }
function getPasswordStrength(pw) {
  let score = 0;
  if (pw.length >= 8) score++;
  if (pw.length >= 12) score++;
  if (/[0-9]/.test(pw)) score++;
  if (/[^a-zA-Z0-9]/.test(pw)) score++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
  return Math.min(score, 4);
}

document.getElementById('signup-password').addEventListener('input', function() {
  const pw = this.value;
  const strength = getPasswordStrength(pw);
  const segs = ['seg1','seg2','seg3','seg4'];
  const classes = ['','weak','fair','good','good'];
  const labels = ['','Weak — add numbers and symbols','Fair — getting better','Good — add a symbol or make it longer','Strong password ✓'];
  segs.forEach((s, i) => {
    document.getElementById(s).className = 'strength-seg ' + (i < strength ? classes[strength] : '');
  });
  const lbl = document.getElementById('strength-label');
  lbl.textContent = pw.length === 0 ? 'Use 8+ characters, a number, and a symbol' : labels[strength];
  lbl.style.color = strength >= 3 ? 'var(--pos)' : strength >= 2 ? 'var(--neu)' : 'var(--neg)';
});

document.getElementById('signup-confirm').addEventListener('input', function() {
  const pw = document.getElementById('signup-password').value;
  const errEl = document.getElementById('signup-confirm-err');
  if (this.value && this.value !== pw) {
    this.classList.add('error'); errEl.style.display = 'block';
  } else {
    this.classList.remove('error'); errEl.style.display = 'none';
    if (this.value && this.value === pw) this.classList.add('success');
  }
});

let termsAccepted = false;
const termsCheckEl = document.getElementById('terms-check');
function toggleTerms() {
  termsAccepted = !termsAccepted;
  termsCheckEl.className = 'checkbox-custom' + (termsAccepted ? ' checked' : '');
  termsCheckEl.setAttribute('aria-checked', termsAccepted ? 'true' : 'false');
}
if (window.MindNookA11y) {
  window.MindNookA11y.bindActivation(termsCheckEl, toggleTerms);
} else {
  termsCheckEl.addEventListener('click', toggleTerms);
  termsCheckEl.addEventListener('keydown', function(e) {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleTerms(); }
  });
}

function setupPasswordToggle(inputId, btnId) {
  document.getElementById(btnId).addEventListener('click', function() {
    const input = document.getElementById(inputId);
    const isPassword = input.type === 'password';
    input.type = isPassword ? 'text' : 'password';
    this.textContent = isPassword ? 'Hide' : 'Show';
  });
}
setupPasswordToggle('login-password', 'toggle-login-pw');
setupPasswordToggle('signup-password', 'toggle-signup-pw');
setupPasswordToggle('signup-confirm', 'toggle-confirm-pw');

document.getElementById('go-signup').addEventListener('click', () => show('signup-view'));
document.getElementById('go-login').addEventListener('click', () => { show('login-view'); hideMsg('login-msg'); });
document.getElementById('forgot-link').addEventListener('click', (e) => { e.preventDefault(); show('forgot-view'); });
document.getElementById('back-to-login').addEventListener('click', () => show('login-view'));
document.getElementById('go-login-from-verify').addEventListener('click', () => show('login-view'));

document.getElementById('login-btn').addEventListener('click', async () => {
  if (!sb) { showConfigError(); return; }
  const email = document.getElementById('login-email').value.trim();
  const password = document.getElementById('login-password').value;
  hideMsg('login-msg');
  if (!email || !isValidEmail(email)) {
    document.getElementById('login-email-err').style.display = 'block';
    document.getElementById('login-email').classList.add('error');
    return;
  }
  document.getElementById('login-email-err').style.display = 'none';
  document.getElementById('login-email').classList.remove('error');
  if (!password) { document.getElementById('login-pw-err').style.display = 'block'; return; }
  document.getElementById('login-pw-err').style.display = 'none';
  setLoading('login-btn', true, 'Signing in…');
  try {
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw error;
    await redirectAfterAuth(data.session);
  } catch (e) {
    let msg = e.message;
    if (msg.includes('Invalid login')) msg = 'Incorrect email or password. Please try again.';
    if (msg.toLowerCase().includes('email not confirmed')) msg = 'Please confirm your email before signing in.';
    showMsg('login-msg', msg, 'error');
    setLoading('login-btn', false, 'Sign In');
  }
});

document.getElementById('signup-btn').addEventListener('click', async () => {
  if (!sb) { showConfigError(); return; }
  const first = document.getElementById('signup-first').value.trim();
  const last = document.getElementById('signup-last').value.trim();
  const email = document.getElementById('signup-email').value.trim();
  const password = document.getElementById('signup-password').value;
  const confirm = document.getElementById('signup-confirm').value;
  hideMsg('signup-msg');
  let valid = true;
  if (!email || !isValidEmail(email)) {
    document.getElementById('signup-email-err').style.display = 'block';
    document.getElementById('signup-email').classList.add('error');
    valid = false;
  } else {
    document.getElementById('signup-email-err').style.display = 'none';
    document.getElementById('signup-email').classList.remove('error');
  }
  if (password.length < 8) {
    document.getElementById('signup-pw-err').style.display = 'block';
    document.getElementById('signup-password').classList.add('error');
    valid = false;
  } else {
    document.getElementById('signup-pw-err').style.display = 'none';
    document.getElementById('signup-password').classList.remove('error');
  }
  if (password !== confirm) {
    document.getElementById('signup-confirm-err').style.display = 'block';
    document.getElementById('signup-confirm').classList.add('error');
    valid = false;
  }
  if (!termsAccepted) { showMsg('signup-msg', 'Please accept the Terms of Service to continue.', 'error'); valid = false; }
  if (!valid) return;
  setLoading('signup-btn', true, 'Creating account…');
  try {
    const { data, error } = await sb.auth.signUp({
      email, password,
      options: {
        data: { full_name: (first + ' ' + last).trim() || email.split('@')[0], first_name: first, last_name: last, terms_accepted_at: new Date().toISOString() },
        emailRedirectTo: window.location.origin + '/login.html'
      }
    });
    if (error) throw error;
    if (data.user && data.user.identities && data.user.identities.length === 0) {
      showMsg('signup-msg', 'This email is already registered. Try signing in instead.', 'error');
      setLoading('signup-btn', false, 'Create Account');
      return;
    }
    document.getElementById('verify-email-shown').textContent = email;
    show('verify-view');
  } catch (e) {
    let msg = e.message;
    if (msg.includes('already registered')) msg = 'This email is already registered. Try signing in instead.';
    showMsg('signup-msg', msg, 'error');
    setLoading('signup-btn', false, 'Create Account');
  }
});

document.getElementById('forgot-btn').addEventListener('click', async () => {
  if (!sb) { showConfigError(); return; }
  const email = document.getElementById('forgot-email').value.trim();
  hideMsg('forgot-msg');
  if (!email || !isValidEmail(email)) { showMsg('forgot-msg', 'Please enter a valid email address.', 'error'); return; }
  setLoading('forgot-btn', true, 'Sending…');
  try {
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin + '/login.html' });
    if (error) throw error;
    showMsg('forgot-msg', 'Reset link sent. Check your inbox (and spam folder).', 'success');
    setLoading('forgot-btn', false, 'Send Reset Link');
  } catch (e) {
    showMsg('forgot-msg', e.message, 'error');
    setLoading('forgot-btn', false, 'Send Reset Link');
  }
});

document.getElementById('reset-btn').addEventListener('click', async () => {
  if (!sb) { showConfigError(); return; }
  const password = document.getElementById('reset-password').value;
  const confirmation = document.getElementById('reset-confirm').value;
  hideMsg('reset-msg');
  if (password.length < 8) { showMsg('reset-msg', 'Password must be at least 8 characters.', 'error'); return; }
  if (password !== confirmation) { showMsg('reset-msg', 'Passwords do not match.', 'error'); return; }
  setLoading('reset-btn', true, 'Updating…');
  try {
    const { error } = await sb.auth.updateUser({ password });
    if (error) throw error;
    showMsg('reset-msg', 'Password updated. Signing you in…', 'success');
    const { data: { session } } = await sb.auth.getSession();
    recoveryMode = false;
    window.history.replaceState(null, '', window.location.pathname);
    if (session) await redirectAfterAuth(session);
    else show('login-view');
  } catch (e) {
    showMsg('reset-msg', e.message, 'error');
    setLoading('reset-btn', false, 'Update Password');
  }
});

document.getElementById('resend-btn').addEventListener('click', async () => {
  if (!sb) { showConfigError(); return; }
  const email = document.getElementById('verify-email-shown').textContent;
  if (!email) return;
  try {
    await sb.auth.resend({ type: 'signup', email, options: { emailRedirectTo: window.location.origin + '/login.html' } });
    document.getElementById('resend-btn').textContent = 'Sent!';
    setTimeout(() => { document.getElementById('resend-btn').textContent = 'resend the email.'; }, 3000);
  } catch (e) { console.error(e); }
});

async function signInWithGoogle(fromSignup) {
  if (!sb) { showConfigError(); return; }
  if (googleAuthInProgress) return;
  if (fromSignup && !termsAccepted) {
    showMsg('signup-msg', 'Please accept the Terms of Service below to continue.', 'error');
    return;
  }
  try {
    if (fromSignup) sessionStorage.setItem(TERMS_FLAG, String(Date.now()));
    else sessionStorage.removeItem(TERMS_FLAG);
  } catch (e) {}
  googleAuthInProgress = true;
  document.querySelectorAll('.social-btn').forEach(b => { b.disabled = true; });
  const { error } = await sb.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: window.location.origin + '/login.html',
      queryParams: { access_type: 'offline', prompt: 'select_account' }
    }
  });
  if (error) {
    showMsg(fromSignup ? 'signup-msg' : 'login-msg', error.message, 'error');
    googleAuthInProgress = false;
    document.querySelectorAll('.social-btn').forEach(b => { b.disabled = false; });
  }
}

document.getElementById('google-login-btn').addEventListener('click', () => signInWithGoogle(false));
document.getElementById('google-signup-btn').addEventListener('click', () => signInWithGoogle(true));

let consentAccepted = false;
const consentCheckEl = document.getElementById('consent-check');
function toggleConsent() {
  consentAccepted = !consentAccepted;
  consentCheckEl.className = 'checkbox-custom' + (consentAccepted ? ' checked' : '');
  consentCheckEl.setAttribute('aria-checked', consentAccepted ? 'true' : 'false');
}
if (window.MindNookA11y) {
  window.MindNookA11y.bindActivation(consentCheckEl, toggleConsent);
} else {
  consentCheckEl.addEventListener('click', toggleConsent);
}

document.getElementById('consent-btn').addEventListener('click', async () => {
  if (!consentAccepted) { showMsg('consent-msg', 'Please accept the Terms of Service to continue.', 'error'); return; }
  setLoading('consent-btn', true, 'Saving…');
  const { error } = await recordTermsAcceptance();
  if (error) {
    showMsg('consent-msg', 'Could not save your choice. Please try again.', 'error');
    setLoading('consent-btn', false, 'Agree and Continue');
    return;
  }
  window.location.href = 'onboarding.html';
});

document.getElementById('consent-cancel').addEventListener('click', async () => {
  await sb.auth.signOut();
  show('login-view');
});

document.getElementById('login-password').addEventListener('keydown', e => { if (e.key === 'Enter') document.getElementById('login-btn').click(); });
document.getElementById('signup-confirm').addEventListener('keydown', e => { if (e.key === 'Enter') document.getElementById('signup-btn').click(); });
document.getElementById('forgot-email').addEventListener('keydown', e => { if (e.key === 'Enter') document.getElementById('forgot-btn').click(); });