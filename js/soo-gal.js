/**
 * Fiqi Group — sign in (soo-gal.html).
 *
 * Ways in: Google, or email and password — then, only for accounts that
 * have turned it on, a six-digit code from an authenticator app.
 *
 * Anyone can create an account (confirmed by email). A new account is
 * always a member ("xubin"); staff roles are given only by an administrator,
 * and the database refuses anything else. "Forgot password" emails a reset
 * link. Auth emails are sent by the auth-email hook through Resend.
 *
 * Error copy never says whether an email address has an account: "email or
 * password is wrong" either way, so the form can't be used to discover who
 * is registered.
 */
import { supabase } from './supabase-client.js';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';
import { current, phonePlaceholder } from './country.js';

const LAST = 'fiqi-last-signin';   // only which method was used last — never who
const remember = (m) => { try { localStorage.setItem(LAST, m); } catch { /* private mode */ } };

const $ = (id) => document.getElementById(id);
const steps = { pw: $('step-pw'), code: $('step-2fa'), forgot: $('step-forgot'), signup: $('step-signup'), check: $('step-check') };

function show(name) {
  for (const [k, el] of Object.entries(steps)) el.hidden = k !== name;
  const focus = { pw: 'email', code: 'code', forgot: 'fgEmail', signup: 'suName', check: 'resendBtn' }[name];
  setTimeout(() => $(focus)?.focus(), 30);
}

function say(id, text) {
  const el = $(id);
  el.textContent = text;
  el.hidden = !text;
}

/** Only ever return to a page of this site. */
function destination() {
  const want = new URLSearchParams(location.search).get('ku-noqo');
  if (want && /^[\w.-]+\.html([?#][\w%=&.#-]*)?$/.test(want)) return want;
  return 'maamulka.html';
}

function busy(btn, on, label) {
  btn.disabled = on;
  btn.replaceChildren(...(on ? [Object.assign(document.createElement('span'), { className: 'af-spin' }), document.createTextNode(' Fadlan sug…')] : [document.createTextNode(label)]));
}

/** After a password sign-in: is a second step needed? */
async function next() {
  const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (data && data.nextLevel === 'aal2' && data.currentLevel !== 'aal2') { show('code'); return; }
  location.replace(destination());
}

/* --------------------------------------------------------- show / hide */
for (const t of document.querySelectorAll('[data-toggle]')) {
  t.addEventListener('click', () => {
    const input = $(t.dataset.toggle);
    const reveal = input.type === 'password';
    input.type = reveal ? 'text' : 'password';
    t.setAttribute('aria-pressed', String(reveal));
    t.setAttribute('aria-label', reveal ? 'Qari furaha' : 'Muuji furaha');
    input.focus();
  });
}

/* ------------------------------------------------------------ password */
$('pwForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  say('pwMsg', '');
  const email = $('email').value.trim();
  const pw = $('pw').value;
  const btn = $('pwBtn');
  $('email').setAttribute('aria-invalid', String(!email));
  $('pw').setAttribute('aria-invalid', String(!pw));
  if (!email || !pw) { say('pwMsg', 'Geli iimaylkaaga iyo furahaaga.'); return; }

  busy(btn, true);
  const { error } = await supabase.auth.signInWithPassword({ email, password: pw });
  if (error) {
    const m = (error.message || '').toLowerCase();
    let text = 'Iimaylka ama furaha waa khaldan yahay.';
    if (error.status === 429 || m.includes('rate limit') || m.includes('too many')) text = 'Isku day badan ayaa la sameeyay. Sug dhowr daqiiqo, kadibna isku day mar kale.';
    else if (m.includes('email not confirmed')) { pending = email; text = 'Iimaylkaaga weli lama xaqiijin. Fur xiriirka aan kuu soo dirnay — ama riix “Mar kale ii soo dir”.'; busy(btn, false, 'Soo gal'); showCheck(email, true); return; }
    else if (m.includes('failed to fetch') || m.includes('network')) text = 'Internetka ayaa go’ay. Hubi xiriirkaaga oo isku day mar kale.';
    say('pwMsg', text);
    $('pw').value = '';
    // A short pause after a failure blunts rapid guessing from this form.
    setTimeout(() => busy(btn, false, 'Soo gal'), 1200);
    $('pw').focus();
    return;
  }
  busy(btn, false, 'Soo gal');
  remember('password');
  await next();
});

/* --------------------------------------------------------- caps lock */
for (const ev of ['keydown', 'keyup']) {
  $('pw').addEventListener(ev, (e) => { if (e.getModifierState) $('capsMsg').hidden = !e.getModifierState('CapsLock'); });
}
$('pw').addEventListener('blur', () => { $('capsMsg').hidden = true; });

/* -------------------------------------------------------------- google */
let googleReady = null;
async function googleEnabled() {
  // Public endpoint: which providers this project has switched on.
  googleReady ??= fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: SUPABASE_ANON_KEY } })
    .then((r) => r.json()).then((j) => Boolean(j?.external?.google)).catch(() => false);
  return googleReady;
}

