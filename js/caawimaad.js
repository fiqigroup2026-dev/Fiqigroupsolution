/**
 * Fiqi Group — "Codso caawimaad": ask for help, and check on it later.
 *
 * Four short steps (what, situation, contact, review). The review step shows
 * exactly what will be sent — the same values, in the same words the
 * committee will see in the portal. Submits through submit_help_request(),
 * a database function that validates, de-duplicates and throttles; the
 * public has no access to the requests table itself.
 *
 * The requester gets a reference (CC-XXXXXX); with it and the last four
 * digits of their phone they can see the status — nothing else.
 *
 * A draft is kept in sessionStorage (cleared when the tab closes) so a
 * dropped connection or an accidental reload does not lose what was typed.
 */
import { icon } from './icons.js';
import { supabase } from './supabase-client.js';
import { soDate } from './auth.js';
import { FALLBACK, countries, current, nameOf, phonePlaceholder } from './country.js';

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
const svg = (d, size = 22) => {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) s.setAttribute(k, v);
  s.innerHTML = d;
  return s;
};

const CATS = [
  ['Caafimaad', 'Daawo, isbitaal, xanuun', '<path d="M12 21s-7-4.4-9.3-8.8C1.2 9 3 5 6.6 5c2 0 3.3 1.1 5.4 3.4C14.1 6.1 15.4 5 17.4 5 21 5 22.8 9 21.3 12.2 19 16.6 12 21 12 21z"/><path d="M12 9.5v5M9.5 12h5"/>'],
  ['Aas', 'Kharashka aaska iyo tacsida', '<path d="M12 3v18M7 8h10"/><path d="M5 21h14"/>'],
  ['Cunto', 'Raashin qoys', '<path d="M4 11h16a8 8 0 0 1-16 0z"/><path d="M8 7c0-1.5 1-2 1-3.5M12 7c0-1.5 1-2 1-3.5M16 7c0-1.5 1-2 1-3.5"/>'],
  ['Biyo', 'Biyo la’aan, ceel jaban', '<path d="M12 3s6 6.5 6 11a6 6 0 1 1-12 0c0-4.5 6-11 6-11z"/>'],
  ['Hoy', 'Guri, kiro, barakac', '<path d="M3 11 12 4l9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-5h4v5"/>'],
  ['Waxbarasho', 'Lacagta dugsiga, buugaag', '<path d="M3 8l9-4 9 4-9 4-9-4z"/><path d="M7 10v5c0 1.5 2.5 3 5 3s5-1.5 5-3v-5"/>'],
  ['Mag / Diya', 'Mag, diya, xal beeleed', '<path d="M12 3v18M5 7h14M5 7l-3 7a4 4 0 0 0 6 0L5 7zM19 7l-3 7a4 4 0 0 0 6 0l-3-7z"/>'],
  ['Khilaaf', 'Muran u baahan wadatashi', '<path d="M7 12h10M7 12l3-3M7 12l3 3M17 12l-3-3M17 12l-3 3"/><circle cx="12" cy="12" r="9.5"/>'],
  ['Kale', 'Wax kale', '<circle cx="12" cy="12" r="9.5"/><path d="M8 12h.01M12 12h.01M16 12h.01"/>'],
];
// What to mention, per category — shown under the description box.
const PROMPTS = {
  'Caafimaad': 'Xanuunka ama dhaawaca, isbitaalka, kharashka daawada ama qalliinka (qiyaas), iyo inuu jiro warqad dhakhtar.',
  'Aas': 'Qofka geeriyooday iyo goorta, meesha aaska, iyo kharashka loo baahan yahay.',
  'Cunto': 'Imisa qof ayaa qoyska ku jira, intee in le’eg ayaad cunto la’aan ahaydeen, iyo sababta.',
  'Biyo': 'Ceelka ama ilaha biyaha, waxa ku dhacay, imisa qoys ayaa isticmaala.',
  'Hoy': 'Sababta hoy la’aanta (barakac, dab, kiro), imisa qof, iyo meesha aad hadda joogtaan.',
  'Waxbarasho': 'Ardayga, fasalka iyo dugsiga, iyo lacagta loo baahan yahay.',
  'Mag / Diya': 'Waxa dhacay, beelaha ku lug leh, iyo heerka xalka hadda marayo.',
  'Khilaaf': 'Murannada, cidda ku lug leh, iyo waxa aad rajaynayso in wadatashi lagu xalliyo.',
  'Kale': 'Maxaa dhacay, goorma, maxaad u baahan tahay, iyo qiyaasta kharashka.',
};
const CONTACT = [['wac', 'Wac'], ['whatsapp', 'WhatsApp'], ['sms', 'SMS']];
const STEPS = ['Nooca', 'Xaaladda', 'Xiriirka', 'Hubi'];
const DRAFT = 'fiqi-help-draft';

