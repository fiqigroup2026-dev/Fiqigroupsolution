/**
 * Fiqi Group — annual financial report (warbixin.html?sannad=YYYY).
 *
 * A document for the annual general meeting: printed, or saved as PDF from
 * the browser's print dialog. Laid out as A4 sheets. Every figure is
 * computed here from the same ledger the portal and the public pages read,
 * so the report, the portal and the public statement always agree.
 *
 * Basis: cash. Received gifts and approved expenses only; pledges and
 * pending expenses are excluded. USD; any Somali shillings are reported
 * separately, never converted.
 */
import { supabase, fetchAll } from './supabase-client.js';
import { h, icon, money, soDate } from './portal/ui.js';
import { paired, hbars } from './portal/charts.js';

const MON = ['Jannaayo', 'Febraayo', 'Maarso', 'Abriil', 'Maajo', 'Juun', 'Luuliyo', 'Agoosto', 'Sebtembar', 'Oktoobar', 'Nofembar', 'Diseembar'];
const FUNDS = ['Guud', 'Sadaqo', 'Zakada', 'Gaar'];
const FUND_LABEL = { Guud: 'Guud', Sadaqo: 'Sadaqo', Zakada: 'Zakada', Gaar: 'Gaar (loo qoondeeyay)' };
const ZAKAT = [
  ['Fuqaraa', 'Faqiirada'], ['Masaakiin', 'Masaakiinta'], ['Caamiliin', 'Shaqaalaha zakada'], ['Muallafatu quluubuhum', 'Kuwa qalbiga loo soo jiidanayo'],
  ['Riqaab', 'Xoreynta'], ['Gaarimiin', 'Kuwa deynta qaba'], ['Fii sabiilillaah', 'Jidka Alle'], ['Ibnu sabiil', 'Socotada'],
];
const STAFF = ['maamule', 'xisaabiye', 'guddi'];

const $ = (id) => document.getElementById(id);
const sum = (rows, f = (r) => r.amount) => rows.reduce((t, r) => t + Number(f(r) || 0), 0);
const usd = (v) => money(v, 'USD');
const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '—');

/** Every row, page by page (one request stops at 1,000): a report must count them all. Ordered by id so pages never overlap. */
async function all(build) { const { data, error } = await fetchAll(() => build().order('id')); if (error) throw error; return data || []; }

function table(head, rows, { foot, align = [] } = {}) {
  const cls = (i) => (align[i] === 'r' ? 'r' : '');
  return h('table', { class: 'rp-t' },
    h('thead', {}, h('tr', {}, head.map((x, i) => h('th', { class: cls(i), text: x })))),
    h('tbody', {}, rows.map((r) => h('tr', {}, r.map((x, i) => h('td', { class: cls(i) }, x))))),
    foot ? h('tfoot', {}, h('tr', {}, foot.map((x, i) => h('td', { class: cls(i) }, x)))) : null);
}
const section = (num, title, lead, ...kids) => h('div', { class: 'rp-sec' },
  h('h2', {}, h('span', { class: 'rp-num', text: num }), title),
  lead ? h('p', { class: 'rp-lead', text: lead }) : null, ...kids);
const sheet = (...kids) => h('section', { class: 'rp-sheet' }, ...kids);
const pageFoot = (org, year, n) => h('footer', { class: 'rp-foot' }, h('span', { text: `${org} · Warbixinta Maaliyadda ${year}` }), h('span', { text: `Bogga ${n}` }));

