/**
 * Fiqi Group — live data on the landing page.
 *
 * Read from public, aggregate-only views; nothing here is typed into the
 * HTML. When the ledger is still empty the page says so in words instead of
 * printing "$0.00" — a row of zeros reads as "this organisation raised
 * nothing", which is the wrong message for an organisation about to start.
 */
import { supabase } from './supabase-client.js';
import { money } from './auth.js';
import { current, mineFirst, nameOf, onCountry } from './country.js';
import { loadImpact } from './phase.js';
import { LATER, busyHere, onLive } from './live.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (/^(aria|data)-/.test(k)) { if (v != null && v !== false) n.setAttribute(k, String(v)); } // attributes, not properties
    else n[k] = v;
  }
  for (const k of kids.flat()) if (k != null) n.append(k);
  return n;
};
const arrow = () => {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('width', '14'); s.setAttribute('height', '14'); s.setAttribute('viewBox', '0 0 20 20'); s.setAttribute('fill', 'none');
  s.innerHTML = '<path d="M4 10h11m0 0-4-4m4 4-4 4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>';
  return s;
};

function ago(iso) {
  if (!iso) return null;
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 864e5);
  if (d <= 0) return 'Maanta';
  if (d === 1) return 'Shalay';
  if (d < 30) return `${d} maalmood ka hor`;
  return new Date(iso).toLocaleDateString('en-GB');
}

/* ---------------------------------------------------------- ledger card */
function ledger(rows, approvedCount, lastApproved) {
  const box = $('ledgerBody');
  if (!box) return;
  const raised = rows.reduce((t, r) => t + Number(r.total_raised || 0), 0);
  const spent = rows.reduce((t, r) => t + Number(r.total_spent || 0), 0);
  const gifts = rows.reduce((t, r) => t + Number(r.contributor_count || 0), 0);

  if (!rows.length || !raised) {
    box.replaceChildren(
      el('p', { className: 'hm-ledger-empty', textContent: rows.length
        ? 'Ololaha waa furan yahay — tabaruca ugu horreeya marka la diiwaan geliyo, halkan ayuu si toos ah uga muuqanayaa.'
        : 'Diiwaanku wuxuu furmayaa marka ololaha ugu horreeya la daabaco. Lacag kasta oo timaadda iyo meesha ay tagto halkan ayay ka muuqan doontaa.' }),
      el('a', { href: 'xisaabtanka.html' }, 'Sida uu u shaqeeyo ', arrow()));
    return;
  }
  const last = [lastApproved, ...rows.map((r) => r.last_gift_at)].filter(Boolean).sort().pop();
  const big = el('div', { className: 'hm-ledger-v', textContent: money(raised) });
  if (!counted) { counted = true; countUp(big, raised); }
  box.replaceChildren(
    big,
    el('div', { className: 'hm-ledger-s', textContent: `la helay · ${gifts} tabaruc · ${rows.length} olole` }),
    el('div', { className: 'hm-ledger-rows' },
      el('div', {}, el('span', { textContent: 'Kharash la ansixiyay' }), el('b', { textContent: `${money(spent)} · ${approvedCount}` })),
      el('div', {}, el('span', { textContent: 'Haraaga' }), el('b', { textContent: money(raised - spent) })),
      last ? el('div', {}, el('span', { textContent: 'Isbeddelkii u dambeeyay' }), el('b', { textContent: ago(last) })) : null),
    el('a', { href: 'ololeyaasha.html' }, 'Eeg diiwaanka oo dhan ', arrow()));
}

let counted = false;

/** Count a money figure up from zero the first time it is seen. */
function countUp(node, value, currency) {
  if (!node || matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) return;
  const io = new IntersectionObserver(([e]) => {
    if (!e.isIntersecting) return;
    io.disconnect();
    const t0 = performance.now(), dur = 1100;
    const step = (t) => {
      const k = Math.min(1, (t - t0) / dur);
      node.textContent = money(value * (1 - Math.pow(1 - k, 3)), currency);
      if (k < 1) requestAnimationFrame(step); else node.textContent = money(value, currency);
    };
    requestAnimationFrame(step);
  }, { threshold: 0.4 });
  io.observe(node);
}

/* ---------------------------------------------------- live feed of gifts */
const initials = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0] || '').join('').toUpperCase() || '?';
const shown = new Set();
function feed(gifts, titles) {
  const box = $('liveFeed');
  if (!box || !gifts.length) return;
  const first = !shown.size;
  $('liveFeedList').replaceChildren(...gifts.map((g, i) => {
    const key = `${g.created_at}|${g.amount}|${g.display_name}`;
    const seen = shown.has(key);
    shown.add(key);
    const ded = g.dedication_name ? ` · ${({ xus: 'xuska', sharaf: 'sharafta', qurbaan: 'qurbaanka' })[g.dedication_kind] || 'sharafta'} ${g.dedication_name}` : '';
    return el('li', { style: seen && !first ? 'animation:none' : `animation-delay:${first ? i * 60 : 0}ms` },
      el('span', { className: 'hm-feed-av', textContent: g.is_anonymous ? '?' : initials(g.display_name), 'aria-hidden': 'true' }),
      el('span', {}, el('b', { textContent: g.display_name }), el('small', { textContent: `${titles[g.campaign_id] || ''}${ded} · ${ago(g.created_at)}` })),
      el('b', { textContent: money(g.amount, g.currency) }));
  }));
  box.hidden = false;
}