const digits = (s) => String(s || '').replace(/\D/g, '');
const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(s).trim());
const blank = () => ({ category: '', urgency: 'caadi', description: '', household_size: '', village: '', district: '', country: current() || '',
  for_other: false, subject_name: '', relation: '', full_name: '', phone: '', contact_pref: 'wac', email: '', consent: false });

let S = blank();
let step = 0;
try { const d = JSON.parse(sessionStorage.getItem(DRAFT) || 'null'); if (d && typeof d === 'object') S = { ...S, ...d, consent: false }; } catch { /* no storage */ }
const keep = () => { try { sessionStorage.setItem(DRAFT, JSON.stringify(S)); } catch { /* ignore */ } };
const forget = () => { try { sessionStorage.removeItem(DRAFT); } catch { /* ignore */ } };
if (S.country == null) S.country = current() || '';

/* -------------------------------------------------------------- pieces */

const field = (label, input, hint, opt) => el('label', { className: 'hp-field' },
  el('span', {}, label, opt ? el('em', { className: 'hp-opt', textContent: ' · ikhtiyaari' }) : null), input, hint ? el('small', { textContent: hint }) : null);

function bind(input, key, cast = (v) => v) {
  input.value = S[key] ?? '';
  input.addEventListener('input', () => { S[key] = cast(input.value); keep(); });
  return input;
}

function radios(label, opts, key, cls = 'hp-seg', onPick) {
  const g = el('div', { className: cls, role: 'radiogroup', 'aria-label': label }, opts.map(([v, l]) => {
    const b = el('button', { type: 'button', role: 'radio', 'aria-checked': String(S[key] === v), textContent: l });
    b.addEventListener('click', () => {
      S[key] = v; keep();
      for (const x of g.children) x.setAttribute('aria-checked', String(x === b));
      onPick?.(v);
    });
    return b;
  }));
  // arrow keys move between options, as in a native radio group
  g.addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    const list = [...g.children]; const i = list.indexOf(document.activeElement);
    if (i < 0) return;
    e.preventDefault();
    const n = list[(i + (e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1) + list.length) % list.length];
    n.focus(); n.click();
  });
  return g;
}

function progress() {
  return el('ol', { className: 'hp-prog', 'aria-label': `Tallaabada ${step + 1} ee ${STEPS.length}` }, STEPS.map((s, i) =>
    el('li', { className: i < step ? 'done' : i === step ? 'now' : '', 'aria-current': i === step ? 'step' : null },
      el('span', { className: 'hp-prog-n' }, i < step ? svg('<path d="m5 12.5 4.5 4.5L19 7.5"/>', 14) : String(i + 1)),
      el('span', { className: 'hp-prog-l', textContent: s }))));
}

const errBox = () => el('p', { className: 'hp-err', role: 'alert', hidden: true });
const fail = (box, text, focus) => { box.textContent = text; box.hidden = false; focus?.focus?.(); return false; };

/* --------------------------------------------------------------- steps */

