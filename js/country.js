/**
 * Fiqi Group — the visitor's country.
 *
 * The site tailors three things to it: the ways to give (and the numbers to
 * send to), the contact person / WhatsApp, and which campaigns and news come
 * first. Head office's details (org_settings) fill any gap a country leaves.
 *
 * How the country is found, in order:
 *  1. the browser's location (GPS / Wi-Fi), if the visitor already allowed it;
 *  2. the device's time zone (Africa/Nairobi → Kenya), which needs no permission —
 *     shown as one slim line with "Beddel" (change), so a wrong guess is one tap away;
 *  3. otherwise a short question: use my location, or choose.
 * A position is matched to a country right here (js/geo.js) and never leaves the
 * device; only the two-letter result is kept, in localStorage. The visitor can
 * always pick the country by hand instead.
 */
import { supabase } from './supabase-client.js';
import { countryAt } from './geo.js';

const KEY = 'fiqi.country.v1';
const ASKED = 'fiqi.country.asked';
const REFRESH_MS = 7 * 24 * 3600e3;   // re-check a GPS country weekly (people travel)

/** Names and dialling codes, so labels work before the list has loaded. Same as public.countries. */
export const FALLBACK = {
  SO: ['Soomaaliya', '252'], DJ: ['Jabuuti', '253'], ET: ['Itoobiya', '251'], KE: ['Kenya', '254'], UG: ['Uganda', '256'],
  AE: ['Imaaraadka Carabta', '971'], SA: ['Sacuudi Carabiya', '966'], QA: ['Qadar', '974'], TR: ['Turkiga', '90'],
  GB: ['Ingiriiska', '44'], SE: ['Iswiidhan', '46'], NO: ['Noorweey', '47'], DK: ['Denmark', '45'], FI: ['Finland', '358'],
  NL: ['Holland', '31'], DE: ['Jarmalka', '49'], US: ['Maraykanka', '1'], CA: ['Kanada', '1'], AU: ['Awstaraaliya', '61'],
};

/* -------------------------------------------------------------- state */

function read() {
  try { const v = JSON.parse(localStorage.getItem(KEY) || 'null'); return v && typeof v === 'object' ? v : null; }
  catch { return null; }
}

/** The visitor's country code, or null (not chosen yet, or a country we don't list). */
export const current = () => read()?.code || null;
/** Has the visitor settled it (by GPS or by hand), even as "another country"? */
export const settled = () => !!read();

export function setCountry(code, how = 'manual') {
  const c = code && FALLBACK[code] ? code : (code && list?.some((x) => x.code === code) ? code : null);
  try { localStorage.setItem(KEY, JSON.stringify({ code: c, how, at: Date.now() })); } catch { /* private mode: this visit only */ }
  memo = c;
  window.dispatchEvent(new CustomEvent('fiqi:country', { detail: { code: c, how } }));
  return c;
}
let memo = current();

/** Run cb now and whenever the country changes. */
export function onCountry(cb) {
  window.addEventListener('fiqi:country', (e) => cb(e.detail.code));
}

/* ------------------------------------------------------- country list */

let list = null;
let loading = null;

/** Active countries with their contacts and ways to give (public). */
export function countries() {
  loading ||= supabase.from('countries').select('*').eq('is_active', true).order('sort')
    .then(({ data, error }) => {
      if (error) console.warn('[fiqi] countries:', error.message);
      list = data?.length ? data : Object.entries(FALLBACK).map(([code, [name, dial]], i) => ({ code, name, dial_code: dial, sort: i, payment_methods: [] }));
      return list;
    });
  return loading;
}

export async function info(code = memo) {
  if (!code) return null;
  return (await countries()).find((c) => c.code === code) || null;
}

export const nameOf = (code) => list?.find((c) => c.code === code)?.name || FALLBACK[code]?.[0] || code || 'Dal kale';
export const dialOf = (code) => list?.find((c) => c.code === code)?.dial_code || FALLBACK[code]?.[1] || '';

