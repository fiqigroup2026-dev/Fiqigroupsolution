/**
 * Fiqi Group — community events on the website (events_public), the
 * visitor's country first. "Waan imanayaa" uses the same anonymous id as
 * reactions (one per browser) and an optional first name the organisers
 * see. A website can't remind anyone, so "Ku dar kalandarka" downloads an
 * .ics file — the phone's or computer's own calendar then reminds them.
 */
import { supabase } from './supabase-client.js';
import { mineFirst, nameOf, onCountry } from './country.js';
import { LATER, busyHere, onLive } from './live.js';

const box = document.getElementById('events');
const KIND = { kulan: 'Kulan bulsho', tababar: 'Tababar', xaflad: 'Xaflad', duco: 'Duco', mutadawac: 'Maalin mutadawac', kale: 'Munaasabad' };
const MON = ['JAN', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'LUL', 'OGO', 'SEP', 'OKT', 'NOF', 'DIS'];
const DAYS = ['Axad', 'Isniin', 'Talaado', 'Arbaco', 'Khamiis', 'Jimce', 'Sabti'];

const store = (k, v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem(k) || 'null'); localStorage.setItem(k, JSON.stringify(v)); } catch { return null; } return v; };
function voter() {
  let v = store('fiqi.voter');
  if (!v) { v = crypto.randomUUID ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) => (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16)); store('fiqi.voter', v); }
  return v;
}
const going = () => store('fiqi.rsvp') || {};

function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (/^(aria|data)-/.test(k)) { if (v != null && v !== false) n.setAttribute(k, String(v)); } // attributes, not properties
    else n[k] = v;
  }
  for (const k of kids.flat()) if (k != null && k !== false) n.append(k);
  return n;
}
const end = (e) => new Date(e.ends_at || new Date(new Date(e.starts_at).getTime() + 3 * 3600e3));
const hm = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

/** A calendar file with a reminder two hours before. */
function ics(e) {
  const z = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const esc = (s) => String(s || '').replace(/[\\,;]/g, (c) => `\\${c}`).replace(/\n/g, '\\n');
  const text = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Fiqi Group//Munaasabado//SO', 'BEGIN:VEVENT',
    `UID:${e.id}@fiqigroup.org`, `DTSTAMP:${z(new Date())}`, `DTSTART:${z(new Date(e.starts_at))}`, `DTEND:${z(end(e))}`,
    `SUMMARY:${esc(e.title)}`, e.location ? `LOCATION:${esc(e.location)}` : null,
    `DESCRIPTION:${esc([e.description, e.online_url].filter(Boolean).join('\n'))}`, e.online_url ? `URL:${e.online_url}` : null,
    'BEGIN:VALARM', 'TRIGGER:-PT2H', 'ACTION:DISPLAY', `DESCRIPTION:${esc(e.title)}`, 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR'].filter(Boolean).join('\r\n');
  const a = el('a', { href: URL.createObjectURL(new Blob([text], { type: 'text/calendar' })), download: `fiqi-${e.id.slice(0, 8)}.ics` });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}

