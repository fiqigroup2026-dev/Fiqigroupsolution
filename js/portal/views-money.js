/**
 * Fiqi Group portal — the money views.
 * Each view returns { title, sub, actions, body }; app.js frames it.
 */
import { activeMatch, matchForm, matchPanel } from './views-members.js';
import { updatesPane } from './views-updates.js';
import { accountSelect } from './views-accounts.js';
import { countryField } from './branch.js';
import { phaseOf } from '../phase.js'; // the same rule as the database, the website and the app
import {
  h, icon, btn, tag, fld, inp, ta, sel, chk, empty, searchBox, seg, group,
  money, soDate, ago, today, toast, openDrawer, confirmStep, initials, dbMessage,
} from './ui.js';
import {
  supabase, store, me, can, write, FUNDS, FUND_LABEL, ZAKAT, METHODS, CATEGORIES,
  CAMPAIGN_STATUS, CONTRIB_STATUS, EXPENSE_STATUS, campaignById, campaignTitle,
  personName, sum, received, approved, pendingExpenses, newMessages, pendingWells,
  campaignMoney, fundMoney, publicUrl, slugify, downloadCsv, donorKey, donorCount,
  uploadFile, receiptLink, coverUrl, RECEIPT_PREFIX, monthlyRaised, cumulative, knownDonors, parseMoneySms, countryName, saveEdit,
} from './data.js';
import { columns, segmented, area, paired, FUND_COLOR, FUND_ORDER } from './charts.js';
import { contactNote, logContact, phoneKey, pledgeReminded, receiptSent, receiptText, unsentReceipts, waHref } from './contacts.js';

const fmtMoney = (v) => money(v);

/** The fund split as segmented-bar parts, in the fixed fund order. */
function fundParts(rows) {
  return FUND_ORDER.map((f) => ({ name: FUND_LABEL[f], value: sum(rows.filter((r) => r.fund === f)), color: FUND_COLOR[f] }));
}

/** Open a stored receipt (private bucket → short signed link). */
async function openReceipt(stored) {
  // Opened inside the click so pop-up blockers allow it, then pointed at the
  // signed link once that arrives. ('noopener' would make open() return null.)
  const w = window.open('', '_blank');
  if (w) w.opener = null;
  try {
    const url = await receiptLink(stored);
    if (w) w.location.href = url; else window.open(url, '_blank', 'noopener');
  } catch (e) { w?.close(); toast(dbMessage(e)); }
}

/** A file input that takes a photo straight from the phone camera. */
export function photoField(label, hint, { accept = 'image/*,application/pdf', current } = {}) {
  const input = h('input', { type: 'file', accept, class: 'inp', style: 'padding:9px' });
  const preview = h('div', { class: 'photo-prev', hidden: true });
  input.addEventListener('change', () => {
    const f = input.files?.[0];
    preview.replaceChildren();
    if (!f) { preview.hidden = true; return; }
    preview.hidden = false;
    if (f.type.startsWith('image/')) {
      const img = h('img', { alt: '' });
      img.src = URL.createObjectURL(f);
      preview.append(img);
    }
    preview.append(h('span', { text: `${f.name} · ${(f.size / 1024).toFixed(0)} KB — waa la yarayn doonaa ka hor dirista` }));
  });
  const node = fld(label, h('div', { style: 'display:grid;gap:8px' }, input, preview,
    current ? h('span', { class: 'hint', text: 'Mid horay ayaa loo lifaaqay. Haddii aad mid cusub doorato, kan hore wuu haraayaa diiwaanka kaydka.' }) : null), hint);
  node.file = () => input.files?.[0] || null;
  return node;
}

const STATUS_TAG = { furan: ['Furan', 'ok'], qabyo: ['Qabyo', 'warn'], xiran: ['La xiray', 'mute'] };

const PHASE_TAG = { draft: ['Qabyo — dadweynuhu ma arkaan', 'warn'], upcoming: ['Soo socda', 'info'], ongoing: ['Socda', 'ok'], completed: ['La dhammeeyay', 'mute'] };

/**
 * Where this campaign shows, and what it still lacks before it reads well
 * there: the website page, the app (the same data — both read it live), push
 * to phones that follow new campaigns, and the share preview. A checklist
 * of what donors look for on a fundraiser page (photo, story, goal, what a
 * gift does, place, dates).
 */
function reachPanel(c) {
  const phase = phaseOf(c);
  const live = phase !== 'draft';
  const site = location.origin.replace(/\/$/, '');
  const checks = [
    [!!c.cover_url, 'Sawir dabool (cover)', 'Bogagga sawir leh ayaa aad loogu deeqaa'],
    [!!(c.summary && c.summary.length >= 30), 'Soo koobid (ugu yaraan 30 xaraf)', 'Waxa ka muuqda kaarka iyo wadaagidda'],
    [!!(c.description && c.description.length >= 200), 'Sheeko buuxda (200+ xaraf)', 'Maxaa loo baahan yahay, yaa ka faa’iidaysanaya'],
    [Number(c.goal_amount) > 0, 'Yool lacageed', 'Bar-horumarku wuxuu dhiirrigeliyaa bixiyayaasha'],
    [Array.isArray(c.impact) && c.impact.length >= 2, 'Waxa deeq kasta qabato (2+ qiime)', '“$25 = biyo qoys bil” — badhamada bixinta'],
    [!!c.location, 'Goobta', 'Khariidadda iyo kalsoonida'],
    [!!c.starts_on, 'Taariikhda bilowga', 'Waxay go’aamisaa “soo socda” ama “socda”'],
  ];
  const done = checks.filter(([ok]) => ok).length;
  const row = (on, label, note) => h('div', { class: 'olist-row' }, h('span', { class: `tag t-${on ? 'ok' : 'mute'}` }, on ? icon('check', 13) : '—'), h('span', { text: label }), note ? h('small', { class: 'sub', text: note }) : null);
  const [pl, pk] = PHASE_TAG[phase];
  return h('div', { class: 'panel', style: 'margin-top:16px' },
    h('div', { class: 'panel-h' }, h('div', {},
      h('h2', {}, 'Halka uu ka muuqdo ', tag(pl, pk)),
      h('p', { text: live ? 'Website-ka iyo app-ka waxay akhriyaan isla xogtan isla markiiba — beddel kasta oo halkan ah wuu ka muuqanayaa labadaba.' : 'Qabyo: cidna ma arki karto ilaa aad daabacdo.' }))),
    h('div', { class: 'panel-b', style: 'display:grid;gap:14px' },
      h('div', { class: 'olist' },
        row(live, 'Website-ka', live ? `${site}/olole.html?olole=${c.slug}` : null),
        row(live, 'App-ka (Ololeyaal, Hoyga, Horumarka)'),
        row(live && phase !== 'completed', 'Ogeysiis taleefannada', live ? 'Marka la daabaco: kuwa la socda mashaariicda cusub ee dalkaas' : null),
        row(live, 'Horumarka', phase === 'upcoming' ? 'Waxay ku jirtaa “Soo socda” ilaa taariikhda bilowga' : phase === 'ongoing' ? '“Socda”' : phase === 'completed' ? '“La dhammeeyay”' : null)),
      live ? h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' },
        h('a', { class: 'b b-sec b-sm', href: `olole.html?olole=${encodeURIComponent(c.slug)}`, target: '_blank', rel: 'noopener' }, icon('globe', 14), ' Eeg website-ka'),
        h('a', { class: 'b b-sec b-sm', href: `horumarka.html`, target: '_blank', rel: 'noopener' }, icon('chart', 14), ' Eeg horumarka')) : null,
      h('div', {},
        h('p', { style: 'margin:0 0 8px;font-weight:600', text: `Diyaarinta bogga · ${done}/${checks.length}` }),
        h('div', { class: 'meter', style: 'margin-bottom:10px' }, h('i', { style: `width:${Math.round((done / checks.length) * 100)}%` })),
        h('div', { class: 'olist' }, checks.map(([ok, label, note]) => row(ok, label, ok ? null : note))))));
}
const EXP_TAG = { 'qabyo': 'mute', 'la gudbiyay': 'warn', 'la ansixiyay': 'ok', 'la diiday': 'bad' };
const CON_TAG = { 'la helay': 'ok', 'ballanqaad': 'warn', 'la joojiyay': 'bad' };

/** Shared filter state per view, so it survives a refresh. */
const F = {
  campaigns: { q: '', status: 'all' },
  contributions: { q: '', status: 'all', campaign: '', fund: '' },
  expenses: { q: '', status: 'la gudbiyay', campaign: '' },
};

const pct = (a, b) => (b ? Math.min(100, (a / b) * 100) : 0);
const needCampaign = (ctx) => empty({
  ic: 'flag',
  title: 'Marka hore abuur olole',
  text: 'Tabaruc, kharash iyo ka faa’iidayste kasta waxay ka tirsan yihiin olole. Abuur ololaha ugu horreeya, ka dibna halkan ku soo noqo.',
  actions: can.record() ? [btn('Abuur olole', 'pri', () => campaignForm(null, ctx), { icon: 'plus' })] : [],
});

/* =================================================================== */
/* OVERVIEW                                                            */
/* =================================================================== */

export function overview(ctx) {
  const rec = received();
  const appr = approved();
  const waiting = pendingExpenses();
  const raised = sum(rec);
  const spent = sum(appr);
  const open = store.campaigns.filter((c) => c.status === 'furan');
  const pledged = store.contributions.filter((c) => c.status === 'ballanqaad');

  // Members see their own giving, not the organisation's books.
  if (!can.staff()) return memberOverview(ctx);

  const kpis = h('div', { class: 'kpis' },
    // The public site shows published campaigns only; say how much of the total that is.
    kpi('La ururiyay', money(raised), (() => { const pub = sum(rec.filter((c) => campaignById(c.campaign_id)?.is_published)); return `${rec.length} tabaruc · ${donorCount(rec)} bixiye${pub !== raised ? ` · dadweynaha ${money(pub)}` : ''}`; })()),
    kpi('La bixiyay', money(spent), raised ? `${Math.round(pct(spent, raised))}% lacagta la ururiyay` : `${appr.length} kharash`),
    kpi('Haraaga', money(raised - spent), `${open.length} olole oo furan`),
    kpi('Sugaya ansixin', String(waiting.length), waiting.length ? money(sum(waiting)) + ' oo la sugayo' : 'Wax sugaya ma jiro', waiting.length > 0));

  // First run: tell people what to do, in order.
  const fresh = !store.campaigns.length;
  const setup = fresh ? checklist(ctx) : null;

  const attention = h('div', { class: 'panel' },
    h('div', { class: 'panel-h' }, h('div', {}, h('h2', { text: 'Waxa ku sugaya' }), h('p', { text: 'Hawlaha u baahan go’aan ama jawaab' }))),
    h('div', { class: 'panel-b' },
      todo(waiting.length, 'Kharash sugaya ansixin', can.approve() ? 'Ansixi ama diid' : 'Guddiga ayaa ansixiya', 'kharashyada'),
      todo(newMessages().length, 'Fariimo cusub', 'Foomka "Nala soo xiriir"', 'fariimaha'),
      todo(pendingWells().length, 'Ceelal sugaya xaqiijin', 'Soo-jeedinta dadweynaha', 'ceelasha'),
      todo(pledged.length, 'Ballanqaadyo aan weli la helin', pledged.length ? money(sum(pledged)) + ' la sugayo' : 'Ma jiro', 'tabaruca'),
      todo(open.filter(endsSoon).length, 'Olole dhammaanaya 7 maalmood gudahood', 'Kordhi muddada ama xir', 'ololeyaasha')));

  const camps = h('div', { class: 'panel' },
    h('div', { class: 'panel-h' },
      h('div', {}, h('h2', { text: 'Ololeyaasha' }), h('p', { text: 'Horumarka yoolka iyo haraaga' })),
      btn('Dhammaan', 'ghost', () => ctx.go('ololeyaasha'), { sm: true })),
    h('div', { class: 'panel-b' },
      store.campaigns.length
        ? store.campaigns.slice(0, 6).map((c) => {
            const m = campaignMoney(c.id);
            return h('div', { class: 'crow' },
              h('div', { class: 'crow-top' },
                h('b', { text: c.title }),
                h('span', { text: c.goal_amount ? `${money(m.raised, c.currency)} / ${money(c.goal_amount, c.currency)}` : money(m.raised, c.currency) })),
              c.goal_amount ? h('div', { class: 'track' }, h('i', { style: `width:${Math.max(1, pct(m.raised, Number(c.goal_amount)))}%` })) : null);
          })
        : h('p', { class: 'hint', style: 'padding:16px 0;color:var(--app-mute);font-size:14px', text: 'Weli olole ma jiro.' })));

  const feed = h('div', { class: 'panel', style: 'margin-top:18px' },
    h('div', { class: 'panel-h' },
      h('div', {}, h('h2', { text: 'Dhaqdhaqaaqa ugu dambeeyay' }), h('p', { text: 'Waxaa qora kaydka xogta — lama bedeli karo' })),
      btn('Dhammaan', 'ghost', () => ctx.go('dhaqdhaqaaqa'), { sm: true })),
    h('div', { class: 'panel-b' },
      store.audit.length
        ? store.audit.slice(0, 8).map(activityRow)
        : h('p', { style: 'padding:16px 0;color:var(--app-mute);font-size:14px', text: 'Wax dhaqdhaqaaq ah weli ma jiro. Isbeddel kasta oo lacag ama olole ah halkan ayuu ka muuqan doonaa.' })));

  return {
    title: 'Guudmar',
    sub: `Ku soo dhawoow, ${me.profile.full_name.split(' ')[0]}. Waa kan xaaladda lacagta bulshada maanta.`,
    actions: can.record() ? [btn('Olole cusub', 'pri', () => campaignForm(null, ctx), { icon: 'plus' })] : [],
    body: h('div', {}, setup, kpis,
      h('div', { class: 'grid-2' },
        h('div', { class: 'panel' },
          h('div', { class: 'panel-h' },
            h('div', {}, h('h2', { text: 'Soo galay iyo baxay' }), h('p', { text: '12-kii bilood ee u dambeeyay · la helay iyo la ansixiyay oo keliya' })),
            btn('Falanqayn', 'ghost', () => ctx.go('falanqayn'), { sm: true, icon: 'chart' })),
          h('div', { class: 'panel-pad' }, paired({ title: 'Soo galay iyo baxay bil kasta', names: ['Soo galay', 'Baxay'], money: fmtMoney,
            data: inOut(rec, appr),
            empty: 'Marka tabaruca ugu horreeya la diiwaan geliyo, bil kasta halkan ayay ka muuqanaysaa.' }))),
        h('div', { class: 'panel' },
          h('div', { class: 'panel-h' }, h('div', {}, h('h2', { text: 'Sanduuqyada' }), h('p', { text: 'Sida lacagta la helay u qaybsan tahay' }))),
          h('div', { class: 'panel-pad' }, segmented({ title: 'Qaybinta sanduuqyada', parts: fundParts(rec), money: fmtMoney,
            empty: 'Weli lacag ma jirto. Zakada, sadaqada iyo lacagta guud waa la kala saarayaa marka ay timaado.' })))),
      h('div', { class: 'grid-2' }, attention, camps), feed),
  };
}

