/**
 * Fiqi Group portal — the session guard.
 *
 * The portal holds money records, help requests and people's details, often
 * opened on shared or office computers. Following identity providers'
 * guidance for admin consoles (Okta: re-authenticate after a short idle
 * time, sessions no longer than 12 hours):
 *   idle        15 minutes with no keyboard, mouse or touch → signed out;
 *               a warning appears at 14 minutes with "I'm still here"
 *   absolute    12 hours after signing in → signed out, whatever happens
 *   all tabs    activity in any portal tab counts (shared through storage),
 *               and signing out in one tab signs out the others
 * After a sign-out the person returns to the sign-in page with a reason, and
 * then back to where they were.
 */
const IDLE_MS = 15 * 60_000;
const WARN_MS = 14 * 60_000;
const MAX_MS = 12 * 3600_000;
const KEY = 'fiqi.portal.active';

export function guardSession(supabase, session) {
  let last = Date.now();
  let warning = null;
  const signedInAt = Date.parse(session?.user?.last_sign_in_at || '') || Date.now();

  const touch = () => {
    last = Date.now();
    try { localStorage.setItem(KEY, String(last)); } catch { /* private mode */ }
    if (warning) { warning.remove(); warning = null; }
  };
  let throttle = 0;
  const onActivity = () => { const n = Date.now(); if (n - throttle > 15_000) { throttle = n; touch(); } };
  for (const ev of ['keydown', 'pointerdown', 'wheel', 'touchstart', 'scroll']) window.addEventListener(ev, onActivity, { passive: true, capture: true });
  window.addEventListener('storage', (e) => {
    if (e.key === KEY && e.newValue) { last = Math.max(last, Number(e.newValue) || 0); if (warning) { warning.remove(); warning = null; } }
    if (e.key === KEY && e.newValue === 'out') end('fadhi');
  });

  async function end(reason) {
    try { localStorage.setItem(KEY, 'out'); } catch { /* ignore */ }
    try { await supabase.auth.signOut({ scope: 'local' }); } catch { /* already gone */ }
    location.replace(`soo-gal.html?sabab=${reason}&ku-noqo=${encodeURIComponent('maamulka.html' + location.hash)}`);
  }

  function warn() {
    if (warning) return;
    warning = document.createElement('div');
    warning.setAttribute('role', 'alertdialog');
    warning.setAttribute('aria-live', 'assertive');
    warning.setAttribute('aria-label', 'Fadhiga ayaa dhammaanaya');
    warning.style.cssText = 'position:fixed;inset:auto 16px 16px auto;z-index:9999;max-width:360px;background:#fff;border:1px solid #d2ded7;border-radius:16px;padding:18px;box-shadow:0 24px 54px rgba(16,40,32,.18);font:inherit';
    const p = document.createElement('p');
    p.style.cssText = 'margin:0 0 12px;line-height:1.5';
    p.innerHTML = '<b>Ma weli joogtaa?</b><br>Amni ahaan, waxaad ka bixi doontaa daqiiqad gudaheed haddii aanad waxba taaban.';
    const stay = document.createElement('button');
    stay.className = 'b b-pri'; stay.type = 'button'; stay.textContent = 'Haa, waan joogaa';
    stay.addEventListener('click', touch);
    const out = document.createElement('button');
    out.className = 'b b-sec'; out.type = 'button'; out.textContent = 'Ka bax hadda'; out.style.marginLeft = '8px';
    out.addEventListener('click', () => end('ka-bax'));
    warning.append(p, stay, out);
    document.body.append(warning);
    stay.focus();
  }

  setInterval(() => {
    const now = Date.now();
    let shared = 0;
    try { shared = Number(localStorage.getItem(KEY)) || 0; } catch { /* ignore */ }
    const idle = now - Math.max(last, shared);
    if (now - signedInAt > MAX_MS) return end('muddo');
    if (idle > IDLE_MS) return end('fadhi');
    if (idle > WARN_MS) warn();
  }, 15_000);
  touch();
}
