/**
 * Fiqi Group portal — operations views: the approvals inbox, donors,
 * beneficiaries, wells, messages, activity, users, settings and help.
 */
import {
  h, icon, btn, tag, fld, inp, ta, sel, chk, empty, searchBox, seg,
  money, soDate, ago, today, toast, initials, openDrawer, confirmStep, dbMessage,
} from './ui.js';
import {
  supabase, store, me, can, write, ROLE, FUND_LABEL, WELL_TYPES, WELL_STATUS,
  campaignTitle, personName, sum, received, pendingExpenses, newMessages, pendingWells,
  fundMoney, downloadCsv, logExport,
} from './data.js';
import { decide, activityRow, receivePledge, overdue, showUnsentReceipts } from './views-money.js';
import { proofsToConfirm, updateCard } from './views-updates.js';
import { openCases, moderationPanel, CASE_STATUS, followUpsDue } from './views-cases.js';
import { newVolunteers } from './views-volunteers.js';
import { onlineSettings, cardSettings } from './views-online.js';
import { emailSettings, systemPane } from './views-email.js';
import { countriesPane } from './views-countries.js';
import { PAY_FIELDS, openPayChanges, payChangeCard, payChangesForMe, pendingNotice, requestPayChange } from './pay-changes.js';
import { contactNote, donorContacted, markButton, pledgeReminded, receiptText, unsentReceipts, waButton, waHref } from './contacts.js';

const F = {
  donors: { q: '', sort: 'total', show: 'all' },
  beneficiaries: { q: '', campaign: '' },
  wells: { status: 'pending', q: '' },
  messages: { status: 'new', tab: 'fariimo' },
  activity: { entity: 'all', q: '' },
  settings: { section: 'urur' },
};

// International form: wa.me opens nothing for a number written 061…
const waLink = (phone, text, country) => waHref(phone, text, country);
const days = (iso) => Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 864e5));
const orgName = () => store.settings?.org_name || 'Fiqi Group';

/* =================================================================== */
/* INBOX — everything waiting on a person                              */
/* =================================================================== */

export function inbox(ctx) {
  const waiting = [...pendingExpenses()].sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
  const msgs = newMessages();
  const wells = pendingWells();
  // Overdue first, then the soonest due, then the oldest without a date.
  const pledges = store.contributions.filter((c) => c.status === 'ballanqaad').sort((a, b) =>
    (overdue(b) - overdue(a)) || String(a.due_on || '9999').localeCompare(String(b.due_on || '9999')) || String(a.received_on).localeCompare(String(b.received_on)));
  const late = pledges.filter(overdue);
  const proofs = ['maamule', 'guddi'].includes(me.profile.role) ? proofsToConfirm() : [];
  const payReqs = can.admin() ? openPayChanges() : [];
  const total = payChangesForMe().length + waiting.length + msgs.length + wells.length + proofs.length + openCases().length + (store.fundraisers || []).filter((f) => f.status === 'sugaya').length + (store.support || []).filter((s) => s.status === 'sugaya').length + (store.notices || []).filter((n) => n.status === 'sugaya').length;

  const section = (title, subline, count, node) => h('div', { class: 'panel', style: 'margin-top:18px' },
    h('div', { class: 'panel-h' },
      h('div', {}, h('h2', {}, title, ' ', count ? tag(String(count), 'warn') : tag('0', 'mute')), h('p', { text: subline }))),
    node);

  const expNode = waiting.length
    ? h('div', { class: 'panel-b' }, waiting.map((e) => {
        const mine = e.recorded_by === me.profile.id;
        const fm = fundMoney(e.fund, e.campaign_id);
        const short = fm.balance < Number(e.amount);
        return h('div', { class: 'todo', style: 'align-items:flex-start' },
          h('span', { class: 'todo-n', title: 'Maalmaha uu sugayay', text: `${days(e.created_at)}m` }),
          h('span', { style: 'flex:1;min-width:0' },
            h('b', {}, `${e.title} · `, h('span', { class: 'num', style: 'font-family:inherit', text: money(e.amount, e.currency) })),
            h('small', { text: `${campaignTitle(e.campaign_id)} · ${FUND_LABEL[e.fund]}${e.zakat_category ? ' (' + e.zakat_category + ')' : ''} · ${personName(e.recorded_by)}` }),
            short ? h('small', { style: 'color:#8f2f22', text: `Sanduuqa kuma filna — haraaga ${money(fm.balance, e.currency)}` }) : null,
            !e.receipt_url ? h('small', { style: 'color:#7a5208', text: 'Rasiid lama lifaaqin' }) : null),
          h('span', { style: 'display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end' },
            can.approve() && !mine ? btn('Ansixi', 'ok', () => decide(e, 'la ansixiyay', ctx), { sm: true, icon: 'check' }) : null,
            can.approve() && !mine ? btn('Diid', 'bad', () => decide(e, 'la diiday', ctx), { sm: true, icon: 'x' }) : null,
            mine ? h('small', { style: 'color:var(--app-mute)', text: 'Adigaa diiwaan geliyay — xubin kale ayaa ansixinaysa' }) : null,
            !can.approve() ? h('small', { style: 'color:var(--app-mute)', text: 'Guddiga ayaa go’aaminaya' }) : null));
      }))
    : h('div', { class: 'panel-pad', style: 'color:var(--app-mute);font-size:14px', text: 'Kharash sugaya ma jiro.' });

  const msgNode = msgs.length
    ? h('div', { class: 'panel-b' }, msgs.slice(0, 6).map((m) => h('a', { class: 'todo', href: '#fariimaha' },
        h('span', { class: 'todo-n', text: ago(m.created_at) }),
        h('span', {}, h('b', { text: `${m.full_name} — ${m.reason}` }), h('small', { text: m.message.slice(0, 110) + (m.message.length > 110 ? '…' : '') })),
        icon('arrow', 16))))
    : h('div', { class: 'panel-pad', style: 'color:var(--app-mute);font-size:14px', text: 'Fariin cusub ma jirto.' });

  const wellNode = wells.length
    ? h('div', { class: 'panel-b' }, wells.slice(0, 6).map((w) => h('a', { class: 'todo', href: '#ceelasha' },
        h('span', { class: 'todo-n', text: ago(w.created_at) }),
        h('span', {}, h('b', { text: w.name }), h('small', { text: [w.well_type, w.village, w.district].filter(Boolean).join(' · ') })),
        icon('arrow', 16))))
    : h('div', { class: 'panel-pad', style: 'color:var(--app-mute);font-size:14px', text: 'Ceel sugaya ma jiro.' });

  const pledgeNode = pledges.length
    ? h('div', { class: 'panel-b' }, pledges.slice(0, 10).map((p) => h('div', { class: 'todo' },
        h('span', { class: 'todo-n', style: overdue(p) ? 'background:#f8ebe9;color:#8f2f22' : '', title: p.due_on ? 'Waqtiga la ballamay' : 'Maalmaha la sugayay',
          text: p.due_on ? (overdue(p) ? `+${days(p.due_on)}m` : soDate(p.due_on).split(' ').slice(0, 2).join(' ')) : `${days(p.received_on)}m` }),
        h('span', { style: 'flex:1;min-width:0' }, h('b', { text: `${p.donor_name} · ${money(p.amount, p.currency)}` }),
          h('small', { text: [campaignTitle(p.campaign_id), p.due_on ? (overdue(p) ? `waqtigii wuu dhaafay ${days(p.due_on)} maalin` : `waxaa la ballamay ${soDate(p.due_on)}`) : 'waqti lama sheegin'].join(' · ') }),
          contactNote(pledgeReminded(p), 'La xasuusiyay')),
        h('span', { style: 'display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end' },
          can.record() ? btn('La helay', 'ok', () => receivePledge(p, ctx), { sm: true, icon: 'check' }) : null,
          p.donor_phone
            ? waButton({ phone: p.donor_phone, country: p.country, kind: 'ballanqaad', contribution: p.id, label: 'Xasuusi', ctx,
                text: `Asc ${p.donor_name}, waxaan kuu xasuusinaynaa ballanqaadkaagii ${money(p.amount, p.currency)} ee ololaha "${campaignTitle(p.campaign_id)}"${p.due_on ? ` (waqtiga: ${soDate(p.due_on)})` : ''}. Haddii aad horay u bixisay, noo soo dir tixraaca SMS-ka. Mahadsanid — ${orgName()}.` })
            : h('small', { style: 'color:var(--app-mute)', text: 'Taleefan ma laha' })))))
    : h('div', { class: 'panel-pad', style: 'color:var(--app-mute);font-size:14px', text: 'Ballanqaad la sugayo ma jiro.' });

  const proofNode = proofs.length
    ? h('div', { class: 'panel-pad upd-list' }, proofs.map((u) => updateCard(u, ctx, { showCampaign: true })))
    : null;

  // Gifts recorded by hand in the last 60 days whose donor hasn't had the receipt (online donors see theirs at once).
  const unsent = can.record() ? unsentReceipts().sort((a, b) => String(a.received_on).localeCompare(String(b.received_on))) : [];
  const receiptNode = unsent.length
    ? h('div', { class: 'panel-b' }, unsent.slice(0, 8).map((c) => h('div', { class: 'todo' },
        h('span', { class: 'todo-n', title: 'Maalmaha ka hor', text: `${days(c.received_on)}m` }),
        h('span', { style: 'flex:1;min-width:0' }, h('b', { text: `${c.donor_name} · ${money(c.amount, c.currency)}` }),
          h('small', { text: [campaignTitle(c.campaign_id), soDate(c.received_on), c.donor_phone].filter(Boolean).join(' · ') })),
        h('span', { style: 'display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end' },
          waButton({ phone: c.donor_phone, country: c.country, kind: 'rasiid', contribution: c.id, label: 'U dir', ctx, text: receiptText(c, money).text }),
          markButton({ kind: 'rasiid', contribution: c.id, ctx })))),
        unsent.length > 8 ? h('a', { class: 'todo', href: '#tabaruca', on: { click: () => showUnsentReceipts() } },
          h('span', { class: 'todo-n', text: `+${unsent.length - 8}` }), h('span', {}, h('b', { text: 'Eeg dhammaan' }), h('small', { text: 'Tabaruca → Rasiid lama dirin' })), icon('arrow', 16)) : null)
    : null;

  return {
    title: 'Sugaya',
    sub: total ? `${total} shay ayaa sugaya go’aan. Kuwa ugu da’da weyn ayaa kor ka jira.` : 'Wax kuu sugaya ma jiro. Wax walba waa la go’aamiyay.',
    actions: [],
    body: h('div', {},
      payReqs.length ? section('Lambarrada lacag-bixinta', 'Meesha lacagta dadweynuhu u socoto. Ansixi oo keliya marka aad hubiso: wac qofka codsaday, kuna tijaabi lacag yar.', payReqs.length,
        h('div', { class: 'panel-pad', style: 'display:grid;gap:10px' }, payReqs.map((r) => payChangeCard(r, ctx)))) : null,
      section('Kharash sugaya ansixin', 'Ka hor ansixinta hubi rasiidka iyo haraaga sanduuqa', waiting.length, expNode),
      openCases().length ? section('Codsiyo caawimaad oo cusub', 'Dad bulshada ka mid ah oo sugaya in la eego codsigooda', openCases().length,
        h('div', { class: 'panel-b' }, openCases().slice(0, 6).map((c) => h('a', { class: 'todo', href: '#codsiyada' },
          h('span', { class: 'todo-n', style: c.urgency === 'degdeg' ? 'background:#f8ebe9;color:#8f2f22' : '', text: c.urgency === 'degdeg' ? '!' : `${days(c.created_at)}m` }),
          h('span', {}, h('b', { text: `${c.category} · ${c.village || 'goob lama sheegin'}` }), h('small', { text: `${c.ref_code} · ${ago(c.created_at)}` })),
          icon('arrow', 16))))) : null,
      followUpsDue().length ? section('Dib u eegid maanta', 'Qoysas la caawiyay oo waqtigii la hubin lahaa uu yimid', followUpsDue().length,
        h('div', { class: 'panel-b' }, followUpsDue().slice(0, 8).map((c) => h('a', { class: 'todo', href: '#codsiyada' },
          h('span', { class: 'todo-n', text: soDate(c.follow_up_on).split(' ').slice(0, 2).join(' ') }),
          h('span', {}, h('b', { text: `${c.category} · ${(c.for_someone_else && c.subject_name) || c.full_name}` }), h('small', { text: `${c.ref_code} · ${c.support_given || ''}` })),
          icon('arrow', 16))))) : null,
      newVolunteers().length ? section('Mutadawiciin cusub', 'U wac toddobaadkan — dadka si dhakhso ah loola xiriiro ayaa sii jira', newVolunteers().length,
        h('div', { class: 'panel-b' }, newVolunteers().slice(0, 6).map((v) => h('a', { class: 'todo', href: '#mutadawiciinta' },
          h('span', { class: 'todo-n', text: ago(v.created_at) }),
          h('span', {}, h('b', { text: v.full_name }), h('small', { text: [(v.skills || []).join(', '), v.area].filter(Boolean).join(' · ') })),
          icon('arrow', 16))))) : null,
      moderationPanel(ctx),
      proofNode ? section('Caddaymo sugaya xaqiijintaada', 'Shaqo la sheegay in la dhammeeyay — eeg sawirrada, kadib xaqiiji', proofs.length, proofNode) : null,
      section('Ballanqaadyo aan la helin', late.length ? `${late.length} waqtigoodii wuu dhaafay — kuwaas ayaa kor ka jira` : 'Xasuusin WhatsApp ah ayaa diyaar ah — adigaa diraya', pledges.length, pledgeNode),
      receiptNode ? section('Rasiidyo aan la dirin', 'Tabarucyo gacanta lagu diiwaan geliyay oo bixiyuhu weli rasiid uusan helin. U dir WhatsApp, ama calaamadi haddii aad si kale u dirtay.', unsent.length, receiptNode) : null,
      section('Fariimo cusub', 'Foomka "Nala soo xiriir" ee bogga dadweynaha', msgs.length, msgNode),
      section('Ceelal sugaya xaqiijin', 'Soo-jeedinta dadweynaha — lama muujiyo ilaa la ansixiyo', wells.length, wellNode)),
  };
}

