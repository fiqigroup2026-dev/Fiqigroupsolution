/**
 * Fiqi Group portal — Codsiyada caawimaadda (help requests) and moderation.
 *
 * A welfare organisation's core loop: someone asks for help, a person looks
 * into it, the committee decides (with a written reason), help is given and
 * recorded, the case is followed up and closed. Every step is stamped by the
 * database; the requester can check progress with their reference.
 *
 * Also: moderation of personal fundraiser pages and words of support, which
 * the public submits and staff approve before anything is shown.
 */
import { h, icon, btn, tag, fld, inp, ta, sel, empty, seg, searchBox, money, soDate, ago, today, toast, openDrawer, group, confirmStep } from './ui.js';
import { supabase, store, me, can, write, campaignTitle, personName, sum, countryName } from './data.js';
import { countryField } from './branch.js';

export const CASE_STATUS = {
  'cusub':        ['Cusub', 'info'],
  'la eegayaa':   ['La eegayaa', 'warn'],
  'la ansixiyay': ['La ansixiyay', 'ok'],
  'la caawiyay':  ['La caawiyay', 'ok'],
  'la diiday':    ['La diiday', 'bad'],
  'la xiray':     ['La xiray', 'mute'],
};
const BOARD = ['cusub', 'la eegayaa', 'la ansixiyay', 'la caawiyay'];
const F = { show: 'open', q: '' };

const days = (iso) => Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 864e5));
/** International digits for wa.me / tel: Somali numbers written locally (061…, 61…, 90…) get 252. */
/**
 * Digits for tel: and wa.me. A number written with + or 00 is kept; a local
 * one gets the dialling code of its country (the row's country, else the
 * branch's, else Somalia's 252).
 */
export const intlPhone = (phone, country) => {
  const raw = String(phone || '').trim();
  let d = raw.replace(/\D/g, '');
  if (raw.startsWith('+')) return d;
  if (d.startsWith('00')) return d.slice(2);
  const dial = store.countries.find((x) => x.code === (country || me.profile?.branch))?.dial_code || '252';
  if (dial === '252') {
    if (d.startsWith('252')) return d;
    if (d.length === 10 && d.startsWith('0')) d = d.slice(1);
    return d.length === 9 && /^[1-9]/.test(d) ? '252' + d : d;
  }
  if (d.startsWith(dial) && d.length > dial.length + 6) return d;
  return d ? dial + d.replace(/^0/, '') : d;
};
const waLink = (phone, text, country) => `https://wa.me/${intlPhone(phone, country)}?text=${encodeURIComponent(text)}`;
const CONTACT = { wac: 'Wac', whatsapp: 'WhatsApp', sms: 'SMS' };
/** Who the help is for: the person in need when someone asked on their behalf. */
const needName = (c) => (c.for_someone_else && c.subject_name) || c.full_name;
const phoneKey = (x) => x.phone_key || String(x.phone || '').replace(/\D/g, '').slice(-9);
const orgName = () => store.settings?.org_name || 'Fiqi Group';
const canDecide = () => ['maamule', 'guddi'].includes(me.profile.role);

export const openCases = () => (store.cases || []).filter((c) => c.status === 'cusub');
/** Helped cases whose follow-up date has come: someone should check on the family. */
export const followUpsDue = () => (store.cases || []).filter((c) => c.status === 'la caawiyay' && c.follow_up_on && c.follow_up_on <= today());