/** injected: the same twelve arrays, for previews without a database. */
export async function build(year, injected) {
  const Y0 = `${year}-01-01`;
  const Y1 = `${year}-12-31`;
  const today = new Date().toISOString().slice(0, 10);
  const asOf = Y1 < today ? Y1 : today;
  const inYear = (d) => d >= Y0 && d <= Y1;

  const [settings, campaigns, gifts, spends, people, accounts, transfers, checks, closed, cases, bens, members] = injected || await Promise.all([
    all(() => supabase.from('org_settings').select('*').eq('id', 1)),
    all(() => supabase.from('campaigns').select('id, title, is_published, status, goal_amount, currency')),
    all(() => supabase.from('contributions').select('amount, currency, fund, method, campaign_id, received_on, donor_name, donor_phone, account_id, member_id, period, source').eq('status', 'la helay')),
    all(() => supabase.from('expenses').select('title, amount, currency, fund, zakat_category, campaign_id, spent_on, payee, approved_by, approved_at, created_at, account_id').eq('status', 'la ansixiyay')),
    all(() => supabase.from('profiles').select('id, full_name')),
    all(() => supabase.from('money_accounts').select('*')),
    all(() => supabase.from('account_transfers').select('*')),
    all(() => supabase.from('account_checks').select('*').order('checked_on', { ascending: false })),
    all(() => supabase.from('closed_periods').select('month')),
    all(() => supabase.from('help_requests').select('status, category, created_at, support_amount')),
    all(() => supabase.from('beneficiaries').select('created_at, household_size')),
    all(() => supabase.from('members').select('is_active, joined_on, monthly_amount, currency')),
  ]);
  const org = settings[0]?.org_name || 'Fiqi Group';
  const who = (id) => people.find((p) => p.id === id)?.full_name || '—';
  const camp = (id) => campaigns.find((c) => c.id === id)?.title || '—';

  const G = gifts.filter((g) => g.currency === 'USD');
  const E = spends.filter((e) => e.currency === 'USD');
  const gY = G.filter((g) => inYear(g.received_on));
  const eY = E.filter((e) => inYear(e.spent_on));
  const sosIn = sum(gifts.filter((g) => g.currency === 'SOS' && inYear(g.received_on)));
  const sosOut = sum(spends.filter((e) => e.currency === 'SOS' && inYear(e.spent_on)));

  /* ---- fund statement */
  const fund = FUNDS.map((f) => {
    const opening = sum(G.filter((g) => g.fund === f && g.received_on < Y0)) - sum(E.filter((e) => e.fund === f && e.spent_on < Y0));
    const income = sum(gY.filter((g) => g.fund === f));
    const spent = sum(eY.filter((e) => e.fund === f));
    return { f, opening, income, spent, closing: opening + income - spent };
  });
  const T = fund.reduce((t, r) => ({ opening: t.opening + r.opening, income: t.income + r.income, spent: t.spent + r.spent, closing: t.closing + r.closing }), { opening: 0, income: 0, spent: 0, closing: 0 });

  /* ---- monthly */
  let run = T.opening;
  const months = MON.map((name, i) => {
    const m = `${year}-${String(i + 1).padStart(2, '0')}`;
    const inn = sum(gY.filter((g) => g.received_on.startsWith(m)));
    const out = sum(eY.filter((e) => e.spent_on.startsWith(m)));
    run += inn - out;
    return { m, name, inn, out, run, closed: closed.some((p) => p.month === `${m}-01`) };
  });
  const closedCount = months.filter((m) => m.closed).length;

  /* ---- donors */
  const key = (g) => { const d = String(g.donor_phone || '').replace(/\D/g, ''); return d.length >= 7 ? d.slice(-9) : g.donor_name.trim().toLowerCase(); };
  const donors = new Set(gY.map(key));
  const before = new Set(G.filter((g) => g.received_on < Y0).map(key));
  const newDonors = [...donors].filter((k) => !before.has(k)).length;

  /* ---- approvals */
  const decided = eY.filter((e) => e.approved_at && e.created_at);
  const avgDays = decided.length ? decided.reduce((t, e) => t + (new Date(e.approved_at) - new Date(e.created_at)) / 864e5, 0) / decided.length : null;

  /* ---- accounts at year end */
  const expected = (a) => {
    const r = (d) => d >= a.opening_on && d <= asOf;
    return Number(a.opening_balance)
      + sum(gifts.filter((g) => g.account_id === a.id && r(g.received_on)))
      - sum(spends.filter((e) => e.account_id === a.id && r(e.spent_on)))
      + sum(transfers.filter((t) => t.to_account === a.id && r(t.transferred_on)))
      - sum(transfers.filter((t) => t.from_account === a.id && r(t.transferred_on)), (t) => Number(t.amount) + Number(t.fee || 0));
  };

  /* ---- community */
  const cY = cases.filter((c) => inYear(c.created_at.slice(0, 10)));
  const helped = cY.filter((c) => ['la caawiyay', 'la xiray'].includes(c.status));
  const bY = bens.filter((b) => inYear(b.created_at.slice(0, 10)));
  const dues = gY.filter((g) => g.member_id);

  const empty = !gY.length && !eY.length;
  const printed = soDate(today);
  const chips = (label, value, sub) => h('div', { class: 'rp-kpi' }, h('small', { text: label }), h('b', { text: value }), sub ? h('span', { text: sub }) : null);

  /* ---- the year in a few sentences: what a committee reads first */
  const bestMonth = [...months].sort((x, y) => y.inn - x.inn)[0];
  const topCamp = campaigns.map((c) => ({ c, v: sum(gY.filter((g) => g.campaign_id === c.id)) })).sort((x, y) => y.v - x.v)[0];
  const zakatOut = sum(eY.filter((e) => e.fund === 'Zakada'));
  const helpedAmt = sum(helped, (c) => c.support_amount || 0);
  const highlights = [
    topCamp && topCamp.v ? `Ololaha ugu badan ee la taageeray: ${topCamp.c.title} — ${usd(topCamp.v)} (${pct(topCamp.v, T.income)} dakhliga).` : null,
    bestMonth && bestMonth.inn ? `Bisha ugu dakhliga badnayd: ${bestMonth.name} — ${usd(bestMonth.inn)}.` : null,
    donors.size ? `${donors.size} bixiye ayaa wax ku biiriyay; ${newDonors} ka mid ah waxay ahaayeen kuwo cusub.` : null,
    zakatOut ? `Zakada: ${usd(zakatOut)} ayaa loo qaybiyay qaybaha sharciga ah — sanduuq gooni ah.` : null,
    eY.length ? `${eY.length} kharash ayaa la ansixiyay, mid walbana xubin labaad ayaa ansixisay${avgDays != null ? ` (celcelis ${avgDays.toFixed(1)} maalmood)` : ''}.` : null,
    helped.length ? `${helped.length} codsi caawimaad ayaa la caawiyay${helpedAmt ? ` — ${usd(helpedAmt)}` : ''}.` : null,
    `${closedCount} ka mid ah 12-ka bilood ayaa la xiray oo la hubiyay.`,
  ].filter(Boolean);

  /* ================================================================ sheets */
  const s1 = sheet(
    h('div', { class: 'rp-cover' },
      h('div', { class: 'rp-brand' }, h('img', { src: 'assets/img/mark-wide.png', alt: '', width: 78, height: 48 }),
        h('div', {}, h('b', {}, 'Fiqi ', h('em', { text: 'Group' })), h('small', { text: 'Garasho Dhaqan iyo Guri Nabaddeed' }))),
      h('p', { class: 'rp-kicker', text: 'Warbixinta maaliyadda' }),
      h('h1', { text: `Sannadka ${year}` }),
      h('p', { class: 'rp-period', text: `1 Jannaayo – ${asOf === Y1 ? '31 Diseembar' : soDate(asOf).split(' ').slice(0, 2).join(' ')} ${year} · Lacagta la helay iyo kharashka la ansixiyay` }),
      h('div', { class: 'rp-status' },
        h('span', { class: closedCount === 12 ? 'ok' : 'warn', text: closedCount === 12 ? 'Bilaha oo dhan waa la xiray' : `${closedCount} / 12 bilood ayaa la xiray` }),
        h('span', { text: `La diyaariyay ${printed}` }),
        asOf < Y1 ? h('span', { class: 'warn', text: 'Sannadku weli wuu socdaa — tirooyinku waa ilaa maanta' }) : null)),
    section('1', 'Soo koobid', empty ? 'Sannadkan weli lacag lama diiwaan gelin. Warbixintu way buuxsamaysaa marka tabarucyada iyo kharashyada la geliyo.' : null,
      h('div', { class: 'rp-kpis' },
        chips('Lacagta soo gashay', usd(T.income), `${gY.length} tabaruc`),
        chips('Lacagta baxday', usd(T.spent), `${eY.length} kharash la ansixiyay`),
        chips('Farqiga sannadka', usd(T.income - T.spent), T.income ? `${pct(T.spent, T.income)} lacagta ayaa la isticmaalay` : null),
        chips('Haraaga dhammaadka', usd(T.closing), `Bilow ${usd(T.opening)}`),
        chips('Bixiyayaal', String(donors.size), `${newDonors} cusub`),
        chips('Codsiyo caawimaad', String(cY.length), `${helped.length} la caawiyay`))),
    empty ? null : section('', 'Muhiimadda sannadka', null, h('ul', { class: 'rp-high' }, highlights.map((t) => h('li', { text: t })))),
    h('p', { class: 'rp-note', text: 'Tirooyinku waa USD. Ballanqaadyada iyo kharashyada aan weli la ansixin kuma jiraan. Kharash kasta waxaa ansixiyay xubin aan ahayn qofka diiwaan geliyay.' }),
    pageFoot(org, year, 1));

  const s2 = sheet(
    section('2', 'Dakhliga iyo kharashka sanduuq kasta', 'Lacag kasta waxay ka tirsan tahay sanduuq. Zakadu waa sanduuq gooni ah oo kaliya u baxa siddeedda qaybood.',
      table(['Sanduuq', 'Haraaga bilowga', 'Soo galay', 'Baxay', 'Haraaga dhammaadka'],
        fund.map((r) => [FUND_LABEL[r.f], usd(r.opening), usd(r.income), usd(r.spent), h('b', { text: usd(r.closing) })]),
        { foot: ['Wadarta', usd(T.opening), usd(T.income), usd(T.spent), usd(T.closing)], align: ['', 'r', 'r', 'r', 'r'] })),
    section('3', 'Bil kasta', null,
      h('div', { class: 'rp-chart' }, paired({ title: `Soo galay iyo baxay ${year}`, names: ['Soo galay', 'Baxay'], money: usd, height: 200,
        data: months.map((m) => ({ label: m.name.slice(0, 3), a: m.inn, b: m.out })), empty: 'Weli xog ma jirto.' })),
      table(['Bisha', 'Soo galay', 'Baxay', 'Farqi', 'Haraaga', ''],
        months.map((m) => [m.name, usd(m.inn), m.out ? usd(m.out) : '—', usd(m.inn - m.out), usd(m.run), m.closed ? h('span', { class: 'rp-lock' }, icon('lock', 11), ' la xiray') : '']),
        { foot: ['Sannadka', usd(T.income), usd(T.spent), usd(T.income - T.spent), usd(T.closing), ''], align: ['', 'r', 'r', 'r', 'r', ''] })),
    pageFoot(org, year, 2));

  const byMethod = [...new Set(gY.map((g) => g.method))].map((m) => ({ label: m, value: sum(gY.filter((g) => g.method === m)) }));
  const campRows = campaigns.map((c) => {
    const r = sum(gY.filter((g) => g.campaign_id === c.id)); const s = sum(eY.filter((e) => e.campaign_id === c.id));
    const life = sum(G.filter((g) => g.campaign_id === c.id && g.received_on <= Y1)) - sum(E.filter((e) => e.campaign_id === c.id && e.spent_on <= Y1));
    return { c, r, s, life };
  }).filter((x) => x.r || x.s).sort((a, b) => b.r - a.r);
  const zakIn = sum(gY.filter((g) => g.fund === 'Zakada'));
  const zakRows = ZAKAT.map(([k, label]) => [`${label} (${k})`, usd(sum(eY.filter((e) => e.fund === 'Zakada' && e.zakat_category === k)))]);
  const zakOut = sum(eY.filter((e) => e.fund === 'Zakada'));

  const s3 = sheet(
    section('4', 'Halka dakhligu ka yimid', null,
      h('div', { class: 'rp-two' },
        h('div', {}, h('h3', { text: 'Hababka lacag-bixinta' }), hbars({ title: 'Hababka', data: byMethod, money: usd, empty: 'Weli ma jiro.' })),
        h('div', {}, h('h3', { text: 'Xubinnimada' }),
          h('dl', { class: 'rp-dl' },
            h('dt', { text: 'Xubno firfircoon' }), h('dd', { text: String(members.filter((m) => m.is_active).length) }),
            h('dt', { text: 'Xubinnimada la helay' }), h('dd', { text: usd(sum(dues)) }),
            h('dt', { text: 'Bilo la bixiyay' }), h('dd', { text: String(dues.length) }),
            h('dt', { text: 'Online (WaafiPay)' }), h('dd', { text: usd(sum(gY.filter((g) => g.source === 'waafipay'))) }))))),
    section('5', 'Ololeyaasha', 'Inta olole kasta la siiyay iyo inta laga bixiyay sannadkan.',
      campRows.length
        ? table(['Ololaha', 'Soo galay', 'Baxay', 'Haraaga (ilaa dhammaadka)'], campRows.map((x) => [x.c.title, usd(x.r), usd(x.s), usd(x.life)]),
            { foot: ['Wadarta', usd(sum(campRows, (x) => x.r)), usd(sum(campRows, (x) => x.s)), usd(sum(campRows, (x) => x.life))], align: ['', 'r', 'r', 'r'] })
        : h('p', { class: 'rp-empty', text: 'Weli olole lacag lagu diiwaan geliyay ma jiro.' })),
    section('6', 'Zakada — siddeedda qaybood (Quraan 9:60)', `Zakada la helay sannadkan: ${usd(zakIn)} · la bixiyay: ${usd(zakOut)} · haraaga sanduuqa: ${usd(fund.find((r) => r.f === 'Zakada').closing)}.`,
      table(['Qaybta', 'La bixiyay'], zakRows, { foot: ['Wadarta', usd(zakOut)], align: ['', 'r'] })),
    pageFoot(org, year, 3));

  const top = [...eY].sort((a, b) => Number(b.amount) - Number(a.amount)).slice(0, 12);
  const s4 = sheet(
    section('7', 'Kharashyada ugu waaweyn', `Kharash kasta waxaa ansixiyay xubin guddi oo aan ahayn qofka diiwaan geliyay. Celceliska waqtiga ansixinta: ${avgDays == null ? '—' : `${avgDays.toFixed(1)} maalmood`}.`,
      top.length
        ? table(['Taariikh', 'Kharashka', 'Ololaha', 'Sanduuq', 'Ansixiyay', 'Qiime'],
            top.map((e) => [soDate(e.spent_on), h('span', {}, h('b', { text: e.title }), e.payee ? h('small', { text: e.payee }) : null), camp(e.campaign_id), e.zakat_category ? `Zakada · ${e.zakat_category}` : e.fund, who(e.approved_by), usd(e.amount)]),
            { align: ['', '', '', '', '', 'r'] })
        : h('p', { class: 'rp-empty', text: 'Weli kharash la ansixiyay ma jiro sannadkan.' })),
    section('8', 'Xisaabaadka iyo isbarbardhigga', 'Halka lacagtu dhab ahaan taal dhammaadka muddada, iyo hubintii ugu dambeysay ee haraaga dhabta ah.',
      accounts.length
        ? table(['Akoonka', 'Cidda haysa', 'Diiwaanka', 'Hubintii dambe', 'Farqi'],
            accounts.map((a) => {
              const c = checks.find((x) => x.account_id === a.id && x.checked_on <= asOf);
              const d = c ? Number(c.actual_balance) - Number(c.expected_balance) : null;
              return [a.name, a.holder || '—', money(expected(a), a.currency), c ? soDate(c.checked_on) : 'Lama hubin',
                d == null ? '—' : Math.abs(d) < 0.01 ? h('span', { class: 'rp-ok' }, icon('check', 12), ' isku mid') : h('span', { class: 'rp-bad', text: money(d, a.currency) })];
            }), { align: ['', '', 'r', '', 'r'] })
        : h('p', { class: 'rp-empty', text: 'Weli akoon lacageed lama diiwaan gelin (Xisaabaadka).' })),
    pageFoot(org, year, 4));

  const byCat = [...new Set(cY.map((c) => c.category))].map((k) => [k, String(cY.filter((c) => c.category === k).length), String(cY.filter((c) => c.category === k && ['la caawiyay', 'la xiray'].includes(c.status)).length)]);
  const s5 = sheet(
    section('9', 'Adeegyada bulshada', null,
      h('div', { class: 'rp-kpis rp-kpis-4' },
        chips('Codsiyo la helay', String(cY.length)),
        chips('La caawiyay', String(helped.length), helped.length ? usd(sum(helped, (c) => c.support_amount || 0)) : null),
        chips('La diiday', String(cY.filter((c) => c.status === 'la diiday').length)),
        chips('Ka faa’iidaystayaal cusub', String(bY.length), bY.length ? `${sum(bY, (b) => b.household_size || 0)} qof` : null)),
      byCat.length ? table(['Nooca', 'Codsiyo', 'La caawiyay'], byCat, { align: ['', 'r', 'r'] }) : null),
    section('10', 'Habka loo diyaariyay', null,
      h('ul', { class: 'rp-basis' },
        h('li', { text: 'Habka lacagta caddaanka ah (cash basis): tabaruc waxaa la tiriyaa marka la helo, kharashna marka la ansixiyo.' }),
        h('li', { text: 'Ballanqaadyada, kharashyada sugaya ansixinta iyo kuwa la diiday kuma jiraan.' }),
        h('li', { text: 'Tirooyinku waa USD. ' + (sosIn || sosOut ? `Shilin Soomaali gooni ayaa loo xisaabiyay: soo galay ${money(sosIn, 'SOS')}, baxay ${money(sosOut, 'SOS')}.` : 'Shilin Soomaali lama diiwaan gelin.') }),
        h('li', { text: 'Diiwaanka isbeddel kasta waa la hayaa (Dhaqdhaqaaqa) lamana tirtiri karo; bilaha la xiray lama bedeli karo.' }),
        h('li', { text: 'Tirooyinkani waa kuwa bogga dadweynaha "Sida aan u xisaabtanno" ku qoran — isku xog ayay ka yimaadaan.' }))),
    h('div', { class: 'rp-sign' },
      ['Guddoomiyaha', 'Xisaabiyaha', 'Xubin guddiga hubinta'].map((r) => h('div', {}, h('i'), h('b', { text: r }), h('small', { text: 'Magac · saxiix · taariikh' })))),
    pageFoot(org, year, 5));

  return [s1, s2, s3, s4, s5];
}