/* =================================================================== */
/* DONORS — profiles derived from the contribution ledger              */
/* =================================================================== */

function donorKey(c) {
  const d = String(c.donor_phone || '').replace(/\D/g, '');
  return d.length >= 7 ? 'p:' + d.slice(-9) : 'n:' + c.donor_name.trim().toLowerCase().replace(/\s+/g, ' ');
}

function buildDonors() {
  const map = new Map();
  for (const c of store.contributions) {
    const k = donorKey(c);
    if (!map.has(k)) map.set(k, { key: k, name: c.donor_name, phone: c.donor_phone, rows: [] });
    const d = map.get(k);
    d.rows.push(c);
    if (c.donor_phone && !d.phone) d.phone = c.donor_phone;
  }
  for (const d of map.values()) {
    const got = d.rows.filter((r) => r.status === 'la helay');
    d.total = sum(got);
    d.count = got.length;
    d.pledged = sum(d.rows.filter((r) => r.status === 'ballanqaad'));
    const dates = got.map((r) => r.received_on).sort();
    d.first = dates[0];
    d.last = dates[dates.length - 1];
    d.campaigns = new Set(d.rows.map((r) => r.campaign_id)).size;
    d.zakat = sum(got.filter((r) => r.fund === 'Zakada'));
  }
  return [...map.values()];
}

/** No gift for six months or more: the donors most worth a personal word. */
const LAPSE_DAYS = 180;
const lapsed = (d) => d.count > 0 && d.last && days(d.last) >= LAPSE_DAYS;

/**
 * A personal update for a donor: thanks, and the latest published news or proof of
 * work from the campaign they last gave to, with the link to see it.
 */
function newsText(d) {
  const last = d.rows.find((r) => r.status === 'la helay');
  const camp = last && store.campaigns.find((c) => c.id === last.campaign_id);
  const base = location.href.replace(/maamulka\.html.*$/, '');
  const link = camp?.is_published ? `${base}olole.html?olole=${encodeURIComponent(camp.slug)}` : `${base}ololeyaasha.html`;
  const u = camp && (store.updates || []).filter((x) => x.campaign_id === camp.id && x.is_published)
    .sort((a, b) => String(b.happened_on || b.created_at).localeCompare(String(a.happened_on || a.created_at)))[0];
  const what = u ? (u.kind === 'dhammays' ? `Shaqada waa la dhammeeyay: ${u.title}.` : `Warkii ugu dambeeyay: ${u.title}.`) : 'Waa kan halka uu mashruucu marayo.';
  return `Asc ${d.name}, mar kale mahadsanid taageeradaadii${camp ? ` ololaha "${camp.title}"` : ''}. ${what} ${link} — ${orgName()}`;
}