/** Money in and approved money out for the last 12 months, aligned by month. */
function inOut(rec, appr) {
  const inn = monthlyRaised(rec);
  const out = monthlyRaised(appr.map((e) => ({ ...e, received_on: e.spent_on })));
  return inn.map((m, i) => ({ label: m.label, a: m.value, b: out[i]?.value || 0 }));
}

function memberOverview(ctx) {
  const mine = store.contributions.filter((c) => c.profile_id === me.profile.id);
  const total = sum(mine.filter((c) => c.status === 'la helay'));
  return {
    title: 'Guudmar',
    sub: `Ku soo dhawoow, ${me.profile.full_name.split(' ')[0]}.`,
    actions: [],
    body: h('div', {},
      h('div', { class: 'kpis', style: 'grid-template-columns:repeat(3,minmax(0,1fr))' },
        kpi('Tabarucaaga', money(total), `${mine.length} jeer`),
        kpi('Ololeyaasha aad taageertay', String(new Set(mine.map((c) => c.campaign_id)).size), 'Olole'),
        kpi('Ololeyaasha furan', String(store.campaigns.filter((c) => c.status === 'furan').length), 'Hadda')),
      h('div', { class: 'panel', style: 'margin-top:18px' },
        h('div', { class: 'panel-h' }, h('h2', { text: 'Taariikhda tabarucaaga' })),
        mine.length ? contributionTable(mine, ctx, { compact: true })
          : h('div', { class: 'panel-pad' }, empty({
              ic: 'heart', title: 'Weli tabaruc kuuma diiwaan gashan',
              text: 'Marka xisaabiyuhu diiwaan geliyo tabaruc aad bixisay oo uu akoonkaaga ku xiro, halkan ayuu ka muuqan doonaa.',
              actions: [h('a', { class: 'b b-sec', href: 'ololeyaasha.html', target: '_blank' }, icon('globe', 16), 'Eeg ololeyaasha')],
            })))),
  };
}

function kpi(k, v, s, warn) {
  return h('div', { class: 'kpi' + (warn ? ' kpi-warn' : '') },
    h('div', { class: 'kpi-k' }, h('i'), k),
    h('div', { class: 'kpi-v', text: v }),
    h('div', { class: 'kpi-s', text: s }));
}

function todo(n, title, subline, view) {
  return h('a', { class: 'todo', href: `#${view}` },
    h('span', { class: 'todo-n' + (n ? '' : ' zero'), text: String(n) }),
    h('span', {}, h('b', { text: title }), h('small', { text: subline })),
    icon('arrow', 16));
}

function endsSoon(c) {
  if (!c.ends_on) return false;
  const days = (new Date(c.ends_on) - new Date(today())) / 864e5;
  return days >= 0 && days <= 7;
}

function checklist(ctx) {
  const s = store.settings || {};
  const hasPay = !!(s.evc_number || s.zaad_number || s.sahal_number || s.edahab_number || s.hawala_details || s.bank_details);
  const hasCommittee = store.profiles.some((p) => p.role === 'guddi' && p.is_active) || store.invites.some((i) => i.role === 'guddi');
  const steps = [
    [hasPay, 'Geli lambarrada lacag-bixinta', 'Bogga Taageer wuxuu muujiyaa — hadda waa madhan yahay', 'dejinta'],
    [hasCommittee, 'Casuun xubin guddi', 'Qofna ma ansixin karo kharashkiisa; guddi la’aan kharash lama bixin karo', 'isticmaalayaasha'],
    [store.campaigns.length > 0, 'Abuur ololaha ugu horreeya', 'Yool, muddo iyo sheeko — kadibna waa la wadaagi karaa', 'ololeyaasha'],
    [store.contributions.length > 0, 'Diiwaan geli tabaruca ugu horreeya', 'Magaca, qiimaha, habka iyo tixraaca SMS-ka', 'tabaruca'],
  ];
  const done = steps.filter((x) => x[0]).length;
  return h('div', { class: 'panel', style: 'margin-bottom:18px' },
    h('div', { class: 'panel-h' },
      h('div', {}, h('h2', { text: 'Bilow portalka' }), h('p', { text: `${done} ka mid ah ${steps.length} tallaabo` })),
      h('div', { class: 'track', style: 'width:140px;margin:0' }, h('i', { style: `width:${(done / steps.length) * 100}%` }))),
    h('div', { class: 'panel-b' }, steps.map(([ok, t, sub, view], i) =>
      h('a', { class: 'todo', href: `#${view}` },
        h('span', { class: 'todo-n' + (ok ? ' zero' : ''), style: ok ? 'background:#e6efe9;color:#2f5a4b' : '' }, ok ? icon('check', 16) : String(i + 1)),
        h('span', {}, h('b', { text: t, style: ok ? 'text-decoration:line-through;color:var(--app-mute)' : '' }), h('small', { text: sub })),
        icon('arrow', 16)))));
}

export function activityRow(a) {
  const kind = ['ansixiyay', 'abuuray', 'furay', 'dib u furay'].includes(a.action) ? 'c-money'
    : ['diiday', 'tirtiray', 'joojiyay', 'xiray'].includes(a.action) ? 'c-bad'
    : a.action.includes('gudbiyay') ? 'c-warn' : '';
  const ic = { olole: 'flag', tabaruc: 'heart', kharash: 'receipt', 'ka faa’iidayste': 'people', "ka faa'iidayste": 'people', isticmaale: 'user', ceel: 'water' }[a.entity] || 'pulse';
  return h('div', { class: 'act' },
    h('span', { class: `act-ic ${kind}` }, icon(ic, 15)),
    h('div', {},
      h('p', {}, h('b', { text: a.actor_name || 'Nidaamka' }), ` ${a.action} ${a.entity}`),
      a.summary ? h('small', { text: a.summary }) : null),
    h('time', { datetime: a.at, title: new Date(a.at).toLocaleString(), text: ago(a.at) }));
}

/* =================================================================== */
/* CAMPAIGNS                                                           */
/* =================================================================== */

export function campaigns(ctx) {
  const f = F.campaigns;
  const all = store.campaigns;
  const list = all.filter((c) =>
    (f.status === 'all' || c.status === f.status) &&
    (!f.q || `${c.title} ${c.location || ''} ${c.category}`.toLowerCase().includes(f.q.toLowerCase())));

  const count = (s) => all.filter((c) => c.status === s).length;
  const toolbar = h('div', { class: 'bar' },
    seg([['all', 'Dhammaan', all.length], ['furan', 'Furan', count('furan')], ['qabyo', 'Qabyo', count('qabyo')], ['xiran', 'La xiray', count('xiran')]],
      f.status, (v) => { f.status = v; ctx.rerender(); }),
    searchBox('Raadi olole…', (e) => { f.q = e.target.value; ctx.rerenderSoft(); }));

  let body;
  if (!all.length) {
    body = empty({
      ic: 'flag', title: 'Weli olole ma jiro',
      text: 'Olole waa mashruuc lacag loo ururinayo — ceel, caafimaad, waxbarasho. Wuxuu helaa bog dadweyne oo la wadaagi karo, horumarka yoolka iyo liiska bixiyayaasha.',
      actions: can.record() ? [btn('Abuur olole', 'pri', () => campaignForm(null, ctx), { icon: 'plus' })] : [],
    });
  } else if (!list.length) {
    body = empty({ ic: 'search', title: 'Wax lama helin', text: 'Bedel raadinta ama shaandheynta.' });
  } else {
    body = h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' },
      h('thead', {}, h('tr', {},
        h('th', { text: 'Ololaha' }), h('th', { text: 'Xaalad' }), h('th', { text: 'Horumarka' }),
        h('th', { class: 'r', text: 'Haraaga' }), h('th', { text: 'Dhammaad' }), h('th', { text: '' }))),
      h('tbody', {}, list.map((c) => {
        const m = campaignMoney(c.id);
        const [lbl, k] = STATUS_TAG[c.status] || [c.status, 'mute'];
        return h('tr', {},
          h('td', {}, h('a', { class: 'rowlink', href: `#olole/${c.id}`, text: c.title }), h('span', { class: 'sub', text: [c.category, c.location, can.hq() && !me.view ? countryName(c.country) : null].filter(Boolean).join(' · ') })),
          h('td', {}, tag(lbl, k), c.is_published ? h('span', { class: 'sub', text: PHASE_TAG[phaseOf(c)][0] }) : h('span', { class: 'sub', text: 'Lama daabicin' })),
          h('td', { style: 'min-width:190px' },
            h('span', { class: 'num pos', text: money(m.raised, c.currency) }),
            c.goal_amount ? h('span', { class: 'sub', text: `${Math.round(pct(m.raised, Number(c.goal_amount)))}% ee ${money(c.goal_amount, c.currency)}` }) : null,
            c.goal_amount ? h('div', { class: 'track', style: 'margin-top:6px' }, h('i', { style: `width:${Math.max(1, pct(m.raised, Number(c.goal_amount)))}%` })) : null),
          h('td', { class: 'r num', text: money(m.balance, c.currency) }),
          h('td', { text: c.ends_on ? soDate(c.ends_on) : '—' }),
          h('td', { class: 'acts' }, campaignActions(c, ctx)));
      }))));
  }

  return {
    title: 'Ololeyaasha',
    sub: 'Mashaariicda lacag-ururinta. Olole kasta oo la daabacay wuxuu leeyahay bog dadweyne iyo xiriir la wadaagi karo.',
    actions: can.record() ? [btn('Olole cusub', 'pri', () => campaignForm(null, ctx), { icon: 'plus' })] : [],
    body: h('div', {}, all.length ? toolbar : null, body),
  };
}

function campaignActions(c, ctx) {
  const out = [];
  if (c.is_published) {
    out.push(btn('', 'ghost', async () => {
      try { await navigator.clipboard.writeText(publicUrl(c.slug)); toast('Xiriirka waa la koobiyeeyay'); }
      catch { toast(publicUrl(c.slug)); }
    }, { sm: true, icon: 'link', title: 'Koobi xiriirka' }));
    out.push(h('a', { class: 'b b-ghost b-sm', href: publicUrl(c.slug), target: '_blank', rel: 'noopener', title: 'Fiiri bogga dadweynaha' }, icon('ext', 15)));
  }
  if (can.record()) {
    out.push(btn('Wax ka bedel', 'sec', () => campaignForm(c, ctx), { sm: true }));
    if (c.status === 'xiran') out.push(btn('Dib u fur', 'sec', () => lifecycle(c, { status: 'furan' }, 'Ololaha waa la dib u furay', ctx), { sm: true }));
    else {
      out.push(btn('Kordhi', 'sec', () => extendForm(c, ctx), { sm: true, title: 'Kordhi muddada' }));
      if (!activeMatch(c.id)) out.push(btn('Isku-dhig', 'sec', () => matchForm(null, c, ctx), { sm: true, title: 'Deeq-bixiye ayaa labanlaabaya tabarucyada' }));
      out.push(btn('Xir', 'bad', () => closeForm(c, ctx), { sm: true }));
    }
  }
  return out;
}

/* =================================================================== */
/* CAMPAIGN DETAIL — #olole/<id>                                        */
/* =================================================================== */

