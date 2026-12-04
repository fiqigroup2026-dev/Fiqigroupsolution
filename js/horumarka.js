/**
 * Fiqi Group — Horumarka: what has been done, what is going on, what is next.
 *
 * Everything comes from the same public sources the app uses, so a change a
 * member of staff makes in the portal shows here and in the app at once:
 *   public_impact()            the headline numbers, 12 months of money, causes
 *   campaign_totals            the projects, sorted into phases with the same
 *                              rule as the database (campaign_phase)
 *   campaign_updates_public    proofs and news (photos, GPS) for the cards,
 *                              the map and the timeline
 *   wells (approved)           the wells register, on the map
 * Aggregates and public rows only — no names of givers, no phones.
 */
import { supabase } from './supabase-client.js';
import { nameOf } from './country.js';
import { photoUrl } from './updates-feed.js';
import { loadImpact, mogadishuToday as today, phaseOf } from './phase.js';
import { LATER, busyHere, onLive } from './live.js';

const $ = (id) => document.getElementById(id);
function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (/^(aria|data)-/.test(k)) { if (v != null && v !== false) n.setAttribute(k, String(v)); } // attributes, not properties
    else n[k] = v;
  }
  for (const k of kids.flat()) if (k != null && k !== false) n.append(k);
  return n;
}
const money = (n) => `$${Math.round(Number(n) || 0).toLocaleString('en-US')}`;
const short = (n) => { const v = Number(n) || 0; return v >= 1e6 ? `$${(v / 1e6).toFixed(1)}M` : v >= 1e4 ? `$${Math.round(v / 1e3)}k` : money(v); };
const MON = ['Jan', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Lul', 'Ogo', 'Sep', 'Okt', 'Nof', 'Dis'];
const soDate = (iso) => { if (!iso) return ''; const d = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso); return `${d.getDate()} ${MON[d.getMonth()]} ${d.getFullYear()}`; };
const cover = (c) => (!c.cover_url ? null : /^https?:\/\//.test(c.cover_url) ? c.cover_url : c.cover_url.startsWith('/') ? c.cover_url : photoUrl(c.cover_url));

const PHASES = [['ongoing', 'Socda'], ['completed', 'La dhammeeyay'], ['upcoming', 'Soo socda']];

/* ---------------------------------------------------------------- KPIs */
function kpis(i, camps) {
  const used = Number(i.raised) ? Math.min(100, Math.round((Number(i.spent) / Number(i.raised)) * 100)) : 0;
  const k = (label, value, sub, hl) => el('div', { className: `hr-kpi${hl ? ' hl' : ''}` }, el('small', { textContent: label }), el('b', { textContent: value }), sub ? el('span', { textContent: sub }) : null);
  const known = (v) => v != null;
  $('hrKpis').replaceChildren(...[
    k('La ururiyay', short(i.raised), `${Number(i.gifts).toLocaleString('en-US')} tabaruc`, true),
    k('La geeyay mashaariicda', `${used}%`, `${short(i.spent)} kharash la ansixiyay`),
    k('Mashaariic la dhammeeyay', String(i.projects.completed), known(i.proofs) ? `${i.proofs} caddayn sawir leh` : 'mashaariic la xiray'),
    k('Socda hadda', String(i.projects.ongoing), `${i.projects.upcoming} soo socda`),
    i.people ? k('Dad la gaaray', Number(i.people).toLocaleString('en-US'), `${i.households} qoys`) : known(i.helped) ? k('Codsiyo la caawiyay', String(i.helped), 'codsiyada caawimaadda') : null,
    known(i.wells) ? k('Ceelal la diiwaan geliyay', String(i.wells), `${i.countries} dal`) : k('Dalal', String(i.countries), 'mashaariic ka socdaan'),
  ].filter(Boolean));
}

/* -------------------------------------------------------------- phases */
let picked = null; // the tab the visitor chose; a live refresh keeps it

function phases(camps, proofsBy) {
  const by = { ongoing: [], completed: [], upcoming: [] };
  for (const c of camps) { const p = phaseOf(c); if (by[p]) by[p].push(c); }
  by.ongoing.sort((a, b) => Number(b.percent_funded || 0) - Number(a.percent_funded || 0));
  by.completed.sort((a, b) => String(b.closed_at || '').localeCompare(String(a.closed_at || '')));
  by.upcoming.sort((a, b) => String(a.starts_on).localeCompare(String(b.starts_on)));
  let cur = picked || (by.ongoing.length ? 'ongoing' : by.completed.length ? 'completed' : 'upcoming');

  const card = (c, p) => {
    const goal = Number(c.goal_amount || 0), raised = Number(c.total_raised || 0);
    const pct = goal ? Math.min(100, (raised / goal) * 100) : 0;
    const proof = proofsBy.get(c.campaign_id);
    const img = p === 'completed' && proof?.photos?.[0] ? photoUrl(proof.photos[0]) : cover(c);
    const tag = p === 'completed' ? (proof ? '✓ Caddayn la xaqiijiyay' : 'La dhammeeyay') : p === 'upcoming' ? `Wuxuu bilaabanayaa ${soDate(c.starts_on)}` : c.days_left != null ? `${c.days_left} maalmood ayaa haray` : 'Socda';
    return el('a', { className: 'hr-card', href: `olole.html?olole=${encodeURIComponent(c.slug)}` },
      el('div', { className: 'hr-card-img' }, img ? el('img', { src: img, alt: '', loading: 'lazy', decoding: 'async' }) : null, el('em', { textContent: tag })),
      el('div', { className: 'hr-card-b' },
        el('h3', { textContent: c.title }),
        el('p', { textContent: [c.category, c.location, c.country ? nameOf(c.country) : null].filter(Boolean).join(' · ') }),
        p !== 'upcoming' && goal ? el('div', { className: 'hr-bar', role: 'progressbar', ariaValueNow: String(Math.round(pct)), ariaValueMin: '0', ariaValueMax: '100', ariaLabel: `${Math.round(pct)}% yoolka` }, el('i', { style: `width:${Math.max(2, pct)}%` })) : null,
        el('p', { textContent: p === 'upcoming' ? (goal ? `Yoolka ${money(goal)}` : 'Diyaarin ayaa socota') : `${money(raised)}${goal ? ` ee ${money(goal)} · ${Math.round(pct)}%` : ''} · ${c.contributor_count || 0} tabaruc` })));
  };
  const draw = () => {
    const focused = $('hrTabs').contains(document.activeElement); // the buttons are redrawn: keep the keyboard where it was
    $('hrTabs').replaceChildren(...PHASES.map(([k, label]) => el('button', {
      type: 'button', role: 'tab', id: `tab-${k}`, ariaSelected: String(k === cur), onclick: () => { cur = k; picked = k; draw(); },
    }, label, el('i', { textContent: String(by[k].length) }))));
    $('hrTabs').querySelectorAll('[role=tab]').forEach((b) => b.setAttribute('aria-selected', String(b.id === `tab-${cur}`)));
    if (focused) $(`tab-${cur}`)?.focus();
    $('hrPhase').setAttribute('aria-labelledby', `tab-${cur}`);
    const list = by[cur];
    $('hrPhase').replaceChildren(list.length ? el('div', { className: 'hr-grid' }, list.slice(0, 12).map((c) => card(c, cur)))
      : el('p', { className: 'hr-empty', textContent: cur === 'upcoming' ? 'Mashaariicda soo socda ayaa halkan ka muuqan doona marka la qorsheeyo.' : cur === 'completed' ? 'Marka mashruuc la dhammeeyo, caddayntiisa ayaa halkan ka muuqanaysa.' : 'Hadda mashruuc socda ma jiro.' }));
  };
  draw();
}

/* -------------------------------------------------------------- charts */
function chart(months) {
  if (!months.length) return $('hrChart').replaceChildren(el('p', { className: 'hr-empty', textContent: 'Shaxda bilaha ayaa halkan ka muuqan doonta dhawaan.' }));
  const max = Math.max(1, ...months.map((m) => Math.max(Number(m.raised), Number(m.spent))));
  const table = el('table', { className: 'sr-only' }, el('caption', { textContent: 'Lacagta bil kasta' }),
    el('tr', {}, el('th', { textContent: 'Bisha' }), el('th', { textContent: 'La helay' }), el('th', { textContent: 'La bixiyay' })),
    months.map((m) => el('tr', {}, el('td', { textContent: m.month }), el('td', { textContent: money(m.raised) }), el('td', { textContent: money(m.spent) }))));
  $('hrChart').replaceChildren(
    el('div', { className: 'hr-chart', ariaHidden: 'true' }, months.map((m) => el('div', {},
      el('span', { className: 'in', style: `height:${(Number(m.raised) / max) * 100}%`, title: `${m.month}: ${money(m.raised)} la helay` }),
      el('span', { className: 'out', style: `height:${(Number(m.spent) / max) * 100}%`, title: `${m.month}: ${money(m.spent)} la bixiyay` })))),
    el('div', { className: 'hr-axis', ariaHidden: 'true' }, months.map((m, i) => el('small', { textContent: i % 2 === months.length % 2 || i === months.length - 1 ? MON[Number(m.month.slice(5)) - 1] : '' }))),
    el('div', { className: 'hr-legend' }, el('span', {}, el('i', { style: 'background:var(--mint)' }), 'La helay'), el('span', {}, el('i', { style: 'background:var(--gold-400)' }), 'La bixiyay')),
    table);
}
function causes(list) {
  const max = Math.max(1, ...list.map((c) => Number(c.spent)));
  $('hrCauses').replaceChildren(...(list.length ? list.slice(0, 8).map((c) => el('div', {},
    el('p', {}, el('span', { textContent: c.category }), el('b', { textContent: money(c.spent) })),
    el('div', { className: 'hr-bar' }, el('i', { style: `width:${Math.max(2, (Number(c.spent) / max) * 100)}%` }))))
    : [el('p', { className: 'hr-empty', textContent: 'Marka kharash la ansixiyo, halkan ayuu ka muuqanayaa.' })]));
}

/* ----------------------------------------------------------------- map */
async function map(points) {
  const box = $('hrMap');
  if (!points.length) { box.replaceChildren(el('p', { className: 'hr-empty', style: 'margin:0;border:0', textContent: 'Marka caddayn GPS leh la soo dhigo ama ceel la diiwaan geliyo, halkan ayay ka muuqanayaan.' })); return; }
  const shapes = await (await fetch('assets/geo/countries.json')).json();
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of points) { x0 = Math.min(x0, p.lon); x1 = Math.max(x1, p.lon); y0 = Math.min(y0, p.lat); y1 = Math.max(y1, p.lat); }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, w0 = Math.max(7, (x1 - x0) * 1.3), h0 = Math.max(7, (y1 - y0) * 1.3);
  const bx = [cx - w0 / 2, cy - h0 / 2, cx + w0 / 2, cy + h0 / 2];
  const k = Math.cos((cy * Math.PI) / 180), W = 640, H = Math.round(W * (h0 / (w0 * k)));
  const sx = (lon) => ((lon - bx[0]) * k / ((bx[2] - bx[0]) * k)) * W;
  const sy = (lat) => ((bx[3] - lat) / (bx[3] - bx[1])) * H;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', `Khariidad: ${points.length} goobood`);
  const add = (polys, fill) => {
    for (const poly of polys) {
      let d = '';
      for (const r of poly) {
        let a = Infinity, b = -Infinity, c = Infinity, e = -Infinity;
        for (let i = 0; i < r.length; i += 2) { a = Math.min(a, r[i]); b = Math.max(b, r[i]); c = Math.min(c, r[i + 1]); e = Math.max(e, r[i + 1]); }
        if (b < bx[0] || a > bx[2] || e < bx[1] || c > bx[3]) continue;
        for (let i = 0; i < r.length; i += 2) d += `${i ? 'L' : 'M'}${sx(r[i]).toFixed(1)} ${sy(r[i + 1]).toFixed(1)}`;
        d += 'Z';
      }
      if (!d) continue;
      const p = document.createElementNS(ns, 'path');
      p.setAttribute('d', d); p.setAttribute('fill', fill); p.setAttribute('stroke', '#c6d8cf'); p.setAttribute('stroke-width', '0.8');
      svg.append(p);
    }
  };
  add(shapes.other, '#f7fbf9');
  for (const c of Object.values(shapes.served)) add(c.polys, '#ffffff');
  const pick = $('hrPick');
  for (const pt of points) {
    const c = document.createElementNS(ns, 'circle');
    c.setAttribute('cx', sx(pt.lon).toFixed(1)); c.setAttribute('cy', sy(pt.lat).toFixed(1)); c.setAttribute('r', '7');
    c.setAttribute('fill', pt.kind === 'proof' ? '#1c3a30' : pt.kind === 'news' ? '#c2902f' : '#ffffff');
    c.setAttribute('stroke', pt.kind === 'well' ? '#1c3a30' : '#ffffff'); c.setAttribute('stroke-width', '2');
    c.setAttribute('class', 'pt'); c.setAttribute('tabindex', '0'); c.setAttribute('role', 'button'); c.setAttribute('aria-label', pt.title);
    const show = () => {
      pick.classList.add('on');
      pick.replaceChildren(el('b', { textContent: pt.title }), el('p', { style: 'margin:4px 0 0;color:var(--muted);font-size:14px', textContent: pt.sub }),
        pt.slug ? el('a', { href: `olole.html?olole=${encodeURIComponent(pt.slug)}`, textContent: 'Fur mashruuca →', style: 'display:inline-block;margin-top:6px;font-weight:600' }) : null);
    };
    c.addEventListener('click', show);
    c.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); show(); } });
    svg.append(c);
  }
  box.replaceChildren(svg);
}