export function donors(ctx) {
  const f = F.donors;
  const all = buildDonors();
  const lapsedAll = all.filter(lapsed);
  let list = all.filter((d) => (f.show !== 'lapsed' || lapsed(d)) && (!f.q || `${d.name} ${d.phone || ''}`.toLowerCase().includes(f.q.toLowerCase())));
  list = list.sort((a, b) => f.sort === 'recent' ? String(b.last || '').localeCompare(String(a.last || '')) : f.sort === 'name' ? a.name.localeCompare(b.name) : b.total - a.total);

  const repeat = all.filter((d) => d.count > 1).length;
  const kpis = h('div', { class: 'kpis', style: 'grid-template-columns:repeat(3,minmax(0,1fr));margin-bottom:18px' },
    h('div', { class: 'kpi' }, h('div', { class: 'kpi-k' }, h('i'), 'Bixiyayaal'), h('div', { class: 'kpi-v', text: String(all.length) }), h('div', { class: 'kpi-s', text: `${repeat} ka mid ah ayaa wax ku biiriyay hal mar ka badan` })),
    h('div', { class: 'kpi' }, h('div', { class: 'kpi-k' }, h('i'), 'Tabaruca dhexe'), h('div', { class: 'kpi-v', text: medianGift() }), h('div', { class: 'kpi-s', text: 'Qiimaha dhexe — kan uma janjeero hal deeq weyn' })),
    h('div', { class: 'kpi kpi-warn' }, h('div', { class: 'kpi-k' }, h('i'), 'Ballanqaad la sugayo'), h('div', { class: 'kpi-v', text: money(sum(all, (d) => d.pledged)) }), h('div', { class: 'kpi-s', text: `${all.filter((d) => d.pledged).length} bixiye` })));

  const body = !all.length
    ? empty({ ic: 'people', title: 'Weli bixiye ma jiro', text: 'Bixiye kasta wuxuu halkan ka muuqanayaa marka tabarucii ugu horreeyay la diiwaan geliyo — taariikhdiisa oo dhan, ballanqaadyadiisa iyo xiriirkiisa.', actions: [btn('Aad Tabaruca', 'sec', () => ctx.go('tabaruca'), { icon: 'arrow' })] })
    : h('div', {},
        kpis,
        h('div', { class: 'bar' },
          seg([['all', 'Dhammaan', all.length], ['lapsed', 'Muddo aan bixin', lapsedAll.length]], f.show, (v) => { f.show = v; ctx.rerender(); }),
          searchBox('Magac ama taleefan…', (e) => { f.q = e.target.value; ctx.rerenderSoft(); }),
          seg([['total', 'Ugu badan'], ['recent', 'Ugu dambeeyay'], ['name', 'Magac']], f.sort, (v) => { f.sort = v; ctx.rerender(); }),
          h('span', { class: 'bar-count', text: `${list.length} bixiye` })),
        f.show === 'lapsed' ? h('p', { class: 'note', style: 'margin:0 0 14px', text: `Bixiyayaal aan wax bixin ${LAPSE_DAYS / 30} bilood ama ka badan. Fariin shakhsi ah oo tusaysa waxa deeqdoodii qabatay ayaa inta badan dib u soo celisa — riix "War" si aad ugu dirto warkii ugu dambeeyay ee ololihii ay taageereen.` }) : null,
        !list.length ? (f.show === 'lapsed' && !f.q
          ? empty({ ic: 'check', title: 'Cidna ma jirto', text: `Bixiye kasta wuxuu wax bixiyay ${LAPSE_DAYS / 30}-dii bilood ee la soo dhaafay.` })
          : empty({ ic: 'search', title: 'Wax lama helin', text: 'Bedel raadinta ama shaandheynta.' })) : null,
        !list.length ? null : h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' },
          h('thead', {}, h('tr', {}, h('th', { text: 'Bixiyaha' }), h('th', { class: 'r', text: 'Wadarta' }), h('th', { class: 'r', text: 'Jeer' }),
            h('th', { text: 'Ugu horreeyay' }), h('th', { text: 'Ugu dambeeyay' }), h('th', { class: 'r', text: 'Ballanqaad' }), h('th', { text: '' }))),
          h('tbody', {}, list.map((d) => h('tr', { style: 'cursor:pointer', on: { click: () => donorProfile(d) } },
            h('td', {}, h('span', { style: 'display:flex;align-items:center;gap:10px' },
              h('span', { class: 'todo-n zero', style: 'min-width:32px;height:32px;border-radius:50%;font-size:12px', text: initials(d.name) }),
              h('span', {}, h('b', { text: d.name }), d.phone ? h('span', { class: 'sub', text: d.phone }) : null,
                d.phone ? contactNote(donorContacted(d.phone)) : null))),
            h('td', { class: 'r num pos', text: money(d.total) }),
            h('td', { class: 'r num', text: String(d.count) }),
            h('td', { text: soDate(d.first) }),
            h('td', {}, soDate(d.last), lapsed(d) ? h('span', { class: 'sub', style: 'color:#7a5208', text: `${Math.floor(days(d.last) / 30)} bilood` }) : null),
            h('td', { class: 'r num', text: d.pledged ? money(d.pledged) : '—' }),
            h('td', { class: 'acts' },
              can.record() && d.phone && lapsed(d) ? waButton({ phone: d.phone, country: d.rows[0]?.country, kind: 'war', label: 'War', title: 'U dir warkii ugu dambeeyay ee ololihii uu taageeray', text: newsText(d), ctx }) : null,
              icon('arrow', 16))))))),
        h('p', { class: 'note note-plain', style: 'margin-top:14px', text: 'Bixiyayaasha waxaa laga soo ururiyay tabaruca, iyadoo lagu kala saarayo taleefanka (ama magaca haddii taleefan la’aan). Isla qof oo laba siyood loo qoray wuxuu u muuqan karaa laba bixiye — geli taleefanka si looga fogaado.' }));

  return {
    title: 'Bixiyayaasha',
    sub: 'Qof kasta oo wax ku biiriyay — inta uu bixiyay, goorta, iyo waxa uu ballan qaaday.',
    actions: all.length ? [btn('CSV', 'sec', () => downloadCsv(`bixiyayaasha-${today()}.csv`,
      ['Magac', 'Taleefan', 'Wadarta', 'Jeer', 'Ugu horreeyay', 'Ugu dambeeyay', 'Zakada', 'Ballanqaad'],
      list.map((d) => [d.name, d.phone, d.total.toFixed(2), d.count, d.first, d.last, d.zakat.toFixed(2), d.pledged.toFixed(2)])), { icon: 'download' })] : [],
    body,
  };
}

function medianGift() {
  const v = received().map((c) => Number(c.amount)).sort((a, b) => a - b);
  if (!v.length) return '—';
  const m = v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2;
  return money(m);
}

function donorProfile(d) {
  const latest = d.rows.find((r) => r.status === 'la helay');
  const receiptUrl = latest ? `${location.href.replace(/maamulka\.html.*$/, '')}rasiid.html?r=${latest.receipt_token}` : null;
  const thanks = `Asc ${d.name}, mahadsanid tabarucaaga${latest ? ' ' + money(latest.amount, latest.currency) + ' ee ololaha "' + campaignTitle(latest.campaign_id) + '"' : ''}. ${receiptUrl ? 'Rasiidkaaga: ' + receiptUrl : ''} — ${orgName()}`;
  const country = d.rows[0]?.country;
  const openPledge = d.rows.find((r) => r.status === 'ballanqaad');

  openDrawer({
    title: d.name,
    sub: d.phone || 'Taleefan lama diiwaan gelin',
    submit: 'Xir', cancel: 'Xir', hideSubmit: true,
    body: h('div', { style: 'display:grid;gap:16px' },
      h('div', { class: 'kpis', style: 'grid-template-columns:repeat(3,minmax(0,1fr))' },
        h('div', { class: 'kpi' }, h('div', { class: 'kpi-k', text: 'Wadarta' }), h('div', { class: 'kpi-v', style: 'font-size:22px', text: money(d.total) })),
        h('div', { class: 'kpi' }, h('div', { class: 'kpi-k', text: 'Jeer' }), h('div', { class: 'kpi-v', style: 'font-size:22px', text: String(d.count) })),
        h('div', { class: 'kpi' }, h('div', { class: 'kpi-k', text: 'Olole' }), h('div', { class: 'kpi-v', style: 'font-size:22px', text: String(d.campaigns) }))),
      d.phone ? h('div', { style: 'display:grid;gap:8px' },
        h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' },
          waButton({ phone: d.phone, country, kind: 'mahadsanid', label: 'U dir mahadnaq WhatsApp', cls: 'b b-pri', text: thanks }),
          waButton({ phone: d.phone, country, kind: 'war', label: 'War cusub', title: 'Warkii ugu dambeeyay ee ololihii uu taageeray', cls: 'b b-sec', text: newsText(d) }),
          openPledge ? waButton({ phone: d.phone, country, kind: 'ballanqaad', contribution: openPledge.id, label: 'Xasuusi ballanqaadka', cls: 'b b-sec', ic: 'clock',
            text: `Asc ${d.name}, waxaan kuu xasuusinaynaa ballanqaadkaaga ${money(d.pledged)}. Mahadsanid — ${orgName()}.` }) : null),
        contactNote(donorContacted(d.phone), 'Xiriirkii ugu dambeeyay')) : null,
      h('div', { class: 'panel' },
        h('div', { class: 'panel-h' }, h('h2', { text: 'Taariikhda' })),
        h('div', { class: 'panel-b' }, d.rows.map((r) => h('div', { class: 'act' },
          h('span', { class: 'act-ic ' + (r.status === 'la helay' ? 'c-money' : 'c-warn') }, icon('heart', 15)),
          h('div', {},
            h('p', {}, h('b', { text: money(r.amount, r.currency) }), ` · ${campaignTitle(r.campaign_id)}`),
            h('small', { text: [r.method, FUND_LABEL[r.fund], r.status === 'la helay' ? null : 'Ballanqaad', r.reference].filter(Boolean).join(' · ') }),
            r.status === 'la helay' && r.receipt_token ? h('a', { class: 'sub', style: 'color:var(--mint);font-size:12.5px;display:inline-flex;gap:4px;align-items:center', target: '_blank', rel: 'noopener', href: `rasiid.html?r=${r.receipt_token}` }, 'Rasiidka', icon('ext', 13)) : null),
          h('time', { text: soDate(r.received_on) })))))),
  });
}

