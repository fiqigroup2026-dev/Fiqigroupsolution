/**
 * Fiqi Group — public organisation details, read from org_settings, with the
 * visitor's country on top (public.countries, see js/country.js).
 *
 * The footer and the donation page show whatever an administrator has saved
 * in Dejinta → Dalalka for the visitor's country, and head office's details
 * (Dejinta → Ururka) for anything a country leaves empty. Nothing here is
 * typed into the HTML, so changing a phone number or adding a payment method
 * in the portal changes the public site at once. Empty fields are hidden
 * rather than shown blank.
 */
import { supabase } from './supabase-client.js';
import { start, current, info, onCountry, nameOf } from './country.js';

const digits = (v) => String(v || '').replace(/\D/g, '');

function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (/^(aria|data)-/.test(k)) { if (v != null && v !== false) n.setAttribute(k, String(v)); } // attributes, not properties
    else n[k] = v;
  }
  for (const k of kids) if (k != null) n.append(k);
  return n;
}

/** Head office's ways to give, as a list like a country's. */
function hqMethods(s) {
  return [
    ['mobile', 'EVC Plus', s.evc_number, 'Hormuud — dir lacagta, kadibna noo soo dir tixraaca SMS-ka.'],
    ['mobile', 'Zaad', s.zaad_number, 'Telesom'],
    ['mobile', 'Sahal', s.sahal_number, 'Golis'],
    ['mobile', 'eDahab', s.edahab_number, 'Somtel'],
    ['hawala', 'Hawaala', s.hawala_details, 'Dahabshiil, Taaj, Amal — ku habboon qurbajoogta.'],
    ['bank', 'Bangi', s.bank_details, null],
  ].filter(([, , v]) => v && String(v).trim()).map(([kind, name, details, note]) => ({ kind, name, details, note }));
}

/** Head office's details with the visitor's country on top; a country's empty fields fall back. */
function merged(s, c) {
  const own = (c?.payment_methods || []).filter((m) => m?.name && m?.details);
  return {
    ...s,
    phone: c?.phone || c?.whatsapp || s.phone,
    whatsapp: c?.whatsapp || c?.phone || s.whatsapp,
    email: c?.email || s.email,
    address: c?.address || s.address,
    contact_name: c?.contact_name || null,
    methods: own.length ? own : hqMethods(s),
    payment_note: own.length ? (c.payment_note || null) : s.payment_note,
    local: own.length > 0,
    country: c?.code || null,
  };
}

function fillChrome(s) {
  for (const a of document.querySelectorAll('[data-org-href]')) {
    const v = s[a.dataset.orgHref];
    if (v && /^https?:\/\//.test(v)) { a.href = v; a.target = '_blank'; a.rel = 'noopener'; a.hidden = false; }
  }
  for (const a of document.querySelectorAll('[data-org-wa]')) {
    const d = digits(s.whatsapp || s.phone);
    if (d) { a.href = `https://wa.me/${d}`; a.hidden = false; } else a.hidden = true;
  }
  for (const a of document.querySelectorAll('[data-org-tel]')) {
    const v = s[a.dataset.orgTel];
    if (v) { a.textContent = v; a.href = `tel:${v.replace(/\s/g, '')}`; }
  }
  for (const a of document.querySelectorAll('[data-org-mail]')) {
    const v = s[a.dataset.orgMail];
    const row = document.querySelector(`[data-org-row="${a.dataset.orgMail}"]`);
    if (v) { a.textContent = v; a.href = `mailto:${v}`; if (row) row.hidden = false; }
    else if (row) row.hidden = true;
  }
  for (const n of document.querySelectorAll('[data-org-text]')) {
    const v = s[n.dataset.orgText];
    const row = document.querySelector(`[data-org-row="${n.dataset.orgText}"]`);
    if (v) { n.textContent = v; if (row) row.hidden = false; }
    else if (row) row.hidden = true;
  }
}

/** The donation page's "how to send money" cards. */
function fillPayments(s) {
  const box = document.getElementById('payMethods');
  if (!box) return;

  const where = document.getElementById('payWhere');
  if (where) {
    where.hidden = !s.country;
    where.textContent = s.country
      ? (s.local ? `Hababka lagu bixiyo ${nameOf(s.country)}` : `${nameOf(s.country)}: weli lambarro gaar ah lama gelin — kuwan xafiiska dhexe ayaa shaqeeya`)
      : '';
  }

  if (!s.methods.length) {
    box.replaceChildren(el('div', { className: 'card2', style: 'text-align:center;padding:40px 26px;grid-column:1/-1' },
      el('h3', { textContent: 'Lambarrada lacag-bixinta weli lama daabicin', style: 'margin-top:0' }),
      el('p', { textContent: 'Si aad lacag u dirto, nala soo xiriir — waxaan kuu sheegaynaa habka saxda ah. Ha u dirin lacag lambar aan ururku si toos ah kuu siin.' }),
      (s.whatsapp || s.phone)
        ? el('a', { className: 'sh-btn sh-cta', href: `https://wa.me/${digits(s.whatsapp || s.phone)}?text=${encodeURIComponent('Asc, waxaan doonayaa inaan deeq bixiyo. Sideen lacagta u diraa?')}`, target: '_blank', rel: 'noopener', textContent: 'Weydii WhatsApp', style: 'margin-top:18px' })
        : null));
  } else {
    box.replaceChildren(...s.methods.map((m) => el('article', { className: 'card2' },
      el('div', { className: 'card-ic' }, el('b', { textContent: m.name.slice(0, 1), style: 'font-family:Spectral,Georgia,serif;font-size:19px' })),
      el('h3', { textContent: m.name }),
      m.note ? el('p', { textContent: m.note }) : null,
      el('p', { style: 'margin-top:12px;font-weight:600;color:var(--ink);white-space:pre-line;font-variant-numeric:tabular-nums', textContent: m.details }))));
  }

  const note = document.getElementById('payNote');
  if (note) { note.textContent = s.payment_note || ''; note.hidden = !s.payment_note; }
}

let settings = null;

async function paint() {
  if (!settings) return;
  const s = merged(settings, await info(current()));
  fillChrome(s);
  fillPayments(s);
  window.dispatchEvent(new CustomEvent('fiqi:org', { detail: s }));
}

(async () => {
  start();
  onCountry(paint);
  const { data: s, error } = await supabase.from('org_settings').select('*').eq('id', 1).maybeSingle();
  if (error || !s) return;
  settings = s;
  paint();
})();
