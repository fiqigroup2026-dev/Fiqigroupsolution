/**
 * Fiqi Group — "Sida aan u xisaabtanno": live proof of completed work and a
 * month-by-month public statement.
 *
 * Benchmarked on Open Collective, where a group's whole budget is public:
 * money in, money out, and the balance, by period. Everything here comes
 * from the public views (received gifts on published campaigns, approved
 * expenses), so the figures match the campaign pages to the cent.
 */
import { supabase, fetchAll } from './supabase-client.js';
import { money } from './auth.js';
import { updatesFeed } from './updates-feed.js';
import { mineFirst, onCountry } from './country.js';

const MONTHS = ['Jannaayo', 'Febraayo', 'Maarso', 'Abriil', 'Maajo', 'Juun',
  'Luuliyo', 'Agoosto', 'Sebtembar', 'Oktoobar', 'Nofembar', 'Diseembar'];
const FUNDS = ['Guud', 'Sadaqo', 'Zakada', 'Gaar'];
const FUND_LABEL = { Guud: 'Guud', Sadaqo: 'Sadaqo', Zakada: 'Zakada', Gaar: 'Gaar (loo qoondeeyay)' };

const el = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (/^(aria|data)-/.test(k)) { if (v != null && v !== false) n.setAttribute(k, String(v)); } // attributes, not properties
    else n[k] = v;
  }
  for (const k of kids.flat()) if (k != null) n.append(k);
  return n;
};
const cents = (n) => Math.round(Number(n || 0) * 100);
const usd = (c) => money(c / 100, 'USD');
const monthName = (ym) => { const [y, m] = ym.split('-').map(Number); return `${MONTHS[m - 1]} ${y}`; };

/* ------------------------------------------------------------- proofs */

async function proofs() {
  const box = document.getElementById('proofs');
  if (!box) return;
  const { data, error } = await supabase.from('campaign_updates_public').select('*')
    .eq('kind', 'dhammays').order('happened_on', { ascending: false }).limit(30);
  if (error) { console.warn('[fiqi] proofs:', error.message); return; }   // the honest empty card stays
  if (!data?.length) return;
  // Work done in the visitor's country first; newest first within each.
  const show = () => box.replaceChildren(el('div', { className: 'xs-feed' }, updatesFeed(mineFirst(data), { showCampaign: true })));
  show();
  onCountry(show);
}

/* ---------------------------------------------------------- statement */

export function build(gifts, spends) {
  const months = new Map();
  const funds = Object.fromEntries(FUNDS.map((f) => [f, { in: 0, out: 0 }]));
  const other = { in: 0, out: 0 };                // non-USD, reported separately, never mixed in
  const row = (ym) => months.get(ym) || months.set(ym, { in: 0, out: 0 }).get(ym);

  for (const g of gifts) {
    if (g.currency !== 'USD') { other.in += cents(g.amount); continue; }
    row(String(g.received_on).slice(0, 7)).in += cents(g.amount);
    (funds[g.fund] ||= { in: 0, out: 0 }).in += cents(g.amount);
  }
  for (const e of spends) {
    if (e.currency !== 'USD') { other.out += cents(e.amount); continue; }
    row(String(e.spent_on).slice(0, 7)).out += cents(e.amount);
    (funds[e.fund] ||= { in: 0, out: 0 }).out += cents(e.amount);
  }

  const asc = [...months.keys()].sort();
  let bal = 0;
  const rows = asc.map((ym) => { const m = months.get(ym); bal += m.in - m.out; return { ym, ...m, net: m.in - m.out, bal }; });
  return { rows: rows.reverse(), funds, other };
}