$('googleBtn').addEventListener('click', async () => {
  say('oauthMsg', '');
  const btn = $('googleBtn');
  btn.disabled = true;
  if (!(await googleEnabled())) {
    btn.disabled = false;
    say('oauthMsg', 'Ku galka Google weli waa la diyaarinayaa. Hadda isticmaal iimaylka iyo furaha.');
    return;
  }
  remember('google');
  const back = new URL(location.href);
  back.hash = '';
  for (const k of ['error', 'error_code', 'error_description']) back.searchParams.delete(k);
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: back.toString(), queryParams: { prompt: 'select_account' } },
  });
  if (error) { btn.disabled = false; say('oauthMsg', 'Google lama gaarin. Isku day mar kale.'); }
});

/** Signed out by the portal's session guard: say why (shown once). */
(() => {
  const why = new URLSearchParams(location.search).get('sabab');
  const text = { fadhi: 'Amni ahaan waa lagaa saaray: 15 daqiiqo ayaan waxba la taabanin. Mar kale soo gal.', muddo: 'Fadhigaagu wuxuu jiray 12 saacadood — amni ahaan mar kale soo gal.', 'ka-bax': 'Waad ka baxday.' }[why || ''];
  if (!text) return;
  const box = $('pwMsg');
  if (box) { box.textContent = text; box.hidden = false; box.classList.remove('bad'); }
})();

/** Coming back from Google with an error: say what happened, in Somali. */
function oauthError() {
  const q = new URLSearchParams(location.search);
  const hq = new URLSearchParams(location.hash.slice(1));
  const err = q.get('error') || hq.get('error');
  if (!err) return false;
  const d = (q.get('error_description') || hq.get('error_description') || '').toLowerCase();
  let text = 'Ku galka Google ma dhammaystirmin. Isku day mar kale.';
  if (d.includes('signup') || d.includes('sign up') || d.includes('not allowed')) {
    text = 'Akoon cusub hadda laguma samayn karo Google. Isticmaal “Samee akoon” iimaylkaaga.';
  } else if (err === 'access_denied') {
    text = 'Ku galka Google waa la joojiyay.';
  }
  say('oauthMsg', text);
  history.replaceState(null, '', location.pathname + (q.get('ku-noqo') ? `?ku-noqo=${encodeURIComponent(q.get('ku-noqo'))}` : ''));
  return true;
}

/* ---------------------------------------------------------- 2FA code */
$('code').addEventListener('input', (e) => {
  e.target.value = e.target.value.replace(/\D/g, '').slice(0, 6);
  if (e.target.value.length === 6) $('codeForm').requestSubmit();
});

$('codeForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  say('codeMsg', '');
  const code = $('code').value.trim();
  const btn = $('codeBtn');
  if (code.length !== 6) { say('codeMsg', 'Koodku waa lix lambar.'); return; }

  busy(btn, true);
  const { data: f, error: le } = await supabase.auth.mfa.listFactors();
  const factor = (f?.totp || []).find((x) => x.status === 'verified');
  if (le || !factor) { busy(btn, false, 'Xaqiiji'); say('codeMsg', 'Xaqiijinta labaad lama helin. Ka bax oo dib u soo gal.'); return; }

  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code });
  if (error) {
    busy(btn, false, 'Xaqiiji');
    say('codeMsg', error.status === 429 ? 'Isku day badan. Sug hal daqiiqo.' : 'Koodku waa khaldan yahay ama wuu dhacay. Geli kan hadda app-ka ka muuqda.');
    $('code').value = '';
    $('code').focus();
    return;
  }
  location.replace(destination());
});