const DETAIL = { tab: 'tabaruc' };

export function campaignDetail(ctx, id) {
  const c = store.campaigns.find((x) => x.id === id);
  if (!c) {
    return { title: 'Ololaha lama helin', sub: '', actions: [btn('Ololeyaasha', 'sec', () => ctx.go('ololeyaasha'), { icon: 'arrow' })],
      body: empty({ ic: 'search', title: 'Ololahan ma jiro', text: 'Waxaa laga yaabaa in la tirtiray, ama xiriirku khaldan yahay.' }) };
  }
  const m = campaignMoney(c.id);
  const gifts = store.contributions.filter((x) => x.campaign_id === c.id);
  const got = gifts.filter((x) => x.status === 'la helay');
  const spends = store.expenses.filter((x) => x.campaign_id === c.id);
  const bens = store.beneficiaries.filter((x) => x.campaign_id === c.id);
  const log = store.audit.filter((a) => a.record_id === c.id || gifts.some((g) => g.id === a.record_id) || spends.some((s) => s.id === a.record_id));
  const goal = Number(c.goal_amount || 0);
  const pctGoal = goal ? Math.min(100, (m.raised / goal) * 100) : null;
  const daysLeft = c.ends_on ? Math.ceil((new Date(c.ends_on) - new Date(today())) / 864e5) : null;
  const [lbl, kind] = STATUS_TAG[c.status] || [c.status, 'mute'];

  const actions = [];
  if (can.record()) {
    actions.push(btn('Tabaruc', 'pri', () => contributionForm(null, ctx, { campaign_id: c.id }), { icon: 'plus' }));
    actions.push(btn('Kharash', 'sec', () => expenseForm(null, ctx, { campaign_id: c.id }), { icon: 'plus' }));
  }

  const head = h('div', { class: 'detail-head' },
    c.cover_url ? h('div', { class: 'detail-cover' }, h('img', { src: c.cover_url, alt: '' })) : null,
    h('div', { class: 'detail-meta' },
      h('div', { class: 'detail-tags' }, tag(lbl, kind), c.is_published ? tag('Bogga dadweynaha', 'info') : tag('Lama daabicin', 'mute'), tag(c.category, 'mute')),
      h('p', { text: [c.location, c.organiser, c.starts_on ? `Laga bilaabay ${soDate(c.starts_on)}` : null, c.ends_on ? `Dhammaad ${soDate(c.ends_on)}` : 'Muddo furan'].filter(Boolean).join(' · ') }),
      c.summary ? h('p', { class: 'detail-sum', text: c.summary }) : null,
      c.status === 'xiran' && c.closed_note ? h('p', { class: 'note note-plain', text: `Natiijada: ${c.closed_note}` }) : null,
      h('div', { class: 'detail-acts' }, campaignActions(c, ctx))));

  const kpis = h('div', { class: 'kpis kpis-5' },
    kpi('La ururiyay', money(m.raised, c.currency), goal ? `${Math.round(pctGoal)}% ee ${money(goal, c.currency)}` : `${got.length} tabaruc`),
    kpi('La bixiyay', money(m.spent, c.currency), `${spends.filter((x) => x.status === 'la ansixiyay').length} kharash oo la ansixiyay`),
    kpi('Haraaga', money(m.balance, c.currency), 'La heli karo ololahan'),
    kpi('Bixiyayaal', String(donorCount(got)), [m.pledged ? `${money(m.pledged, c.currency)} ballanqaad` : null,
      `${(store.followers || []).filter((f) => f.campaign_id === c.id && f.confirmed_at && !f.stopped_at).length} raacaya email`].filter(Boolean).join(' · '), m.pledged > 0),
    kpi(daysLeft != null && daysLeft < 0 ? 'Muddada' : 'Maalmo hadhay', c.status === 'xiran' ? '—' : daysLeft == null ? '∞' : String(Math.max(0, daysLeft)),
      c.status === 'xiran' ? 'Ololaha waa la xiray' : daysLeft == null ? 'Taariikh dhammaad ma laha' : daysLeft < 0 ? 'Muddadu way dhaaftay — kordhi ama xir' : soDate(c.ends_on), daysLeft != null && daysLeft >= 0 && daysLeft <= 7 && c.status !== 'xiran'));

  const meter = goal ? h('div', { class: 'meter', role: 'meter', 'aria-valuemin': 0, 'aria-valuemax': goal, 'aria-valuenow': m.raised, 'aria-label': `${Math.round(pctGoal)}% yoolka` },
    h('i', { style: `width:${Math.max(0.8, pctGoal)}%` })) : null;

  const charts = h('div', { class: 'grid-2' },
    h('div', { class: 'panel' },
      h('div', { class: 'panel-h' }, h('div', {}, h('h2', { text: 'Lacagta la ururiyay, wadar ahaan' }), h('p', { text: goal ? 'Xariiqda tooska ah waa yoolka' : 'Wadarta kororta marka lacag timaado' }))),
      h('div', { class: 'panel-pad' }, area({ title: `Wadarta ${c.title}`, points: cumulative(got), goal, money: (v) => money(v, c.currency),
        empty: 'Marka tabaruca ugu horreeya la diiwaan geliyo, koritaanka halkan ayuu ka muuqanayaa.' }))),
    h('div', { class: 'panel' },
      h('div', { class: 'panel-h' }, h('div', {}, h('h2', { text: 'Sanduuqyada ololahan' }), h('p', { text: 'Kharash wuxuu ka bixi karaa sanduuqiisa oo keliya' }))),
      h('div', { class: 'panel-pad' }, segmented({ title: `Sanduuqyada ${c.title}`, parts: fundParts(got), money: (v) => money(v, c.currency),
        empty: 'Weli lacag lama helin.' }))));

  // ---- tabs ----
  const tabs = seg([
    ['tabaruc', 'Tabaruca', gifts.length], ['kharash', 'Kharashyada', spends.length],
    ...(can.staff() ? [['faaiido', 'Ka faa’iidaystayaal', bens.length]] : []),
    ...(can.staff() ? [['wararka', 'Wararka', (store.updates || []).filter((u) => u.campaign_id === c.id).length]] : []),
    ['taariikh', 'Taariikhda', log.length], ['sheeko', 'Sheekada'],
  ], DETAIL.tab, (v) => { DETAIL.tab = v; ctx.rerender(); });

  let pane;
  if (DETAIL.tab === 'kharash') {
    pane = spends.length ? h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' },
      h('thead', {}, h('tr', {}, h('th', { text: 'Taariikh' }), h('th', { text: 'Kharashka' }), h('th', { text: 'Sanduuq' }), h('th', { text: 'Xaalad' }), h('th', { class: 'r', text: 'Qiime' }), h('th', { text: '' }))),
      h('tbody', {}, spends.map((e) => h('tr', {},
        h('td', { text: soDate(e.spent_on) }),
        h('td', {}, h('b', { text: e.title }), h('span', { class: 'sub', text: [e.payee, personName(e.recorded_by)].filter(Boolean).join(' · ') }),
          e.receipt_url ? h('button', { type: 'button', class: 'linkbtn sub', on: { click: () => openReceipt(e.receipt_url) } }, icon('receipt', 13), 'Rasiidka') : null),
        h('td', {}, tag(FUND_LABEL[e.fund], e.fund === 'Zakada' ? 'info' : 'mute')),
        h('td', {}, tag(EXPENSE_STATUS[e.status], EXP_TAG[e.status] || 'mute'), e.approved_by ? h('span', { class: 'sub', text: personName(e.approved_by) }) : null),
        h('td', { class: 'r num', text: money(e.amount, e.currency) }),
        h('td', { class: 'acts' },
          can.approve() && e.status === 'la gudbiyay' && e.recorded_by !== me.profile.id ? [btn('Ansixi', 'ok', () => decide(e, 'la ansixiyay', ctx), { sm: true, icon: 'check' }), btn('Diid', 'bad', () => decide(e, 'la diiday', ctx), { sm: true, icon: 'x' })] : null,
          can.record() && e.status !== 'la ansixiyay' ? btn('', 'ghost', () => expenseForm(e, ctx), { sm: true, icon: 'edit', title: 'Wax ka bedel' }) : null))))))
      : empty({ ic: 'receipt', title: 'Weli kharash ma jiro', text: 'Kharash kasta oo ololahan ah wuxuu u gudbayaa guddiga; ka dib ansixinta ayuu dadweynaha u muuqdaa.',
          actions: can.record() ? [btn('Diiwaan geli kharash', 'pri', () => expenseForm(null, ctx, { campaign_id: c.id }), { icon: 'plus' })] : [] });
  } else if (DETAIL.tab === 'faaiido') {
    pane = bens.length ? h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' },
      h('thead', {}, h('tr', {}, h('th', { text: 'Magaca' }), h('th', { text: 'Goobta' }), h('th', { class: 'r', text: 'Qoyska' }), h('th', { text: 'Caawimaadda' }))),
      h('tbody', {}, bens.map((b) => h('tr', {}, h('td', { text: b.full_name }), h('td', { text: [b.village, b.district].filter(Boolean).join(', ') || '—' }),
        h('td', { class: 'r num', text: b.household_size ?? '—' }), h('td', { text: b.support_given || '—' }))))))
      : empty({ ic: 'people', title: 'Weli cidna lama diiwaan gelin', text: 'Qoysaska ololahani caawiyo halkan ayay ka muuqdaan — xog qarsoodi ah oo dadweynuhu aanay arkin.' });
  } else if (DETAIL.tab === 'wararka') {
    pane = updatesPane(c, ctx);
  } else if (DETAIL.tab === 'taariikh') {
    pane = log.length ? h('div', { class: 'panel' }, h('div', { class: 'panel-b' }, log.map(activityRow)))
      : empty({ ic: 'pulse', title: 'Weli taariikh ma jirto', text: 'Isbeddel kasta oo ololahan, tabarucyadiisa iyo kharashyadiisa ah halkan ayuu ku qormaa.' });
  } else if (DETAIL.tab === 'sheeko') {
    pane = h('div', { class: 'panel panel-pad story' },
      c.description ? c.description.split(/\n{2,}/).map((p) => h('p', { text: p.trim() })) : h('p', { class: 'hint', text: 'Sheeko weli lama qorin. Ku dar "Wax ka bedel" — sheeko cad ayaa bixiyayaasha ka dhaadhicisa.' }));
  } else {
    pane = gifts.length ? h('div', { class: 'tbl-wrap' }, contributionTable(gifts, ctx))
      : empty({ ic: 'heart', title: 'Weli tabaruc ma jiro', text: 'Diiwaan geli tabaruca ugu horreeya. Ka dheji SMS-ka si qiimaha iyo tixraaca loo buuxiyo.',
          actions: can.record() ? [btn('Diiwaan geli tabaruc', 'pri', () => contributionForm(null, ctx, { campaign_id: c.id }), { icon: 'plus' })] : [] });
  }

  return {
    title: c.title,
    sub: '',
    crumb: [['Ololeyaasha', '#ololeyaasha'], [c.title]],
    actions,
    body: h('div', {}, head, kpis, meter, reachPanel(c), matchPanel(c, ctx), charts, h('div', { class: 'bar', style: 'margin-top:22px' }, tabs), pane),
  };
}

async function lifecycle(c, patch, msg, ctx) {
  try { await saveEdit('campaigns', c, patch); toast(msg); await ctx.refresh(); }
  catch (e) { toast(e.message); }
}