function csv(rows) {
  const lines = [['Bisha', 'Soo galay (USD)', 'Baxay (USD)', 'Farqi', 'Haraaga'].join(',')];
  for (const r of rows) lines.push([r.ym, (r.in / 100).toFixed(2), (r.out / 100).toFixed(2), (r.net / 100).toFixed(2), (r.bal / 100).toFixed(2)].join(','));
  const url = URL.createObjectURL(new Blob(['﻿' + lines.join('\n')], { type: 'text/csv;charset=utf-8' }));
  const a = el('a', { href: url, download: `fiqi-group-xisaab-bil-kasta.csv` });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function render(box, { rows, funds, other }) {
  if (!rows.length) {
    box.replaceChildren(el('div', { className: 'card2 xs-empty' },
      el('p', { textContent: 'Weli lacag lama diiwaan gelin. Marka tabaruca ugu horreeya la helo ama kharash la ansixiyo, bishaas halkan ayay ka muuqanaysaa — si toos ah.' })));
    return;
  }
  const totIn = rows.reduce((t, r) => t + r.in, 0);
  const totOut = rows.reduce((t, r) => t + r.out, 0);
  const max = Math.max(...rows.map((r) => Math.max(r.in, r.out)), 1);

  const kpis = el('div', { className: 'xs-kpis' },
    el('div', {}, el('span', { textContent: 'Wadarta soo gashay' }), el('b', { textContent: usd(totIn) })),
    el('div', {}, el('span', { textContent: 'Wadarta baxday' }), el('b', { textContent: usd(totOut) })),
    el('div', {}, el('span', { textContent: 'Haraaga hadda' }), el('b', { textContent: usd(totIn - totOut) })));

  const fundTable = el('div', { className: 'xs-funds' }, FUNDS.filter((f) => funds[f].in || funds[f].out).map((f) =>
    el('div', { className: 'xs-fund' + (f === 'Zakada' ? ' xs-zakat' : '') },
      el('h3', { textContent: FUND_LABEL[f] }),
      el('dl', {},
        el('dt', { textContent: 'Soo galay' }), el('dd', { textContent: usd(funds[f].in) }),
        el('dt', { textContent: 'Baxay' }), el('dd', { textContent: usd(funds[f].out) }),
        el('dt', { textContent: 'Haraaga' }), el('dd', {}, el('b', { textContent: usd(funds[f].in - funds[f].out) }))))));

  const legend = el('div', { className: 'xs-legend', 'aria-hidden': 'true' },
    el('span', {}, el('i', { className: 'xs-k-in' }), 'Soo galay'), el('span', {}, el('i', { className: 'xs-k-out' }), 'Baxay'));

  const table = el('div', { className: 'xs-tbl-wrap' }, el('table', { className: 'xs-tbl' },
    el('caption', { className: 'sr-only', textContent: 'Lacagta soo gashay iyo baxday bil kasta, USD' }),
    el('thead', {}, el('tr', {},
      el('th', { scope: 'col', textContent: 'Bisha' }), el('th', { scope: 'col', className: 'r', textContent: 'Soo galay' }),
      el('th', { scope: 'col', className: 'r', textContent: 'Baxay' }), el('th', { scope: 'col', className: 'r', textContent: 'Haraaga' }),
      el('th', { scope: 'col', className: 'xs-viz', textContent: '' }))),
    el('tbody', {}, rows.map((r) => el('tr', {},
      el('th', { scope: 'row', textContent: monthName(r.ym) }),
      el('td', { className: 'r num', textContent: usd(r.in) }),
      el('td', { className: 'r num', textContent: r.out ? usd(r.out) : '—' }),
      el('td', { className: 'r num', textContent: usd(r.bal) }),
      el('td', { className: 'xs-viz', 'aria-hidden': 'true' },
        el('span', { className: 'xs-b xs-b-in', style: `width:${(r.in / max) * 100}%` }),
        el('span', { className: 'xs-b xs-b-out', style: `width:${(r.out / max) * 100}%` })))))));

  box.replaceChildren(...[
    kpis,
    fundTable,
    el('div', { className: 'xs-head' }, legend,
      el('button', { type: 'button', className: 'xs-csv', textContent: 'Soo deji CSV', onclick: () => csv(rows) })),
    table,
    other.in || other.out
      ? el('p', { className: 'xs-note', textContent: `Lacagta Shilin Soomaali (SOS) gooni ayaa loo xisaabiyaa: soo galay ${money(other.in / 100, 'SOS')}, baxay ${money(other.out / 100, 'SOS')}.` })
      : null,
    el('p', { className: 'xs-note', textContent: 'Waxaa ku jira tabarucyada la helay ee ololeyaasha la daabacay iyo kharashyada guddigu ansixiyay oo keliya. Ballanqaadyada iyo kharashyada sugaya kuma jiraan.' }),
  ].filter(Boolean));
}

async function statement() {
  const box = document.getElementById('statement');
  if (!box) return;
  try {
    // Sums by month, fund and currency from the database (ledger_public): exact however many
    // gifts there are (one request used to stop at 1,000 rows), and a fraction of the data.
    const { data, error } = await fetchAll(() => supabase.from('ledger_public')
      .select('kind, month, fund, currency, amount')
      .order('kind').order('month').order('fund').order('currency').order('campaign_id').order('zakat_category', { nullsFirst: true }));
    if (error) throw error;
    const rows = data || [];
    render(box, build(
      rows.filter((r) => r.kind === 'in').map((r) => ({ amount: r.amount, currency: r.currency, fund: r.fund, received_on: r.month })),
      rows.filter((r) => r.kind === 'out').map((r) => ({ amount: r.amount, currency: r.currency, fund: r.fund, spent_on: r.month }))));
  } catch (err) {
    console.error('[fiqi] statement:', err);
    box.replaceChildren(el('div', { className: 'card2 xs-empty' }, el('p', { textContent: 'Xisaabta lama soo dejin karin hadda. Fadlan cusboonaysii boggan.' })));
  }
}

proofs();
statement();
