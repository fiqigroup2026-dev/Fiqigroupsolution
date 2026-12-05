/**
 * Bayaanka deeqaha · Giving statement — a donor's gifts for one calendar year, from the
 * database's donor_statement(): the gifts recorded to the signed-in account plus the
 * receipts this phone kept. Received gifts only; dollars and shillings totalled apart.
 *
 * statementHtml() is the PDF: the same document as the website's bayaan.html, Somali
 * with the English underneath (for gift-matching forms and accountants abroad), dates
 * written 2026-03-20 so both can read them.
 */
import { receipts } from './prefs';
import { supabase } from './supabase';

export type StGift = {
  receipt_no: string; date: string; campaign: string; fund: string; method: string; amount: number; currency: string;
  name: string | null; dedication_kind: string | null; dedication_name: string | null; period: string | null;
};
export type StTotal = { currency: string; amount: number; n: number; zakat: number };
export type StFund = { currency: string; fund: string; amount: number; n: number };
export type Statement = {
  year: number; years: number[]; issued: string;
  org: { name: string | null; address: string | null; phone: string | null } | null;
  donor: { name: string | null; names_differ: boolean; phone_tail: string | null };
  gifts: StGift[]; totals: StTotal[]; funds: StFund[];
};

export async function loadStatement(year: number): Promise<Statement> {
  const tokens = receipts.list().map((r) => r.token).filter((t) => /^[0-9a-f-]{36}$/i.test(t)).slice(0, 200);
  const { data, error } = await supabase.rpc('donor_statement', { p_year: year, p_tokens: tokens, p_phone: null });
  if (error) throw new Error(error.message);
  return data as Statement;
}

export const FUND_NAMES: Record<string, [string, string]> = {
  Guud: ['Guud', 'General'], Sadaqo: ['Sadaqo', 'Sadaqah'], Zakada: ['Zakada', 'Zakat'], Gaar: ['Gaar', 'Restricted'],
};
export const DEDICATION: Record<string, [string, string]> = {
  xus: ['Xuska', 'In memory of'], sharaf: ['Sharafta', 'In honour of'], qurbaan: ['Qurbaanka', 'Qurbani for'],
};

/** $1,234.00 or 250,000.00 SOS — two decimals, as on receipts. */
export const amount = (n: number | string, cur: string) => {
  const s = Math.abs(Number(n || 0)).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return cur === 'SOS' ? `${s} SOS` : `$${s}`;
};

/** Whose statement: the name, or why there isn't one. */
export const donorLine = (s: Statement): [string, string | null] =>
  s.donor.name ? [s.donor.name, null]
    : s.donor.names_differ ? ['Magacyo kala duwan', 'Each gift shows its own name']
      : ['Bixiye qarsoodi ah', 'Anonymous donor'];

const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
const L = (so: string, en: string) => `${esc(so)}<span class="en">${esc(en)}</span>`;