const NOTE_KIND = { qoraal: ['Qoraal', 'edit'], wac: ['Wicitaan', 'phone'], booqasho: ['Booqasho', 'pin'], dukumenti: ['Dukumenti', 'receipt'] };
/** The running log of calls, visits and documents on one case. Append-only. */
function notesPanel(c, ctx) {
  const list = (store.notes || []).filter((n) => n.request_id === c.id);
  const kind = sel(Object.entries(NOTE_KIND).map(([k, [l]]) => [k, l]), 'wac');
  const body = ta({ rows: 2, maxlength: 2000, placeholder: 'Tusaale: Waan wacay — hooyadu waxay ku jirtaa isbitaalka Garoowe, warqadda dhakhtarka waa la helay' });
  const add = btn('Ku dar', 'pri', async (e) => {
    const t = body.value.trim();
    if (t.length < 2) return toast('Qor qoraalka.');
    e.currentTarget.disabled = true;
    try {
      await write(supabase.from('help_request_notes').insert({ request_id: c.id, kind: kind.value, body: t, author: me.profile.id }));
      toast('Qoraalka waa lagu daray');
      await ctx.refreshQuiet();
      caseDrawer((store.cases || []).find((x) => x.id === c.id) || c, ctx);
    } catch (err) { toast(err.message); e.currentTarget.disabled = false; }
  }, { sm: true, icon: 'plus' });
  return group(`Qoraallada kiiska (${list.length})`, 'Wicitaan, booqasho ama dukumenti — lama bedeli karo, si taariikhdu u ahaato mid la isku halleyn karo',
    list.length ? h('ol', { class: 'case-notes' }, list.map((n) => h('li', {},
      h('span', { class: 'case-note-ic' }, icon((NOTE_KIND[n.kind] || NOTE_KIND.qoraal)[1], 14)),
      h('div', {}, h('b', { text: `${(NOTE_KIND[n.kind] || NOTE_KIND.qoraal)[0]} · ${personName(n.author)}` }), h('small', { text: `${soDate(n.created_at)} · ${ago(n.created_at)}` }),
        h('p', { text: n.body }))))) : h('p', { class: 'note note-plain', text: 'Weli qoraal ma jiro. Qor wicitaan kasta iyo booqasho kasta — go’aanka guddigu wuxuu ku salaysan yahay.' }),
    can.staff() ? h('div', { class: 'case-note-add' }, h('div', { style: 'display:flex;gap:8px;align-items:flex-start' }, kind, body), add) : null);
}
export const pendingModeration = () =>
  (store.fundraisers || []).filter((f) => f.status === 'sugaya').length + (store.support || []).filter((s) => s.status === 'sugaya').length
  + (store.notices || []).filter((n) => n.status === 'sugaya').length;

/* ============================================================ board */

function card(c, ctx) {
  const [lbl, kind] = CASE_STATUS[c.status] || [c.status, 'mute'];
  const waiting = days(c.created_at);
  return h('button', { type: 'button', class: 'case' + (c.urgency === 'degdeg' ? ' case-urgent' : ''), on: { click: () => caseDrawer(c, ctx) } },
    h('span', { class: 'case-top' },
      h('span', { class: 'case-cat', text: c.category }),
      c.urgency === 'degdeg' ? tag('Degdeg', 'bad') : null),
    h('b', { class: 'case-name', text: needName(c) }),
    c.for_someone_else ? h('span', { class: 'case-sub', text: `Waxaa codsaday ${c.full_name}${c.relation ? ` (${c.relation})` : ''}` }) : null,
    h('span', { class: 'case-sub', text: [c.village, c.district].filter(Boolean).join(', ') || 'Goob lama sheegin' }),
    h('span', { class: 'case-meta' },
      h('span', {}, icon('clock', 13), waiting ? `${waiting} maalmood` : 'Maanta'),
      c.household_size ? h('span', {}, icon('people', 13), `${c.household_size}`) : null,
      h('span', { class: 'case-ref', text: c.ref_code })),
    h('span', { class: 'sr-only', text: lbl }));
}