function card(e) {
  const d = new Date(e.starts_at);
  const over = end(e) < new Date();
  const count = el('span', { className: 'ev-going', textContent: e.going ? `${e.going} ayaa imanaya` : '' });
  const act = el('div', { className: 'ev-act' });
  const paint = () => {
    const mine = going()[e.id];
    if (over) { act.replaceChildren(el('span', { className: 'ev-kind', textContent: 'Waa dhammaatay' })); return; }
    const full = e.capacity != null && e.going >= e.capacity && !mine;
    const name = el('input', { placeholder: 'Magacaaga hore (ikhtiyaari)', maxLength: 80, 'aria-label': 'Magacaaga hore' });
    const yes = el('button', { type: 'button', className: 'sh-btn sh-cta', textContent: 'Waan imanayaa' });
    const no = el('button', { type: 'button', className: 'sh-btn sh-ghost', textContent: 'Ma imanayo' });
    const cal = el('button', { type: 'button', className: 'sh-btn sh-ghost', textContent: 'Ku dar kalandarka', onclick: () => ics(e) });
    const send = async (on) => {
      yes.disabled = no.disabled = true;
      const { data, error } = await supabase.rpc('rsvp', { p_event: e.id, p_voter: voter(), p_on: on, p_name: on ? name.value.trim() || null : null });
      yes.disabled = no.disabled = false;
      if (error) { count.textContent = /buuxsantay/.test(error.message) ? 'Boosaskii way buuxsameen.' : 'Lama diri karin — isku day mar kale.'; return; }
      e.going = Number(data);
      const all = going(); if (on) all[e.id] = Date.now(); else delete all[e.id]; store('fiqi.rsvp', all);
      count.textContent = e.going ? `${e.going} ayaa imanaya` : '';
      paint();
      if (on) ics(e);
    };
    yes.onclick = () => send(true);
    no.onclick = () => send(false);
    act.replaceChildren(...(mine ? [el('b', { textContent: '✓ Waad imanaysaa' }), cal, no]
      : full ? [el('span', { className: 'ev-kind', textContent: 'Boosaskii way buuxsameen' })] : [name, yes, cal]), count);
  };
  paint();
  return el('article', { className: 'ev' },
    el('div', { className: 'ev-date', 'aria-hidden': 'true' }, el('small', { textContent: MON[d.getMonth()] }), el('b', { textContent: String(d.getDate()) })),
    el('div', {},
      el('span', { className: 'ev-kind', textContent: [KIND[e.kind] || 'Munaasabad', e.country ? nameOf(e.country) : null].filter(Boolean).join(' · ') }),
      el('h2', { textContent: e.title }),
      el('p', { className: 'ev-meta' },
        el('span', { textContent: `${DAYS[d.getDay()]} ${d.getDate()} ${MON[d.getMonth()].toLowerCase()} · ${hm(d)}` }),
        e.location ? el('a', { href: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(e.location)}`, target: '_blank', rel: 'noopener', textContent: e.location }) : null,
        e.online_url ? el('a', { href: e.online_url, target: '_blank', rel: 'noopener', textContent: 'Online' }) : null,
        e.campaign_slug ? el('a', { href: `olole.html?olole=${encodeURIComponent(e.campaign_slug)}`, textContent: e.campaign_title || 'Ololaha' }) : null),
      e.description ? el('p', { className: 'ev-desc', textContent: e.description }) : null,
      act));
}

let data = [];
let countryOn = false;

function show() {
  const now = new Date();
  const soon = mineFirst((data || []).filter((e) => end(e) >= now));
  const past = (data || []).filter((e) => end(e) < now).reverse().slice(0, 6);
  if (!soon.length && !past.length) {
    box.replaceChildren(el('div', { className: 'ev-empty' },
      el('h2', { textContent: 'Munaasabad soo socota weli ma jirto', style: 'margin-top:0' }),
      el('p', { textContent: 'Soo noqo dhawaan — ama ku soo deji app-ka Fiqi Group si laguugu sheego marka munaasabad laga sameeyo dalkaaga.' })));
    return;
  }
  box.replaceChildren(...soon.map(card), past.length ? el('h2', { textContent: 'Kuwii dhowaa', style: 'margin:18px 0 0;font-size:18px;color:var(--muted)' }) : null, ...past.map(card));
}

/** Safe to run again: a new or changed event shows without a reload. */
async function load(quiet = false) {
  const res = await supabase.from('events_public').select('*').order('starts_at', { ascending: true }).limit(100);
  if (res.error) { if (quiet) return; box.replaceChildren(el('div', { className: 'ev-empty' }, el('p', { textContent: 'Munaasabadaha lama soo dejin karin. Isku day mar kale.' }))); return; }
  data = res.data || [];
  show();
  if (!countryOn) { countryOn = true; onCountry(show); }
}

load();
onLive(['events'], () => (busyHere() ? LATER : load(true)));