export function campaignForm(c, ctx) {
  const edit = !!c;
  const v = (k, d = '') => (edit && c[k] != null ? c[k] : d);
  const title = inp({ value: v('title'), maxlength: 200, required: true, placeholder: 'Tusaale: Dayactirka ceelka Qoryaale' });
  const slug = inp({ value: v('slug'), maxlength: 80, placeholder: 'dayactirka-ceelka-qoryaale' });
  const cat = sel(CATEGORIES, v('category', 'Kale'));
  const status = sel(CAMPAIGN_STATUS, v('status', 'qabyo'));
  const goal = inp({ type: 'number', min: '0', step: '0.01', value: v('goal_amount'), placeholder: '15000' });
  const cur = sel(['USD', 'SOS'], v('currency', 'USD'));
  const starts = inp({ type: 'date', value: v('starts_on', today()) });
  const ends = inp({ type: 'date', value: v('ends_on') });
  const loc = inp({ value: v('location'), maxlength: 200, placeholder: 'Buurtinle, Nugaal' });
  const org = inp({ value: v('organiser'), maxlength: 160, placeholder: 'Guddiga biyaha Buurtinle' });
  const cover = inp({ type: 'url', value: v('cover_url'), maxlength: 500, placeholder: 'ama ku dheji xiriir sawir (https://…)' });
  const coverPhoto = photoField('Sawirka korka', 'Sawir dhab ah oo mashruucan ka mid ah — ceelka, goobta, dadka. Waxaa la arkayaa bogga dadweynaha.', { accept: 'image/*', current: v('cover_url') });
  const summary = ta({ value: v('summary'), maxlength: 500, rows: 2, placeholder: 'Hal ama labo jumlo oo ka muuqda kaadhka ololaha' });
  const desc = ta({ value: v('description'), maxlength: 8000, rows: 6, placeholder: 'Waxa loo baahan yahay, sababta, iyo sida lacagta loo isticmaali doono' });
  const country = countryField(v('country', null), { hint: edit ? 'Ololaha lacag lagu diiwaan geliyay dal kale looma wareejin karo.' : undefined });
  const zak = chk('Zakada waa la qaataa', 'Ololahan wuxuu u adeegaa siddeedda qaybood (9:60). Xisaabiyaha zakada ee dadweynaha ayaa liis gareynaya. Guddiga ha go’aamiyo.', v('zakat_eligible', false));
  const pub = chk('Tus dadweynaha', 'Ololaha iyo bixiyayaasha (aan qarsoodiga ahayn) waxay ka muuqanayaan bogga dadweynaha.', v('is_published', false));
  // "$25 = cunto qoys hal toddobaad": up to four amounts with what each does.
  const imp0 = Array.isArray(v('impact', null)) ? v('impact', null) : [];
  const impRows = [0, 1, 2, 3].map((i) => ({
    amount: inp({ type: 'number', min: '1', max: '2000', step: '1', inputmode: 'numeric', value: imp0[i]?.amount ?? '', placeholder: ['10', '25', '50', '100'][i] }),
    label: inp({ maxlength: 80, value: imp0[i]?.label ?? '', placeholder: ['Biyo qoys hal toddobaad', 'Cunto qoys hal toddobaad', 'Daawo qof buka', 'Qayb ka mid ah dayactirka ceelka'][i] }),
  }));
  const impactGroup = group('Waxa tabarucu qabto', 'Ikhtiyaari. Qiimayaashan ayaa noqonaya badhamada lacag-bixinta, mid walbana wuxuu sheegayaa waxa uu qabto. Ku salee kharash dhab ah.',
    h('div', { class: 'imp-grid' }, impRows.map((r) => h('div', { class: 'imp-row' }, h('span', { class: 'imp-cur', text: '$' }), r.amount, r.label))));

  let slugTouched = edit;
  slug.addEventListener('input', () => { slugTouched = true; });
  title.addEventListener('input', () => { if (!slugTouched) slug.value = slugify(title.value); });

  // Live preview: how the card will look on the public campaigns page.
  const pvImg = h('div', { class: 'pv-img' });
  const pvKick = h('div', { class: 'pv-k' });
  const pvTitle = h('div', { class: 'pv-t' });
  const pvSum = h('div', { class: 'pv-s' });
  const pvMoney = h('div', { class: 'pv-m' });
  const slugUrl = h('div', { class: 'slug-url' });
  const preview = h('div', {},
    h('div', { class: 'pv', 'aria-hidden': 'true' }, pvImg,
      h('div', { class: 'pv-b' }, pvKick, pvTitle, pvSum, h('div', { class: 'pv-bar' }, h('i')), pvMoney)));
  let objUrl = null;
  const coverInput = coverPhoto.querySelector('input[type=file]');
  const paint = () => {
    const file = coverInput?.files?.[0];
    if (file) { if (objUrl) URL.revokeObjectURL(objUrl); objUrl = URL.createObjectURL(file); }
    const src = file ? objUrl : (cover.value.trim() || '');
    pvImg.replaceChildren(src ? h('img', { src, alt: '' }) : h('span', { text: 'Sawirka korka halkan ayuu ka muuqanayaa' }));
    pvKick.replaceChildren(...[document.createTextNode(cat.value), zak.input.checked ? h('em', { text: 'Zakada' }) : null, !pub.input.checked ? h('em', { text: 'Qarsoon' }) : null].filter(Boolean));
    pvTitle.textContent = title.value.trim() || 'Cinwaanka ololaha';
    pvSum.textContent = summary.value.trim() || 'Soo koobidda ayaa halkan ka muuqata';
    pvMoney.textContent = goal.value ? `$0 laga ururiyay ${money(Number(goal.value), cur.value)}` : 'Yool la’aan — wadarta ayaa muuqata';
    slugUrl.replaceChildren(document.createTextNode(publicUrl('').replace(/=$/, '=')), h('b', { text: slug.value.trim() || slugify(title.value) || '…' }));
  };
  for (const x of [title, slug, cat, goal, cur, summary, cover]) x.addEventListener('input', paint);
  for (const x of [cat, cur, coverInput, zak.input, pub.input]) x?.addEventListener('change', paint);
  paint();

  openDrawer({
    title: edit ? 'Wax ka bedel ololaha' : 'Olole cusub',
    sub: edit ? c.title : 'Buuxi xogta ololaha. Waad bedeli kartaa mar walba.',
    submit: edit ? 'Kaydi isbeddelka' : 'Abuur ololaha',
    icon: 'flag', size: 'lg',
    body: h('div', { style: 'display:grid;gap:18px' },
      preview,
      h('p', { class: 'pv-cap', text: 'Muuqaalka bogga dadweynaha — wuu isbeddelayaa markaad qorto' }),
      group('Ololaha', 'Waxa uu yahay iyo sida loo helo',
        fld('Cinwaanka', title),
        fld('Sumadda xiriirka', h('div', { style: 'display:grid;gap:6px' }, slug, slugUrl), 'Xarfo yar yar, lambaro iyo jiido.'),
        h('div', { class: 'two' }, fld('Qaybta', cat), fld('Xaaladda', status)),
        country.node),
      group('Lacagta iyo muddada', 'Yoolku wuxuu dadka u sheegaa inta loo baahan yahay',
        h('div', { class: 'two' }, fld('Yoolka lacagta', goal, 'Madhan = yool la’aan'), fld('Lacagta', cur)),
        h('div', { class: 'two' }, fld('Bilaabmay', starts), fld('Dhammaanaya', ends, 'Madhan = muddo furan'))),
      group('Goobta iyo sawirka', 'Sawir dhab ah ayaa kalsooni abuura',
        h('div', { class: 'two' }, fld('Goobta', loc), fld('Mas’uulka', org)),
        coverPhoto, fld('Ama xiriir sawir', cover)),
      group('Sheekada', 'Maxaa loo baahan yahay, maxaase lacagtu qabanaysaa',
        fld('Soo koobid', summary, 'Hal ama labo jumlo — kaadhka ololaha ayay ka muuqataa'),
        fld('Sheekada buuxda', desc, 'Faqrado kala dheer — sadar madhan u dhexee.')),
      impactGroup,
      group('Daabacaadda', null, zak, pub)),
    async onSubmit() {
      const payload = {
        title: title.value.trim(), slug: slug.value.trim() || slugify(title.value),
        category: cat.value, status: status.value,
        goal_amount: goal.value ? Number(goal.value) : null, currency: cur.value,
        starts_on: starts.value || null, ends_on: ends.value || null,
        location: loc.value.trim() || null, organiser: org.value.trim() || null,
        cover_url: cover.value.trim() || null,
        summary: summary.value.trim() || null, description: desc.value.trim() || null,
        is_published: pub.input.checked, zakat_eligible: zak.input.checked,
        impact: null,
      };
      // Head office chooses the country; a branch's campaigns are filed under it by the database.
      if (can.hq()) payload.country = country.value();
      const impact = [];
      for (const r of impRows) {
        const a = r.amount.value.trim(), l = r.label.value.trim();
        if (!a && !l) continue;
        if (!(Number(a) >= 1 && Number(a) <= 2000) || !l) throw new Error('"Waxa tabarucu qabto": saf kasta wuxuu u baahan yahay qiime ($1–$2,000) iyo sharaxaad.');
        impact.push({ amount: Math.round(Number(a)), label: l });
      }
      payload.impact = impact.length ? impact.sort((x, y) => x.amount - y.amount) : null;
      if (payload.title.length < 3) throw new Error('Cinwaanku waa inuu ugu yaraan 3 xaraf ahaadaa.');
      if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(payload.slug)) throw new Error('Sumaddu waa inay ka koobnaato xarfo yar yar, lambaro iyo jiido oo keliya.');
      if (payload.goal_amount != null && !(payload.goal_amount > 0)) throw new Error('Yoolku waa inuu ka weyn yahay eber, ama ka tag madhan.');
      if (payload.ends_on && payload.starts_on && payload.ends_on < payload.starts_on) throw new Error('Taariikhda dhammaadku waa inay ka dambayso tan bilowga.');
      // Upload only once the form is valid, so a typo leaves no stray image.
      if (coverPhoto.file()) payload.cover_url = coverUrl(await uploadFile('olole-sawirro', coverPhoto.file(), payload.slug));
      if (edit) await saveEdit('campaigns', c, payload);
      else await write(supabase.from('campaigns').insert({ ...payload, created_by: me.profile.id }));
      toast(edit ? 'Ololaha waa la cusboonaysiiyay' : 'Ololaha waa la abuuray');
      await ctx.refresh();
    },
  });
}

function extendForm(c, ctx) {
  const base = c.ends_on && c.ends_on > today() ? c.ends_on : today();
  const plus = (d) => { const x = new Date(base + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + d); return x.toISOString().slice(0, 10); };
  const date = inp({ type: 'date', value: plus(30) });
  openDrawer({
    title: 'Kordhi muddada', sub: c.title, submit: 'Kordhi',
    body: h('div', { style: 'display:grid;gap:16px' },
      h('p', { class: 'note note-plain', text: c.ends_on ? `Hadda wuxuu dhammaanayaa ${soDate(c.ends_on)}.` : 'Ololahan weli taariikh dhammaad ma laha.' }),
      h('div', { class: 'bar', style: 'margin:0' }, [7, 14, 30, 60, 90].map((d) => btn(`+${d} maalmood`, 'sec', () => { date.value = plus(d); }, { sm: true }))),
      fld('Taariikhda cusub', date)),
    async onSubmit() {
      if (!date.value) throw new Error('Dooro taariikh.');
      await saveEdit('campaigns', c, { ends_on: date.value, status: 'furan' });
      toast('Muddada waa la kordhiyay'); await ctx.refresh();
    },
  });
}

function closeForm(c, ctx) {
  const note = ta({ maxlength: 1000, rows: 4, placeholder: 'Tusaale: Yoolkii waa la gaaray; ceelka waa la dayactiray 12 Diseembar.' });
  openDrawer({
    title: 'Xir ololaha', sub: c.title, submit: 'Xir ololaha', danger: true,
    body: h('div', { style: 'display:grid;gap:16px' },
      h('p', { class: 'note', text: 'Markaad xirto, bogga dadweynaha wuxuu muujinayaa in ololaha la xiray. Qoraalka hoose waa natiijada dadweynuhu arkaan. Waad dib u furi kartaa hadhow.' }),
      fld('Natiijada', note)),
    async onSubmit() {
      await saveEdit('campaigns', c, { status: 'xiran', closed_note: note.value.trim() || null });
      toast('Ololaha waa la xiray'); await ctx.refresh();
    },
  });
}

/* =================================================================== */
/* CONTRIBUTIONS                                                       */
/* =================================================================== */

/** Open the gifts page on the receipts nobody has sent (from Sugaya). */
export function showUnsentReceipts() { F.contributions.status = 'unsent'; }

export function contributions(ctx) {
  const f = F.contributions;
  const all = can.staff() ? store.contributions : store.contributions.filter((c) => c.profile_id === me.profile.id);
  const unsent = can.record() ? new Set(unsentReceipts().map((c) => c.id)) : new Set();
  const list = all.filter((c) =>
    (f.status === 'all' || (f.status === 'unsent' ? unsent.has(c.id) : c.status === f.status)) &&
    (!f.campaign || c.campaign_id === f.campaign) &&
    (!f.fund || c.fund === f.fund) &&
    (!f.q || `${c.donor_name} ${c.reference || ''} ${c.donor_phone || ''}`.toLowerCase().includes(f.q.toLowerCase())));

  const actions = [];
  if (can.record()) actions.push(btn('Diiwaan geli tabaruc', 'pri', () => store.campaigns.length ? contributionForm(null, ctx) : campaignForm(null, ctx), { icon: 'plus' }));
  if (can.staff() && all.length) actions.unshift(btn('CSV', 'sec', () => exportContributions(list), { icon: 'download' }));
  if (can.record() && all.length) actions.unshift(btn('Bayaan', 'sec', () => statementDrawer(), { icon: 'report', title: 'Bayaanka sannadka ee bixiye' }));
  if (!can.staff()) actions.push(h('a', { class: 'b b-sec', href: `bayaan.html?sannad=${new Date().getFullYear()}`, target: '_blank', rel: 'noopener' }, icon('report', 16), 'Bayaankayga'));

  if (!all.length) {
    return {
      title: 'Tabaruca', sub: 'Lacag kasta oo bulshadu ku biirisay — cidda, inta, habka iyo tixraaca.', actions,
      body: !store.campaigns.length && can.record() ? needCampaign(ctx) : empty({
        ic: 'heart', title: 'Weli tabaruc lama diiwaan gelin',
        text: can.record()
          ? 'Marka lacag timaado (EVC Plus, Zaad, hawaala, lacag caddaan), halkan ku diiwaan geli adigoo qoraya tixraaca SMS-ka si loo xaqiijin karo.'
          : 'Tabarucyada xisaabiyuhu diiwaan geliyo halkan ayay ka muuqan doonaan.',
        actions: can.record() ? [btn('Diiwaan geli tabaruc', 'pri', () => contributionForm(null, ctx), { icon: 'plus' })] : [],
      }),
    };
  }

  const n = (s) => all.filter((c) => c.status === s).length;
  const toolbar = h('div', { class: 'bar' },
    seg([['all', 'Dhammaan', all.length], ['la helay', 'La helay', n('la helay')], ['ballanqaad', 'Ballanqaad', n('ballanqaad')], ['la joojiyay', 'La joojiyay', n('la joojiyay')],
      ...(unsent.size || f.status === 'unsent' ? [['unsent', 'Rasiid lama dirin', unsent.size]] : [])],
      f.status, (v) => { f.status = v; ctx.rerender(); }),
    searchBox('Magac, tixraac, taleefan…', (e) => { f.q = e.target.value; ctx.rerenderSoft(); }),
    campaignFilter(f.campaign, (v) => { f.campaign = v; ctx.rerender(); }),
    sel([['', 'Sanduuq kasta'], ...FUNDS.map((x) => [x, FUND_LABEL[x]])], f.fund, { class: 'sel', 'aria-label': 'Shaandhee: sanduuq', on: { change: (e) => { f.fund = e.target.value; ctx.rerender(); } } }),
    h('span', { class: 'bar-count', text: `${list.length} · ${money(sum(list.filter((c) => c.status === 'la helay')))}` }));

  return {
    title: 'Tabaruca',
    sub: 'Lacag kasta oo bulshadu ku biirisay — cidda, inta, habka iyo tixraaca.',
    actions,
    body: h('div', {}, toolbar, list.length ? h('div', { class: 'tbl-wrap' }, contributionTable(list, ctx)) : empty({ ic: 'search', title: 'Wax lama helin', text: 'Bedel raadinta ama shaandheynta.' })),
  };
}