/* =================================================================== */
/* BENEFICIARIES                                                       */
/* =================================================================== */

export function beneficiaries(ctx) {
  const f = F.beneficiaries;
  const all = store.beneficiaries;
  const list = all.filter((b) => (!f.campaign || b.campaign_id === f.campaign) &&
    (!f.q || `${b.full_name} ${b.village || ''} ${b.district || ''}`.toLowerCase().includes(f.q.toLowerCase())));

  const privacy = h('p', { class: 'note', style: 'margin-bottom:16px', text: 'Xog qarsoodi ah. Weligeed lama muujiyo dadweynaha, xubnaha caadiga ahna ma arkaan. Ha ku qorin magacyo ama sawirro meel kale.' });
  const actions = can.record() ? [btn('Ku dar', 'pri', () => store.campaigns.length ? beneficiaryForm(null, ctx) : toast('Marka hore abuur olole'), { icon: 'plus' })] : [];

  if (!all.length) {
    return { title: 'Ka faa’iidaystayaal', sub: 'Qoysaska iyo dadka la caawiyay — iyo waxa la siiyay.', actions,
      body: h('div', {}, privacy, empty({ ic: 'people', title: 'Weli cidna lama diiwaan gelin',
        text: 'Diiwaan geli qoys kasta oo la caawiyo: tirada qoyska, tuulada iyo caawimaadda la siiyay. Tani waxay muujinaysaa inta qoys ee lacagtu gaartay — iyadoon magacyada dadweynaha loo sheegin.',
        actions: actions.length ? [btn('Ku dar qoyska ugu horreeya', 'pri', () => store.campaigns.length ? beneficiaryForm(null, ctx) : toast('Marka hore abuur olole'), { icon: 'plus' })] : [] })) };
  }

  const households = all.length;
  const people = sum(all, (b) => b.household_size || 0);
  return {
    title: 'Ka faa’iidaystayaal', sub: 'Qoysaska iyo dadka la caawiyay — iyo waxa la siiyay.', actions,
    body: h('div', {}, privacy,
      h('div', { class: 'kpis', style: 'grid-template-columns:repeat(3,minmax(0,1fr));margin-bottom:18px' },
        h('div', { class: 'kpi' }, h('div', { class: 'kpi-k' }, h('i'), 'Qoysas'), h('div', { class: 'kpi-v', text: String(households) }), h('div', { class: 'kpi-s', text: 'La diiwaan geliyay' })),
        h('div', { class: 'kpi' }, h('div', { class: 'kpi-k' }, h('i'), 'Dad'), h('div', { class: 'kpi-v', text: people ? String(people) : '—' }), h('div', { class: 'kpi-s', text: 'Wadarta xubnaha qoysaska' })),
        h('div', { class: 'kpi' }, h('div', { class: 'kpi-k' }, h('i'), 'Tuulooyin'), h('div', { class: 'kpi-v', text: String(new Set(all.map((b) => b.village).filter(Boolean)).size) }), h('div', { class: 'kpi-s', text: 'Goobo kala duwan' }))),
      h('div', { class: 'bar' },
        searchBox('Magac, tuulo, degmo…', (e) => { f.q = e.target.value; ctx.rerenderSoft(); }),
        sel([['', 'Olole kasta'], ...store.campaigns.map((c) => [c.id, c.title])], f.campaign, { class: 'sel', style: 'max-width:220px', 'aria-label': 'Shaandhee: olole', on: { change: (e) => { f.campaign = e.target.value; ctx.rerender(); } } }),
        h('span', { class: 'bar-count', text: `${list.length} qoys` })),
      h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' },
        h('thead', {}, h('tr', {}, h('th', { text: 'Magaca' }), h('th', { text: 'Goobta' }), h('th', { class: 'r', text: 'Qoyska' }),
          h('th', { text: 'Ololaha' }), h('th', { text: 'Caawimaadda' }), h('th', { text: '' }))),
        h('tbody', {}, list.map((b) => h('tr', {},
          h('td', {}, h('b', { text: b.full_name }), b.phone ? h('span', { class: 'sub', text: b.phone }) : null),
          h('td', { text: [b.village, b.district].filter(Boolean).join(', ') || '—' }),
          h('td', { class: 'r num', text: b.household_size ?? '—' }),
          h('td', { text: campaignTitle(b.campaign_id) }),
          h('td', { text: b.support_given || '—' }),
          h('td', { class: 'acts' },
            can.record() ? btn('', 'ghost', () => beneficiaryForm(b, ctx), { sm: true, icon: 'edit', title: 'Wax ka bedel' }) : null,
            can.admin() ? btn('', 'ghost', () => confirmStep({ title: 'Tirtir?', submit: 'Tirtir', text: `${b.full_name}. Tirtiriddu waxay ku qoran tahay taariikhda isbeddelka.`,
              async onConfirm() { await write(supabase.from('beneficiaries').delete().eq('id', b.id)); toast('Waa la tirtiray'); await ctx.refresh(); } }), { sm: true, icon: 'trash', title: 'Tirtir' }) : null))))))),
  };
}

function beneficiaryForm(b, ctx) {
  const edit = !!b;
  const v = (k, d = '') => (edit && b[k] != null ? b[k] : d);
  const camp = sel(store.campaigns.map((c) => [c.id, c.title]), v('campaign_id', store.campaigns[0]?.id));
  const name = inp({ value: v('full_name'), maxlength: 160 });
  const phone = inp({ type: 'tel', value: v('phone'), maxlength: 32 });
  const size = inp({ type: 'number', min: '1', max: '100', step: '1', value: v('household_size'), inputmode: 'numeric' });
  const village = inp({ value: v('village'), maxlength: 160 });
  const district = inp({ value: v('district'), maxlength: 160 });
  const support = inp({ value: v('support_given'), maxlength: 1000, placeholder: 'Tusaale: 200 litir biyo toddobaadkii' });
  const note = ta({ value: v('note'), maxlength: 2000, rows: 3 });
  openDrawer({
    title: edit ? 'Wax ka bedel' : 'Ku dar ka faa’iidayste', sub: 'Xog qarsoodi ah — dadweynuhu ma arkaan.',
    body: h('div', { style: 'display:grid;gap:16px' },
      fld('Ololaha', camp), fld('Magaca (madaxa qoyska)', name),
      h('div', { class: 'two' }, fld('Taleefan', phone), fld('Tirada qoyska', size)),
      h('div', { class: 'two' }, fld('Tuulada', village), fld('Degmada', district)),
      fld('Caawimaadda la siiyay', support), fld('Qoraal', note)),
    async onSubmit() {
      if (name.value.trim().length < 2) throw new Error('Geli magaca.');
      const payload = { campaign_id: camp.value, full_name: name.value.trim(), phone: phone.value.trim() || null,
        household_size: size.value ? Number(size.value) : null, village: village.value.trim() || null,
        district: district.value.trim() || null, support_given: support.value.trim() || null, note: note.value.trim() || null };
      if (edit) await write(supabase.from('beneficiaries').update(payload).eq('id', b.id));
      else await write(supabase.from('beneficiaries').insert({ ...payload, recorded_by: me.profile.id }));
      toast('Waa la kaydiyay'); await ctx.refresh();
    },
  });
}

/* =================================================================== */
/* WELLS — moderating public submissions                               */
/* =================================================================== */