function stepWhat(err) {
  const tiles = el('div', { className: 'hp-cats', role: 'radiogroup', 'aria-label': 'Nooca caawimaadda' }, CATS.map(([name, hint, d]) => {
    const b = el('button', { type: 'button', className: 'hp-cat', role: 'radio', 'aria-checked': String(S.category === name) },
      el('span', { className: 'hp-cat-ic' }, svg(d)), el('b', { textContent: name }), el('small', { textContent: hint }));
    b.addEventListener('click', () => {
      S.category = name; keep(); err.hidden = true;
      for (const x of tiles.children) x.setAttribute('aria-checked', String(x === b));
    });
    return b;
  }));
  const urgNote = el('p', { className: 'hp-note-s' });
  const setNote = (v) => { urgNote.textContent = v === 'degdeg' ? 'Degdeg: nolol, caafimaad ama hoy khatar ku jira, aas, ama wax aan sugi karin dhowr maalmood. Kuwan ayaa marka hore la eegaa.' : 'Caadi: baahi run ah oo sugi karta toddobaad gudihiis.'; urgNote.classList.toggle('hp-note-urgent', v === 'degdeg'); };
  setNote(S.urgency);
  return {
    body: [
      el('fieldset', {}, el('legend', { textContent: 'Maxaad u baahan tahay?' }), tiles),
      el('fieldset', {}, el('legend', { textContent: 'Intee bay degdeg tahay?' }),
        radios('Degdegga', [['caadi', 'Caadi'], ['degdeg', 'Degdeg']], 'urgency', 'hp-seg hp-seg-urg', setNote), urgNote),
    ],
    check: () => S.category ? true : fail(err, 'Dooro nooca caawimaadda aad u baahan tahay.', tiles.firstChild),
  };
}

function stepSituation(err) {
  const desc = bind(el('textarea', { rows: 6, maxLength: 3000, placeholder: 'Maxaa dhacay? Maxaad u baahan tahay? Ma jiraa cid kale oo hore u caawisay?' }), 'description');
  const count = el('small', { className: 'hp-count' });
  const meter = el('span', { className: 'hp-meter' }, el('i'));
  const upd = () => {
    const n = desc.value.trim().length;
    count.textContent = `${desc.value.length} / 3000`;
    meter.firstChild.style.width = `${Math.min(100, n / 2.4)}%`;
    meter.dataset.level = n < 10 ? 'low' : n < 120 ? 'mid' : 'ok';
    meter.title = n < 10 ? 'Aad u gaaban' : n < 120 ? 'Wax yar ku dar' : 'Fiican';
  };
  desc.addEventListener('input', upd); upd();
  const size = bind(el('input', { type: 'number', min: 1, max: 100, inputMode: 'numeric', placeholder: 'Tusaale: 6' }), 'household_size');
  const village = bind(el('input', { maxLength: 160, autocomplete: 'address-level3' }), 'village');
  const district = bind(el('input', { maxLength: 160, autocomplete: 'address-level1' }), 'district');
  // Which country the help is needed in: that country's branch handles the request.
  const opts = (rows) => [...rows.map((c) => el('option', { value: c.code, textContent: c.name })), el('option', { value: '', textContent: 'Dal kale' })];
  const country = el('select', { autocomplete: 'country' }, opts(Object.entries(FALLBACK).map(([code, [name]]) => ({ code, name }))));
  bind(country, 'country');
  const examples = () => {
    const so = !S.country || S.country === 'SO';
    village.placeholder = so ? 'Tusaale: Buurtinle' : 'Magaalada';
    district.placeholder = so ? 'Tusaale: Nugaal' : 'Xaafadda / gobolka';
  };
  country.addEventListener('input', examples); examples();
  countries().then((rows) => { country.replaceChildren(...opts(rows)); country.value = S.country || ''; });
  return {
    body: [
      el('fieldset', {}, el('legend', { textContent: 'Sharax xaaladda' }),
        el('div', { className: 'hp-prompt' }, svg('<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/>', 18),
          el('span', {}, el('b', { textContent: `${S.category || 'Codsiga'}: ` }), PROMPTS[S.category] || PROMPTS.Kale)),
        el('div', { className: 'hp-field' }, desc, el('div', { className: 'hp-desc-foot' }, meter, count))),
      el('fieldset', {}, el('legend', { textContent: 'Xaggee, imisa qof?' }),
        field('Dalka caawimaadda loo baahan yahay', country, 'Laanta Fiqi Group ee dalkaas ayaa eegaysa codsiga'),
        el('div', { className: 'hp-two' }, field('Tuulada / magaalada', village, null, true), field('Gobolka / degmada', district, null, true)),
        el('div', { className: 'hp-two' }, field('Imisa qof ayaa qoyska ku jira?', size, 'Dadka aad masuulka ka tahay', true), el('span'))),
    ],
    check: () => {
      if (desc.value.trim().length < 10) return fail(err, 'Wax yar ka sheeg xaaladda (ugu yaraan 10 xaraf).', desc);
      if (size.value && !(Number.isInteger(Number(size.value)) && Number(size.value) >= 1 && Number(size.value) <= 100)) return fail(err, 'Tirada qoysku waa inay noqotaa 1 ilaa 100.', size);
      return true;
    },
  };
}