export function cases(ctx) {
  const all = store.cases || [];
  const sub = 'Dadka bulshada ee codsaday caawimaad — xog qarsoodi ah. Go’aan kasta waxaa la qoraa sababtiisa.';
  if (!all.length) {
    return {
      title: 'Codsiyada caawimaadda', sub, actions: [],
      body: h('div', {},
        h('p', { class: 'note', style: 'margin-bottom:16px', text: 'Codsiyadu waxay ka yimaadaan bogga dadweynaha "Codso caawimaad". Qofka codsaday wuxuu helaa tixraac uu kula socon karo xaaladda codsigiisa.' }),
        empty({ ic: 'inbox', title: 'Weli codsi ma iman', text: 'Marka qof bulshada ka mid ah uu codsado caawimaad — caafimaad, aas, cunto, hoy — halkan ayuu ka muuqanayaa, kuna socon doonaa tallaabooyinka: eegid → go’aan → caawin → xiritaan.',
          actions: [h('a', { class: 'b b-sec', href: 'caawimaad.html', target: '_blank', rel: 'noopener' }, icon('ext', 15), 'Eeg foomka dadweynaha')] })),
    };
  }

  const open = all.filter((c) => BOARD.includes(c.status) && c.status !== 'la caawiyay');
  const urgent = open.filter((c) => c.urgency === 'degdeg');
  const decided = all.filter((c) => c.decided_at);
  const avg = decided.length ? decided.reduce((t, c) => t + (new Date(c.decided_at) - new Date(c.created_at)) / 864e5, 0) / decided.length : null;
  const helped = all.filter((c) => ['la caawiyay', 'la xiray'].includes(c.status) && c.support_given);

  const q = F.q.trim().toLowerCase();
  const match = (c) => !q || [c.full_name, c.subject_name, c.phone, c.email, c.village, c.district, c.ref_code, c.category].some((x) => String(x || '').toLowerCase().includes(q));
  const kpi = (k, v, s, warn) => h('div', { class: 'kpi' + (warn ? ' kpi-warn' : '') }, h('div', { class: 'kpi-k' }, h('i'), k), h('div', { class: 'kpi-v', text: v }), h('div', { class: 'kpi-s', text: s }));

  let body;
  if (F.show === 'open') {
    body = h('div', { class: 'board' }, BOARD.map((st) => {
      const list = all.filter((c) => c.status === st && match(c))
        .sort((a, b) => (b.urgency === 'degdeg') - (a.urgency === 'degdeg') || new Date(a.created_at) - new Date(b.created_at));
      const [lbl, kind] = CASE_STATUS[st];
      return h('section', { class: 'board-col' },
        h('header', {}, tag(lbl, kind), h('span', { class: 'board-n', text: String(list.length) })),
        list.length ? h('div', { class: 'board-list' }, list.slice(0, 40).map((c) => card(c, ctx)))
          : h('p', { class: 'board-empty', text: st === 'cusub' ? 'Codsi cusub ma jiro' : 'Waxba' }));
    }));
  } else {
    const list = all.filter((c) => (F.show === 'closed' ? ['la diiday', 'la xiray'].includes(c.status) : true) && match(c));
    body = list.length ? h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' },
      h('thead', {}, h('tr', {}, ['Tixraac', 'Qofka', 'Nooca', 'Xaalad', 'La go’aamiyay', 'Caawimaad', ''].map((x) => h('th', { text: x })))),
      h('tbody', {}, list.map((c) => h('tr', {},
        h('td', { class: 'num', text: c.ref_code }),
        h('td', {}, h('b', { text: needName(c) }), h('span', { class: 'sub', text: [c.for_someone_else ? `codsade: ${c.full_name}` : null, c.village, can.hq() && !me.view ? countryName(c.country) : null, soDate(c.created_at)].filter(Boolean).join(' · ') })),
        h('td', { text: c.category }),
        h('td', {}, tag(...(CASE_STATUS[c.status] || [c.status, 'mute']))),
        h('td', { text: c.decided_at ? `${soDate(c.decided_at)} · ${personName(c.decided_by)}` : '—' }),
        h('td', { class: 'num' }, c.support_amount ? money(c.support_amount) : (c.support_given ? icon('check', 15) : '—')),
        h('td', { class: 'acts' }, btn('Fur', 'sec', () => caseDrawer(c, ctx), { sm: true })))))))
      : empty({ ic: 'search', title: 'Waxba lama helin', text: 'Bedel shaandhaynta.' });
  }

  return {
    title: 'Codsiyada caawimaadda', sub, actions: [h('a', { class: 'b b-sec', href: 'caawimaad.html', target: '_blank', rel: 'noopener' }, icon('ext', 15), 'Foomka dadweynaha')],
    body: h('div', {},
      h('div', { class: 'kpis', style: 'margin-bottom:18px' },
        kpi('Furan', String(open.length), `${openCases().length} cusub · aan weli la eegin`, openCases().length > 0),
        kpi('Degdeg', String(urgent.length), urgent.length ? 'Kuwan ayaa kor ka jira' : 'Ma jiraan', urgent.length > 0),
        kpi('Waqtiga go’aanka', avg != null ? `${avg < 1 ? '<1' : avg.toFixed(1)} maalin` : '—', avg != null ? `Celcelis ${decided.length} codsi` : 'Weli go’aan ma jiro'),
        kpi('La caawiyay', String(helped.length), helped.length ? `${money(sum(helped, (c) => c.support_amount || 0))} la bixiyay` : 'Weli ma jiro')),
      h('div', { class: 'bar' },
        searchBox('Magac, tuulo, tixraac…', (e) => { F.q = e.target.value; ctx.rerenderSoft(); }),
        seg([['open', 'Socda'], ['closed', 'La xiray / la diiday'], ['all', 'Dhammaan', all.length]], F.show, (v) => { F.show = v; ctx.rerender(); })),
      h('p', { class: 'note note-plain', style: 'margin-bottom:14px', text: 'Xog qarsoodi ah. Magacyada iyo taleefannada lama wadaago; Dhaqdhaqaaqa wuxuu qoraa tixraaca iyo nooca oo keliya.' }),
      body),
  };
}

