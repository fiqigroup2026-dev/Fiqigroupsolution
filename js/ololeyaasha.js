/**
 * Fiqi Group — public accountability page.
 *
 * Reads only what the anon key is allowed to read: published campaigns, their
 * totals, per-fund balances, and approved expenses. It cannot see who gave or
 * who received, because no policy grants that to an anonymous visitor — the
 * privacy here is enforced by the database, not by this script choosing not
 * to ask.
 */
import { icon } from './icons.js';
import { supabase } from './supabase-client.js';
import { money, soDate } from './auth.js';
import { mineFirst, nameOf, onCountry } from './country.js';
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
const pill = (text, cls) => el('span', { className: 'p-pill ' + cls, textContent: text });

const STATUS_LABEL = { furan: 'Furan', xiran: 'Xiran', qabyo: 'Qabyo' };

let campaigns = [];
let funds = [];

/* ----------------------------------------------------------------- modal */
const modal = $('modal');
const modalBox = $('modalBox');
const close = () => { modal.hidden = true; modalBox.replaceChildren(); };
modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !modal.hidden) close(); });

/* ------------------------------------------------------------------ cards */

function card(c) {
  const raised = Number(c.total_raised || 0);
  const spent = Number(c.total_spent || 0);
  const goal = Number(c.goal_amount || 0);
  const pct = goal ? Math.min(100, (raised / goal) * 100) : 0;

  const node = el('article', { className: 'p-card p-card-hover camp-card', tabIndex: 0, role: 'button' },
    el('div', { className: 'p-spread', style: 'margin-bottom:6px' },
      el('span', { className: 'cat', textContent: c.country ? `${c.category} · ${nameOf(c.country)}` : c.category }),
      pill(STATUS_LABEL[c.status] || c.status, c.status === 'furan' ? 'pill-ok' : 'pill-mute')),
    el('h3', { textContent: c.title }),
    c.summary ? el('p', { className: 'p-muted p-small', style: 'margin-top:8px; line-height:1.6', textContent: c.summary }) : null,
    c.location ? el('p', { className: 'p-muted p-small p-place', style: 'margin-top:6px' }, icon('pin', 14), document.createTextNode(' ' + c.location)) : null,

    goal
      ? el('div', { style: 'margin-top:18px' },
          el('div', { className: 'p-progress' }, el('i', { style: `width:${pct}%` })),
          el('div', { className: 'p-progress-lab' },
            el('span', {}, el('b', { textContent: money(raised, c.currency) }), ' / ' + money(goal, c.currency)),
            el('span', { textContent: Math.round(pct) + '%' })))
      : el('div', { style: 'margin-top:18px' },
          el('div', { className: 'p-progress-lab' },
            el('span', {}, el('b', { textContent: money(raised, c.currency) }), ' la ururiyay'))),

    el('div', { className: 'p-row', style: 'margin-top:16px; gap:20px; font-size:13.5px' },
      el('span', { className: 'p-muted' }, 'La bixiyay: ', el('b', { className: 'money', textContent: money(spent, c.currency) })),
      el('span', { className: 'p-muted' }, 'Haraaga: ', el('b', { className: 'money', textContent: money(raised - spent, c.currency) }))),

    el('p', { className: 'p-muted p-small', style: 'margin-top:14px', textContent: `${c.contributor_count} tabaruc · Riix si aad u aragto faahfaahinta` }));

  // Each campaign has its own shareable page, so the card is a link to it
  // rather than a modal: a link can be copied, sent on WhatsApp and indexed.
  const open = () => { location.href = `olole.html?olole=${encodeURIComponent(c.slug)}`; };
  node.addEventListener('click', open);
  node.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
  return node;
}

/* ----------------------------------------------------------------- detail */