function stepContact(err) {
  const subject = bind(el('input', { maxLength: 160, placeholder: 'Magaca qofka' }), 'subject_name');
  const relation = bind(el('input', { maxLength: 60, placeholder: 'Tusaale: hooyaday, deris, ardaygayga' }), 'relation');
  const other = el('div', { className: 'hp-other', hidden: !S.for_other },
    el('div', { className: 'hp-two' }, field('Magaca qofka caawimaadda u baahan', subject), field('Xiriirkiina', relation, null, true)),
    el('p', { className: 'hp-note-s', textContent: 'Adiga ayaa lagu soo wacayaa. Hubi in qofku oggol yahay in xogtiisa la soo diro.' }));
  const who = radios('Codsigu yuu u yahay?', [[false, 'Naftayda / qoyskayga'], [true, 'Qof kale']].map(([v, l]) => [v, l]), 'for_other', 'hp-seg',
    (v) => { other.hidden = !v; if (v) subject.focus(); });
  const name = bind(el('input', { autocomplete: 'name', maxLength: 160 }), 'full_name');
  const phone = bind(el('input', { type: 'tel', inputMode: 'tel', autocomplete: 'tel', maxLength: 32, placeholder: phonePlaceholder(current()) }), 'phone');
  const email = bind(el('input', { type: 'email', inputMode: 'email', autocomplete: 'email', maxLength: 254, placeholder: 'magac@tusaale.com' }), 'email');
  return {
    body: [
      el('fieldset', {}, el('legend', { textContent: 'Codsigu yuu u yahay?' }), who, other),
      el('fieldset', {}, el('legend', { textContent: 'Sidee laguula soo xiriiraa?' }),
        el('div', { className: 'hp-two' }, field(S.for_other ? 'Magacaaga (codsadaha)' : 'Magacaaga', name), field('Taleefankaaga', phone, 'Lambar shaqaynaya — 4-ta lambar ee dambe ayaad ku eegaysaa xaaladda')),
        el('div', { className: 'hp-field' }, el('span', { textContent: 'Habka aad door bidayso' }), radios('Habka xiriirka', CONTACT, 'contact_pref')),
        field('Iimaylkaaga', email, 'Haddii aad geliso, waxaad helaysaa xaqiijin iyo ogeysiis marka go’aan la gaaro', true)),
    ],
    check: () => {
      if (S.for_other && subject.value.trim().length < 2) return fail(err, 'Geli magaca qofka caawimaadda u baahan.', subject);
      if (name.value.trim().length < 2) return fail(err, 'Geli magacaaga.', name);
      const d = digits(phone.value);
      if (d.length < 7 || d.length > 15) return fail(err, 'Geli taleefan sax ah (7–15 lambar) si laguula soo xiriiro.', phone);
      if (email.value.trim() && !isEmail(email.value)) return fail(err, 'Iimaylku sax ma aha — sax ama ka tag madhan.', email);
      return true;
    },
  };
}

