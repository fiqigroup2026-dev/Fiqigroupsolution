/**
 * Fiqi Group — delete your account / download your data (the web route
 * Google Play requires besides the app). Signed in: download everything held
 * about you (my_data_export) or delete the account (delete_my_account,
 * after typing TIRTIR). Signed out: sign in first, or ask through the
 * contact page. Staff accounts are deleted by another administrator.
 */
import { supabase } from './supabase-client.js';

const box = document.getElementById('state');

function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (/^(aria|data)-/.test(k)) { if (v != null && v !== false) n.setAttribute(k, String(v)); } // attributes, not properties
    else n[k] = v;
  }
  for (const k of kids.flat()) if (k != null && k !== false) n.append(k);
  return n;
}
const say = (text, kind = '') => el('p', { className: `del-msg ${kind}`, textContent: text });

function signedOut() {
  box.replaceChildren(
    el('h2', { textContent: 'Soo gal si aad u tirtirto' }),
    el('p', { textContent: 'Akoonka waxaa tirtiri kara qofka leh oo keliya. Soo gal adigoo isticmaalaya iimaylkaaga ama Google — kadib halkan ayaad ku soo noqonaysaa.' }),
    el('div', { className: 'del-row' },
      el('a', { className: 'sh-btn sh-cta', href: 'soo-gal.html?ku-noqo=tirtir-akoon.html', textContent: 'Soo gal' }),
      el('a', { className: 'sh-btn sh-ghost', href: 'nala-soo-xiriir.html', textContent: 'Ma soo geli karo — nala soo xiriir' })));
}

async function signedIn(session) {
  const { data: p } = await supabase.from('profiles').select('full_name, role').eq('id', session.user.id).maybeSingle();
  const staff = ['maamule', 'xisaabiye', 'guddi'].includes(p?.role);
  const msg = el('p', { className: 'del-msg' });

  const dl = el('button', { type: 'button', className: 'sh-btn sh-ghost', textContent: 'Soo deji xogtayda (JSON)' });
  dl.addEventListener('click', async () => {
    dl.disabled = true;
    const { data, error } = await supabase.rpc('my_data_export');
    dl.disabled = false;
    if (error) { msg.className = 'del-msg bad'; msg.textContent = 'Xogta lama soo saari karin. Isku day mar kale.'; return; }
    const a = el('a', { href: URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })), download: `fiqi-group-xogtayda-${new Date().toISOString().slice(0, 10)}.json` });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  });

  const parts = [
    el('h2', { textContent: `Waxaad u soo gashay ${p?.full_name || session.user.email}` }),
    el('p', { style: 'margin:0;color:var(--ink-2)', textContent: session.user.email }),
    el('div', { className: 'del-row' }, dl),
  ];

  if (staff) {
    parts.push(say('Akoonkaagu waa akoon shaqaale. Si loo tirtiro, maamule kale ha sameeyo (Portal → Isticmaalayaasha) — sidaas ayaa ururku ku ilaaliyaa lacagta iyo maamulka.'));
  } else {
    const word = el('input', { className: 'del-in', placeholder: 'Qor TIRTIR', autocomplete: 'off', 'aria-label': 'Qor TIRTIR si aad u xaqiijiso' });
    const go = el('button', { type: 'button', className: 'sh-btn del-btn-danger', textContent: 'Tirtir akoonkayga', disabled: true });
    word.addEventListener('input', () => { go.disabled = !['TIRTIR', 'DELETE'].includes(word.value.trim().toUpperCase()); });
    go.addEventListener('click', async () => {
      go.disabled = true; msg.className = 'del-msg'; msg.textContent = 'Waa la tirtirayaa…';
      const { error } = await supabase.rpc('delete_my_account', { p_confirm: word.value });
      if (error) { msg.className = 'del-msg bad'; msg.textContent = /TIRTIR/.test(error.message) ? 'Qor TIRTIR si aad u xaqiijiso.' : 'Akoonka lama tirtiri karin. Isku day mar kale, ama nala soo xiriir.'; go.disabled = false; return; }
      await supabase.auth.signOut().catch(() => {});
      box.replaceChildren(el('h2', { textContent: 'Akoonkaaga waa la tirtiray' }),
        say('Mahadsanid inaad nala joogtay. Waxaad mar kale samaysan kartaa akoon goor kasta.', 'ok'));
    });
    parts.push(el('div', { className: 'del-card del-danger', style: 'margin-top:6px' },
      el('h2', { textContent: 'Tirtir akoonkayga' }),
      el('p', { style: 'margin:0', textContent: 'Lama soo celin karo. Qor TIRTIR si aad u xaqiijiso.' }),
      el('div', { className: 'del-row' }, word, go)));
  }
  parts.push(msg);
  box.replaceChildren(...parts);
}

(async () => {
  const { data: { session } } = await supabase.auth.getSession();
  if (session) await signedIn(session); else signedOut();
})();
