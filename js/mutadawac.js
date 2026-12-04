/**
 * Fiqi Group — "Noqo mutadawac": volunteer sign-up.
 *
 * Submits through submit_volunteer(), a database function that validates
 * and throttles. Signing up again with the same phone updates the first
 * sign-up rather than creating a second. The public cannot read the list.
 */
import { icon } from './icons.js';
import { supabase } from './supabase-client.js';
import { current, phonePlaceholder } from './country.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'on') for (const [e, f] of Object.entries(v)) n.addEventListener(e, f);
    else if (k in n && !k.startsWith('aria') && k !== 'role') n[k] = v;
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(Infinity)) if (c != null && c !== false) n.append(c);
  return n;
};

const SKILLS = ['Caafimaad', 'Waxbarasho', 'Gaadiid', 'Qaybinta gargaarka', 'Farsamada', 'Wacyigelin iyo nabad', 'Turjumaad', 'Xisaabaadka', 'Dhismo iyo dayactir', 'Wax kale'];
const WHEN = ['Subaxda', 'Galabta', 'Fiidka', 'Dhammaadka toddobaadka', 'Xaaladaha degdegga'];
const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(s).trim());

function chips(label, options, picked) {
  const g = el('div', { className: 'vl-chips', role: 'group', 'aria-label': label }, options.map((o) => {
    const b = el('button', { type: 'button', className: 'vl-chip', 'aria-pressed': 'false', textContent: o });
    b.addEventListener('click', () => {
      const on = b.getAttribute('aria-pressed') !== 'true';
      b.setAttribute('aria-pressed', String(on));
      if (on) picked.add(o); else picked.delete(o);
    });
    return b;
  }));
  return g;
}

function form() {
  const skills = new Set();
  const when = new Set();
  const field = (label, input, hint, opt) => el('label', { className: 'hp-field' },
    el('span', {}, label, opt ? el('em', { className: 'hp-opt', textContent: ' · ikhtiyaari' }) : null), input, hint ? el('small', { textContent: hint }) : null);
  const name = el('input', { autocomplete: 'name', maxLength: 120 });
  const phone = el('input', { type: 'tel', inputMode: 'tel', autocomplete: 'tel', maxLength: 32, placeholder: phonePlaceholder(current()) });
  const email = el('input', { type: 'email', inputMode: 'email', autocomplete: 'email', maxLength: 254, placeholder: 'magac@tusaale.com' });
  const area = el('input', { maxLength: 160, placeholder: 'Tusaale: Garoowe, Nugaal' });
  const note = el('textarea', { rows: 3, maxLength: 1000, placeholder: 'Shaqadaada, waayo-aragnimadaada, ama wax kale oo aad rabto inaan ogaanno' });
  const consent = el('input', { type: 'checkbox' });
  const err = el('p', { className: 'hp-err', role: 'alert', hidden: true });
  const go = el('button', { className: 'hp-btn', type: 'submit' }, 'Isu diiwaan geli');
  const skillChips = chips('Xirfadaha', SKILLS, skills);

  const node = el('form', { className: 'hp-form hp-request', noValidate: true },
    el('fieldset', {}, el('legend', { textContent: 'Maxaad ku caawin kartaa?' }), el('small', { className: 'hp-note-s', textContent: 'Dooro inta ku habboon.' }), skillChips),
    el('fieldset', {}, el('legend', { textContent: 'Goorma ayaad diyaar tahay?' }), chips('Waqtiga', WHEN, when)),
    el('fieldset', {}, el('legend', { textContent: 'Xiriirka' }),
      el('div', { className: 'hp-two' }, field('Magacaaga', name), field('Taleefankaaga', phone)),
      el('div', { className: 'hp-two' }, field('Iimaylkaaga', email, null, true), field('Halka aad joogto', area, null, true)),
      field('Wax kale oo aad noo sheegto', note, null, true)),
    el('label', { className: 'hp-check hp-consent' }, consent,
      el('span', {}, 'Waxaan oggolahay in Fiqi Group ay xogtan u isticmaasho inay ila soo xiriirto oo ay hawl ii qorsheyso. ',
        el('a', { href: 'siyaasadda.html', textContent: 'Asturnaanta', target: '_blank', rel: 'noopener' }))),
    err, go);

  const fail = (t, f) => { err.textContent = t; err.hidden = false; f?.focus?.(); };
  node.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.hidden = true;
    if (!skills.size) return fail('Dooro ugu yaraan hal xirfad.', skillChips.firstChild);
    if (name.value.trim().length < 2) return fail('Geli magacaaga.', name);
    const d = phone.value.replace(/\D/g, '');
    if (d.length < 7 || d.length > 15) return fail('Geli taleefan sax ah.', phone);
    if (email.value.trim() && !isEmail(email.value)) return fail('Iimaylku sax ma aha — sax ama ka tag madhan.', email);
    if (!consent.checked) return fail('Fadlan calaamadee oggolaanshaha.', consent);
    go.disabled = true; go.textContent = 'Waa la dirayaa…';
    const { data, error } = await supabase.rpc('submit_volunteer', {
      p_full_name: name.value.trim(), p_phone: phone.value.trim(), p_email: email.value.trim() || null, p_area: area.value.trim() || null,
      p_skills: [...skills], p_availability: [...when], p_note: note.value.trim() || null, p_consent: true, p_country: current(),
    });
    if (error) {
      go.disabled = false; go.textContent = 'Isu diiwaan geli';
      return fail(['22023', '54000'].includes(error.code) ? error.message : /fetch|network/i.test(error.message) ? 'Internetka ayaa go’ay. Isku day mar kale.' : 'Lama diri karin. Isku day mar kale.');
    }
    $('volForm').replaceChildren(el('div', { className: 'hp-done' },
      el('div', { className: 'hp-done-ic', 'aria-hidden': 'true' }, icon('check', 30)),
      el('h2', { textContent: data === 'la cusboonaysiiyay' ? 'Xogtaada waa la cusboonaysiiyay' : 'Mahadsanid, ' + name.value.trim().split(' ')[0] }),
      el('p', { textContent: data === 'la cusboonaysiiyay'
        ? 'Horay ayaad isu diiwaan gelisay — waxaan ku darnay isbeddelladaada. Waa lagu soo wacayaa.'
        : 'Waad ku biirtay mutadawiciinta Fiqi Group. Xubin guddi ayaa kugu soo wacaysa toddobaad gudihiis si aad u wada qorsheysaan.' }),
      el('div', { className: 'hp-done-acts' },
        el('a', { className: 'hp-btn hp-btn-sec', href: `https://wa.me/?text=${encodeURIComponent(`Waxaan isu diiwaan geliyay mutadawac Fiqi Group. Adna ku soo biir: ${location.origin}/mutadawac.html`)}`, target: '_blank', rel: 'noopener' }, icon('send', 16), 'Saaxiibbadaa u sheeg'),
        el('a', { className: 'hp-btn hp-btn-sec', href: 'ololeyaasha.html' }, 'Eeg ololayaasha'))));
    $('isdiiwaangeli').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  return node;
}

$('volForm').replaceChildren(form());