/* -------------------------------------------------------------- helpers */

/** Rows of my country first, then rows for every country (null), then the rest — order kept within each. */
export function mineFirst(rows, key = 'country', code = memo) {
  if (!code) return rows;
  const rank = (r) => (r[key] === code ? 0 : r[key] == null ? 1 : 2);
  return rows.map((r, i) => [r, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(([r]) => r);
}

/** "+254 …" for a phone field in my country. */
export function phonePlaceholder(code = memo) {
  const d = dialOf(code || 'SO');
  return { 252: '+252 61 xxx xxxx', 254: '+254 7xx xxx xxx', 44: '+44 7xxx xxxxxx', 1: '+1 xxx xxx xxxx', 46: '+46 7x xxx xx xx' }[d] || `+${d} …`;
}

/** Digits with the country code, for wa.me and tel: — a local number gets my country's code. */
export function intlDigits(phone, code = memo) {
  let d = String(phone || '').replace(/\D/g, '').replace(/^00/, '');
  if (!d) return '';
  if (String(phone).trim().startsWith('+')) return d;
  const dial = dialOf(code || 'SO');
  if (d.startsWith(dial) && d.length > dial.length + 6) return d;
  return dial + d.replace(/^0/, '');
}

/* ------------------------------------------------------------- location */

let shapes = null;

/** Ask the browser where we are and match it to a country here, on the device. */
export function locate({ timeout = 15000 } = {}) {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) { reject(Object.assign(new Error('unsupported'), { code: 'unsupported' })); return; }
    navigator.geolocation.getCurrentPosition(async (pos) => {
      try {
        shapes ||= await fetch(new URL('../assets/geo/countries.json', import.meta.url)).then((r) => r.json());
        const code = countryAt(shapes, pos.coords.latitude, pos.coords.longitude);
        const known = code && (await countries()).some((c) => c.code === code);
        resolve(known ? code : null);
      } catch (e) { reject(e); }
    }, reject, { enableHighAccuracy: false, timeout, maximumAge: 6 * 3600e3 });
  });
}

const locationError = (e) => (e?.code === 1 ? 'Goobta lama oggolaan. Dooro dalkaaga liiska hoose.'
  : e?.code === 'unsupported' ? 'Browser-kani goob ma bixiyo. Dooro dalkaaga liiska hoose.'
  : 'Goobta lama helin hadda. Dooro dalkaaga liiska hoose.');

async function permission() {
  try { return (await navigator.permissions?.query({ name: 'geolocation' }))?.state || 'prompt'; }
  catch { return 'prompt'; }
}

/* ------------------------------------------------------------ the picker */

function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (/^(aria|data)-/.test(k)) { if (v != null && v !== false) n.setAttribute(k, String(v)); } // attributes, not properties
    else n[k] = v;
  }
  for (const k of kids.flat()) if (k != null && k !== false) n.append(k);
  return n;
}
const pin = () => {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 20 20'); s.setAttribute('width', '16'); s.setAttribute('height', '16'); s.setAttribute('fill', 'none'); s.setAttribute('aria-hidden', 'true');
  s.innerHTML = '<path d="M10 17.5s-5.5-4.2-5.5-9a5.5 5.5 0 0 1 11 0c0 4.8-5.5 9-5.5 9Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><circle cx="10" cy="8.4" r="2.1" stroke="currentColor" stroke-width="1.6"/>';
  return s;
};

