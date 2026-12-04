/**
 * Fiqi Group — "La soco": follow the work by email.
 *
 *   raac.html?email=…            sign up for all news (from the footer form)
 *   raac.html?t=<token>&a=xaqiiji  confirm (link in the confirmation email)
 *   raac.html?t=<token>&a=jooji    stop (link in every news email)
 *
 * Nothing is sent until the address is confirmed from its own inbox.
 */
import { icon } from './icons.js';
import { supabase } from './supabase-client.js';

const box = document.getElementById('raac');
const q = new URLSearchParams(location.search);
const el = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (/^(aria|data)-/.test(k)) { if (v != null && v !== false) n.setAttribute(k, String(v)); } // attributes, not properties
    else n[k] = v;
  }
  for (const k of kids.flat()) if (k != null) n.append(k);
  return n;
};
const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(s || '').trim());

function card(kind, title, text, actions = []) {
  box.replaceChildren(el('div', { className: 'hp-done' },
    el('div', { className: 'hp-done-ic' + (kind === 'no' ? ' raac-no' : ''), 'aria-hidden': 'true' }, icon(kind === 'no' ? 'alert' : 'check', 30)),
    el('h1', { textContent: title, style: 'font-size:26px;margin:0' }),
    el('p', { textContent: text }),
    actions.length ? el('div', { className: 'hp-done-acts' }, actions) : null));
}
const link = (href, text) => el('a', { className: 'hp-btn hp-btn-sec', href, textContent: text });

function signupForm(prefill = '', error = '') {
  const input = el('input', { type: 'email', inputMode: 'email', autocomplete: 'email', value: prefill, placeholder: 'Iimaylkaaga', maxLength: 254 });
  const err = el('p', { className: 'hp-err', role: 'alert', textContent: error, hidden: !error });
  const go = el('button', { className: 'hp-btn', type: 'submit', textContent: 'La soco' });
  const f = el('form', { className: 'hp-form', noValidate: true },
    el('h1', { textContent: 'Hel warka ololayaasha', style: 'font-size:26px;margin:0' }),
    el('p', { className: 'hp-note-s', style: 'font-size:15px', textContent: 'Email kooban marka ceel la qodo, gargaar la qaybiyo ama warbixin la daabaco — iyo halka lacagtu tagtay. Ma jiro spam; mar kasta waad joojin kartaa.' }),
    el('label', { className: 'hp-field' }, el('span', { textContent: 'Iimaylkaaga' }), input), err, go);
  f.addEventListener('submit', (e) => { e.preventDefault(); subscribe(input.value.trim()); });
  box.replaceChildren(f);
}

async function subscribe(email) {
  if (!isEmail(email)) return signupForm(email, 'Geli iimayl sax ah.');
  box.setAttribute('aria-busy', 'true');
  const { data, error } = await supabase.rpc('follow', { p_email: email, p_campaign_slug: null });
  box.removeAttribute('aria-busy');
  if (error) return signupForm(email, ['22023', '54000'].includes(error.code) ? error.message : 'Lama diri karin. Isku day mar kale.');
  if (data === 'horay') return card('ok', 'Horeba waad la socotay', `${email} wuxuu horeba u helaa warka. Mahadsanid.`, [link('ololeyaasha.html', 'Eeg ololayaasha')]);
  card('ok', 'Eeg sanduuqaaga email-ka', `Email xaqiijin ah ayaa loo diray ${email}. Riix badhanka ku jira si aad u bilowdo — haddii aadan arkin, eeg Spam.`, [link('ololeyaasha.html', 'Eeg ololayaasha')]);
  history.replaceState(null, '', 'raac.html');
}

(async () => {
  const t = q.get('t');
  const a = q.get('a');
  if (t && /^[0-9a-f-]{36}$/i.test(t) && a === 'xaqiiji') {
    const { data, error } = await supabase.rpc('follow_confirm', { p_token: t });
    if (error || !data?.length) return card('no', 'Xiriirkan ma shaqaynayo', 'Waxaa laga yaabaa in xiriirku duugoobay. Mar kale isku qor.', [link('raac.html', 'Isku qor mar kale')]);
    const r = data[0];
    return card('ok', 'Waa la xaqiijiyay', r.campaign_title ? `Waxaad heli doontaa warka ololaha “${r.campaign_title}”.` : 'Waxaad heli doontaa warka ololayaasha Fiqi Group.',
      [link(r.campaign_slug ? `o/${r.campaign_slug}` : 'ololeyaasha.html', r.campaign_slug ? 'Fur ololaha' : 'Eeg ololayaasha')]);
  }
  if (t && /^[0-9a-f-]{36}$/i.test(t) && a === 'jooji') {
    const { data, error } = await supabase.rpc('follow_stop', { p_token: t });
    if (error || !data) return card('no', 'Xiriirkan ma shaqaynayo', 'Waxaa laga yaabaa in horeba la joojiyay.', []);
    return card('ok', 'Waa la joojiyay', 'Email dambe lagaama soo diri doono. Haddii aad dib u rabto, mar kasta isku qor.', [link('raac.html', 'Dib isku qor')]);
  }
  const email = q.get('email');
  if (email) return subscribe(email);
  signupForm();
})();