$('codeCancel').addEventListener('click', async () => {
  await supabase.auth.signOut();
  $('code').value = '';
  show('pw');
});

/* -------------------------------------------------------------- forgot */
$('forgotBtn').addEventListener('click', () => { $('fgEmail').value = $('email').value.trim(); show('forgot'); });
$('forgotBack').addEventListener('click', () => show('pw'));
const isEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
const back = (page) => new URL(page, location.href).toString();

$('fgForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = $('fgEmail').value.trim();
  const msg = $('fgMsg');
  if (!isEmail(email)) { msg.className = 'af-msg bad'; say('fgMsg', 'Geli iimayl sax ah.'); return; }
  busy($('fgBtn'), true);
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: back('furaha.html') });
  busy($('fgBtn'), false, 'Ii soo dir xiriirka');
  if (error && (error.status === 429 || /rate|many/i.test(error.message))) { msg.className = 'af-msg bad'; say('fgMsg', 'Codsiyo badan. Sug dhowr daqiiqo oo isku day mar kale.'); return; }
  if (error && /fetch|network/i.test(error.message)) { msg.className = 'af-msg bad'; say('fgMsg', 'Internetka ayaa go’ay. Isku day mar kale.'); return; }
  // Never say whether the address has an account.
  msg.className = 'af-msg ok';
  say('fgMsg', `Haddii akoon ku xiran yahay ${email}, xiriir cusub ayaa hadda loo diray. Eeg sanduuqaaga (iyo Spam).`);
});

/* ------------------------------------------------------------- sign up */
let pending = '';
$('toSignup').addEventListener('click', () => { $('suEmail').value = $('email').value.trim(); show('signup'); });
$('toLogin').addEventListener('click', () => show('pw'));
$('checkBack').addEventListener('click', () => show('pw'));

/** Length is what makes a password strong (NIST 800-63B); 12 is the floor, as on furaha.html. */
const COMMON = ['password', 'qwerty', '123456', 'fiqigroup', 'somalia', 'soomaaliya', 'iloveyou', 'admin'];
function strength(pw) {
  const p = pw.toLowerCase();
  if (!pw) return [0, 'Ugu yaraan 12 xaraf. Weedh dheer oo aad xasuusan karto ayaa ugu adag.'];
  if (COMMON.some((c) => p.includes(c)) && pw.length < 18) return [1, 'Furahan waa mid caan ah — dooro mid kale.'];
  if (pw.length < 12) return [1, `Weli ${12 - pw.length} xaraf ayaa ka dhiman.`];
  if (pw.length < 16) return [2, 'Waa la aqbali karaa.'];
  if (pw.length < 20) return [3, 'Wanaagsan.'];
  return [4, 'Aad u adag.'];
}
$('suPw').addEventListener('input', () => {
  const [lvl, text] = strength($('suPw').value);
  $('suMeter').dataset.level = String(lvl);
  $('suPwHint').textContent = text;
});

function showCheck(email, fromLogin) {
  pending = email;
  $('checkLead').textContent = fromLogin
    ? `Akoonka ${email} weli lama xaqiijin. Fur xiriirka aan kuu soo dirnay, ama riix hoos si aan mar kale kuugu soo dirno.`
    : `Xiriir xaqiijin ah ayaan u dirnay ${email}. Riix si akoonkaagu u furmo — kadibna halkan ku soo gal.`;
  say('checkMsg', '');
  show('check');
}

// The phone hint follows the visitor's country (set on the public site).
if ($('suPhone')) $('suPhone').placeholder = phonePlaceholder(current());