/* ======================================================= case drawer */

/** Other requests from the same phone number, so a decision is made knowing them. */
function history(c) {
  const others = (store.cases || []).filter((x) => x.id !== c.id && phoneKey(x) === phoneKey(c));
  if (!others.length) return null;
  return group(`Codsiyo kale oo taleefankan ah (${others.length})`, 'Isla lambarka — hubi inaanay isku mid ahayn',
    h('ol', { class: 'case-tl' }, others.map((x) => h('li', {},
      h('b', { text: `${x.ref_code} · ${x.category}` }),
      h('span', { text: [soDate(x.created_at), (CASE_STATUS[x.status] || [x.status])[0], x.support_amount ? money(x.support_amount) : null].filter(Boolean).join(' · ') })))));
}

function caseDrawer(c, ctx) {
  const [lbl, kind] = CASE_STATUS[c.status] || [c.status, 'mute'];
  const timeline = [
    ['Codsiga waa la helay', c.created_at, null],
    c.assigned_to ? ['La eegayaa', null, personName(c.assigned_to)] : null,
    c.decided_at ? [c.status === 'la diiday' ? 'Waa la diiday' : 'Waa la ansixiyay', c.decided_at, personName(c.decided_by)] : null,
    c.support_given ? ['Caawimaad la bixiyay', null, c.support_given] : null,
    c.status === 'la xiray' ? ['La xiray', c.updated_at, null] : null,
  ].filter(Boolean);

  const note = ta({ rows: 3, maxlength: 2000, value: c.decision_note || '', placeholder: 'Sababta go’aanka — waxaa arkaya guddiga iyo xisaabiyaha' });
  const given = ta({ rows: 2, maxlength: 1000, value: c.support_given || '', placeholder: 'Tusaale: Daawo iyo kharashka isbitaalka' });
  const amount = inp({ type: 'number', min: '0', step: '0.01', inputmode: 'decimal', value: c.support_amount ?? '' });
  const camp = sel([['', '— Ma jiro —'], ...store.campaigns.map((x) => [x.id, x.title])], c.campaign_id || '');
  const follow = inp({ type: 'date', value: c.follow_up_on || '', min: today() });

  const save = async (patch, msg) => {
    await write(supabase.from('help_requests').update(patch).eq('id', c.id));
    toast(msg);
    await ctx.refresh();
  };
  const notify = (text) => h('a', { class: 'b b-sec b-sm', target: '_blank', rel: 'noopener', href: waLink(c.phone, text, c.country) }, icon('send', 14), 'U sheeg WhatsApp');

  // Head office can hand a request to the branch of its country (or take it back).
  const moveTo = can.hq() ? countryField(c.country, { label: 'Laanta codsiga', hint: 'Laanta dalkan ayaa arkaysa oo go’aaminaysa. Qoraallada codsiga way la socdaan.' }) : null;
  const move = moveTo ? group('Laanta', null, moveTo.node,
    btn('Wareeji', 'sec', async () => {
      const to = moveTo.value();
      if (to === (c.country || null)) return toast('Codsigu hore ayuu ugu jiray laantaas.');
      try { await save({ country: to }, `Codsiga waxaa loo wareejiyay ${countryName(to)}`); } catch (e) { toast(e.message); }
    }, { sm: true, icon: 'arrow' })) : null;

  const actions = [];
  if (c.status === 'cusub' && can.staff()) {
    actions.push(btn('Bilow eegidda', 'pri', () => save({ status: 'la eegayaa', assigned_to: me.profile.id }, 'Adiga ayaa hadda eegaya codsigan').catch((e) => toast(e.message)), { icon: 'check' }));
  }

  const decide = c.status === 'la eegayaa' && canDecide()
    ? group('Go’aanka guddiga', 'Sababta waa qasab — waxay ka hortagtaa go’aan aan la sharxin',
        fld('Sababta / qorshaha', note),
        h('div', { class: 'two' }, fld('Caawimaadda la qorsheeyay (USD)', amount, 'Ikhtiyaari'), fld('Ololaha (haddii uu jiro)', camp)),
        h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' },
          btn('Ansixi', 'ok', async () => {
            if (note.value.trim().length < 3) return toast('Qor sababta go’aanka.');
            try { await save({ status: 'la ansixiyay', decision_note: note.value.trim(), support_amount: amount.value ? Number(amount.value) : null, campaign_id: camp.value || null }, 'Waa la ansixiyay'); } catch (e) { toast(e.message); }
          }, { icon: 'check' }),
          btn('Diid', 'bad', async () => {
            if (note.value.trim().length < 3) return toast('Qor sababta diidmada.');
            try { await save({ status: 'la diiday', decision_note: note.value.trim() }, 'Waa la diiday'); } catch (e) { toast(e.message); }
          }, { icon: 'x' })))
    : c.status === 'la eegayaa'
      ? h('p', { class: 'note', text: 'Guddiga ama maamulaha ayaa go’aamiya. Ku dar qoraal xogta aad ururisay si ay u arkaan.' })
      : null;

  const deliver = c.status === 'la ansixiyay' && can.record()
    ? group('Caawimaadda la bixiyay', 'Diiwaan geli marka caawimaaddu gaarto qofka',
        fld('Maxaa la siiyay?', given),
        h('div', { class: 'two' }, fld('Qiimaha (USD)', amount), fld('Dib u eegid', follow, 'Goorma ayaa la hubinayaa xaaladda?')),
        btn('Calaamadee la caawiyay', 'ok', async () => {
          if (given.value.trim().length < 3) return toast('Qor waxa la siiyay.');
          try { await save({ status: 'la caawiyay', support_given: given.value.trim(), support_amount: amount.value ? Number(amount.value) : null, follow_up_on: follow.value || null }, 'Waa la diiwaan geliyay'); } catch (e) { toast(e.message); }
        }, { icon: 'check' }))
    : null;

  const benef = ['la ansixiyay', 'la caawiyay'].includes(c.status) && can.record() && !c.beneficiary_id && c.campaign_id
    ? btn('Ku dar ka faa’iidaystayaasha', 'sec', async () => {
        try {
          const row = await write(supabase.from('beneficiaries').insert({
            campaign_id: c.campaign_id, full_name: needName(c), phone: c.phone, household_size: c.household_size,
            village: c.village, district: c.district, support_given: c.support_given || c.decision_note, recorded_by: me.profile.id,
            note: `Codsi ${c.ref_code}${c.for_someone_else ? ` · waxaa codsaday ${c.full_name}` : ''}`,
          }).select('id').single());
          await save({ beneficiary_id: row.id }, 'Waa lagu daray ka faa’iidaystayaasha');
        } catch (e) { toast(e.message); }
      }, { sm: true, icon: 'people' })
    : null;

  const close = c.status === 'la caawiyay' && can.staff()
    ? btn('Xir codsiga', 'sec', () => confirmStep({ title: 'Xir codsigan?', submit: 'Xir', danger: false,
        text: 'Codsigu wuxuu u guurayaa "La xiray". Taariikhdiisa iyo go’aannadiisu way haraan.',
        async onConfirm() { await save({ status: 'la xiray' }, 'Waa la xiray'); } }), { sm: true })
    : null;

  openDrawer({
    title: `${c.category} · ${needName(c)}`,
    sub: `${c.ref_code} · ${soDate(c.created_at)} · ${ago(c.created_at)}`,
    icon: 'inbox', size: 'lg', hideSubmit: true, cancel: 'Xir',
    body: h('div', { style: 'display:grid;gap:18px' },
      h('div', { class: 'case-head' }, tag(lbl, kind), c.urgency === 'degdeg' ? tag('Degdeg', 'bad') : null, c.for_someone_else ? tag('Qof kale ayaa u codsaday', 'mute') : null),
      group('Codsiga', null,
        h('p', { class: 'case-text', text: c.description }),
        h('dl', { class: 'case-dl' },
          c.for_someone_else ? h('dt', { text: 'Qofka u baahan' }) : null,
          c.for_someone_else ? h('dd', { text: `${c.subject_name || '—'}${c.relation ? ` · ${c.relation}` : ''}` }) : null,
          h('dt', { text: c.for_someone_else ? 'Codsadaha' : 'Magaca' }), h('dd', { text: c.full_name }),
          h('dt', { text: 'Dalka' }), h('dd', { text: countryName(c.country) }),
          h('dt', { text: 'Taleefan' }), h('dd', {}, h('a', { href: `tel:+${intlPhone(c.phone, c.country)}`, text: c.phone }),
            h('span', { class: 'sub', text: ` · wuxuu door bidaa: ${CONTACT[c.contact_pref] || 'Wac'}` })),
          c.email ? h('dt', { text: 'Iimayl' }) : null,
          c.email ? h('dd', {}, h('a', { href: `mailto:${c.email}`, text: c.email }), h('span', { class: 'sub', text: ' · wuxuu helayaa email marka xaaladdu isbeddesho' })) : null,
          h('dt', { text: 'Goobta' }), h('dd', { text: [c.village, c.district].filter(Boolean).join(', ') || '—' }),
          h('dt', { text: 'Qoyska' }), h('dd', { text: c.household_size ? `${c.household_size} qof` : '—' }),
          c.campaign_id ? h('dt', { text: 'Ololaha' }) : null, c.campaign_id ? h('dd', { text: campaignTitle(c.campaign_id) }) : null,
          c.decision_note ? h('dt', { text: 'Go’aanka' }) : null, c.decision_note ? h('dd', { text: c.decision_note }) : null,
          c.follow_up_on ? h('dt', { text: 'Dib u eegid' }) : null, c.follow_up_on ? h('dd', { text: soDate(c.follow_up_on) }) : null),
        h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' },
          notify(`Asc ${c.full_name}, codsigaaga ${c.ref_code} ee ${orgName()}: ${lbl}. Waxaad xaaladda ka eegi kartaa ${location.origin}/caawimaad.html?ref=${c.ref_code}#xaalad`),
          h('a', { class: 'b b-ghost b-sm', href: `tel:+${intlPhone(c.phone, c.country)}` }, 'Wac'))),
      history(c),
      c.status === 'la caawiyay' && c.follow_up_on && c.follow_up_on <= today()
        ? h('p', { class: 'note', text: `Dib u eegidda waxaa loo qorsheeyay ${soDate(c.follow_up_on)} — wac qoyska oo hubi xaaladda, kadib qor natiijada hoos.` }) : null,
      notesPanel(c, ctx),
      actions.length ? h('div', { style: 'display:flex;gap:8px' }, actions) : null,
      decide, deliver, move,
      benef || close ? h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' }, benef, close) : null,
      group('Taariikhda', null, h('ol', { class: 'case-tl' }, timeline.map(([t, when, who]) =>
        h('li', {}, h('b', { text: t }), h('span', { text: [when ? soDate(when) : null, who].filter(Boolean).join(' · ') })))))),
  });
}