export function statementHtml(s: Statement): string {
  const org = s.org?.name || 'Fiqi Group';
  const [who, whoSub] = donorLine(s);
  const perLine = !s.donor.name && s.donor.names_differ;
  const main = s.totals.find((t) => t.currency === 'USD') || s.totals[0];
  const others = s.totals.filter((t) => t !== main);
  const zakat = s.totals.filter((t) => Number(t.zakat) > 0).map((t) => amount(t.zakat, t.currency)).join(' + ') || amount(0, main?.currency || 'USD');
  const end = s.year === new Date().getFullYear() ? s.issued : `${s.year}-12-31`;
  const projects = new Set(s.gifts.map((g) => g.campaign)).size;

  const rows = s.gifts.map((g) => {
    const ded = g.dedication_name && DEDICATION[g.dedication_kind || ''];
    return `<tr><td class="mono">${esc(g.date)}</td><td class="mono">${esc(g.receipt_no)}</td><td>${esc(g.campaign)}`
      + (perLine ? `<small>${esc(g.name || 'Qarsoodi · Anonymous')}</small>` : '')
      + (ded ? `<small>${esc(`${ded[0]} · ${ded[1]}: ${g.dedication_name}`)}</small>` : '')
      + `</td><td><span class="tag${g.fund === 'Zakada' ? ' z' : ''}">${esc((FUND_NAMES[g.fund] || [g.fund])[0])}</span></td>`
      + `<td>${esc(g.method)}</td><td class="r">${esc(amount(g.amount, g.currency))}</td></tr>`;
  }).join('');
  const foot = s.totals.map((t) => `<tr><td colspan="5">Wadarta (${esc(t.currency)}) <span class="en in">Total, ${t.n} ${t.n === 1 ? 'gift' : 'gifts'}</span></td><td class="r">${esc(amount(t.amount, t.currency))}</td></tr>`).join('');
  const funds = s.funds.map((f) => `<tr><td><span class="tag${f.fund === 'Zakada' ? ' z' : ''}">${esc((FUND_NAMES[f.fund] || [f.fund, f.fund]).join(' · '))}</span></td><td class="r">${f.n}</td><td class="r">${esc(amount(f.amount, f.currency))}</td></tr>`).join('');

  return `<!doctype html><html lang="so"><head><meta charset="utf-8"><title>${esc(`Bayaanka deeqaha ${s.year} — ${org}`)}</title><style>
@page { size: A4; margin: 14mm 15mm 16mm; }
* { box-sizing: border-box; }
body { margin: 0; font: 11px/1.45 -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: #17201b; }
.en { display: block; font-size: .8em; font-weight: 500; color: #7a857e; text-transform: none; letter-spacing: 0; }
.en.in { display: inline; margin-left: 6px; }
.head { display: flex; justify-content: space-between; align-items: flex-start; padding-bottom: 5mm; border-bottom: 1.5px solid #17201b; }
.org b { display: block; font: 600 20px Georgia, serif; }
.org small { color: #6d7871; font-size: 10.5px; }
.title { text-align: right; }
.kick { margin: 0; font-size: 9.5px; font-weight: 700; letter-spacing: .14em; text-transform: uppercase; color: #a97a1c; }
.kick .en { color: #b8955a; letter-spacing: .1em; text-transform: uppercase; font-size: 8.5px; }
.title h1 { margin: 3px 0 0; font: 600 36px/1 Georgia, serif; }
.title p { margin: 5px 0 0; color: #5c6862; font-size: 10.5px; }
.who { display: flex; gap: 10mm; margin: 4mm 0; }
.who div { flex: 1; }
.lab { font-size: 9px; letter-spacing: .08em; text-transform: uppercase; color: #6d7871; font-weight: 700; }
.lab .en { display: inline; margin-left: 5px; color: #98a29b; letter-spacing: .03em; }
.who b { display: block; font-size: 15px; margin-top: 2px; }
.who span { display: block; color: #5c6862; font-size: 10.5px; }
.kpis { display: flex; border: 1px solid #dfe3dd; border-radius: 8px; overflow: hidden; margin-bottom: 4mm; }
.kpi { flex: 1; padding: 10px 12px; border-right: 1px solid #dfe3dd; }
.kpi:last-child { border-right: 0; background: #f4f8f5; }
.kpi b { display: block; font-size: 18px; margin: 2px 0; }
.kpi span { color: #6d7871; font-size: 10px; }
h2 { margin: 4mm 0 2mm; font: 600 15px Georgia, serif; }
h2 .en { display: inline; margin-left: 8px; font: 500 10px -apple-system, "Segoe UI", Roboto, sans-serif; }
table { width: 100%; border-collapse: collapse; }
thead { display: table-header-group; }
th { text-align: left; font-size: 8.5px; letter-spacing: .06em; text-transform: uppercase; color: #6d7871; padding: 0 6px 4px; border-bottom: 1.5px solid #17201b; vertical-align: bottom; }
th .en { font-size: 8px; letter-spacing: .03em; color: #98a29b; }
td { padding: 5px 6px; border-bottom: 1px solid #e7eae5; vertical-align: top; }
tr { break-inside: avoid; }
td small { display: block; color: #6d7871; font-size: 9.5px; }
.r { text-align: right; white-space: nowrap; }
.mono { font-family: Menlo, Consolas, monospace; font-size: 9.5px; white-space: nowrap; }
tfoot td { font-weight: 700; border-top: 1.5px solid #17201b; border-bottom: 0; }
.tag { display: inline-block; font-size: 9px; font-weight: 600; padding: 1px 6px; border-radius: 99px; background: #eef1ed; color: #45514a; }
.tag.z { background: #e3eee8; color: #24503f; }
.end { break-inside: avoid; }
ul { margin: 4mm 0 0; padding-left: 14px; color: #5c6862; font-size: 9.5px; }
li { margin-bottom: 3px; }
.foot { margin-top: 5mm; padding-top: 3mm; border-top: 1px solid #e7eae5; display: flex; justify-content: space-between; color: #8a948d; font-size: 9px; }
* { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
</style></head><body>
<div class="head">
  <div class="org"><b>${esc(org)}</b><small>${esc([s.org?.address, s.org?.phone].filter(Boolean).join(' · '))}</small></div>
  <div class="title"><p class="kick">${L('Bayaanka deeqaha', 'Giving statement')}</p><h1>${s.year}</h1><p>${s.year}-01-01 – ${esc(end)}</p></div>
</div>
<div class="who">
  <div><div class="lab">${L('Bixiyaha', 'Donor')}</div><b>${esc(who)}</b>${whoSub ? `<span>${esc(whoSub)}</span>` : ''}</div>
  <div><div class="lab">${L('La soo saaray', 'Issued')}</div><b>${esc(s.issued)}</b><span>Diiwaanka xisaabtanka · From the organisation’s ledger</span></div>
</div>
<div class="kpis">
  <div class="kpi"><div class="lab">${L('Wadarta', 'Total given')}</div><b>${esc(main ? amount(main.amount, main.currency) : '—')}</b><span>${others.length ? esc(`+ ${others.map((t) => amount(t.amount, t.currency)).join(' + ')}`) : ''}</span></div>
  <div class="kpi"><div class="lab">${L('Tabarucyo', 'Gifts')}</div><b>${s.gifts.length}</b><span>${projects} olole · ${projects === 1 ? 'campaign' : 'campaigns'}</span></div>
  <div class="kpi"><div class="lab">${L('Zakada', 'Zakat')}</div><b>${esc(zakat)}</b><span>Sanduuqa Zakada oo keliya · Zakat fund only</span></div>
</div>
<h2>${L('Sanduuq kasta', 'By fund')}</h2>
<table><thead><tr><th>${L('Sanduuq', 'Fund')}</th><th class="r">${L('Tabaruc', 'Gifts')}</th><th class="r">${L('Qiime', 'Amount')}</th></tr></thead><tbody>${funds}</tbody></table>
<h2>${L('Tabaruc kasta', 'Every gift')}</h2>
<table><thead><tr><th>${L('Taariikh', 'Date')}</th><th>${L('Rasiid', 'Receipt')}</th><th>${L('Ololaha', 'Campaign')}</th><th>${L('Sanduuq', 'Fund')}</th><th>${L('Habka', 'Method')}</th><th class="r">${L('Qiime', 'Amount')}</th></tr></thead>
<tbody>${rows}</tbody><tfoot>${foot}</tfoot></table>
<div class="end"><ul>
  <li>Waxaa ku jira tabarucyada la helay oo keliya; ballanqaadyada iyo kuwa la joojiyay kuma jiraan. · Only gifts received are listed; pledges and cancelled gifts are not.</li>
  <li>Doollarka iyo shilinka Soomaaliga gooni ayaa loo xisaabiyaa, lama beddelo. · US dollars and Somali shillings are totalled separately and never converted.</li>
  <li>Tabaruc kasta wuxuu leeyahay rasiid lambarkan ku qoran.${s.org?.phone ? ` Xaqiijin: ${esc(s.org.phone)}.` : ''} · Each gift has its own receipt under the number shown.${s.org?.phone ? ` To verify: ${esc(s.org.phone)}.` : ''}</li>
</ul>
<div class="foot"><span>${esc(org)} · Bayaanka deeqaha ${s.year}</span><span>La soo saaray · Issued ${esc(s.issued)}</span></div></div>
</body></html>`;
}