/** Exactly what will be sent, grouped as the portal shows it. */
function summary(editable) {
  const pref = Object.fromEntries(CONTACT)[S.contact_pref] || 'Wac';
  const sec = (title, to, rows) => el('section', { className: 'hp-sum-sec' },
    el('header', {}, el('h3', { textContent: title }),
      editable ? el('button', { type: 'button', className: 'hp-link', on: { click: () => go(to) } }, svg('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m14 6 4 4"/>', 15), 'Wax ka beddel') : null),
    el('dl', {}, rows.filter(([, v]) => v !== null).map(([k, v]) => [el('dt', { textContent: k }), el('dd', { textContent: v === '' ? '—' : v })])));
  return el('div', { className: 'hp-sum' },
    sec('Nooca', 0, [['Caawimaadda', S.category], ['Degdeg', S.urgency === 'degdeg' ? 'Degdeg' : 'Caadi']]),
    sec('Xaaladda', 1, [['Sharaxaadda', S.description.trim()], ['Goobta', [S.village, S.district].map((x) => x.trim()).filter(Boolean).join(', ')], ['Dalka', nameOf(S.country || null)],
      ['Qoyska', S.household_size ? `${Number(S.household_size)} qof` : '']]),
    sec('Xiriirka', 2, [
      ['Loo codsaday', S.for_other ? `${S.subject_name.trim()}${S.relation.trim() ? ` (${S.relation.trim()})` : ''}` : 'Naftayda / qoyskayga'],
      ['Codsadaha', S.full_name.trim()], ['Taleefan', S.phone.trim()], ['Habka xiriirka', pref], ['Iimayl', S.email.trim()]]));
}

function stepReview(err) {
  const consent = el('input', { type: 'checkbox', checked: S.consent });
  consent.addEventListener('change', () => { S.consent = consent.checked; err.hidden = true; });
  return {
    body: [
      el('p', { className: 'hp-review-lede', textContent: 'Hubi in wax walba sax yihiin. Sidan oo kale ayuu guddigu u arkayaa codsigaaga.' }),
      summary(true),
      el('label', { className: 'hp-check hp-consent' }, consent,
        el('span', {}, 'Waxaan oggolahay in guddiga Fiqi Group ay akhriyaan xogtan, ila soo xiriiraan, oo ay u isticmaalaan go’aanka caawimaadda oo keliya. ',
          el('a', { href: 'siyaasadda.html', textContent: 'Asturnaanta', target: '_blank', rel: 'noopener' }))),
    ],
    check: () => consent.checked ? true : fail(err, 'Fadlan calaamadee oggolaanshaha.', consent),
  };
}

/* -------------------------------------------------------------- wizard */

function go(i) {
  step = i;
  render();
  const top = $('codso');
  if (top && top.getBoundingClientRect().top < 0) top.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function render() {
  const err = errBox();
  const s = [stepWhat, stepSituation, stepContact, stepReview][step](err);
  const last = step === STEPS.length - 1;
  const next = el('button', { className: 'hp-btn', type: 'submit' }, last ? 'Dir codsiga' : 'Sii wad', last ? null : svg('<path d="M5 12h14M13 6l6 6-6 6"/>', 18));
  const back = step > 0 ? el('button', { className: 'hp-btn hp-btn-sec', type: 'button', on: { click: () => go(step - 1) } }, svg('<path d="M19 12H5M11 18l-6-6 6-6"/>', 18), 'Dib') : el('span');

  const form = el('form', { className: 'hp-form hp-request', noValidate: true },
    el('div', { className: 'hp-step-h' },
      el('span', { className: 'hp-step-k', textContent: `Tallaabada ${step + 1} / ${STEPS.length}` }),
      el('h3', { textContent: ['Maxaad u baahan tahay?', 'Xaaladda', 'Xiriirka', 'Hubi oo dir'][step] })),
    s.body, err, el('div', { className: 'hp-nav' }, back, next));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.hidden = true;
    if (!s.check()) return;
    if (!last) return go(step + 1);
    next.disabled = true; next.textContent = 'Waa la dirayaa…';
    const payload = {
      p_full_name: S.full_name.trim(), p_phone: S.phone.trim(), p_village: S.village.trim(), p_district: S.district.trim(),
      p_category: S.category, p_urgency: S.urgency, p_household_size: S.household_size ? Number(S.household_size) : null,
      p_description: S.description.trim(), p_for_someone_else: S.for_other, p_consent: S.consent,
      p_subject_name: S.for_other ? S.subject_name.trim() : null, p_relation: S.for_other ? (S.relation.trim() || null) : null,
      p_contact_pref: S.contact_pref, p_email: S.email.trim() || null, p_country: S.country || null,
    };
    const { data: ref, error } = await supabase.rpc('submit_help_request', payload);
    if (error) {
      next.disabled = false; next.textContent = 'Dir codsiga';
      const m = error.message || '';
      // The database's own Somali messages (validation, limits) are shown as they are.
      return fail(err, ['22023', '54000'].includes(error.code) ? m
        : /fetch|network|Failed/i.test(m) ? 'Internetka ayaa go’ay. Xogtaadu way kaydsan tahay — isku day mar kale.'
        : 'Codsiga lama diri karin. Hubi xogta oo isku day mar kale.');
    }
    done(ref);
  });

  $('helpForm').replaceChildren(progress(), form);
  if (step > 0) form.querySelector('input, textarea, button.hp-cat')?.focus({ preventScroll: true });
}