/* ======================================================= moderation */

/** Fundraiser pages and words of support waiting for a person — for Sugaya. */
export function moderationPanel(ctx) {
  const pages = (store.fundraisers || []).filter((f) => f.status === 'sugaya');
  const words = (store.support || []).filter((s) => s.status === 'sugaya');
  const notes = (store.notices || []).filter((n) => n.status === 'sugaya');
  if (!pages.length && !words.length && !notes.length) return null;
  const set = (table, id, status, msg) => async () => {
    try { await write(supabase.from(table).update({ status }).eq('id', id)); toast(msg); await ctx.refresh(); } catch (e) { toast(e.message); }
  };
  return h('div', { class: 'panel', style: 'margin-top:18px' },
    h('div', { class: 'panel-h' }, h('div', {}, h('h2', {}, 'Sugaya ansixin dadweyne ', tag(String(pages.length + words.length + notes.length), 'warn')),
      h('p', { text: 'Bogag shakhsi ah, erayo taageero iyo ogeysiisyo bulsho — lama muujiyo ilaa la ansixiyo' }))),
    h('div', { class: 'panel-b' },
      pages.map((f) => h('div', { class: 'todo', style: 'align-items:flex-start' },
        h('span', { class: 'todo-n', text: 'Bog' }),
        h('span', { style: 'flex:1;min-width:0' }, h('b', { text: `${f.display_name} — ${f.title}` }),
          h('small', { text: `${campaignTitle(f.campaign_id)} · yool ${f.goal ? money(f.goal) : '—'} · ${f.owner_phone}` }),
          f.story ? h('small', { text: f.story.slice(0, 160) }) : null),
        h('span', { style: 'display:flex;gap:6px' },
          btn('Ansixi', 'ok', set('fundraisers', f.id, 'la ansixiyay', 'Bogga waa la ansixiyay'), { sm: true, icon: 'check' }),
          btn('Diid', 'bad', set('fundraisers', f.id, 'la diiday', 'Waa la diiday'), { sm: true, icon: 'x' })))),
      words.map((s) => h('div', { class: 'todo', style: 'align-items:flex-start' },
        h('span', { class: 'todo-n', text: 'Eray' }),
        h('span', { style: 'flex:1;min-width:0' }, h('b', { text: `${s.name}${s.is_anonymous ? ' (qarsoodi)' : ''}` }),
          h('small', { text: `“${s.message}” · ${campaignTitle(s.campaign_id)}` })),
        h('span', { style: 'display:flex;gap:6px' },
          btn('Muuji', 'ok', set('support_messages', s.id, 'la ansixiyay', 'Waa la muujiyay'), { sm: true, icon: 'check' }),
          btn('Diid', 'bad', set('support_messages', s.id, 'la diiday', 'Waa la diiday'), { sm: true, icon: 'x' })))),
      notes.map((n) => h('div', { class: 'todo', style: 'align-items:flex-start' },
        h('span', { class: 'todo-n', text: ({ geeri: 'Geeri', aroos: 'Aroos', dhalasho: 'Dhalasho', guul: 'Guul' })[n.kind] || 'Ogeysiis' }),
        h('span', { style: 'flex:1;min-width:0' }, h('b', { text: n.title }),
          h('small', { text: `${n.body ? n.body.slice(0, 160) + ' · ' : ''}${n.name} · ${n.contact}` })),
        h('span', { style: 'display:flex;gap:6px' },
          btn('Ansixi', 'ok', set('notices', n.id, 'la ansixiyay', 'Waa la muujiyay'), { sm: true, icon: 'check' }),
          btn('Diid', 'bad', set('notices', n.id, 'la diiday', 'Waa la diiday'), { sm: true, icon: 'x' }))))));
}