/* ---------------------------------------------------------------- boot */
if (!window.__rpPreview) (async () => {
  const report = $('report');
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) { location.replace(`soo-gal.html?ku-noqo=${encodeURIComponent('warbixin.html' + location.search)}`); return; }
  const { data: me } = await supabase.from('profiles').select('role').eq('id', session.user.id).maybeSingle();
  if (!me || !STAFF.includes(me.role)) {
    report.replaceChildren(sheet(h('p', { class: 'rp-empty', text: 'Warbixintan waxaa arki kara maamulka, xisaabiyayaasha iyo guddiga oo keliya.' })));
    return;
  }
  const now = new Date().getFullYear();
  const q = Number(new URLSearchParams(location.search).get('sannad'));
  const year = q >= 2020 && q <= now ? q : now;
  const yearSel = $('rpYear');
  for (let y = now; y >= Math.min(year, now - 4); y--) yearSel.append(new Option(String(y), String(y), false, y === year));
  yearSel.addEventListener('change', () => { location.search = `?sannad=${yearSel.value}`; });
  $('rpPrint').addEventListener('click', () => window.print());
  document.title = `Warbixinta Maaliyadda ${year} — Fiqi Group`;
  try {
    report.replaceChildren(...await build(year));
  } catch (e) {
    console.error('[fiqi] report:', e);
    report.replaceChildren(sheet(h('p', { class: 'rp-empty', text: 'Warbixinta lama diyaarin karin. Dib u cusboonaysii boggan.' })));
  }
})();