/* -------------------------------------------------------------- receipt */

function done(ref) {
  const sent = { ...S };
  const last4 = digits(sent.phone).slice(-4);
  const at = new Date();
  forget(); S = blank(); step = 0;

  const copy = el('button', { type: 'button', className: 'hp-btn hp-btn-sec' }, icon('copy', 16), 'Koobi tixraaca');
  copy.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(ref); copy.replaceChildren(icon('check', 16), document.createTextNode(' La koobiyeeyay')); } catch { copy.textContent = ref; }
  });
  const msg = `Tixraaca codsigayga Fiqi Group: ${ref}. Xaaladda: ${location.origin}/caawimaad.html?ref=${ref}#xaalad`;
  const again = el('button', { type: 'button', className: 'hp-link', on: { click: () => render() } }, 'Codsi kale samee');

  S = { ...sent }; // so the receipt can render the summary
  const receipt = el('div', { className: 'hp-done' },
    el('div', { className: 'hp-done-ic', 'aria-hidden': 'true' }, icon('check', 30)),
    el('h2', { textContent: 'Codsigaaga waa la helay' }),
    el('p', { textContent: sent.urgency === 'degdeg'
      ? 'Waxaa loo calaamadeeyay degdeg. Xubin guddi ayaa kula soo xiriiraysa sida ugu dhakhsaha badan — inta badan 1–2 maalmood gudahood.'
      : 'Xubin guddi ayaa eegaysa oo kula soo xiriiraysa. Inta badan waxay qaadataa toddobaad gudihiis.' }),
    el('div', { className: 'hp-ref' }, el('small', { textContent: 'Tixraacaaga' }), el('b', { textContent: ref })),
    el('p', { className: 'hp-fine', textContent: `Hayso tixraacan. Xaaladda waxaad ku eegi kartaa tixraaca iyo 4-ta lambar ee dambe ee taleefankaaga (${last4}).${sent.email ? ' Xaqiijin ayaa loo diray iimaylkaaga.' : ''}` }),
    el('div', { className: 'hp-done-acts' }, copy,
      el('a', { className: 'hp-btn hp-btn-sec', href: `https://wa.me/?text=${encodeURIComponent(msg)}`, target: '_blank', rel: 'noopener' }, icon('send', 16), 'U keydi WhatsApp'),
      el('button', { type: 'button', className: 'hp-btn hp-btn-sec', on: { click: (e) => { e.currentTarget.closest('.hp-done').querySelector('.hp-sent').open = true; window.print(); } } }, icon('download', 16), 'Daabac / PDF')),
    el('ol', { className: 'hp-next' },
      el('li', { className: 'on' }, el('b', { textContent: 'La helay' }), el('span', { textContent: soDate(at.toISOString()) })),
      el('li', {}, el('b', { textContent: 'La eego' }), el('span', { textContent: 'Xubin ayaa ku soo wacaysa' })),
      el('li', {}, el('b', { textContent: 'Go’aan' }), el('span', { textContent: 'Guddiga' })),
      el('li', {}, el('b', { textContent: 'Caawimaad' }), el('span', { textContent: 'Waa la diiwaan geliyaa' }))),
    el('details', { className: 'hp-sent' }, el('summary', { textContent: 'Waxa aad dirtay' }), summary(false)),
    again);
  S = blank();
  $('helpForm').replaceChildren(receipt);
  $('stRef').value = ref;
  $('stPhone').value = last4;
  $('codso').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/* -------------------------------------------------------------- status */