export function wells(ctx) {
  const f = F.wells;
  const all = store.wells;
  const list = all.filter((w) => (f.status === 'all' || (f.status === 'pending' ? !w.is_approved : w.is_approved)) &&
    (!f.q || `${w.name} ${w.village || ''} ${w.district || ''} ${w.region || ''}`.toLowerCase().includes(f.q.toLowerCase())));
  if (f.status === 'pending' && !all.some((w) => !w.is_approved)) f.status = 'all';

  const actions = can.record() ? [btn('Ku dar ceel', 'pri', () => wellForm(null, ctx), { icon: 'plus' })] : [];
  if (!all.length) return { title: 'Diiwaanka Ceelasha', sub: 'Ceelasha bulshada — iyo soo-jeedinta dadweynaha oo sugaya xaqiijin.', actions,
    body: empty({ ic: 'water', title: 'Weli ceel lama diiwaan gelin', text: 'Dadweynuhu waxay ceel ku soo jeedin karaan bogga Diiwaanka Ceelasha; halkan ayaad ka xaqiijinaysaa ka hor inta aan la muujin. Waxaad sidoo kale toos u gelin kartaa.', actions: [...actions, h('a', { class: 'b b-sec', href: 'diiwaanka-ceelasha.html', target: '_blank' }, icon('ext', 16), 'Bogga dadweynaha')] }) };

  return {
    title: 'Diiwaanka Ceelasha', sub: 'Ceelasha bulshada — iyo soo-jeedinta dadweynaha oo sugaya xaqiijin.', actions,
    body: h('div', {},
      h('div', { class: 'bar' },
        seg([['pending', 'Sugaya', all.filter((w) => !w.is_approved).length], ['approved', 'La xaqiijiyay', all.filter((w) => w.is_approved).length], ['all', 'Dhammaan', all.length]], f.status, (v) => { f.status = v; ctx.rerender(); }),
        searchBox('Magac, tuulo…', (e) => { f.q = e.target.value; ctx.rerenderSoft(); })),
      list.length ? h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' },
        h('thead', {}, h('tr', {}, h('th', { text: 'Ceelka' }), h('th', { text: 'Goobta' }), h('th', { text: 'Xaalad' }), h('th', { text: 'Dadweyne' }), h('th', { text: 'La soo diray' }), h('th', { text: '' }))),
        h('tbody', {}, list.map((w) => h('tr', {},
          h('td', {}, h('b', { text: w.name }), h('span', { class: 'sub', text: [w.well_type, w.depth_m ? w.depth_m + ' m' : null, w.households_served ? w.households_served + ' qoys' : null].filter(Boolean).join(' · ') })),
          h('td', { text: [w.village, w.district, w.region].filter(Boolean).join(', ') || '—' }),
          h('td', {}, tag(w.status, w.status === 'Shaqaynaya' ? 'ok' : w.status === 'Dayactir u baahan' ? 'warn' : w.status === 'Lama yaqaan' ? 'mute' : 'bad')),
          h('td', {}, w.is_approved ? tag('Waa muuqdaa', 'ok') : tag('Sugaya', 'warn')),
          h('td', { text: soDate(w.created_at) }),
          h('td', { class: 'acts' },
            can.record() && !w.is_approved ? btn('Xaqiiji', 'ok', async () => { try { await write(supabase.from('wells').update({ is_approved: true }).eq('id', w.id)); toast('Ceelka waa la xaqiijiyay — hadda wuu muuqdaa'); await ctx.refresh(); } catch (e) { toast(dbMessage(e)); } }, { sm: true, icon: 'check' }) : null,
            can.record() && w.is_approved ? btn('Qari', 'sec', async () => { try { await write(supabase.from('wells').update({ is_approved: false }).eq('id', w.id)); toast('Waa la qariyay'); await ctx.refresh(); } catch (e) { toast(dbMessage(e)); } }, { sm: true }) : null,
            can.record() ? btn('', 'ghost', () => wellForm(w, ctx), { sm: true, icon: 'edit', title: 'Wax ka bedel' }) : null,
            can.admin() ? btn('', 'ghost', () => confirmStep({ title: 'Tirtir ceelka?', submit: 'Tirtir', text: w.name, async onConfirm() { await write(supabase.from('wells').delete().eq('id', w.id)); toast('Waa la tirtiray'); await ctx.refresh(); } }), { sm: true, icon: 'trash', title: 'Tirtir' }) : null))))))
        : empty({ ic: 'check', title: 'Wax sugaya ma jiro', text: 'Soo-jeedin kasta waa la eegay.' })),
  };
}

function wellForm(w, ctx) {
  const edit = !!w;
  const v = (k, d = '') => (edit && w[k] != null ? w[k] : d);
  const name = inp({ value: v('name'), maxlength: 160 });
  const type = sel(WELL_TYPES, v('well_type', 'Ceel gacmeed'));
  const status = sel(WELL_STATUS, v('status', 'Shaqaynaya'));
  const region = inp({ value: v('region'), maxlength: 80 });
  const district = inp({ value: v('district'), maxlength: 80 });
  const village = inp({ value: v('village'), maxlength: 80 });
  const depth = inp({ type: 'number', min: '0', step: '0.1', value: v('depth_m'), inputmode: 'decimal' });
  const hh = inp({ type: 'number', min: '0', step: '1', value: v('households_served'), inputmode: 'numeric' });
  const lat = inp({ type: 'number', step: 'any', value: v('latitude'), inputmode: 'decimal' });
  const lng = inp({ type: 'number', step: 'any', value: v('longitude'), inputmode: 'decimal' });
  const notes = ta({ value: v('notes'), maxlength: 4000, rows: 3 });
  const show = chk('Tus dadweynaha', 'Ceelka wuxuu ka muuqanayaa bogga Diiwaanka Ceelasha.', v('is_approved', true));
  openDrawer({
    title: edit ? 'Wax ka bedel ceelka' : 'Ku dar ceel',
    body: h('div', { style: 'display:grid;gap:16px' },
      fld('Magaca ceelka', name), h('div', { class: 'two' }, fld('Nooca', type), fld('Xaaladda', status)),
      h('div', { class: 'two' }, fld('Gobolka', region), fld('Degmada', district)), fld('Tuulada', village),
      h('div', { class: 'two' }, fld('Qoto-dheeraan (m)', depth), fld('Qoysaska u adeega', hh)),
      h('div', { class: 'two' }, fld('Latitude', lat), fld('Longitude', lng)), fld('Faahfaahin', notes), show),
    async onSubmit() {
      if (name.value.trim().length < 2) throw new Error('Geli magaca ceelka.');
      const n = (x) => (x.value === '' ? null : Number(x.value));
      const payload = { name: name.value.trim(), well_type: type.value, status: status.value, region: region.value.trim() || null,
        district: district.value.trim() || null, village: village.value.trim() || null, depth_m: n(depth), households_served: n(hh),
        latitude: n(lat), longitude: n(lng), notes: notes.value.trim() || null, is_approved: show.input.checked };
      if (edit) await write(supabase.from('wells').update(payload).eq('id', w.id));
      else await write(supabase.from('wells').insert(payload));
      toast('Waa la kaydiyay'); await ctx.refresh();
    },
  });
}

/* =================================================================== */
/* MESSAGES — contact form inbox and elder invitations                 */
/* =================================================================== */

const MSG_STATUS = { new: ['Cusub', 'warn'], read: ['La akhriyay', 'mute'], replied: ['La jawaabay', 'ok'], spam: ['Spam', 'bad'] };

export function messages(ctx) {
  const f = F.messages;
  const tabs = seg([['fariimo', 'Fariimaha', store.messages.length], ['casuumado', 'Casuumadaha caaqilada', store.invitations.length]], f.tab, (v) => { f.tab = v; ctx.rerender(); });

  if (f.tab === 'casuumado') {
    const list = store.invitations;
    return { title: 'Fariimaha', sub: 'Fariimaha dadweynaha iyo casuumadaha loo diray caaqilada.', actions: [],
      body: h('div', {}, h('div', { class: 'bar' }, tabs),
        list.length ? h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' },
          h('thead', {}, h('tr', {}, h('th', { text: 'Caaqilka' }), h('th', { text: 'Kulanka' }), h('th', { text: 'Goorta' }), h('th', { text: 'Habka' }), h('th', { text: 'Diray' }), h('th', { text: 'La diiwaan geliyay' }))),
          h('tbody', {}, list.map((i) => h('tr', {},
            h('td', {}, h('b', { text: i.elder_name }), i.phone ? h('span', { class: 'sub', text: i.phone }) : null),
            h('td', {}, i.event_title, i.location ? h('span', { class: 'sub', text: i.location }) : null),
            h('td', { text: [soDate(i.event_date), i.event_time].filter((x) => x && x !== '—').join(' · ') || '—' }),
            h('td', { text: i.channel }), h('td', { text: i.sent_by || '—' }), h('td', { text: ago(i.created_at) }))))))
          : empty({ ic: 'mail', title: 'Weli casuumad lama dirin', text: 'Casuumadaha laga diro bogga "Casuumadda Caaqillada" halkan ayay ku kaydsamaan.', actions: [h('a', { class: 'b b-sec', href: 'casuumadda-caaqillada.html', target: '_blank' }, icon('ext', 16), 'Fur bogga casuumadda')] })) };
  }

  const all = store.messages;
  const list = all.filter((m) => f.status === 'all' || m.status === f.status);
  if (f.status === 'new' && !newMessages().length) f.status = 'all';
  const setStatus = async (m, status, msg) => { try { await write(supabase.from('contact_messages').update({ status }).eq('id', m.id)); toast(msg); await ctx.refresh(); } catch (e) { toast(dbMessage(e)); } };

  return {
    title: 'Fariimaha', sub: 'Fariimaha dadweynaha iyo casuumadaha loo diray caaqilada.', actions: [],
    body: h('div', {},
      h('div', { class: 'bar' }, tabs),
      !all.length ? empty({ ic: 'inbox', title: 'Weli fariin ma jirto', text: 'Marka qof buuxiyo foomka "Nala soo xiriir" ee bogga dadweynaha, fariintiisu halkan ayay timaadaa.' }) : h('div', {},
        h('div', { class: 'bar' }, seg([['new', 'Cusub', all.filter((m) => m.status === 'new').length], ['replied', 'La jawaabay', all.filter((m) => m.status === 'replied').length], ['read', 'La akhriyay', all.filter((m) => m.status === 'read').length], ['spam', 'Spam', all.filter((m) => m.status === 'spam').length], ['all', 'Dhammaan', all.length]], f.status, (v) => { f.status = v; ctx.rerender(); })),
        h('div', { class: 'panel' }, h('div', { class: 'panel-b' }, list.length ? list.map((m) => {
          const isMail = /@/.test(m.contact);
          const reply = isMail ? `mailto:${encodeURIComponent(m.contact)}?subject=${encodeURIComponent('Jawaab — ' + orgName())}` : waLink(m.contact, `Asc ${m.full_name}, waad ku mahadsan tahay fariintaada. — ${orgName()}`);
          const [lbl, kind] = MSG_STATUS[m.status] || [m.status, 'mute'];
          return h('div', { class: 'msg' },
            h('div', { class: 'msg-top' }, h('b', { text: m.full_name }), tag(m.reason, 'info'), tag(lbl, kind), h('time', { title: new Date(m.created_at).toLocaleString(), text: ago(m.created_at) })),
            h('p', { text: m.message }),
            h('div', { class: 'meta', text: m.contact }),
            h('div', { style: 'display:flex;gap:6px;flex-wrap:wrap' },
              h('a', { class: 'b b-pri b-sm', href: reply, target: '_blank', rel: 'noopener', on: { click: () => setTimeout(() => setStatus(m, 'replied', 'Waxaa lagu calaamadeeyay "La jawaabay"'), 400) } }, icon(isMail ? 'mail' : 'send', 15), isMail ? 'Ku jawaab iimayl' : 'Ku jawaab WhatsApp'),
              m.status === 'new' ? btn('Calaamadee la akhriyay', 'sec', () => setStatus(m, 'read', 'Waa la calaamadeeyay'), { sm: true }) : null,
              m.status !== 'spam' ? btn('Spam', 'ghost', () => setStatus(m, 'spam', 'Spam ayaa loo calaamadeeyay'), { sm: true }) : null,
              can.admin() ? btn('', 'ghost', () => confirmStep({ title: 'Tirtir fariinta?', submit: 'Tirtir', text: `${m.full_name}: ${m.message.slice(0, 120)}`, async onConfirm() { await write(supabase.from('contact_messages').delete().eq('id', m.id)); toast('Waa la tirtiray'); await ctx.refresh(); } }), { sm: true, icon: 'trash', title: 'Tirtir' }) : null));
        }) : h('p', { style: 'padding:22px 0;color:var(--app-mute);font-size:14px', text: 'Fariin xaaladdan ah ma jirto.' }))))),
  };
}