/* ------------------------------------------------------------ campaigns */
function campaignCard(c) {
  const raised = Number(c.total_raised || 0);
  const goal = Number(c.goal_amount || 0);
  const pct = goal ? Math.min(100, (raised / goal) * 100) : 0;
  return el('a', { className: 'hm-camp', href: `olole.html?olole=${encodeURIComponent(c.slug)}` },
    el('div', { className: 'hm-camp-img' },
      c.cover_url ? el('img', { src: c.cover_url, alt: '', loading: 'lazy' }) : null,
      el('span', { textContent: c.status === 'xiran' ? 'La xiray' : c.category })),
    el('div', { className: 'hm-camp-b' },
      c.country ? el('span', { className: 'cn-tag', textContent: nameOf(c.country) }) : null,
      el('h3', { textContent: c.title }),
      c.summary ? el('p', { textContent: c.summary }) : null,
      el('div', { className: 'hm-camp-m' },
        goal ? el('div', { className: 'hm-bar' }, el('i', { style: `width:${Math.max(1.5, pct)}%` })) : null,
        el('div', { className: 'hm-camp-f' },
          el('b', { textContent: money(raised, c.currency) }),
          el('span', { textContent: goal ? `${Math.round(pct)}% ee ${money(goal, c.currency)}` : `${c.contributor_count || 0} tabaruc` })))));
}

/** Done · going on · next — the same summary as horumarka.html and the app. */
async function progress() {
  const i = await loadImpact(supabase);
  if (!i) return;
  $('hmDone').textContent = String(i.projects.completed);
  $('hmDoneS').textContent = i.proofs ? `${i.proofs} caddayn sawir leh` : 'mashaariic la dhammeeyay';
  $('hmNow').textContent = String(i.projects.ongoing);
  $('hmNext').textContent = String(i.projects.upcoming);
  $('hmNextS').textContent = i.events_upcoming ? `+ ${i.events_upcoming} munaasabadood` : 'mashaariic la qorsheeyay';
  if (!i.months.length) { $('hmBars').closest('.hm-prog-chart').style.display = 'none'; return; } // the counts only, until the summary is live
  const max = Math.max(1, ...i.months.map((m) => Number(m.raised)));
  $('hmBars').replaceChildren(...i.months.map((m) => el('i', { style: `height:${Math.max(6, (Number(m.raised) / max) * 100)}%`, title: `${m.month}: ${Math.round(m.raised)}` })));
  const year = i.months.reduce((s, m) => s + Number(m.raised), 0);
  $('hmBarsS').textContent = year ? `${Math.round(year).toLocaleString('en-US')} sannadkan` : '12-kii bilood ee u dambeeyay';
}


/* ------------------------------------------------------------------ boot */

let rows = [];
let featuredOn = false;

// Open campaigns first, then the best-funded — the visitor's country before the rest.
function showFeatured() {
  const grid = $('liveCampaigns');
  const byMoney = [...rows].sort((a, b) =>
    (a.status === 'furan' ? 0 : 1) - (b.status === 'furan' ? 0 : 1) || Number(b.total_raised) - Number(a.total_raised));
  const mine = current();
  const featured = mineFirst(mine ? byMoney.filter((c) => c.status === 'furan') : byMoney).concat(byMoney)
    .filter((c, i, all) => all.indexOf(c) === i).slice(0, 3);
  grid.hidden = !featured.length;
  $('campPreview').hidden = Boolean(featured.length);
  // the grid is a live region: only redraw (and re-announce) when a card changed
  const sig = featured.map((c) => [c.campaign_id, c.title, c.summary, c.category, c.country, c.status, c.total_raised, c.goal_amount, c.contributor_count, c.cover_url].join(':')).join('|');
  if (featured.length && sig !== shownSig) grid.replaceChildren(...featured.map(campaignCard));
  shownSig = sig;
}
let shownSig = '';

/** Everything on the page that comes from the ledger. Safe to run again. */
async function landing(quiet = false) {
  try {
    const [totals, spends, wells, recent] = await Promise.all([
      supabase.from('campaign_totals').select('*'),
      supabase.from('expenses_public').select('approved_at', { count: 'exact' }).order('approved_at', { ascending: false }).limit(1),
      supabase.from('wells').select('status'),
      supabase.from('contributions_public').select('*').order('created_at', { ascending: false }).limit(6),
    ]);
    if (totals.error) throw totals.error;
    rows = totals.data || [];

    ledger(rows, spends.count || 0, spends.data?.[0]?.approved_at);
    feed(recent.data || [], Object.fromEntries(rows.map((r) => [r.campaign_id, r.title])));
    showFeatured();
    if (!featuredOn) { featuredOn = true; onCountry(showFeatured); }

    // Wells: approved rows only, which is all the public can read.
    const w = wells.data || [];
    $('wellCount').textContent = String(w.length);
    $('wellOk').textContent = String(w.filter((x) => x.status === 'Shaqaynaya').length);
    $('wellFix').textContent = String(w.filter((x) => ['Dayactir u baahan', 'Burbursan'].includes(x.status)).length);
  } catch (error) {
    console.error('[fiqi] landing data failed:', error);
    if (quiet) return; // a failed refresh leaves what is on screen
    const box = $('ledgerBody');
    if (box) box.replaceChildren(el('p', { className: 'hm-ledger-empty', textContent: 'Diiwaanka lama soo dejin karin hadda. Isku day mar kale.' }));
    $('campPreview').hidden = false;
  }
}

progress().catch(() => {});
landing();

// A gift recorded or a project published in the portal shows here within
// seconds, without a reload.
onLive(['campaigns', 'money', 'wells', 'updates', 'events'], (changed) => {
  if (busyHere()) return LATER;
  return Promise.all([
    progress().catch(() => {}),
    changed.has('campaigns') || changed.has('money') || changed.has('wells') ? landing(true) : null,
  ]);
});