function campaignFilter(value, onchange) {
  return sel([['', 'Olole kasta'], ...store.campaigns.map((c) => [c.id, c.title])], value,
    { class: 'sel', style: 'max-width:220px', 'aria-label': 'Shaandhee: olole', on: { change: (e) => onchange(e.target.value) } });
}

function contributionTable(list, ctx, { compact } = {}) {
  return h('table', { class: 'tbl' },
    h('thead', {}, h('tr', {},
      h('th', { text: 'Taariikh' }), h('th', { text: 'Bixiyaha' }),
      compact ? null : h('th', { text: 'Ololaha' }),
      h('th', { text: 'Sanduuq' }), h('th', { text: 'Habka' }), h('th', { text: 'Xaalad' }),
      h('th', { class: 'r', text: 'Qiime' }), compact ? null : h('th', { text: '' }))),
    h('tbody', {}, list.map((c) => h('tr', {},
      h('td', { text: soDate(c.received_on) }),
      h('td', {}, h('b', { text: c.donor_name }),
        c.is_anonymous ? h('span', { class: 'sub', text: 'Qarsoodi dadweynaha' }) : null,
        !compact && c.donor_phone ? h('span', { class: 'sub', text: c.donor_phone }) : null),
      compact ? null : h('td', { text: campaignTitle(c.campaign_id) }),
      h('td', {}, tag(FUND_LABEL[c.fund] || c.fund, c.fund === 'Zakada' ? 'info' : 'mute')),
      h('td', {}, c.method, c.source === 'waafipay' ? ' ' : null, c.source === 'waafipay' ? tag('Online', 'info') : null,
        c.reference ? h('span', { class: 'sub', text: c.reference }) : null),
      h('td', {}, tag(CONTRIB_STATUS.find((s) => s[0] === c.status)?.[1] || c.status, CON_TAG[c.status] || 'mute'),
        compact ? null : c.status === 'la helay' ? contactNote(receiptSent(c), 'Rasiid') : c.status === 'ballanqaad' ? contactNote(pledgeReminded(c)) : null,
        c.status === 'ballanqaad' && c.due_on ? h('span', { class: 'sub', style: overdue(c) ? 'color:#8f2f22' : '', text: overdue(c) ? `Dhacay ${soDate(c.due_on)}` : `Waqtiga: ${soDate(c.due_on)}` }) : null),
      h('td', { class: 'r num pos', text: money(c.amount, c.currency) }),
      compact ? null : h('td', { class: 'acts' },
        c.status === 'la helay' && c.receipt_token ? btn('Rasiid', 'sec', () => receiptDrawer(c, ctx), { sm: true, icon: 'receipt', title: 'Rasiidka bixiyaha' }) : null,
        c.status === 'ballanqaad' && can.record() ? btn('La helay', 'ok', () => receivePledge(c, ctx), { sm: true, icon: 'check', title: 'Ballanqaadkan waa la bixiyay' }) : null,
        can.record() ? btn('', 'ghost', () => contributionForm(c, ctx), { sm: true, icon: 'edit', title: 'Wax ka bedel' }) : null,
        can.admin() && c.source !== 'waafipay' ? btn('', 'ghost', () => confirmStep({
          title: 'Tirtir tabaruca?', submit: 'Tirtir',
          text: `${c.donor_name} · ${money(c.amount, c.currency)}. Tirtiriddu waxay ku qoran tahay taariikhda isbeddelka. Haddii qiimaha uun khaldan yahay, wax ka bedel halkii aad tirtiri lahayd.`,
          async onConfirm() { await write(supabase.from('contributions').delete().eq('id', c.id)); toast('Waa la tirtiray'); await ctx.refresh(); },
        }), { sm: true, icon: 'trash', title: 'Tirtir' }) : null)))));
}

export function contributionForm(c, ctx, preset = {}) {
  const edit = !!c;
  const v = (k, d = '') => (edit && c[k] != null ? c[k] : d);
  const camp = sel(store.campaigns.map((x) => [x.id, x.title]), v('campaign_id', preset.campaign_id || store.campaigns.find((x) => x.status === 'furan')?.id || store.campaigns[0]?.id));
  const donors = knownDonors();
  const listId = 'donors-' + Math.random().toString(36).slice(2, 8);
  const donorList = h('datalist', { id: listId }, donors.map((d) => h('option', { value: d.name }, d.phone || '')));
  const donor = inp({ value: v('donor_name'), maxlength: 160, placeholder: 'Qor ama dooro bixiye hore', list: listId, autocomplete: 'off' });
  const phone = inp({ type: 'tel', value: v('donor_phone'), maxlength: 32, placeholder: '+252…' });
  const member = sel([['', '— Ma laha akoon —'], ...store.profiles.filter((p) => p.is_active).map((p) => [p.id, p.full_name])], v('profile_id'));
  const amount = inp({ type: 'number', min: '0.01', step: '0.01', inputmode: 'decimal', value: v('amount'), placeholder: '0.00' });
  const cur = sel(['USD', 'SOS'], v('currency', 'USD'));
  const fund = sel(FUNDS.map((x) => [x, FUND_LABEL[x]]), v('fund', 'Guud'));
  const method = sel(METHODS, v('method', 'EVC Plus'));
  // Where the money landed. Suggest the account whose name matches the method.
  let acct = accountSelect(v('account_id'), v('currency', 'USD'));
  const acctFld = fld('Akoonka ay gashay', acct, 'Meesha lacagtu dhab ahaan taal — Xisaabaadka');
  const suggest = () => {
    if (acct.value) return;
    const m = method.value.toLowerCase().split(' ')[0];
    const hit = (store.accounts || []).find((a) => a.is_active && a.currency === cur.value && a.name.toLowerCase().includes(m));
    if (hit) acct.value = hit.id;
  };
  const reAcct = () => { const n = accountSelect('', cur.value); acct.replaceWith(n); acct = n; suggest(); };
  method.addEventListener('change', suggest);
  cur.addEventListener('change', reAcct);
  if (!edit) setTimeout(suggest, 0);

  // Picking a known donor fills their phone, so one person stays one person.
  donor.addEventListener('change', () => {
    const d = donors.find((x) => x.name.toLowerCase() === donor.value.trim().toLowerCase());
    if (d && d.phone && !phone.value) phone.value = d.phone;
  });
  const ref = inp({ value: v('reference'), maxlength: 120, placeholder: 'Lambarka SMS-ka ama rasiidka' });
  const date = inp({ type: 'date', value: v('received_on', today()) });
  const status = sel(CONTRIB_STATUS, v('status', preset.status || 'la helay'));
  const due = inp({ type: 'date', value: v('due_on') });
  const dueFld = fld('Goorma ayuu bixinayaa?', due, 'Ikhtiyaari. Ballanqaadyada waqtigoodu dhacay ayaa Sugaya kor uga muuqda.');
  const syncDue = () => { dueFld.hidden = status.value !== 'ballanqaad'; };
  status.addEventListener('change', syncDue);
  syncDue();
  const gateway = edit && c.source === 'waafipay';
  if (gateway) for (const x of [amount, cur, ref, status]) x.disabled = true;
  const anon = chk('Qarsoodi dadweynaha', 'Bogga dadweynaha wuxuu qorayaa "Qof qarsoodi ah". Magaca dhabta ah wuxuu ku jiraa diiwaanka.', v('is_anonymous', false));
  const note = ta({ value: v('note'), maxlength: 2000, rows: 3 });
  const dedKind = sel([['', 'Maya'], ['xus', 'Xus — qof dhintay (sadaqo jaariya)'], ['sharaf', 'Sharaf — qof nool'], ['qurbaan', 'Qurbaan — magacyada loo gawracayo']], v('dedication_kind', ''));
  const dedName = inp({ value: v('dedication_name'), maxlength: 120, placeholder: 'Magaca qofka' });
  const dedNameFld = fld('Magaca', dedName, 'Wuxuu ka muuqanayaa rasiidka iyo liiska bixiyayaasha.');
  const syncDed = () => { dedNameFld.hidden = !dedKind.value; };
  dedKind.addEventListener('change', syncDed);
  syncDed();

  openDrawer({
    title: edit ? 'Wax ka bedel tabaruca' : 'Diiwaan geli tabaruc', icon: 'heart',
    sub: 'Tixraaca SMS-ka ayaa u oggolaanaya qof kale inuu xaqiijiyo in lacagtu timid.',
    submit: edit ? 'Kaydi' : 'Diiwaan geli',
    body: h('div', { style: 'display:grid;gap:16px' },
      edit ? null : smsBox({ amount, cur, ref, phone, method }),
      fld('Ololaha', camp),
      h('div', { class: 'two' }, fld('Magaca bixiyaha', donor), fld('Taleefanka', phone, 'Qarsoodi — dadweynuhu ma arkaan')),
      fld('Ku xir akoon xubin', member, 'Xubintu wuxuu portalka ka arkayaa tabarucyadiisa.'),
      h('div', { class: 'two' }, fld('Qiimaha', amount), fld('Lacagta', cur)),
      h('div', { class: 'two' }, fld('Sanduuqa', fund, 'Zakadu waa gooni — lagama bixin karo kharash guud.'), fld('Habka', method)),
      h('div', { class: 'two' }, fld('Tixraaca', ref), fld('Taariikhda', date)),
      (store.accounts || []).length ? acctFld : null,
      gateway ? h('p', { class: 'note', text: 'Lacag-bixin online (WaafiPay) ah: qiimaha, tixraaca iyo xaaladda waxaa xaqiijiyay WaafiPay — lama bedeli karo. Sanduuqa iyo qoraalka waad sixi kartaa.' }) : null,
      fld('Xaaladda', status, 'Ballanqaad = la ballan qaaday, weli lama helin. Kuma jiro wadarta.'),
      dueFld,
      h('div', { class: 'two' }, fld('Magaca qof kale ayuu u bixiyay?', dedKind), dedNameFld),
      anon, fld('Qoraal', note), donorList),
    async onSubmit() {
      const amt = Number(amount.value);
      if (!camp.value) throw new Error('Dooro ololaha.');
      if (donor.value.trim().length < 2) throw new Error('Geli magaca bixiyaha.');
      if (!(amt > 0)) throw new Error('Qiimuhu waa inuu ka weyn yahay eber.');
      // The same SMS reference twice on the same channel is a double entry.
      const r = ref.value.trim();
      const dup = r && store.contributions.find((x) => x.id !== c?.id && x.reference && x.reference.trim().toUpperCase() === r.toUpperCase() && x.method === method.value);
      if (dup) throw new Error(`Tixraacan (${r}) horay ayaa loo diiwaan geliyay: ${dup.donor_name} · ${money(dup.amount, dup.currency)} · ${soDate(dup.received_on)}. Ma laba jeer ayaa la gelinayaa?`);
      const payload = {
        campaign_id: camp.value, donor_name: donor.value.trim(), donor_phone: phone.value.trim() || null,
        profile_id: member.value || null, amount: amt, currency: cur.value, fund: fund.value,
        method: method.value, reference: ref.value.trim() || null, received_on: date.value || today(),
        status: status.value, is_anonymous: anon.input.checked, note: note.value.trim() || null,
        due_on: status.value === 'ballanqaad' ? (due.value || null) : null,
        account_id: status.value === 'la helay' ? (acct.value || null) : null,
        dedication_kind: dedKind.value && dedName.value.trim() ? dedKind.value : null,
        dedication_name: dedKind.value && dedName.value.trim() ? dedName.value.trim() : null,
      };
      if (dedKind.value && dedName.value.trim().length < 2) throw new Error('Geli magaca qofka loo bixiyay.');
      if (edit) await saveEdit('contributions', c, payload);
      else await write(supabase.from('contributions').insert({ ...payload, recorded_by: me.profile.id }));
      toast(edit ? 'Tabaruca waa la cusboonaysiiyay' : 'Tabaruca waa la diiwaan geliyay');
      await ctx.refresh();
    },
  });
}