/** The "Dalkaaga" dialog: use my location, or choose. */
export async function openPicker() {
  const rows = await countries();
  const status = el('p', { className: 'cn-status', role: 'status' });
  const gps = el('button', { type: 'button', className: 'sh-btn sh-cta cn-gps' }, pin(), 'Isticmaal goobtayda');
  const choose = (code, how) => { setCountry(code, how); dlg.close(); };
  gps.addEventListener('click', async () => {
    gps.disabled = true; status.textContent = 'Goobta ayaa la raadinayaa…';
    try {
      const code = await locate();
      status.textContent = code ? `Waxaad joogtaa ${nameOf(code)}.` : 'Waxaad joogtaa dal aanan weli liiska ku darin — waxaan ku tusaynaa macluumaadka guud.';
      setTimeout(() => choose(code, 'gps'), 900);
    } catch (e) { status.textContent = locationError(e); gps.disabled = false; }
  });

  const now = memo;
  const opt = (code, name, sub) => el('button', { type: 'button', className: 'cn-opt' + (code === now && settled() ? ' is-on' : ''), onclick: () => choose(code, 'manual') },
    el('span', { className: 'cn-code', textContent: code || '··' }), el('span', {}, el('b', { textContent: name }), sub ? el('small', { textContent: sub }) : null));

  const dlg = el('dialog', { className: 'cn-dlg', 'aria-labelledby': 'cnTitle' },
    el('form', { method: 'dialog', className: 'cn-in' },
      el('button', { className: 'cn-x', value: 'close', 'aria-label': 'Xir', textContent: '×' }),
      el('h2', { id: 'cnTitle', textContent: 'Dalkaaga' }),
      el('p', { className: 'cn-lead', textContent: 'Waxaan kuu tusaynaa hababka lacag-bixinta, lambarrada xiriirka iyo ololeyaasha dalkaaga.' }),
      gps, status,
      el('p', { className: 'cn-note', textContent: 'Goobtaada waxaa lagu xisaabiyaa qalabkaaga oo keliya — nalama soo diro, lamana kaydiyo. Waxaa la xasuustaa dalka oo keliya.' }),
      el('div', { className: 'cn-list' },
        rows.map((c) => opt(c.code, c.name, c.code === 'SO' ? 'Xafiiska dhexe' : null)),
        opt(null, 'Dal kale', 'Macluumaadka guud'))));
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
}

/* ---------------------------------------------------- first-visit prompt */

/** The device's time zone → one of our countries. Needs no permission and sends nothing
 *  anywhere: Intl reads the phone's own setting. North America is split by zone. */