/* ------------------------------------------------------------ timeline */
function timeline(camps, updates) {
  const t = today();
  const items = [];
  for (const c of camps) {
    const p = phaseOf(c);
    if (p === 'upcoming') items.push({ at: c.starts_on, cls: 'next', what: `Wuxuu bilaabanayaa: ${c.title}`, sub: c.location || c.category, slug: c.slug });
    else if (c.starts_on && c.starts_on <= t) items.push({ at: c.starts_on, cls: '', what: `Waa la bilaabay: ${c.title}`, sub: c.location || c.category, slug: c.slug });
    if (p === 'completed' && c.closed_at) items.push({ at: c.closed_at.slice(0, 10), cls: 'done', what: `Waa la dhammeeyay: ${c.title}`, sub: c.closed_note || '', slug: c.slug });
  }
  for (const u of updates.filter((x) => x.kind === 'dhammays').slice(0, 12)) items.push({ at: (u.happened_on || u.created_at).slice(0, 10), cls: 'done', what: `Caddayn: ${u.title}`, sub: u.campaign_title, slug: u.campaign_slug });
  const upcoming = items.filter((x) => x.at > t).sort((a, b) => a.at.localeCompare(b.at));
  const past = items.filter((x) => x.at <= t).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 10);
  const list = [...upcoming.slice(0, 4), ...past];
  $('hrTimeline').replaceChildren(...(list.length ? list.map((x) => el('li', { className: x.cls },
    el('time', { dateTime: x.at, textContent: `${x.at > t ? 'Soo socda · ' : ''}${soDate(x.at)}` }),
    el('div', {}, el('a', { href: `olole.html?olole=${encodeURIComponent(x.slug)}`, textContent: x.what })),
    x.sub ? el('p', { textContent: x.sub }) : null))
    : [el('li', {}, el('p', { textContent: 'Jadwalku wuxuu bilaabanayaa marka mashruuca ugu horreeya la furo.' }))]));
}