/** A pledge whose promised date has passed. */
export const overdue = (c) => c.status === 'ballanqaad' && c.due_on && c.due_on < today();

/**
 * Turn a pledge into money received. If less than the pledge arrives, the
 * pledge is split: what came in is recorded as received, the rest stays a
 * pledge — the way part-payments really happen.
 */
export function receivePledge(p, ctx) {
  const amount = inp({ type: 'number', min: '0.01', step: '0.01', inputmode: 'decimal', value: p.amount });
  const method = sel(METHODS, p.method || 'EVC Plus');
  const ref = inp({ maxlength: 120, placeholder: 'Lambarka SMS-ka ama rasiidka' });
  const date = inp({ type: 'date', value: today(), max: today() });
  const sms = ta({ rows: 2, placeholder: 'Ikhtiyaari: ku dheji SMS-ka', style: 'min-height:56px;font-size:13.5px' });
  sms.addEventListener('paste', () => setTimeout(() => {
    const x = parseMoneySms(sms.value);
    if (x.amount) amount.value = x.amount;
    if (x.reference) ref.value = x.reference;
    if (x.method) method.value = x.method;
  }, 0));
  openDrawer({
    title: 'Ballanqaadka waa la bixiyay', icon: 'check',
    sub: `${p.donor_name} · ${money(p.amount, p.currency)} · ${campaignTitle(p.campaign_id)}`,
    submit: 'Diiwaan geli',
    body: h('div', { style: 'display:grid;gap:15px' },
      fld('SMS-ka', sms),
      h('div', { class: 'two' }, fld('Inta la helay', amount, `Haddii ay ka yar tahay ${money(p.amount, p.currency)}, inta hadhay ballanqaad ayay ahaanaysaa.`), fld('Habka', method)),
      h('div', { class: 'two' }, fld('Tixraaca', ref), fld('Taariikhda', date))),
    async onSubmit() {
      const got = Math.round(Number(amount.value) * 100) / 100;
      const owed = Number(p.amount);
      if (!(got > 0)) throw new Error('Geli inta la helay.');
      if (got > owed) throw new Error(`Ka badan ballanqaadka (${money(owed, p.currency)}). Ka diiwaan geli farqiga tabaruc cusub.`);
      const r = ref.value.trim();
      const dup = r && store.contributions.find((x) => x.id !== p.id && x.reference && x.reference.trim().toUpperCase() === r.toUpperCase() && x.method === method.value);
      if (dup) throw new Error(`Tixraacan horay ayaa loo diiwaan geliyay: ${dup.donor_name} · ${money(dup.amount, dup.currency)}.`);
      await saveEdit('contributions', p, {
        status: 'la helay', amount: got, method: method.value, reference: r || null, received_on: date.value || today(), due_on: null,
      }, { strict: true });
      const rest = Math.round((owed - got) * 100) / 100;
      if (rest > 0) {
        await write(supabase.from('contributions').insert({
          campaign_id: p.campaign_id, donor_name: p.donor_name, donor_phone: p.donor_phone, profile_id: p.profile_id,
          amount: rest, currency: p.currency, fund: p.fund, method: p.method, status: 'ballanqaad',
          is_anonymous: p.is_anonymous, due_on: p.due_on, received_on: today(), recorded_by: me.profile.id,
          note: `Inta hadhay ballanqaad ${money(owed, p.currency)}`,
        }));
      }
      toast(rest > 0 ? `Waa la diiwaan geliyay — ${money(rest, p.currency)} ayaa weli ballanqaad ah` : 'Waa la diiwaan geliyay — rasiid ayaa diyaar ah');
      await ctx.refresh();
    },
  });
}

/**
 * Paste the mobile-money SMS; the form fills itself. Nothing is saved until
 * the treasurer checks the fields and presses the button — SMS formats vary.
 */
function smsBox({ amount, cur, ref, phone, method }) {
  const box = ta({ rows: 2, placeholder: 'Ku dheji fariinta SMS-ka ee EVC Plus, Zaad, Sahal ama eDahab…', style: 'min-height:62px;font-size:13.5px' });
  const said = h('div', { class: 'hint', 'aria-live': 'polite' });
  const fill = () => {
    const p = parseMoneySms(box.value);
    const got = [];
    if (p.amount) { amount.value = p.amount; got.push(`qiimaha ${p.amount}`); }
    if (p.currency) { cur.value = p.currency; got.push(p.currency); }
    if (p.reference) { ref.value = p.reference; got.push(`tixraac ${p.reference}`); }
    if (p.phone && !phone.value) { phone.value = p.phone; got.push(`taleefan ${p.phone}`); }
    if (p.method) { method.value = p.method; got.push(p.method); }
    said.textContent = got.length
      ? `La buuxiyay: ${got.join(' · ')}. Hubi ka hor intaadan kaydin.`
      : 'Waxba lagama aqoon SMS-kan — gacanta ku buuxi.';
    said.style.color = got.length ? 'var(--mint-700)' : '#8f2f22';
  };
  box.addEventListener('paste', () => setTimeout(fill, 0));
  return h('div', { class: 'sms-box' },
    h('div', { class: 'sms-h' }, icon('receipt', 16), h('b', { text: 'Ka buuxi SMS-ka' }), h('span', { text: 'ikhtiyaari' })),
    box,
    h('div', { style: 'display:flex;gap:10px;align-items:center;flex-wrap:wrap' }, btn('Ka buuxi', 'sec', fill, { sm: true }), said));
}

/** A donor's receipt: open it, copy the link, or send it by WhatsApp. */
function receiptDrawer(c, ctx) {
  const { url, text } = receiptText(c, money);
  const digits = String(c.donor_phone || '').replace(/\D/g, '');
  const hasPhone = Boolean(phoneKey(c.donor_phone));
  // Who sent it and when; filled in again after a send from here.
  const sent = h('div', {});
  const showSent = () => sent.replaceChildren(receiptSent(c) ? contactNote(receiptSent(c), 'La diray')
    : h('span', { class: 'sub', text: hasPhone ? 'Weli looma dirin bixiyaha.' : 'Taleefan lama diiwaan gelin — koobi xiriirka oo u dir si kale.' }));
  const record = async (channel) => { const r = await logContact('rasiid', { contribution: c.id, channel }); if (r) { showSent(); ctx?.rerenderSoft?.(); } };
  showSent();
  openDrawer({
    title: 'Rasiidka', sub: `${c.donor_name} · ${money(c.amount, c.currency)}`, hideSubmit: true, cancel: 'Xir',
    body: h('div', { style: 'display:grid;gap:14px' },
      fld('Xiriirka rasiidka', inp({ value: url, readonly: true, on: { focus: (e) => e.target.select() } }), 'Qofkii xiriirkan haysta ayaa furi kara — u dir bixiyaha oo keliya.'),
      can.staff() ? sent : null,
      h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' },
        h('a', { class: 'b b-sec', href: url, target: '_blank', rel: 'noopener' }, icon('ext', 16), 'Fur'),
        btn('Koobi', 'sec', async () => { try { await navigator.clipboard.writeText(url); toast('Waa la koobiyeeyay'); } catch { toast('Ka koobi sanduuqa'); } }, { icon: 'link' }),
        can.record() && digits.length >= 7 ? h('a', { class: 'b b-sec', href: `bayaan.html?sannad=${String(c.received_on).slice(0, 4)}#tel=${digits}`, target: '_blank', rel: 'noopener', title: 'Tabarucyada bixiyahan ee sannadkan oo dhan' }, icon('report', 16), `Bayaanka ${String(c.received_on).slice(0, 4)}`) : null,
        hasPhone
          ? h('a', { class: 'b b-pri', target: '_blank', rel: 'noopener', href: waHref(c.donor_phone, text, c.country), on: { click: () => { if (can.record()) record('whatsapp'); } } }, icon('send', 16), 'U dir WhatsApp')
          : h('a', { class: 'b b-pri', target: '_blank', rel: 'noopener', href: `https://wa.me/?text=${encodeURIComponent(text)}` }, icon('send', 16), 'Wadaag WhatsApp'),
        can.record() ? btn('Calaamadi in la diray', 'ghost', () => record('kale'), { icon: 'check', title: 'Waxaan u diray si kale (SMS, gacan)' }) : null)),
  });
}

/**
 * A donor's giving statement for a year, found by phone number (treasurer or
 * administrator). Most donors give over mobile money with no account, so this
 * is how they get one. The number travels after the # (never to the server's
 * logs); the database matches the last nine digits and logs the lookup.
 */
function statementDrawer() {
  const listId = 'stmt-' + Math.random().toString(36).slice(2, 8);
  const donors = knownDonors().filter((d) => d.phone);
  const phone = inp({ type: 'tel', maxlength: 32, placeholder: '+252 61…', list: listId, autocomplete: 'off' });
  const years = [...new Set([new Date().getFullYear(), ...store.contributions.map((c) => Number(String(c.received_on).slice(0, 4)))])]
    .filter(Boolean).sort((a, b) => b - a);
  const year = sel(years.map((y) => [String(y), String(y)]), String(years[0]));
  openDrawer({
    title: 'Bayaanka bixiyaha', sub: 'Tabarucyada bixiye sannad gudihiis, hal warqad — daabac ama keydi PDF, kadib u dir.', icon: 'report', submit: 'Fur bayaanka',
    body: h('div', { style: 'display:grid;gap:14px' },
      fld('Taleefanka bixiyaha', phone, 'Qaab kasta (+252 61…, 061…): 9-ka god ee ugu dambeeya ayaa la isbarbar dhigaa.'),
      h('datalist', { id: listId }, donors.map((d) => h('option', { value: d.phone }, d.name))),
      fld('Sannadka', year),
      h('p', { class: 'muted', style: 'font-size:13px;margin:0', text: 'Raadin kasta waxay ku qoran tahay taariikhda isbeddelka.' })),
    onSubmit() {
      const digits = phone.value.replace(/\D/g, '');
      if (digits.length < 7) throw new Error('Geli lambarka taleefanka oo dhan.');
      window.open(`bayaan.html?sannad=${year.value}#tel=${digits}`, '_blank', 'noopener');
    },
  });
}

function exportContributions(list) {
  downloadCsv(`tabaruca-${today()}.csv`,
    ['Taariikh', 'Bixiyaha', 'Taleefan', 'Ololaha', 'Sanduuq', 'Habka', 'Tixraac', 'Xaalad', 'Qiime', 'Lacag', 'Qarsoodi'],
    list.map((c) => [c.received_on, c.donor_name, c.donor_phone, campaignTitle(c.campaign_id), c.fund, c.method, c.reference, c.status, c.amount, c.currency, c.is_anonymous ? 'haa' : 'maya']));
  toast('CSV waa la soo dejiyay');
}

/* =================================================================== */
/* EXPENSES                                                            */
/* =================================================================== */