/* =================================================================== */
/* ACTIVITY — the audit log                                            */
/* =================================================================== */

export function activity(ctx) {
  const f = F.activity;
  const all = store.audit;
  const ents = [...new Set(all.map((a) => a.entity))];
  const list = all.filter((a) => (f.entity === 'all' || a.entity === f.entity) &&
    (!f.q || `${a.actor_name} ${a.action} ${a.summary || ''}`.toLowerCase().includes(f.q.toLowerCase())));
  return {
    title: 'Dhaqdhaqaaqa',
    sub: 'Isbeddel kasta oo lacag, olole, ka faa’iidayste ama door ah — waxaa qora kaydka xogta. Cidna, maamulaha ha ahaadee, ma bedeli karto mana tirtiri karto.',
    actions: all.length ? [btn('CSV', 'sec', () => downloadCsv(`dhaqdhaqaaqa-${today()}.csv`, ['Goorta', 'Qofka', 'Ficilka', 'Nooca', 'Faahfaahin'], list.map((a) => [a.at, a.actor_name, a.action, a.entity, a.summary])), { icon: 'download' })] : [],
    body: !all.length ? empty({ ic: 'pulse', title: 'Weli dhaqdhaqaaq ma jiro', text: 'Marka olole la abuuro, tabaruc la diiwaan geliyo ama kharash la ansixiyo, halkan ayuu si toos ah uga muuqanayaa — cidda, waxa iyo goorta.' })
      : h('div', {},
          h('div', { class: 'bar' },
            seg([['all', 'Dhammaan', all.length], ...ents.map((e) => [e, e, all.filter((a) => a.entity === e).length])], f.entity, (v) => { f.entity = v; ctx.rerender(); }),
            searchBox('Qof, ficil, faahfaahin…', (e) => { f.q = e.target.value; ctx.rerenderSoft(); })),
          h('div', { class: 'panel' }, h('div', { class: 'panel-b' }, list.length ? list.map(activityRow) : h('p', { style: 'padding:22px 0;color:var(--app-mute)', text: 'Wax lama helin.' })))),
  };
}

/* =================================================================== */
/* SETTINGS                                                            */
/* =================================================================== */

function formCard(title, subline, fields, onSave, { readonly = false } = {}) {
  const saved = h('span', { class: 'saved' });
  const err = h('div', { class: 'err', hidden: true });
  const save = btn('Kaydi', 'pri', async () => {
    err.hidden = true; save.disabled = true; save.textContent = 'Waa la kaydinayaa…';
    try { await onSave(); saved.replaceChildren(icon('check', 15), ' Waa la kaydiyay'); setTimeout(() => { saved.replaceChildren(); }, 3000); }
    catch (e) { err.textContent = dbMessage(e); err.hidden = false; }
    finally { save.disabled = false; save.textContent = 'Kaydi'; }
  });
  return h('div', { class: 'setcard' },
    h('div', { class: 'fc-h' }, h('h2', { text: title }), subline ? h('p', { text: subline }) : null),
    h('div', { class: 'fc-b' }, err, fields),
    readonly ? null : h('div', { class: 'fc-f' }, saved, save));
}