/* ---------------------------------------------------------------- load */
let mapped = false;

/** The whole page. Safe to run again: a live refresh keeps the tab and the map. */
async function load(quiet = false) {
  try {
    const [i, camps, updates, wells] = await Promise.all([
      loadImpact(supabase),
      supabase.from('campaign_totals').select('*'),
      supabase.from('campaign_updates_public').select('id, campaign_id, campaign_slug, campaign_title, kind, title, photos, happened_on, created_at, latitude, longitude').order('created_at', { ascending: false }).limit(300),
      supabase.from('wells').select('id, name, region, district, latitude, longitude').not('latitude', 'is', null).limit(1000),
    ]);
    if (!i) throw new Error('no summary');
    const rows = (camps.data || []).filter((c) => phaseOf(c) !== 'draft');
    const ups = updates.data || [];
    const proofsBy = new Map();
    for (const u of ups) if (u.kind === 'dhammays' && !proofsBy.has(u.campaign_id)) proofsBy.set(u.campaign_id, u);

    $('hrUpdated').textContent = `Si toos ah · la cusboonaysiiyay ${new Date(i.updated_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
    kpis(i, rows);
    phases(rows, proofsBy);
    chart(i.months || []);
    causes(i.causes || []);
    timeline(rows, ups);
    if (mapped) return;
    mapped = true;
    const points = [
      ...ups.filter((u) => u.latitude != null).map((u) => ({ kind: u.kind === 'dhammays' ? 'proof' : 'news', lat: u.latitude, lon: u.longitude, title: u.title, sub: u.campaign_title, slug: u.campaign_slug })),
      ...(wells.data || []).map((w) => ({ kind: 'well', lat: w.latitude, lon: w.longitude, title: w.name, sub: [w.district, w.region].filter(Boolean).join(', ') })),
    ];
    // the outlines are ~300 KB: only fetched when the map comes into view
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); map(points).catch(() => {}); } }, { rootMargin: '200px' });
    io.observe($('hrMap'));
  } catch (e) {
    console.error('[fiqi] horumarka', e);
    if (!quiet) {
      $('hrUpdated').textContent = 'Xogta lama soo dejin karin hadda — isku day mar kale.';
      $('hrKpis').replaceChildren(); // the loading placeholders go
      $('hrPhase').replaceChildren(el('p', { className: 'hr-empty', textContent: 'Mashaariicda lama soo dejin karin hadda.' }));
    }
  }
}

load();

// The page says "Si toos ah" (live): it is. A change in the portal shows here in seconds.
onLive(['campaigns', 'money', 'updates', 'wells', 'events'], () => (busyHere() ? LATER : load(true)));