export function expenses(ctx) {
  const f = F.expenses;
  const all = store.expenses;
  const list = all.filter((e) =>
    (f.status === 'all' || e.status === f.status) &&
    (!f.campaign || e.campaign_id === f.campaign) &&
    (!f.q || `${e.title} ${e.payee || ''}`.toLowerCase().includes(f.q.toLowerCase())));

  const actions = [];
  if (can.record()) actions.push(btn('Diiwaan geli kharash', 'pri', () => store.campaigns.length ? expenseForm(null, ctx) : campaignForm(null, ctx), { icon: 'plus' }));
  if (all.length) actions.unshift(btn('CSV', 'sec', () => exportExpenses(list), { icon: 'download' }));

  const sub = 'Meesha lacagtu u baxday. Kharash kasta waxaa ansixiya xubin guddi oo aan ahayn qofka diiwaan geliyay.';

  if (!all.length) {
    return {
      title: 'Kharashyada', sub, actions,
      body: !store.campaigns.length && can.record() ? needCampaign(ctx) : empty({
        ic: 'receipt', title: 'Weli kharash lama diiwaan gelin',
        text: 'Kharash kasta wuxuu ku bilaabmaa "Sugaya ansixin". Xubin guddi ayaa ansixiya ama diida — kadibna kaliya ayuu ka muuqdaa bogga dadweynaha.',
        actions: can.record() ? [btn('Diiwaan geli kharash', 'pri', () => expenseForm(null, ctx), { icon: 'plus' })] : [],
      }),
    };
  }

  const n = (s) => all.filter((e) => e.status === s).length;
  if (f.status === 'la gudbiyay' && !n('la gudbiyay')) f.status = 'all';
  const toolbar = h('div', { class: 'bar' },
    seg([['la gudbiyay', 'Sugaya', n('la gudbiyay')], ['la ansixiyay', 'La ansixiyay', n('la ansixiyay')], ['la diiday', 'La diiday', n('la diiday')], ['qabyo', 'Qabyo', n('qabyo')], ['all', 'Dhammaan', all.length]],
      f.status, (v) => { f.status = v; ctx.rerender(); }),
    searchBox('Kharash ama cidda loo bixiyay…', (e) => { f.q = e.target.value; ctx.rerenderSoft(); }),
    campaignFilter(f.campaign, (v) => { f.campaign = v; ctx.rerender(); }),
    h('span', { class: 'bar-count', text: `${list.length} · ${money(sum(list))}` }));

  const table = h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' },
    h('thead', {}, h('tr', {},
      h('th', { text: 'Taariikh' }), h('th', { text: 'Kharashka' }), h('th', { text: 'Ololaha' }),
      h('th', { text: 'Sanduuq' }), h('th', { text: 'Xaalad' }), h('th', { class: 'r', text: 'Qiime' }), h('th', { text: '' }))),
    h('tbody', {}, list.map((e) => {
      const mine = e.recorded_by === me.profile.id;
      const acts = [];
      if (can.approve() && e.status === 'la gudbiyay') {
        if (mine) acts.push(h('span', { class: 'sub', style: 'display:inline;margin-inline-end:6px', text: 'Adigaa diiwaan geliyay' }));
        else {
          acts.push(btn('Ansixi', 'ok', () => decide(e, 'la ansixiyay', ctx), { sm: true, icon: 'check' }));
          acts.push(btn('Diid', 'bad', () => decide(e, 'la diiday', ctx), { sm: true, icon: 'x' }));
        }
      }
      if (can.record() && ['qabyo', 'la diiday'].includes(e.status)) {
        acts.push(btn('Gudbi', 'sec', () => submitExpense(e, ctx), { sm: true, icon: 'send' }));
      }
      if (can.record() && e.status !== 'la ansixiyay') acts.push(btn('', 'ghost', () => expenseForm(e, ctx), { sm: true, icon: 'edit', title: 'Wax ka bedel' }));
      if (can.admin()) acts.push(btn('', 'ghost', () => confirmStep({
        title: 'Tirtir kharashka?', submit: 'Tirtir',
        text: `${e.title} · ${money(e.amount, e.currency)}. ${e.status === 'la ansixiyay' ? 'Kharashkan waa la ansixiyay oo dadweynaha ayuu u muuqdaa. ' : ''}Tirtiriddu waxay ku qoran tahay taariikhda isbeddelka.`,
        async onConfirm() { await write(supabase.from('expenses').delete().eq('id', e.id)); toast('Waa la tirtiray'); await ctx.refresh(); },
      }), { sm: true, icon: 'trash', title: 'Tirtir' }));

      return h('tr', {},
        h('td', { text: soDate(e.spent_on) }),
        h('td', {}, h('b', { text: e.title }),
          h('span', { class: 'sub', text: [e.payee, `Diiwaan geliyay ${personName(e.recorded_by)}`].filter(Boolean).join(' · ') }),
          e.zakat_category ? h('span', { class: 'sub', text: `Zakat: ${e.zakat_category}` }) : null,
          e.decision_note ? h('span', { class: 'sub', text: `Go’aan: ${e.decision_note}` }) : null,
          e.receipt_url ? h('button', { type: 'button', class: 'linkbtn sub', on: { click: () => openReceipt(e.receipt_url) } }, icon('receipt', 13), 'Rasiidka') : h('span', { class: 'sub', style: 'color:#7a5208', text: 'Rasiid lama lifaaqin' })),
        h('td', { text: campaignTitle(e.campaign_id) }),
        h('td', {}, tag(FUND_LABEL[e.fund] || e.fund, e.fund === 'Zakada' ? 'info' : 'mute')),
        h('td', {}, tag(EXPENSE_STATUS[e.status] || e.status, EXP_TAG[e.status] || 'mute'),
          e.status === 'la ansixiyay' && e.approved_by ? h('span', { class: 'sub', text: personName(e.approved_by) }) : null),
        h('td', { class: 'r num', text: money(e.amount, e.currency) }),
        h('td', { class: 'acts' }, acts));
    }))));

  return {
    title: 'Kharashyada', sub, actions,
    body: h('div', {}, toolbar, list.length ? table : empty({ ic: 'check', title: f.status === 'la gudbiyay' ? 'Wax sugaya ma jiro' : 'Wax lama helin', text: f.status === 'la gudbiyay' ? 'Kharash kasta waa la go’aamiyay.' : 'Bedel shaandheynta.' })),
  };
}

export function decide(e, status, ctx) {
  const ok = status === 'la ansixiyay';
  const note = ta({ maxlength: 1000, rows: 3, placeholder: ok ? 'Ikhtiyaari: tusaale, rasiidka waa la hubiyay' : 'Sababta — qofka diiwaan geliyay ayaa arkaya' });
  const fm = fundMoney(e.fund, e.campaign_id);
  openDrawer({
    title: ok ? 'Ansixi kharashka' : 'Diid kharashka',
    sub: `${e.title} · ${money(e.amount, e.currency)}`,
    submit: ok ? 'Ansixi' : 'Diid', danger: !ok,
    body: h('div', { style: 'display:grid;gap:16px' },
      h('div', { class: 'note note-plain' },
        h('div', {}, h('b', { text: 'Ololaha: ' }), campaignTitle(e.campaign_id)),
        h('div', {}, h('b', { text: 'Sanduuqa: ' }), `${FUND_LABEL[e.fund]} — haraaga ${money(fm.balance, e.currency)}`),
        e.zakat_category ? h('div', {}, h('b', { text: 'Qaybta zakada: ' }), e.zakat_category) : null,
        h('div', {}, h('b', { text: 'Diiwaan geliyay: ' }), personName(e.recorded_by)),
        e.receipt_url ? h('div', {}, h('button', { type: 'button', class: 'linkbtn', style: 'font-weight:600', on: { click: () => openReceipt(e.receipt_url) } }, icon('receipt', 14), 'Fur rasiidka')) : h('div', { style: 'color:#7a5208', text: 'Rasiid lama lifaaqin — waydii xisaabiyaha ka hor intaadan ansixin.' })),
      ok && fm.balance < Number(e.amount)
        ? h('p', { class: 'err', text: `Sanduuqa ${FUND_LABEL[e.fund]} kuma filna kharashkan. Kaydka xogtu wuu diidi doonaa ansixinta.` })
        : null,
      fld(ok ? 'Qoraal (ikhtiyaari)' : 'Sababta diidmada', note)),
    async onSubmit() {
      if (!ok && note.value.trim().length < 3) throw new Error('Qor sababta diidmada si qofka diiwaan geliyay u saxo.');
      await saveEdit('expenses', e, { status, decision_note: note.value.trim() || null }, { strict: true });
      toast(ok ? 'Kharashka waa la ansixiyay' : 'Kharashka waa la diiday');
      await ctx.refresh();
    },
  });
}

async function submitExpense(e, ctx) {
  try { await saveEdit('expenses', e, { status: 'la gudbiyay' }); toast('Waa loo gudbiyay guddiga'); await ctx.refresh(); }
  catch (err) { toast(err.message); }
}

export function expenseForm(e, ctx, preset = {}) {
  const edit = !!e;
  const v = (k, d = '') => (edit && e[k] != null ? e[k] : d);
  const camp = sel(store.campaigns.map((x) => [x.id, x.title]), v('campaign_id', preset.campaign_id || store.campaigns.find((x) => x.status === 'furan')?.id || store.campaigns[0]?.id));
  const title = inp({ value: v('title'), maxlength: 200, placeholder: 'Tusaale: Matoorka biyaha' });
  const amount = inp({ type: 'number', min: '0.01', step: '0.01', inputmode: 'decimal', value: v('amount'), placeholder: '0.00' });
  const cur = sel(['USD', 'SOS'], v('currency', 'USD'));
  const fund = sel(FUNDS.map((x) => [x, FUND_LABEL[x]]), v('fund', 'Guud'));
  const zakat = sel([['', '— dooro —'], ...ZAKAT], v('zakat_category'));
  const payee = inp({ value: v('payee'), maxlength: 200, placeholder: 'Ganacsiga ama qofka loo bixiyay' });
  const date = inp({ type: 'date', value: v('spent_on', today()) });
  let eacct = accountSelect(v('account_id'), v('currency', 'USD'));
  cur.addEventListener('change', () => { const n = accountSelect('', cur.value); eacct.replaceWith(n); eacct = n; });
  const receiptPhoto = photoField('Sawirka rasiidka', 'Ku qaad kamarada telefoonka ama dooro fayl (sawir ama PDF). Guddigu wuu arkaa marka uu ansixinayo; dadweynuhu ma arkaan.', { current: v('receipt_url') });
  const desc = ta({ value: v('description'), maxlength: 4000, rows: 3 });
  const balance = h('p', { class: 'hint', style: 'font-size:12.5px;color:var(--app-mute)' });

  const zf = fld('Qaybta zakada', zakat, 'Waa qasab marka sanduuqu yahay Zakada (Quraan 9:60).');
  const sync = () => {
    zf.hidden = fund.value !== 'Zakada';
    const m = fundMoney(fund.value, camp.value);
    balance.textContent = `Haraaga sanduuqa ${FUND_LABEL[fund.value]} ee ololahan: ${money(m.balance, cur.value)}`;
  };
  fund.addEventListener('change', sync);
  camp.addEventListener('change', sync);
  sync();

  openDrawer({
    title: edit ? 'Wax ka bedel kharashka' : 'Diiwaan geli kharash', icon: 'receipt',
    sub: 'Wuxuu u gudbayaa guddiga si loo ansixiyo. Ka dib ansixinta kaliya ayuu dadweynaha u muuqdaa.',
    submit: edit ? 'Kaydi' : 'U gudbi ansixin',
    body: h('div', { style: 'display:grid;gap:16px' },
      fld('Ololaha', camp), fld('Kharashka', title),
      h('div', { class: 'two' }, fld('Qiimaha', amount), fld('Lacagta', cur)),
      fld('Sanduuqa', fund), balance, zf,
      h('div', { class: 'two' }, fld('Loo bixiyay', payee), fld('Taariikhda', date)),
      (store.accounts || []).length ? fld('Akoonka laga bixiyay', eacct, 'Wallet-ka, bangiga ama sanduuqa lacagta laga qaaday') : null,
      receiptPhoto,
      fld('Faahfaahin', desc)),
    async onSubmit() {
      const amt = Number(amount.value);
      if (!camp.value) throw new Error('Dooro ololaha.');
      if (title.value.trim().length < 3) throw new Error('Cinwaanka kharashku waa inuu ugu yaraan 3 xaraf ahaadaa.');
      if (!(amt > 0)) throw new Error('Qiimuhu waa inuu ka weyn yahay eber.');
      if (fund.value === 'Zakada' && !zakat.value) throw new Error('Dooro qaybta zakada.');
      const payload = {
        campaign_id: camp.value, title: title.value.trim(), amount: amt, currency: cur.value,
        fund: fund.value, zakat_category: fund.value === 'Zakada' ? zakat.value : null,
        payee: payee.value.trim() || null, spent_on: date.value || today(),
        receipt_url: v('receipt_url') || null, description: desc.value.trim() || null,
        account_id: eacct.value || null,
      };
      if (receiptPhoto.file()) payload.receipt_url = RECEIPT_PREFIX + await uploadFile('rasiidyo', receiptPhoto.file(), payload.campaign_id);
      if (edit) await saveEdit('expenses', e, { ...payload, status: 'la gudbiyay' });
      else await write(supabase.from('expenses').insert({ ...payload, status: 'la gudbiyay', recorded_by: me.profile.id }));
      toast('Waa loo gudbiyay guddiga');
      await ctx.refresh();
    },
  });
}

function exportExpenses(list) {
  downloadCsv(`kharashyada-${today()}.csv`,
    ['Taariikh', 'Kharash', 'Ololaha', 'Loo bixiyay', 'Sanduuq', 'Qaybta zakada', 'Xaalad', 'Diiwaan geliyay', 'Ansixiyay', 'Qiime', 'Lacag'],
    list.map((e) => [e.spent_on, e.title, campaignTitle(e.campaign_id), e.payee, e.fund, e.zakat_category, EXPENSE_STATUS[e.status], personName(e.recorded_by), e.approved_by ? personName(e.approved_by) : '', e.amount, e.currency]));
  toast('CSV waa la soo dejiyay');
}

/* =================================================================== */
/* FUNDS                                                               */
/* =================================================================== */

