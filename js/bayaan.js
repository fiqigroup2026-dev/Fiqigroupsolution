/**
 * Fiqi Group — a donor's giving statement for one year (bayaan.html?sannad=YYYY).
 *
 * Built by donor_statement() in the database from one of:
 *   - the signed-in account's own gifts;
 *   - the receipts this browser has opened (js/my-receipts.js);
 *   - staff only: a donor's phone number, carried after the # so it never
 *     reaches the server or its logs (bayaan.html?sannad=2026#tel=0615551234).
 * Printed, or saved as PDF from the browser's print dialog. Labels are in
 * Somali with the English underneath, for employers' gift-matching forms and
 * accountants abroad. Dates are written 2026-03-20 so both can read them.
 */
import { supabase } from './supabase-client.js';
import { h, money } from './portal/ui.js';
import { forgetReceipts, myReceipts } from './my-receipts.js';

const $ = (id) => document.getElementById(id);
const STAFF = ['maamule', 'xisaabiye', 'guddi'];
const FUND = { Guud: ['Guud', 'General'], Sadaqo: ['Sadaqo', 'Sadaqah'], Zakada: ['Zakada', 'Zakat'], Gaar: ['Gaar', 'Restricted'] };
const METHOD = { 'Lacag caddaan': 'Lacag caddaan · Cash', Bangi: 'Bangi · Bank', Kaar: 'Kaar · Card', Kale: 'Kale · Other' };
const DEDICATION = { xus: ['Xuska', 'In memory of'], sharaf: ['Sharafta', 'In honour of'], qurbaan: ['Qurbaanka', 'Qurbani for'] };
const MON = ['Jannaayo', 'Febraayo', 'Maarso', 'Abriil', 'Maajo', 'Juun', 'Luuliyo', 'Agoosto', 'Sebtembar', 'Oktoobar', 'Nofembar', 'Diseembar'];

/** Somali label with the English under it. */
const L = (so, en) => [so, h('span', { class: 'en', text: en })];