const ZONES = {
  'Africa/Mogadishu': 'SO', 'Africa/Djibouti': 'DJ', 'Africa/Addis_Ababa': 'ET', 'Africa/Nairobi': 'KE', 'Africa/Kampala': 'UG',
  'Asia/Dubai': 'AE', 'Asia/Riyadh': 'SA', 'Asia/Qatar': 'QA', 'Europe/Istanbul': 'TR', 'Europe/London': 'GB',
  'Europe/Stockholm': 'SE', 'Europe/Oslo': 'NO', 'Europe/Copenhagen': 'DK', 'Europe/Helsinki': 'FI',
  'Europe/Amsterdam': 'NL', 'Europe/Berlin': 'DE',
};
const CANADA = /^America\/(Toronto|Vancouver|Edmonton|Winnipeg|Halifax|Regina|St_Johns|Moncton|Montreal|Calgary|Whitehorse|Yellowknife|Iqaluit|Glace_Bay|Goose_Bay|Swift_Current|Dawson_Creek|Fort_Nelson|Rankin_Inlet|Resolute|Cambridge_Bay|Inuvik|Atikokan|Blanc-Sablon|Creston|Dawson|Rainy_River|Thunder_Bay|Nipigon)$/;
const US = /^(America\/(New_York|Chicago|Denver|Los_Angeles|Phoenix|Anchorage|Detroit|Boise|Juneau|Sitka|Nome|Adak|Metlakatla|Yakutat|Menominee|Indiana\/.+|Kentucky\/.+|North_Dakota\/.+)|Pacific\/Honolulu)$/;
export function zoneCountry() {
  let tz = '';
  try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { return null; }
  if (ZONES[tz]) return ZONES[tz];
  if (CANADA.test(tz)) return 'CA';
  if (US.test(tz)) return 'US';
  if (/^Australia\//.test(tz)) return 'AU';
  return null;
}

/** A guessed country is shown in one line, with "change" — not a question that covers the page. */
function guessed(code) {
  if (document.querySelector('.cn-ask')) return;
  const close = () => { try { sessionStorage.setItem(ASKED, '1'); } catch { /* ignore */ } box.remove(); };
  const box = el('aside', { className: 'cn-ask cn-ask-slim', 'aria-label': 'Dalkaaga' },
    pin(),
    el('span', { className: 'cn-ask-t' }, 'Waxaan kuu tusaynaa macluumaadka ', el('b', { textContent: nameOf(code) })),
    el('button', { type: 'button', className: 'cn-ask-change', textContent: 'Beddel', onclick: () => { close(); openPicker(); } }),
    el('button', { type: 'button', className: 'cn-x', 'aria-label': 'Xir', textContent: '×', onclick: close }));
  document.body.append(box);
}

function banner() {
  if (document.querySelector('.cn-ask')) return;
  try { if (sessionStorage.getItem(ASKED)) return; } catch { /* ignore */ }
  const close = () => { try { sessionStorage.setItem(ASKED, '1'); } catch { /* ignore */ } box.remove(); };
  const status = el('span', { className: 'cn-ask-s', role: 'status' });
  const use = el('button', { type: 'button', className: 'sh-btn sh-cta' }, pin(), 'Isticmaal goobtayda');
  use.addEventListener('click', async () => {
    use.disabled = true; status.textContent = 'Waa la raadinayaa…';
    try { setCountry(await locate(), 'gps'); box.remove(); }
    catch (e) { status.textContent = locationError(e).replace(' liiska hoose', ''); use.disabled = false; }
  });
  const box = el('aside', { className: 'cn-ask', 'aria-label': 'Dalkaaga' },
    el('div', { className: 'cn-ask-t' },
      el('b', { textContent: 'Ma ku tusnaa macluumaadka dalkaaga?' }),
      el('span', { textContent: 'Hababka deeqda, lambarrada iyo ololeyaasha meesha aad joogto.' }), status),
    el('div', { className: 'cn-ask-a' }, use,
      el('button', { type: 'button', className: 'sh-btn sh-ghost', textContent: 'Dooro dal', onclick: () => { close(); openPicker(); } }),
      el('button', { type: 'button', className: 'cn-x', 'aria-label': 'Xir', textContent: '×', onclick: close })));
  document.body.append(box);
}

/** Header/drawer buttons show the country and open the picker. */
export function wireButtons() {
  const paint = () => {
    for (const b of document.querySelectorAll('[data-country-btn]')) {
      const code = memo;
      b.hidden = false;
      b.replaceChildren(pin(), el('span', { className: 'cn-btn-t', textContent: b.dataset.countryBtn === 'long' ? `Dalkaaga: ${settled() ? nameOf(code) : 'dooro'}` : (code || 'Dal') }));
      b.title = settled() ? `Dalkaaga: ${nameOf(code)} — beddel` : 'Dooro dalkaaga';
      b.onclick = () => openPicker();
    }
  };
  paint();
  onCountry(paint);
  countries().then(paint);
}

/** On every page: use the saved country, refresh it quietly, or ask once. */
export async function start() {
  wireButtons();
  const s = read();
  const state = 'geolocation' in navigator ? await permission() : 'denied';
  if (s) {
    if (s.how === 'gps' && Date.now() - (s.at || 0) > REFRESH_MS && state === 'granted') {
      locate().then((c) => setCountry(c, 'gps')).catch(() => {});
    }
    return;
  }
  if (state === 'granted') {
    try { setCountry(await locate(), 'gps'); return; } catch { /* fall through to asking */ }
  }
  // Most visitors can be placed from their phone's time zone, with no permission prompt.
  const tz = zoneCountry();
  if (tz && (await countries()).some((c) => c.code === tz)) { setCountry(tz, 'tz'); guessed(tz); return; }
  banner();
}