export function funds() {
  const cards = h('div', { class: 'kpis' }, FUNDS.map((f) => {
    const m = fundMoney(f);
    return h('div', { class: 'kpi' },
      h('div', { class: 'kpi-k' }, h('i', { style: f === 'Zakada' ? 'background:#7a9fb2' : '' }), FUND_LABEL[f]),
      h('div', { class: 'kpi-v', text: money(m.balance) }),
      h('div', { class: 'kpi-s', text: `${money(m.raised)} la ururiyay · ${money(m.spent)} la bixiyay` }));
  }));

  const zRows = ZAKAT.map((z) => [z, sum(approved().filter((e) => e.fund === 'Zakada' && e.zakat_category === z))]).filter((x) => x[1]);
  const zakat = h('div', { class: 'panel', style: 'margin-top:18px' },
    h('div', { class: 'panel-h' }, h('div', {}, h('h2', { text: 'Zakada — siddeedda qaybood' }), h('p', { text: 'Meesha zakadu u baxday, Quraan 9:60' }))),
    zRows.length
      ? h('table', { class: 'tbl', style: 'min-width:0' }, h('tbody', {}, zRows.map(([z, v]) => h('tr', {}, h('td', { text: z }), h('td', { class: 'r num', text: money(v) })))))
      : h('div', { class: 'panel-pad', style: 'color:var(--app-mute);font-size:14px', text: 'Weli zakada lagama bixin.' }));

  const per = store.campaigns.map((c) => [c, ...FUNDS.map((f) => fundMoney(f, c.id).balance)]);
  const table = h('div', { class: 'panel', style: 'margin-top:18px' },
    h('div', { class: 'panel-h' }, h('div', {}, h('h2', { text: 'Haraaga sanduuq kasta, olole kasta' }), h('p', { text: 'Kharash wuxuu ka bixi karaa oo keliya sanduuqiisa ololahiisa' }))),
    per.length
      ? h('div', { style: 'overflow-x:auto' }, h('table', { class: 'tbl' },
          h('thead', {}, h('tr', {}, h('th', { text: 'Ololaha' }), ...FUNDS.map((f) => h('th', { class: 'r', text: FUND_LABEL[f] })))),
          h('tbody', {}, per.map(([c, ...vals]) => h('tr', {}, h('td', { text: c.title }), ...vals.map((v) => h('td', { class: 'r num', text: v ? money(v, c.currency) : '—' })))))))
      : h('div', { class: 'panel-pad', style: 'color:var(--app-mute);font-size:14px', text: 'Weli olole ma jiro.' }));

  return {
    title: 'Sanduuqyada',
    sub: 'Sanduuq kastaa wuu gooni yahay. Kaydka xogtu ma oggola in sanduuq la dhaafo, lacagta guudna kama amaahan karto zakada.',
    actions: [],
    body: h('div', {},
      h('div', { class: 'panel', style: 'margin-bottom:18px' },
        h('div', { class: 'panel-h' }, h('div', {}, h('h2', { text: 'Lacagta la helay, sanduuq kasta' }), h('p', { text: 'Dhammaan ololeyaasha' }))),
        h('div', { class: 'panel-pad' }, segmented({ title: 'Qaybinta sanduuqyada', parts: fundParts(received()), money: fmtMoney, empty: 'Weli lacag lama helin.' }))),
      cards, zakat, table),
  };
}

/* =================================================================== */
/* REPORTS                                                             */
/* =================================================================== */

export function reports(ctx) {
  const rec = received();
  const appr = approved();
  const waiting = pendingExpenses();
  const rows = store.campaigns.map((c) => {
    const m = campaignMoney(c.id);
    const givers = rec.filter((x) => x.campaign_id === c.id);
    return { c, ...m, givers: givers.length, zakat: sum(givers.filter((x) => x.fund === 'Zakada')), waiting: waiting.filter((x) => x.campaign_id === c.id).length };
  });

  // Turnaround: how long the committee takes, which is a trust signal in itself.
  const decided = store.expenses.filter((e) => e.approved_at && e.created_at);
  const avgDays = decided.length ? decided.reduce((t, e) => t + (new Date(e.approved_at) - new Date(e.created_at)) / 864e5, 0) / decided.length : null;
  const donors = new Set(rec.map(donorKey));
  const repeat = [...donors].filter((d) => rec.filter((c) => donorKey(c) === d).length > 1).length;

  const kpis = h('div', { class: 'kpis' },
    kpi('Bixiyayaal', String(donors.size), donors.size ? `${repeat} wax ku biiriyay hal mar ka badan` : 'Weli ma jiro'),
    kpi('Celceliska tabaruca', rec.length ? money(sum(rec) / rec.length) : '—', rec.length ? `${rec.length} tabaruc` : 'Weli ma jiro'),
    kpi('Isticmaalka lacagta', sum(rec) ? `${Math.round(pct(sum(appr), sum(rec)))}%` : '—', 'Inta la bixiyay ee la ururiyay'),
    kpi('Mudada ansixinta', avgDays != null ? `${avgDays < 1 ? '<1' : avgDays.toFixed(1)} maalin` : '—', avgDays != null ? `Celcelis ${decided.length} kharash` : 'Weli lama ansixin'));

  const csv = () => downloadCsv(`warbixin-${today()}.csv`,
    ['Ololaha', 'Xaalad', 'La daabacay', 'Tabaruc', 'La ururiyay', 'Zakada', 'La bixiyay', 'Haraaga', 'Ballanqaad', 'Sugaya ansixin'],
    rows.map((r) => [r.c.title, r.c.status, r.c.is_published ? 'haa' : 'maya', r.givers, r.raised.toFixed(2), r.zakat.toFixed(2), r.spent.toFixed(2), r.balance.toFixed(2), r.pledged.toFixed(2), r.waiting]));

  const table = rows.length
    ? h('div', { class: 'tbl-wrap', style: 'margin-top:18px' }, h('table', { class: 'tbl' },
        h('thead', {}, h('tr', {},
          h('th', { text: 'Ololaha' }), h('th', { class: 'r', text: 'Tabaruc' }), h('th', { class: 'r', text: 'La ururiyay' }),
          h('th', { class: 'r', text: 'Zakada' }), h('th', { class: 'r', text: 'La bixiyay' }), h('th', { class: 'r', text: 'Haraaga' }),
          h('th', { class: 'r', text: 'Ballanqaad' }), h('th', { class: 'r', text: 'Sugaya' }))),
        h('tbody', {}, rows.map((r) => h('tr', {},
          h('td', {}, h('b', { text: r.c.title }), h('span', { class: 'sub', text: r.c.is_published ? 'La daabacay' : 'Lama daabicin' })),
          h('td', { class: 'r num', text: String(r.givers) }),
          h('td', { class: 'r num pos', text: money(r.raised, r.c.currency) }),
          h('td', { class: 'r num', text: r.zakat ? money(r.zakat, r.c.currency) : '—' }),
          h('td', { class: 'r num', text: money(r.spent, r.c.currency) }),
          h('td', { class: 'r num', text: money(r.balance, r.c.currency) }),
          h('td', { class: 'r num', text: r.pledged ? money(r.pledged, r.c.currency) : '—' }),
          h('td', { class: 'r' }, r.waiting ? tag(String(r.waiting), 'warn') : '—')))),
        h('tfoot', {}, h('tr', {},
          h('td', { text: 'Wadarta' }),
          h('td', { class: 'r num', text: String(rec.length) }),
          h('td', { class: 'r num', text: money(sum(rec)) }),
          h('td', { class: 'r num', text: money(sum(rec.filter((c) => c.fund === 'Zakada'))) }),
          h('td', { class: 'r num', text: money(sum(appr)) }),
          h('td', { class: 'r num', text: money(sum(rec) - sum(appr)) }),
          h('td', { class: 'r num', text: money(sum(rows, (r) => r.pledged)) }),
          h('td', { class: 'r', text: String(waiting.length) })))))
    : h('div', { class: 'panel', style: 'margin-top:18px' }, empty({ ic: 'report', title: 'Weli warbixin ma jirto', text: 'Warbixintu waxay si toos ah uga dhalanaysaa ololeyaasha iyo lacagta la diiwaan geliyay.' }));

  // Month by month, USD — the same figures the public statement shows on
  // "Sida aan u xisaabtanno", computed from received gifts and approved
  // expenses on published campaigns.
  const pub = new Set(store.campaigns.filter((c) => c.is_published).map((c) => c.id));
  const months = new Map();
  const mrow = (ym) => months.get(ym) || months.set(ym, { in: 0, out: 0 }).get(ym);
  for (const g of rec) if (g.currency === 'USD' && pub.has(g.campaign_id)) mrow(String(g.received_on).slice(0, 7)).in += Math.round(g.amount * 100);
  for (const e of appr) if (e.currency === 'USD' && pub.has(e.campaign_id)) mrow(String(e.spent_on).slice(0, 7)).out += Math.round(e.amount * 100);
  let run = 0;
  const monthly = [...months.keys()].sort().map((ym) => { const m = months.get(ym); run += m.in - m.out; return { ym, ...m, bal: run }; }).reverse();
  const monthLabel = (ym) => soDate(`${ym}-01`).split(' ').slice(1).join(' ');
  const monthCsv = () => downloadCsv(`bil-kasta-${today()}.csv`, ['Bisha', 'Soo galay', 'Baxay', 'Haraaga'],
    monthly.map((r) => [r.ym, (r.in / 100).toFixed(2), (r.out / 100).toFixed(2), (r.bal / 100).toFixed(2)]));
  const monthPanel = monthly.length ? h('div', { class: 'panel', style: 'margin-top:18px' },
    h('div', { class: 'panel-h' },
      h('div', {}, h('h2', { text: 'Bil kasta (USD)' }), h('p', { text: 'Isla tirooyinka bogga "Sida aan u xisaabtanno" — ololeyaasha la daabacay oo keliya' })),
      btn('CSV', 'sec', monthCsv, { sm: true, icon: 'download' })),
    h('div', { class: 'tbl-wrap', style: 'border:0;border-radius:0' }, h('table', { class: 'tbl' },
      h('thead', {}, h('tr', {}, h('th', { text: 'Bisha' }), h('th', { class: 'r', text: 'Soo galay' }), h('th', { class: 'r', text: 'Baxay' }), h('th', { class: 'r', text: 'Haraaga' }))),
      h('tbody', {}, monthly.map((r) => h('tr', {},
        h('td', {}, h('b', { text: monthLabel(r.ym) })),
        h('td', { class: 'r num pos', text: money(r.in / 100) }),
        h('td', { class: 'r num', text: r.out ? money(r.out / 100) : '—' }),
        h('td', { class: 'r num', text: money(r.bal / 100) }))))))) : null;

  /* ---- closing months: once the books for a month are checked, lock them */
  const closedSet = new Set((store.closed || []).map((p) => p.month));
  const nowM = today().slice(0, 7);
  const recent = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(Date.UTC(Number(nowM.slice(0, 4)), Number(nowM.slice(5, 7)) - 1 - i - 1, 1));
    return d.toISOString().slice(0, 10);
  });
  const year = Number(nowM.slice(0, 4));
  const closePanel = can.staff() ? h('div', { class: 'panel', style: 'margin-top:18px' },
    h('div', { class: 'panel-h' },
      h('div', {}, h('h2', { text: 'Xiritaanka bilaha' }),
        h('p', { text: 'Bil la xiray: tabaruc iyo kharash looma geli karo lagamana bedeli karo. Xir bisha marka xisaabaadka la isbarbardhigo.' }))),
    h('div', { class: 'months' }, recent.map((m) => {
      const closed = closedSet.has(m);
      const label = soDate(m).split(' ').slice(1).join(' ');
      const row = (store.closed || []).find((p) => p.month === m);
      return h('div', { class: 'month' + (closed ? ' is-closed' : '') },
        h('span', { class: 'month-l' }, closed ? icon('lock', 14) : null, label),
        closed ? h('small', { text: `${personName(row?.closed_by)} · ${soDate(row?.closed_at)}` }) : h('small', { text: 'Furan' }),
        can.admin()
          ? (closed
              ? btn('Dib u fur', 'ghost', () => confirmStep({ title: `Dib u fur ${label}?`, submit: 'Dib u fur', danger: true,
                  text: 'Bisha ayaa mar kale la bedeli karaa. Dib u furiddu waxay ku qoran tahay Dhaqdhaqaaqa.',
                  async onConfirm() { await write(supabase.from('closed_periods').delete().eq('month', m)); toast('Waa la furay'); await ctx.refresh(); } }), { sm: true })
              : btn('Xir', 'sec', () => confirmStep({ title: `Xir ${label}?`, submit: 'Xir bisha', danger: false,
                  text: 'Kahor intaadan xirin: hubi in xisaabaadka la isbarbardhigay oo farqi furan uusan jirin. Kadib, isbeddel kasta oo bishan ah waa la diidayaa ilaa maamuluhu dib u furo.',
                  async onConfirm() { await write(supabase.from('closed_periods').insert({ month: m, closed_by: me.profile.id })); toast('Bisha waa la xiray'); await ctx.refresh(); } }), { sm: true, icon: 'lock' }))
          : null);
    }))) : null;

  const annual = h('a', { class: 'b b-pri', href: `warbixin.html?sannad=${year}`, target: '_blank', rel: 'noopener' }, icon('report', 16), `Warbixinta sannadka ${year}`);

  return {
    title: 'Warbixino',
    sub: 'Xisaab-celin olole kasta — waxa soo galay, waxa baxay, iyo waxa sugaya. Isla tirooyinka dadweynuhu arkaan.',
    actions: [annual, rows.length ? btn('Soo deji CSV', 'sec', csv, { icon: 'download' }) : null].filter(Boolean),
    body: h('div', {}, kpis,
      h('p', { class: 'note note-plain', style: 'margin-top:14px', text: 'Tirooyinka yar-yar si taxadar leh u fasir: marka tabarucyadu yar yihiin, celceliska iyo boqolleyda si fudud ayay isu bedelaan.' }),
      table,
      monthPanel,
      closePanel),
  };
}