export function settings(ctx) {
  const f = F.settings;
  const s = store.settings || {};
  // Organisation-wide settings belong to head office; a branch administrator
  // edits their own country under "Dalalka" (the database enforces both).
  const admin = can.hqAdmin();
  const sections = [['urur', 'Ururka'], ['lacag', 'Lacag-bixinta'], ...(can.admin() ? [['dalal', can.hqAdmin() ? 'Dalalka' : 'Dalkaaga']] : []), ...(admin || can.record() ? [['online', 'Online (WaafiPay)']] : []), ...(admin ? [['email', 'Email'], ['nidaam', 'Nidaamka']] : []), ['akoon', 'Akoonkayga'], ['amni', 'Amniga']];
  const nav = h('nav', { class: 'subnav' }, sections.map(([k, l]) =>
    h('button', { type: 'button', 'aria-current': String(f.section === k), on: { click: () => { f.section = k; ctx.rerender(); } } }, l)));

  const ro = !admin;
  const sv = (k) => inp({ value: s[k] || '', readonly: ro, maxlength: 300 });
  let pane;

  if (f.section === 'urur') {
    const x = { org_name: sv('org_name'), tagline: sv('tagline'), phone: sv('phone'), whatsapp: sv('whatsapp'), email: sv('email'), address: sv('address'), facebook_url: sv('facebook_url'), x_url: sv('x_url') };
    x.email.type = 'email';
    pane = formCard('Xogta ururka', admin ? 'Waxay ka muuqataa bogga dadweynaha — foomka xiriirka, footer-ka iyo rasiidyada. Dal kasta wuxuu yeelan karaa xiriirkiisa (Dejinta → Dalalka).' : (can.admin() ? 'Xafiiska dhexe ayaa bedela. Xiriirka dalkaaga ka deji “Dalkaaga”.' : 'Maamulaha oo keliya ayaa bedeli kara.'),
      h('div', { style: 'display:grid;gap:15px' },
        h('div', { class: 'two' }, fld('Magaca ururka', x.org_name), fld('Halku-dhegga', x.tagline)),
        h('div', { class: 'two' }, fld('Taleefan', x.phone), fld('WhatsApp', x.whatsapp)),
        h('div', { class: 'two' }, fld('Iimayl', x.email), fld('Cinwaanka', x.address)),
        h('div', { class: 'two' }, fld('Facebook (URL)', x.facebook_url), fld('X / Twitter (URL)', x.x_url))),
      async () => {
        const patch = Object.fromEntries(Object.entries(x).map(([k, el]) => [k, el.value.trim() || null]));
        if (!patch.org_name) throw new Error('Magaca ururka waa qasab.');
        await write(supabase.from('org_settings').update({ ...patch, updated_at: new Date().toISOString(), updated_by: me.profile.id }).eq('id', 1));
        await ctx.refreshQuiet();
      }, { readonly: ro });
    // An organisation should hold its own copy of its records, outside any provider.
    if (admin) {
      const backup = async () => {
        const keys = ['campaigns', 'contributions', 'expenses', 'beneficiaries', 'members', 'cases', 'accounts', 'transfers', 'checks',
          'closed', 'fundraisers', 'support', 'matches', 'updates', 'messages', 'wells', 'invitations', 'profiles', 'audit', 'settings'];
        const data = { exported_at: new Date().toISOString(), exported_by: me.profile.full_name, organisation: orgName(),
          note: 'Fiqi Group — kaydka xogta. Waxaa ku jira xog qarsoodi ah (taleefanno, codsiyo caawimaad). Ku hay meel ammaan ah.',
          ...Object.fromEntries(keys.map((k) => [k, store[k]])) };
        const rows = keys.reduce((n, k) => n + (Array.isArray(store[k]) ? store[k].length : 0), 0);
        if (!(await logExport('kaydka buuxa (backup)', rows))) return;
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const a = h('a', { href: URL.createObjectURL(blob), download: `fiqi-group-kayd-${new Date().toISOString().slice(0, 10)}.json` });
        document.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
        toast('Kaydka waa la soo dejiyay — ku hay meel ammaan ah');
      };
      pane = h('div', {}, pane, h('div', { class: 'setcard' },
        h('div', { class: 'fc-h' }, h('h2', { text: 'Kaydka xogta (backup)' }),
          h('p', { text: 'Soo deji nuqul buuxa oo xogta portalka ah — ololeyaasha, lacagta, xubnaha, codsiyada iyo taariikhda isbeddellada. Samee bil kasta, ku hay laba meelood oo ammaan ah (tusaale kombiyuutar iyo flash). Faylku wuxuu ka kooban yahay xog qarsoodi ah.' })),
        h('div', { class: 'fc-f' }, btn('Soo deji kaydka', 'pri', backup, { icon: 'download' }))));
    }
  } else if (f.section === 'lacag') {
    const x = { evc_number: sv('evc_number'), zaad_number: sv('zaad_number'), sahal_number: sv('sahal_number'), edahab_number: sv('edahab_number'),
      hawala_details: ta({ value: s.hawala_details || '', readonly: ro, rows: 3, maxlength: 600 }), bank_details: ta({ value: s.bank_details || '', readonly: ro, rows: 3, maxlength: 600 }),
      payment_note: ta({ value: s.payment_note || '', readonly: ro, rows: 3, maxlength: 600 }) };
    pane = h('div', {},
      h('p', { class: 'note', style: 'margin-bottom:16px', text: 'Lambarradan xafiiska dhexe waxay ka muuqdaan bogga "Taageer" — Soomaaliya iyo dal kasta oo aan weli lahayn hababkiisa (Dejinta → Dalalka). Lambar khaldan wuxuu lacagta dadka u diri karaa qof qalaad, sidaas darteed beddel kasta wuxuu u baahan yahay ansixinta maamule labaad, maamulayaasha oo dhanna waa loo diraa iimayl. Ilaa la ansixiyo, dadweynuhu waxay arkaan lambarrada hadda jira.' }),
      pendingNotice('org', ctx),
      formCard('Lambarrada lacag-bixinta', 'Ka tag madhan wixii aydaan isticmaalin — bogga dadweynuhu ma muujinayo kuwa madhan.',
        h('div', { style: 'display:grid;gap:15px' },
          h('div', { class: 'two' }, fld('EVC Plus', x.evc_number), fld('Zaad', x.zaad_number)),
          h('div', { class: 'two' }, fld('Sahal', x.sahal_number), fld('eDahab', x.edahab_number)),
          fld('Hawaala (Dahabshiil, Taaj, Amal…)', x.hawala_details, 'Magaca la qaadanayo iyo xafiiska'),
          fld('Bangi', x.bank_details), fld('Qoraal ku saabsan lacag-bixinta', x.payment_note, 'Tusaale: Noo soo dir tixraaca SMS-ka si magacaaga loo diiwaan geliyo')),
        async () => {
          const patch = Object.fromEntries(Object.entries(x).map(([k, el]) => [k, el.value.trim() || null]));
          // the note saves at once; the numbers go to a second administrator
          if ((patch.payment_note ?? null) !== (s.payment_note ?? null)) {
            await write(supabase.from('org_settings').update({ payment_note: patch.payment_note, updated_at: new Date().toISOString(), updated_by: me.profile.id }).eq('id', 1));
          }
          const pay = Object.fromEntries(PAY_FIELDS.filter((k) => (patch[k] ?? null) !== (s[k] ?? null)).map((k) => [k, patch[k]]));
          if (Object.keys(pay).length) await requestPayChange('org', pay);
          await ctx.refresh();
        }, { readonly: ro }),
      (() => {
        const nis = inp({ type: 'number', min: '1', step: '0.01', inputmode: 'decimal', value: s.nisab_usd ?? '', readonly: ro, placeholder: 'tusaale 8500' });
        return formCard('Nisaabka zakada', `Xisaabiyaha zakada ee bogga "Taageer" ayaa isticmaala. Nisaabku waa qiimaha 85 garaam oo dahab ah — cusboonaysii marka qiimaha dahabku isbeddelo.${s.nisab_updated_on ? ' Ugu dambeysay: ' + soDate(s.nisab_updated_on) + '.' : ''}`,
          fld('Nisaabka (USD)', nis, 'Madhan = xisaabiyuhu wuxuu weydiinayaa qiimaha dahabka garaamkiiba'),
          async () => {
            const v = nis.value ? Number(nis.value) : null;
            if (v != null && !(v > 0)) throw new Error('Geli qiime sax ah ama ka tag madhan.');
            await write(supabase.from('org_settings').update({ nisab_usd: v, nisab_updated_on: v ? today() : null, updated_at: new Date().toISOString(), updated_by: me.profile.id }).eq('id', 1));
            await ctx.refreshQuiet();
          }, { readonly: ro });
      })());
  } else if (f.section === 'dalal' && can.admin()) {
    pane = countriesPane(ctx);
  } else if (f.section === 'online') {
    pane = h('div', {}, onlineSettings(ctx), cardSettings(ctx));
  } else if (f.section === 'email' && admin) {
    pane = emailSettings(ctx);
  } else if (f.section === 'nidaam' && admin) {
    pane = systemPane(ctx);
  } else if (f.section === 'akoon') {
    const name = inp({ value: me.profile.full_name, maxlength: 120, autocomplete: 'name' });
    const phone = inp({ type: 'tel', value: me.profile.phone || '', maxlength: 32, autocomplete: 'tel' });
    pane = formCard('Akoonkayga', `Doorkaaga: ${ROLE[me.profile.role].label}. Doorka waxaa bedeli kara maamule kale oo keliya.`,
      h('div', { class: 'two' }, fld('Magacaaga', name), fld('Taleefankaaga', phone)),
      async () => {
        if (name.value.trim().length < 2) throw new Error('Geli magacaaga.');
        await write(supabase.from('profiles').update({ full_name: name.value.trim(), phone: phone.value.trim() || null }).eq('id', me.profile.id));
        me.profile.full_name = name.value.trim(); me.profile.phone = phone.value.trim() || null;
        await ctx.refreshQuiet();
      });
  } else {
    pane = h('div', {}, passwordCard(), mfaCard(ctx));
  }

  return {
    title: 'Dejinta',
    sub: 'Xogta ururka, lambarrada lacag-bixinta, email-ka, akoonkaaga iyo amniga.',
    actions: [],
    body: h('div', { class: 'sections' }, nav, h('div', {}, pane)),
  };
}

function passwordCard() {
  const cur = inp({ type: 'password', autocomplete: 'current-password' });
  const next = inp({ type: 'password', autocomplete: 'new-password', minlength: 12 });
  const again = inp({ type: 'password', autocomplete: 'new-password' });
  return formCard('Bedel furaha', 'Ugu yaraan 12 xaraf. Weedh dheer oo aad xasuusan karto ayaa ka adag erey gaaban oo calaamado leh.',
    h('div', { style: 'display:grid;gap:15px' }, fld('Furaha hadda', cur), h('div', { class: 'two' }, fld('Furaha cusub', next), fld('Ku celi', again))),
    async () => {
      if (next.value.length < 12) throw new Error('Furaha cusub waa inuu ugu yaraan 12 xaraf ahaadaa.');
      if (next.value !== again.value) throw new Error('Labada furo isma laha.');
      const { data: { user } } = await supabase.auth.getUser();
      const check = await supabase.auth.signInWithPassword({ email: user.email, password: cur.value });
      if (check.error) throw new Error('Furaha hadda waa khaldan yahay.');
      const { error } = await supabase.auth.updateUser({ password: next.value });
      if (error) throw error;
      cur.value = next.value = again.value = '';
      toast('Furaha waa la bedelay');
    });
}