const STATUS = {
  'cusub': ['Waa la helay', 'Codsigaaga wuxuu sugayaa in la eego.'],
  'la eegayaa': ['La eegayaa', 'Xubin guddi ayaa eegaysa codsigaaga.'],
  'la ansixiyay': ['Waa la ansixiyay', 'Guddigu wuu ansixiyay. Waxaa laguula soo xiriiri doonaa sida caawimaadda loo bixinayo.'],
  'la caawiyay': ['Waa la caawiyay', 'Caawimaadda waa la bixiyay. Alle ha fududeeyo.'],
  'la diiday': ['Lama aqbalin', 'Guddigu ma aqbalin codsigan hadda. Wixii su’aal ah, nala soo xiriir.'],
  'la xiray': ['La xiray', 'Codsigan waa la xiray.'],
};

$('statusForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const out = $('statusOut');
  const ref = $('stRef').value.trim().toUpperCase();
  const last4 = digits($('stPhone').value);
  if (!/^CC-[A-F0-9]{6}$/.test(ref) || last4.length !== 4) {
    out.replaceChildren(el('p', { className: 'hp-err', textContent: 'Geli tixraac sax ah (CC-XXXXXX) iyo 4 lambar.' }));
    return;
  }
  const btn = e.submitter || $('statusForm').querySelector('button');
  btn.disabled = true;
  const { data, error } = await supabase.rpc('help_status', { p_ref: ref, p_phone_last4: last4 });
  btn.disabled = false;
  if (error || !data?.length) {
    out.replaceChildren(el('p', { className: 'hp-err', textContent: error && /fetch|network/i.test(error.message) ? 'Internetka ayaa go’ay. Isku day mar kale.' : 'Codsi lagama helin tixraacan iyo lambarradan. Hubi oo isku day mar kale.' }));
    return;
  }
  const r = data[0];
  const [title, text] = STATUS[r.status] || [r.status, ''];
  const order = ['cusub', 'la eegayaa', 'la ansixiyay', 'la caawiyay'];
  const at = order.indexOf(r.status);
  out.replaceChildren(el('div', { className: 'hp-st' + (r.status === 'la diiday' ? ' hp-st-no' : '') },
    el('b', { textContent: title }),
    el('p', { textContent: text }),
    at >= 0 ? el('ol', { className: 'hp-track' }, order.map((s, i) => el('li', { className: i <= at ? 'on' : '', textContent: STATUS[s][0] }))) : null,
    el('small', { textContent: `${r.category} · la diray ${soDate(r.created_at)} · la cusboonaysiiyay ${soDate(r.updated_at)}` })));
});

/* ---------------------------------------------------------------- start */

render();

// A link from the confirmation email: ?ref=CC-XXXXXX#xaalad
const qref = new URLSearchParams(location.search).get('ref');
if (qref && /^CC-[A-F0-9]{6}$/i.test(qref)) { $('stRef').value = qref.toUpperCase(); $('stPhone').focus({ preventScroll: true }); }

// The urgent number: the visitor's country office if it has one, else head office (js/org.js).
window.addEventListener('fiqi:org', (e) => {
  const p = e.detail.phone;
  if (p) { const a = $('urgentTel'); a.href = `tel:${p.replace(/\s/g, '')}`; a.textContent = p; }
});