async function showDetail(c) {
  modalBox.replaceChildren(
    el('div', { className: 'p-skel', style: 'width:50%; margin-bottom:14px' }),
    el('div', { className: 'p-skel', style: 'width:80%' }));
  modal.hidden = false;

  // Only approved expenses on published campaigns are readable here.
  const { data: expenses, error } = await supabase
    .from('expenses')
    .select('title, description, amount, currency, payee, spent_on, fund, zakat_category, approved_at')
    .eq('campaign_id', c.campaign_id)
    .order('spent_on', { ascending: false });

  if (error) console.error('[fiqi] expense load failed:', error);

  const myFunds = funds.filter((f) => f.campaign_id === c.campaign_id);
  const raised = Number(c.total_raised || 0);
  const spent = Number(c.total_spent || 0);

  modalBox.replaceChildren(
    el('div', { className: 'p-spread', style: 'margin-bottom:4px' },
      el('span', { className: 'p-eyebrow' }, c.category),
      el('button', { className: 'p-btn p-btn-quiet p-btn-sm', textContent: 'Xir', onclick: close })),
    el('h3', { style: 'font-size:24px; line-height:1.25; margin-bottom:8px', textContent: c.title }),
    c.summary ? el('p', { className: 'p-muted', style: 'line-height:1.65', textContent: c.summary }) : null,

    el('div', { className: 'stat-row', style: 'margin-top:20px' },
      el('div', { className: 'stat stat-green' }, el('div', { className: 'k', textContent: 'La ururiyay' }), el('div', { className: 'v', textContent: money(raised, c.currency) })),
      el('div', { className: 'stat' }, el('div', { className: 'k', textContent: 'La bixiyay' }), el('div', { className: 'v', textContent: money(spent, c.currency) })),
      el('div', { className: 'stat stat-green' }, el('div', { className: 'k', textContent: 'Haraaga' }), el('div', { className: 'v', textContent: money(raised - spent, c.currency) }))),

    myFunds.length
      ? el('div', { className: 'ledger' },
          el('h4', {}, 'Sanduuqyada'),
          el('div', { className: 'p-table-wrap' },
            el('table', { className: 'p-table' },
              el('thead', {}, el('tr', {},
                el('th', { textContent: 'Sanduuq' }),
                el('th', { className: 'ta-end', textContent: 'La ururiyay' }),
                el('th', { className: 'ta-end', textContent: 'La bixiyay' }),
                el('th', { className: 'ta-end', textContent: 'Haraaga' }))),
              el('tbody', {}, myFunds.map((f) =>
                el('tr', {},
                  el('td', {}, pill(f.fund, f.fund === 'Zakada' ? 'pill-info' : 'pill-mute')),
                  el('td', { className: 'ta-end money', textContent: money(f.raised, c.currency) }),
                  el('td', { className: 'ta-end money', textContent: money(f.spent, c.currency) }),
                  el('td', { className: 'ta-end money', textContent: money(f.balance, c.currency) })))))))
      : null,

    el('div', { className: 'ledger' },
      el('h4', {}, 'Meesha lacagtu ku baxday'),
      expenses && expenses.length
        ? el('div', { className: 'trace' },
            expenses.map((x) =>
              el('div', {},
                el('div', { className: 'p-spread' },
                  el('span', { className: 'ttl', textContent: x.title }),
                  el('b', { className: 'money', textContent: money(x.amount, x.currency) })),
                el('div', { className: 'sub' },
                  [soDate(x.spent_on), x.payee, x.fund === 'Zakada' ? 'Zakat: ' + x.zakat_category : x.fund]
                    .filter(Boolean).join(' · ')),
                x.description ? el('div', { className: 'sub', textContent: x.description }) : null)))
        : el('p', { className: 'p-muted p-small', style: 'margin-top:8px', textContent: 'Weli kharash la ansixiyay lama diiwaan gelin.' })),

    el('p', { className: 'p-note', style: 'margin-top:22px',
      textContent: 'Kharash kasta waxaa ansixiyay xubin guddi oo aan ahayn qofka diiwaan geliyay. Magacyada bixiyayaasha iyo dadka la caawiyay waa qarsoodi.' }));
}

/* ------------------------------------------------------------------- load */

let countryOn = false;

/** The figures and the list. Safe to run again (live refresh). */
async function load(quiet = false) {
  try {
    const [totals, fundTotals] = await Promise.all([
      supabase.from('campaign_totals').select('*').order('total_raised', { ascending: false }),
      supabase.from('fund_totals').select('*'),
    ]);
    if (totals.error) throw totals.error;

    campaigns = totals.data || [];
    funds = fundTotals.data || [];

    const raised = campaigns.reduce((t, c) => t + Number(c.total_raised || 0), 0);
    const spent = campaigns.reduce((t, c) => t + Number(c.total_spent || 0), 0);

    const tiles = [
      ['La ururiyay', money(raised), 'stat stat-green'],
      ['La bixiyay', money(spent), 'stat'],
      ['Haraaga', money(raised - spent), 'stat stat-green'],
      ['Ololeyaal', String(campaigns.length), 'stat'],
    ];
    $('topStats').replaceChildren(...tiles.map(([k, v, cls]) =>
      el('div', { className: cls }, el('div', { className: 'k', textContent: k }), el('div', { className: 'v', textContent: v }))));
    // Four tiles of "$0.00" read as "nothing happens here"; before the first campaign the
    // explanation below says what this page will show instead.
    $('topStats').hidden = !campaigns.length;

    if (!campaigns.length) {
      // An honest empty state that still tells a first visitor what this page will be.
      $('state').className = 'ol-empty';
      $('state').replaceChildren(
        el('h3', { textContent: 'Ololaha ugu horreeya ayaa diyaar loo yahay' }),
        el('p', { textContent: 'Marka ololaha ugu horreeya la daabaco, halkan waxaad ka arki doontaa: inta la ururiyay, cid kasta oo wax bixisay (ama qarsoodi), kharash kasta oo la ansixiyay iyo magaca cidda ansixisay — wax soo gelin la’aan.' }),
        el('ul', {},
          el('li', { textContent: 'Tabaruc kasta wuxuu helaa rasiid lambar leh' }),
          el('li', { textContent: 'Kharash kasta waxaa ansixiya xubin labaad' }),
          el('li', { textContent: 'Zakadu waa sanduuq gooni ah' })),
        el('div', { className: 'ol-empty-acts' },
          el('a', { className: 'sh-btn sh-cta', href: 'xisaabtanka.html', textContent: 'Sida aan u xisaabtanno' }),
          el('a', { className: 'sh-btn sh-ghost', href: 'taageer.html#xisaabi-zakada', textContent: 'Xisaabi zakadaada' })));
      return;
    }
    $('state').hidden = true;
    // The visitor's country first (then campaigns for everyone), best-funded first within each.
    const show = () => $('campaigns').replaceChildren(...mineFirst(campaigns).map(card));
    show();
    if (!countryOn) { countryOn = true; onCountry(show); }
  } catch (error) {
    console.error('[fiqi] accountability page failed:', error);
    if (!quiet) $('state').textContent = 'Xogta lama soo dejin karin. Fadlan cusboonaysii boggan.';
  }
}

load();

// New gifts, a new project, one closed: the list and the totals follow by themselves.
onLive(['campaigns', 'money'], () => (busyHere() ? LATER : load(true)));