const thisYear = new Date().getFullYear();
const asked = Number(new URLSearchParams(location.search).get('sannad'));
const year = asked >= 2000 && asked <= 2100 ? asked : thisYear;
const tel = new URLSearchParams(location.hash.replace(/^#/, '')).get('tel') || null;

function state(title, text, ...acts) {
  $('statement').replaceChildren(h('section', { class: 'st-sheet st-state' },
    h('h1', { text: title }), h('p', { text: text }), acts.length ? h('div', { class: 'st-acts' }, acts) : null));
}

function yearPicker(years) {
  const all = [...new Set([thisYear, year, ...(years || [])])].sort((a, b) => b - a);
  $('stYear').replaceChildren(...all.map((y) => h('option', { value: String(y), text: String(y), selected: y === year })));
  $('stYear').onchange = (e) => { location.href = `?sannad=${e.target.value}${location.hash}`; };
  $('stYearWrap').hidden = false;
}

/** Totals line: dollars first, then shillings; never added together. */
const both = (rows, key = 'amount') => rows.filter((t) => Number(t[key]) > 0).map((t) => money(t[key], t.currency));

function render(s, { staffView, tokens, signedIn, me }) {
  const org = s.org?.name || 'Fiqi Group';
  document.title = `Bayaanka deeqaha ${s.year} — ${org}`;
  const gifts = s.gifts || [];
  const totals = s.totals || [];
  const perLine = !s.donor.name && s.donor.names_differ;
  const who = s.donor.name || (s.donor.names_differ ? 'Magacyo kala duwan' : 'Bixiye qarsoodi ah');
  const whoSub = s.donor.name ? null : s.donor.names_differ ? 'Magaca tabaruc kasta wuxuu ku qoran yahay safkiisa · Each gift shows its own name' : 'Anonymous donor';
  const projects = new Set(gifts.map((g) => g.campaign)).size;
  const [y0, y1] = [`${s.year}-01-01`, s.year === thisYear ? s.issued : `${s.year}-12-31`];

  const head = h('header', { class: 'st-head' },
    h('div', { class: 'st-brand' },
      h('img', { src: 'assets/img/mark-wide.png', alt: '', width: 72, height: 44 }),
      h('div', {}, h('b', { text: org }), h('small', { text: [s.org?.address, s.org?.phone].filter(Boolean).join(' · ') }))),
    h('div', { class: 'st-title' },
      h('p', { class: 'st-kicker' }, L('Bayaanka deeqaha', 'Giving statement')),
      h('h1', { text: String(s.year) }),
      h('p', { text: `${y0} – ${y1}` })));

  const whoBlock = h('div', { class: 'st-who' },
    h('div', { class: 'st-dl' }, h('small', {}, L('Bixiyaha', 'Donor')), h('b', { text: who }),
      whoSub ? h('span', { text: whoSub }) : null,
      s.donor.phone_tail ? h('span', { text: `Taleefan · Phone ••••${s.donor.phone_tail}` }) : null),
    h('div', { class: 'st-dl' }, h('small', {}, L('La soo saaray', 'Issued')), h('b', { text: s.issued }),
      h('span', { text: staffView ? `Waxaa soo saaray ${me?.full_name || 'xisaabiyaha'} · Prepared by the treasurer` : 'Diiwaanka xisaabtanka · From the organisation’s ledger' })));

  if (!gifts.length) {
    $('statement').replaceChildren(h('section', { class: 'st-sheet' }, head, whoBlock,
      h('div', { class: 'st-state', style: 'padding:24px 0' },
        h('p', { text: `Sannadka ${s.year} wax tabaruc ah oo la helay lagama hayo.` }),
        h('p', { class: 'en', text: `No gifts received in ${s.year}.` }),
        (s.years || []).length ? h('p', { text: `Sannadaha leh tabarucyo: ${s.years.join(', ')} — ka dooro korka.` }) : null)));
    return;
  }

  const usd = totals.find((t) => t.currency === 'USD');
  const main = usd || totals[0];
  const others = totals.filter((t) => t !== main);
  const kpis = h('div', { class: 'st-kpis' },
    h('div', { class: 'st-kpi' }, h('small', {}, L('Wadarta', 'Total given')), h('b', { text: money(main.amount, main.currency) }),
      others.length ? h('span', { text: `+ ${others.map((t) => money(t.amount, t.currency)).join(' + ')}` }) : h('span', { text: main.currency === 'USD' ? 'Doollar · US dollars' : 'Shilin · Somali shillings' })),
    h('div', { class: 'st-kpi' }, h('small', {}, L('Tabarucyo', 'Gifts')), h('b', { text: String(gifts.length) }),
      h('span', { text: `${projects} olole · ${projects === 1 ? 'campaign' : 'campaigns'}` })),
    h('div', { class: 'st-kpi zakat' }, h('small', {}, L('Zakada', 'Zakat')),
      h('b', { text: both(totals, 'zakat').join(' + ') || money(0, main.currency) }),
      h('span', { text: 'Sanduuqa Zakada oo keliya · Zakat fund only' })));

  const funds = h('section', { class: 'st-sec' },
    h('h2', {}, L('Sanduuq kasta', 'By fund')),
    h('table', { class: 'st-t' },
      h('thead', {}, h('tr', {},
        h('th', {}, L('Sanduuq', 'Fund')), h('th', { class: 'r' }, L('Tabaruc', 'Gifts')), h('th', { class: 'r' }, L('Qiime', 'Amount')))),
      h('tbody', {}, (s.funds || []).map((f) => h('tr', {},
        h('td', {}, h('span', { class: `st-tag${f.fund === 'Zakada' ? ' zakat' : ''}`, text: (FUND[f.fund] || [f.fund, f.fund]).join(' · ') })),
        h('td', { class: 'r', text: String(f.n) }),
        h('td', { class: 'r', text: money(f.amount, f.currency) }))))));

  const line = (g) => {
    const ded = g.dedication_name && DEDICATION[g.dedication_kind];
    const period = g.period ? `Xubinnimada ${MON[Number(g.period.slice(5, 7)) - 1]} ${g.period.slice(0, 4)} · Membership dues` : null;
    return h('tr', {},
      h('td', { class: 'mono', text: g.date }),
      h('td', { class: 'mono', text: g.receipt_no }),
      h('td', {}, g.campaign,
        perLine ? h('small', { text: g.name || 'Qarsoodi · Anonymous' }) : null,
        ded ? h('small', { text: `${ded[0]} · ${ded[1]}: ${g.dedication_name}` }) : null,
        period ? h('small', { text: period }) : null),
      h('td', {}, h('span', { class: `st-tag${g.fund === 'Zakada' ? ' zakat' : ''}`, text: (FUND[g.fund] || [g.fund])[0] })),
      h('td', { text: METHOD[g.method] || g.method }),
      h('td', { class: 'r', text: money(g.amount, g.currency) }));
  };
  const list = h('section', { class: 'st-sec' },
    h('h2', {}, L('Tabaruc kasta', 'Every gift')),
    h('div', { class: 'st-gifts' }, h('table', { class: 'st-t' },
      h('thead', {}, h('tr', {},
        h('th', {}, L('Taariikh', 'Date')), h('th', {}, L('Rasiid', 'Receipt')), h('th', {}, L('Ololaha', 'Campaign')),
        h('th', {}, L('Sanduuq', 'Fund')), h('th', {}, L('Habka', 'Method')), h('th', { class: 'r' }, L('Qiime', 'Amount')))),
      h('tbody', {}, gifts.map(line)),
      h('tfoot', {}, totals.map((t) => h('tr', {},
        h('td', { colspan: 5 }, `Wadarta (${t.currency})`, h('span', { class: 'en', text: `Total, ${t.n} ${t.n === 1 ? 'gift' : 'gifts'}` })),
        h('td', { class: 'r', text: money(t.amount, t.currency) })))))));

  const notes = h('ul', { class: 'st-notes' },
    h('li', { text: 'Waxaa ku jira tabarucyada la helay oo keliya; ballanqaadyada iyo kuwa la joojiyay kuma jiraan. · Only gifts received are listed; pledges and cancelled gifts are not.' }),
    h('li', { text: 'Doollarka iyo shilinka Soomaaliga gooni ayaa loo xisaabiyaa, lama beddelo. · US dollars and Somali shillings are totalled separately and never converted.' }),
    h('li', { text: `Tabaruc kasta wuxuu leeyahay rasiid lambarkan ku qoran.${s.org?.phone ? ` Xaqiijin: ${s.org.phone}.` : ''} · Each gift has its own receipt under the number shown.${s.org?.phone ? ` To verify: ${s.org.phone}.` : ''}` }));

  const sign = staffView ? h('div', { class: 'st-sign' },
    h('div', {}, h('i'), h('b', { text: 'Saxiixa xisaabiyaha · Treasurer’s signature' }), h('small', { text: me?.full_name || '' })),
    h('div', {}, h('i'), h('b', { text: 'Shaabadda ururka · Organisation stamp' }), h('small', { text: org }))) : null;

  $('statement').replaceChildren(h('section', { class: 'st-sheet' },
    head, whoBlock, kpis, funds, list, notes, sign,
    h('footer', { class: 'st-foot' }, h('span', { text: `${org} · Bayaanka deeqaha ${s.year}` }), h('span', { text: `La soo saaray · Issued ${s.issued}` }))));

  $('stPrint').hidden = false;
  $('stPrint').onclick = () => window.print();

  const fine = $('stFine');
  if (staffView) {
    fine.textContent = 'Raadintan waxay ku qoran tahay taariikhda isbeddelka, lambarka afarta god ee ugu dambeeya oo keliya. Daabac ama keydi PDF, kadibna u dir bixiyaha.';
    fine.hidden = false;
  } else if (tokens) {
    fine.replaceChildren(
      `Bayaankan waxaa ku jira ${signedIn ? 'tabarucyada akoonkaaga iyo ' : ''}rasiidyada browser-kan lagu furay. Rasiid maqan? Fur xiriirkiisa, kadib dib u soo noqo. `,
      h('button', { class: 'st-link', type: 'button', text: 'Ka saar rasiidyada browser-kan', on: { click: () => { forgetReceipts(); location.reload(); } } }));
    fine.hidden = false;
  }
}

async function main() {
  const { data: { session } } = await supabase.auth.getSession();
  let me = null;
  if (session) ({ data: me } = await supabase.from('profiles').select('full_name, role').eq('id', session.user.id).maybeSingle());
  if (me) { $('stBack').href = STAFF.includes(me.role) ? 'maamulka.html#tabaruca' : 'maamulka.html'; $('stBack').textContent = '← Portalka'; }

  if (tel && !session) {
    state('Soo gal marka hore', 'Bayaanka bixiye kale waxaa soo saari kara xisaabiyaha ama maamulaha, marka uu portalka ku jiro.',
      h('a', { class: 'st-btn', href: 'soo-gal.html', text: 'Soo gal' }));
    return;
  }
  const tokens = tel ? [] : myReceipts();
  if (!tel && !session && !tokens.length) {
    state('Bayaankaaga deeqaha', 'Bayaanku wuxuu ka samaysmaa tabarucyada akoonkaaga ama rasiidyada aad furtay. Soo gal, ama fur xiriirka rasiid kasta oo laguu soo diray, kadib dib halkan ugu soo noqo. Haddii aanad rasiid haysan, xisaabiyaha ayaa kuu soo saari kara bayaanka.',
      h('a', { class: 'st-btn', href: 'soo-gal.html', text: 'Soo gal' }),
      h('a', { class: 'st-btn sec', href: 'nala-soo-xiriir.html', text: 'La xiriir xisaabiyaha' }));
    return;
  }

  const { data, error } = await supabase.rpc('donor_statement', { p_year: year, p_tokens: tokens, p_phone: tel });
  if (error) {
    state('Bayaanka lama soo saari karin', error.code === '42501' || error.code === '22023' ? error.message : 'Isku day mar kale daqiiqad kadib.');
    return;
  }
  yearPicker(data.years);
  render(data, { staffView: Boolean(tel), tokens: tokens.length, signedIn: Boolean(session), me });
}

main().catch(() => state('Bayaanka lama soo saari karin', 'Isku day mar kale daqiiqad kadib.'));