function mfaCard(ctx) {
  const box = h('div', { class: 'fc-b' }, h('div', { class: 'sk', style: 'width:60%' }));
  const card = h('div', { class: 'setcard' },
    h('div', { class: 'fc-h' }, h('h2', { text: 'Xaqiijinta laba-tallaabo (2FA)' }),
      h('p', { text: 'Furaha kaliya kuma filna. Ka dib furaha, waxaa lagaa weydiinayaa kood lix-lambar ah oo ka yimaada app-ka xaqiijinta (Google Authenticator, Microsoft Authenticator, Authy).' })),
    box);

  (async () => {
    const { data, error } = await supabase.auth.mfa.listFactors();
    if (error) { box.replaceChildren(h('p', { class: 'err', text: dbMessage(error) })); return; }
    const verified = (data?.totp || []).filter((x) => x.status === 'verified');
    if (verified.length) {
      box.replaceChildren(
        h('p', {}, tag('Waa shaqaynaysaa', 'ok'), ' ', `App-ka xaqiijinta wuxuu ku xiran yahay akoonkaaga (${soDate(verified[0].created_at)}).`),
        h('div', {}, btn('Ka saar 2FA', 'bad', () => confirmStep({
          title: 'Ka saar 2FA?', submit: 'Ka saar',
          text: 'Akoonkaagu wuxuu ku tiirsanaanayaa furaha oo keliya. Maamulayaasha iyo xisaabiyayaasha waxaa lagula talinayaa inay 2FA hayaan.',
          async onConfirm() {
            const r = await supabase.auth.mfa.unenroll({ factorId: verified[0].id });
            if (r.error) throw new Error(/aal2/i.test(r.error.message) ? 'Si aad u saarto, ka bax oo dib u soo gal adigoo isticmaalaya koodka, kadibna isku day mar kale.' : r.error.message);
            toast('2FA waa laga saaray'); ctx.rerender();
          },
        }), { sm: true })));
      return;
    }
    // Clean up any half-finished enrolment before starting a new one.
    for (const x of (data?.all || []).filter((x) => x.status !== 'verified')) await supabase.auth.mfa.unenroll({ factorId: x.id });

    box.replaceChildren(
      h('p', { style: 'font-size:14px;color:var(--app-ink-2)', text: ['maamule', 'xisaabiye'].includes(me.profile.role) ? 'Doorkaaga wuxuu maareeyaa lacag iyo akoonno — waxaa si adag lagula talinayaa inaad shido.' : 'Ikhtiyaari — laakiin waxay ilaalisaa akoonkaaga haddii furahaagu baxo.' }),
      h('div', {}, btn('Shid 2FA', 'pri', async () => {
        const enr = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: `Fiqi Group ${Date.now()}` });
        if (enr.error) { toast(dbMessage(enr.error)); return; }
        const code = inp({ inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 6, placeholder: '123456', style: 'font-size:22px;letter-spacing:.3em;text-align:center' });
        const qr = h('img', { src: enr.data.totp.qr_code, alt: 'QR code — ku sawir app-ka xaqiijinta', width: 200, height: 200, style: 'background:#fff;border:1px solid var(--app-line);border-radius:12px;padding:8px' });
        openDrawer({
          title: 'Shid 2FA', sub: 'Saddex tallaabo', submit: 'Xaqiiji',
          body: h('div', { style: 'display:grid;gap:16px;justify-items:start' },
            h('p', { text: '1. Fur app-ka xaqiijinta (Google Authenticator ama Microsoft Authenticator) oo dooro "Ku dar akoon".' }),
            h('p', { text: '2. Ku sawir koodkan:' }), qr,
            h('details', {}, h('summary', { style: 'cursor:pointer;font-size:13px;color:var(--app-mute)', text: 'Ma sawiri kartid? Geli furahan gacanta' }), h('code', { style: 'font-size:13px;word-break:break-all', text: enr.data.totp.secret })),
            fld('3. Geli koodka lixda lambar ee app-ka', code)),
          async onSubmit() {
            const v = await supabase.auth.mfa.challengeAndVerify({ factorId: enr.data.id, code: code.value.trim() });
            if (v.error) throw new Error('Koodku waa khaldan yahay ama wuu dhacay. Geli kan hadda muuqda.');
            toast('2FA waa la shiday'); ctx.rerender();
          },
        });
      })));
  })();
  return card;
}

/* =================================================================== */
/* HELP                                                                */
/* =================================================================== */

export function help() {
  const s = store.settings || {};
  const role = me.profile.role;
  const guides = {
    xisaabiye: ['Sida loo diiwaan geliyo tabaruc', ['Fur Tabaruca → "Diiwaan geli tabaruc".', 'Dooro ololaha iyo sanduuqa (zakadu waa gooni).', 'Geli magaca, qiimaha, habka iyo tixraaca SMS-ka — tixraacu waa caddaynta.', 'Haddii qofku dalbado inaan magaciisa la muujin, calaamadee "Qarsoodi dadweynaha".', 'Bixiyayaasha ka fur bixiyaha, kadib "U dir mahadnaq WhatsApp" si rasiidka loogu diro.']],
    guddi: ['Sida loo ansixiyo kharash', ['Fur Sugaya — kharashyada ugu da’da weyn ayaa kor ka jira.', 'Hubi rasiidka iyo in sanduuqu haysto lacagta.', 'Ansixi, ama diid adigoo qoraya sababta — xisaabiyuhu wuu arkayaa.', 'Kharash aad adigu diiwaan gelisay ma ansixin kartid; xubin kale ayaa ansixinaysa.']],
    maamule: ['Sida loo casuumo qof', ['Fur Isticmaalayaasha → "Casuun qof".', 'Geli magaca, iimaylka iyo doorka.', 'Koobi xiriirka ama u dir WhatsApp — wuxuu ku doortaa furihiisa.', 'Xiriirku hal mar oo keliya ayuu shaqeeyaa.']],
    xubin: ['Sida aad u aragto tabarucyadaada', ['Guudmar wuxuu muujinayaa wadarta iyo taariikhda tabarucyadaada.', 'Haddii tabaruc maqan yahay, la xiriir xisaabiyaha si uu akoonkaaga ugu xiro.']],
  };
  const [gt, steps] = guides[role] || guides.xubin;
  const faq = [
    ['Maxaa kharashku u baahan yahay laba qof?', 'Si aan qofna keligiis lacag u dhaqaajin karin. Qofka diiwaan geliya ma ansixin karo — tani waa xeer ku dhex jira kaydka xogta, maaha badhan la qariyay.'],
    ['Maxaa zakada loo kala saaraa?', 'Zakadu waxay u baxdaa siddeedda qaybood ee Quraanka (9:60) oo keliya. Nidaamku ma oggola in kharash guud laga bixiyo zakada, xitaa marka ololuhu haraag hayo.'],
    ['Dadweynuhu maxay arkaan?', 'Ololeyaasha la daabacay, wadarta, magacyada bixiyayaasha aan qarsoodiga ahayn, iyo kharashyada la ansixiyay oo ay la socdaan magaca ansixiyaha. Taleefannada, tixraacyada iyo ka faa’iidaystayaasha weligood ma arkaan.'],
    ['Furahayga waan ilaaway', 'Maamulaha ayaa kuu samayn kara xiriir furaha (Isticmaalayaasha → Xiriir furaha) oo kuugu diri kara WhatsApp.'],
    ['Wax ma la tirtiri karaa?', 'Maamulaha oo keliya. Laakiin tirtir kasta waxaa ku qora Dhaqdhaqaaqa — taariikhdaas cidna ma tirtiri karto.'],
    ['Internetku wuu go’ay intaan foom buuxinayay', 'Foomku wuu furan yahay ilaa aad kaydiso, xogtana lama lumiyo. Marka internetku soo laabto, riix Kaydi mar kale.'],
  ];
  return {
    title: 'Caawimaad',
    sub: 'Hagitaan gaaban oo ku saabsan doorkaaga, su’aalaha caanka ah iyo cidda la xiriirto.',
    actions: [],
    body: h('div', { class: 'grid-2', style: 'margin-top:0' },
      h('div', {},
        h('div', { class: 'panel panel-pad guide' }, h('h3', { text: gt }), h('ol', {}, steps.map((x) => h('li', { text: x })))),
        h('div', { class: 'panel panel-pad guide', style: 'margin-top:18px' }, h('h3', { text: 'Su’aalaha caanka ah' }),
          faq.map(([q, a]) => h('details', {}, h('summary', { text: q }), h('div', { text: a }))))),
      h('div', {},
        h('div', { class: 'panel panel-pad' },
          h('h3', { style: 'font-family:inherit;font-size:15px;font-weight:700', text: 'Ma u baahan tahay caawimaad?' }),
          h('p', { style: 'font-size:14px;color:var(--app-ink-2);margin-top:8px;line-height:1.6', text: 'La xiriir maamulaha ururka. Sheeg bogga aad joogtay iyo waxa dhacay.' }),
          h('div', { style: 'display:grid;gap:8px;margin-top:14px' },
            s.whatsapp || s.phone ? h('a', { class: 'b b-pri', target: '_blank', rel: 'noopener', href: waLink(s.whatsapp || s.phone, `Asc, waxaan u baahanahay caawimaad portalka ${orgName()}: `) }, icon('send', 16), 'WhatsApp') : null,
            s.phone ? h('a', { class: 'b b-sec', href: `tel:${s.phone.replace(/\s/g, '')}` }, s.phone) : null,
            s.email ? h('a', { class: 'b b-sec', href: `mailto:${s.email}` }, s.email) : null)),
        h('div', { class: 'panel panel-pad', style: 'margin-top:18px' },
          h('h3', { style: 'font-family:inherit;font-size:15px;font-weight:700', text: 'Doorarka' }),
          h('div', { style: 'display:grid;gap:10px;margin-top:12px' }, Object.entries(ROLE).map(([k, v]) =>
            h('div', { style: 'font-size:13.5px' }, h('b', { text: v.label }), k === role ? ' ' : '', k === role ? tag('Adiga', 'ok') : null, h('div', { style: 'color:var(--app-mute);margin-top:2px', text: v.blurb }))))))),
  };
}