$('suForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  say('suMsg', '');
  const name = $('suName').value.trim();
  const email = $('suEmail').value.trim();
  const phone = $('suPhone').value.trim();
  const pw = $('suPw').value;
  if (name.length < 2) { say('suMsg', 'Geli magacaaga.'); $('suName').focus(); return; }
  if (!isEmail(email)) { say('suMsg', 'Geli iimayl sax ah.'); $('suEmail').focus(); return; }
  if (phone && phone.replace(/\D/g, '').length < 7) { say('suMsg', 'Taleefanku sax ma aha — sax ama ka tag madhan.'); $('suPhone').focus(); return; }
  if (strength(pw)[0] < 2) { say('suMsg', strength(pw)[1]); $('suPw').focus(); return; }
  if (!$('suConsent').checked) { say('suMsg', 'Fadlan aqbal siyaasadda asturnaanta.'); return; }
  busy($('suBtn'), true);
  const { data, error } = await supabase.auth.signUp({
    email, password: pw,
    options: { data: { full_name: name, phone: phone || null, country: current() }, emailRedirectTo: back('akoon.html') },
  });
  busy($('suBtn'), false, 'Samee akoon');
  if (error) {
    const m = (error.message || '').toLowerCase();
    say('suMsg', error.status === 429 || m.includes('rate') ? 'Codsiyo badan. Sug dhowr daqiiqo oo isku day mar kale.'
      : m.includes('password') ? 'Furahan lama aqbalin — dooro mid dheer oo aan caan ahayn.'
      : m.includes('fetch') || m.includes('network') ? 'Internetka ayaa go’ay. Isku day mar kale.'
      : m.includes('signups not allowed') ? 'Is-diiwaan gelinta hadda waa xiran tahay. Nala soo xiriir.'
      : 'Akoonka lama samayn karin. Isku day mar kale.');
    return;
  }
  remember('password');
  // Already confirmed (e.g. confirmation switched off): go straight in.
  if (data.session) { location.replace(destination()); return; }
  // Supabase answers the same way whether or not the address was already
  // registered — by design, so the form can't be used to find out.
  showCheck(email, false);
});

$('resendBtn').addEventListener('click', async () => {
  if (!pending) { show('pw'); return; }
  busy($('resendBtn'), true);
  const { error } = await supabase.auth.resend({ type: 'signup', email: pending, options: { emailRedirectTo: back('akoon.html') } });
  busy($('resendBtn'), false, 'Mar kale ii soo dir');
  $('checkMsg').className = error ? 'af-msg bad' : 'af-msg ok';
  say('checkMsg', error ? (error.status === 429 ? 'Sug hal daqiiqo ka hor intaadan mar kale codsan.' : 'Lama diri karin. Isku day mar kale.') : 'Waa la diray. Eeg sanduuqaaga (iyo Spam).');
});

(async function contacts() {
  const { data: s } = await supabase.from('org_settings').select('phone, whatsapp, email, org_name').eq('id', 1).maybeSingle();
  const box = $('forgotContact');
  const line = $('contactLine');
  if (!s) return;
  const wa = String(s.whatsapp || s.phone || '').replace(/\D/g, '');
  const items = [];
  if (wa) {
    const a = document.createElement('a');
    a.className = 'af-btn';
    a.href = `https://wa.me/${wa}?text=${encodeURIComponent(`Asc, furaha portalka ${s.org_name || 'Fiqi Group'} waan ilaaway. Fadlan ii soo dir xiriir cusub.`)}`;
    a.target = '_blank'; a.rel = 'noopener';
    a.textContent = 'Weydii maamulaha — WhatsApp';
    items.push(a);
  }
  if (s.phone) {
    const a = document.createElement('a');
    a.className = 'af-btn af-btn-sec';
    a.href = `tel:${s.phone.replace(/\s/g, '')}`;
    a.textContent = `Wac ${s.phone}`;
    items.push(a);
  }
  box.replaceChildren(...items);
  if (s.phone && line) line.append(document.createTextNode(` · ${s.phone}`));
})();

/* ---------------------------------------------------------------- boot */
(async () => {
  let last = null;
  try { last = localStorage.getItem(LAST); } catch { /* private mode */ }
  $('lastGoogle').hidden = last !== 'google';
  $('lastPw').hidden = last !== 'password';
  const failed = oauthError();
  const { data: { session } } = await supabase.auth.getSession();
  if (!session || failed) { show(location.hash === '#samee' ? 'signup' : 'pw'); return; }
  await next();
})();
