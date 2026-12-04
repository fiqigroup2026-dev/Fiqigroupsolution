/**
 * Fiqi Group portal — Xisaabaadka: where the money physically is.
 *
 * Funds (Guud, Zakada…) answer "whose money is it". Accounts answer "where
 * is it": the EVC wallet, the Zaad wallet, the bank, the cash box a named
 * person holds. Every gift lands in an account and every expense leaves one;
 * transfers move money between them (with their fee). Once a month the
 * treasurer types the real balance from the wallet SMS or bank statement;
 * the database computes what it should be, and the difference is the
 * signal. A difference that is never investigated is how money goes missing.
 */
import { h, icon, btn, tag, fld, inp, ta, sel, empty, money, soDate, today, toast, openDrawer, group, confirmStep } from './ui.js';
import { supabase, store, me, can, write, sum } from './data.js';
import { countryField } from './branch.js';

export const KIND = { mobile: 'Lacag mobile', bank: 'Bangi', cash: 'Lacag caddaan', hawala: 'Xawaalad', kale: 'Kale' };
const KIND_ICON = { mobile: 'phone', bank: 'wallet', cash: 'wallet', hawala: 'send', kale: 'wallet' };

/** Expected balance from the ledger, same rule as the database's account_expected(). */
export function expected(a, asOf = today()) {
  const inRange = (d) => d >= a.opening_on && d <= asOf;
  const inn = sum(store.contributions.filter((c) => c.account_id === a.id && c.status === 'la helay' && inRange(c.received_on)));
  const out = sum(store.expenses.filter((e) => e.account_id === a.id && e.status === 'la ansixiyay' && inRange(e.spent_on)));
  const tin = sum((store.transfers || []).filter((t) => t.to_account === a.id && inRange(t.transferred_on)));
  const tout = sum((store.transfers || []).filter((t) => t.from_account === a.id && inRange(t.transferred_on)), (t) => Number(t.amount) + Number(t.fee || 0));
  return Number(a.opening_balance) + inn - out + tin - tout;
}
export const accountName = (id) => (store.accounts || []).find((a) => a.id === id)?.name || '—';
export const lastCheck = (a) => (store.checks || []).find((c) => c.account_id === a.id);
export const unassigned = () => store.contributions.filter((c) => c.status === 'la helay' && !c.account_id && c.source !== 'waafipay');

/** For contribution / expense forms: account options in the right currency. */
export function accountSelect(value, currency = 'USD') {
  const list = (store.accounts || []).filter((a) => a.is_active && a.currency === currency);
  return sel([['', list.length ? '— Dooro akoonka —' : '— Weli akoon ma jiro —'], ...list.map((a) => [a.id, `${a.name}${a.holder ? ' · ' + a.holder : ''}`])], value || '');
}

export function accounts(ctx) {
  const list = store.accounts || [];
  const actions = can.record() ? [
    list.length >= 2 ? btn('Wareeji', 'sec', () => transferForm(ctx), { icon: 'send' }) : null,
    btn('Akoon cusub', 'pri', () => accountForm(null, ctx), { icon: 'plus' }),
  ].filter(Boolean) : [];
  const sub = 'Meesha lacagtu dhab ahaan taal — iyo isbarbardhigga bil kasta ee diiwaanka iyo xaqiiqda.';

  if (!list.length) {
    return { title: 'Xisaabaadka', sub, actions,
      body: empty({ ic: 'wallet', title: 'Ku dar meelaha lacagtu taal',
        text: 'Tusaale: "EVC Plus — 61 xxx 4567", "Zaad", "Bangiga Salaam", "Sanduuqa caddaanka — Xisaabiye Cali". Kadibna tabaruc kasta iyo kharash kasta waxaa lagu xiraa akoonka uu galay ama ka baxay, bishiiba mar ayaa la isbarbardhigaa haraaga dhabta ah.',
        actions: can.record() ? [btn('Ku dar akoonka ugu horreeya', 'pri', () => accountForm(null, ctx), { icon: 'plus' })] : [] }) };
  }

  const active = list.filter((a) => a.is_active);
  const usd = active.filter((a) => a.currency === 'USD');
  const total = sum(usd, (a) => expected(a));
  const stale = active.filter((a) => { const c = lastCheck(a); return !c || (Date.now() - new Date(c.checked_on)) / 864e5 > 35; });
  const off = active.filter((a) => { const c = lastCheck(a); return c && Math.abs(Number(c.actual_balance) - Number(c.expected_balance)) >= 0.01; });
  const loose = unassigned();

  const kpi = (k, v, s, warn) => h('div', { class: 'kpi' + (warn ? ' kpi-warn' : '') }, h('div', { class: 'kpi-k' }, h('i'), k), h('div', { class: 'kpi-v', text: v }), h('div', { class: 'kpi-s', text: s }));

  const cards = h('div', { class: 'acc-grid' }, list.map((a) => {
    const exp = expected(a);
    const c = lastCheck(a);
    const diff = c ? Number(c.actual_balance) - Number(c.expected_balance) : null;
    const age = c ? Math.floor((Date.now() - new Date(c.checked_on)) / 864e5) : null;
    return h('article', { class: 'acc' + (a.is_active ? '' : ' acc-off') },
      h('div', { class: 'acc-h' },
        h('span', { class: 'acc-ic' }, icon(KIND_ICON[a.kind] || 'wallet', 18)),
        h('div', { style: 'min-width:0' }, h('b', { text: a.name }), h('small', { text: [KIND[a.kind], a.holder, a.identifier].filter(Boolean).join(' · ') })),
        !a.is_active ? tag('La joojiyay', 'mute') : null),
      h('div', { class: 'acc-bal' }, h('small', { text: 'Diiwaanku wuxuu sheegayaa' }), h('strong', { text: money(exp, a.currency) })),
      h('div', { class: 'acc-check' },
        c ? h('span', {}, diff === 0 || Math.abs(diff) < 0.01 ? tag('Waa isku mid', 'ok') : tag(`Farqi ${diff > 0 ? '+' : ''}${money(diff, a.currency)}`, 'bad'),
              ` hubin ${soDate(c.checked_on)}${age > 35 ? ' — waa la soo dhaafay' : ''}`)
          : h('span', {}, tag('Weli lama hubin', 'warn'))),
      can.record() ? h('div', { class: 'acc-acts' },
        btn('Hubi haraaga', 'pri', () => checkForm(a, ctx), { sm: true, icon: 'check' }),
        btn('', 'ghost', () => history(a), { sm: true, icon: 'report', title: 'Taariikhda' }),
        btn('', 'ghost', () => accountForm(a, ctx), { sm: true, icon: 'edit', title: 'Wax ka bedel' })) : null);
  }));

  const transfers = (store.transfers || []).slice(0, 8);
  return {
    title: 'Xisaabaadka', sub, actions,
    body: h('div', {},
      h('div', { class: 'kpis', style: 'margin-bottom:18px' },
        kpi('Wadarta (USD)', money(total), `${usd.length} akoon firfircoon`),
        kpi('Farqi furan', String(off.length), off.length ? 'Baar ka hor xiritaanka bisha' : 'Dhammaan waa isku mid', off.length > 0),
        kpi('Hubin la soo dhaafay', String(stale.length), 'Ka badan 35 maalmood ama weligeed', stale.length > 0),
        kpi('Tabaruc aan akoon lahayn', String(loose.length), loose.length ? `${money(sum(loose))} — sheeg meesha ay gashay` : 'Dhammaan waa la meeleeyay', loose.length > 0)),
      cards,
      transfers.length ? h('div', { class: 'panel', style: 'margin-top:18px' },
        h('div', { class: 'panel-h' }, h('div', {}, h('h2', { text: 'Wareejinnada ugu dambeeyay' }), h('p', { text: 'Lacag laga qaaday akoon loona dhigay mid kale' }))),
        h('div', { class: 'tbl-wrap', style: 'border:0;border-radius:0' }, h('table', { class: 'tbl' },
          h('thead', {}, h('tr', {}, ['Taariikh', 'Ka', 'Loo', 'Qiime', 'Kharash', 'Tixraac'].map((x, i) => h('th', { class: i >= 3 && i <= 4 ? 'r' : '', text: x })))),
          h('tbody', {}, transfers.map((t) => h('tr', {},
            h('td', { text: soDate(t.transferred_on) }), h('td', { text: accountName(t.from_account) }), h('td', { text: accountName(t.to_account) }),
            h('td', { class: 'r num', text: money(t.amount) }), h('td', { class: 'r num', text: Number(t.fee) ? money(t.fee) : '—' }),
            h('td', { text: t.reference || '—' }))))))) : null,
      h('p', { class: 'note note-plain', style: 'margin-top:16px', text: 'Haraaga diiwaanka waxaa xisaabiya kaydka xogta: haraaga furitaanka + tabarucyada la helay − kharashyada la ansixiyay ± wareejinnada. Hubin kasta waa la keydiyaa lamana tirtiri karo.' })),
  };
}

function accountForm(a, ctx) {
  const edit = !!a;
  const v = (k, d = '') => (edit && a[k] != null ? a[k] : d);
  const name = inp({ value: v('name'), maxlength: 80, placeholder: 'Tusaale: EVC Plus — ururka' });
  const kind = sel(Object.entries(KIND), v('kind', 'mobile'));
  const holder = inp({ value: v('holder'), maxlength: 120, placeholder: 'Cidda haysa (lacag caddaan / akoon)' });
  const ident = inp({ value: v('identifier'), maxlength: 60, placeholder: 'Tusaale: 61 xxx 4567 (4-ta dambe ku filan)' });
  const cur = sel(['USD', 'SOS'], v('currency', 'USD'), { disabled: edit });
  const open = inp({ type: 'number', step: '0.01', inputmode: 'decimal', value: v('opening_balance', '0'), disabled: edit });
  const openOn = inp({ type: 'date', value: v('opening_on', today()), disabled: edit });
  const active = h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: v('is_active', true) }), h('span', {}, h('b', { text: 'Waa firfircoon yahay' }), h('small', { text: 'Akoon la joojiyay lama dooran karo; taariikhdiisu way haraysaa.' })));
  const note = ta({ value: v('note'), maxlength: 500, rows: 2 });
  const country = countryField(v('country', null), { label: 'Laanta akoonka',
    hint: 'Akoonka laan wuxuu qaataa lacagta laantaas oo keliya. Akoonka xafiiska dhexe wuxuu qaadan karaa laan kasta.' });
  openDrawer({
    title: edit ? 'Wax ka bedel akoonka' : 'Akoon cusub', icon: 'wallet',
    sub: 'Meel kasta oo lacagta ururku joogto: wallet, bangi, ama sanduuq caddaan oo qof la magacaabay hayo.',
    submit: edit ? 'Kaydi' : 'Ku dar',
    body: h('div', { style: 'display:grid;gap:18px' },
      group('Akoonka', null,
        fld('Magaca', name),
        h('div', { class: 'two' }, fld('Nooca', kind), fld('Lacagta', cur, edit ? 'Lama bedeli karo kadib' : null)),
        h('div', { class: 'two' }, fld('Cidda haysa', holder), fld('Aqoonsiga', ident)),
        country.node),
      edit ? null : group('Haraaga bilowga', 'Inta akoonku hayay maalinta aad bilaabayso diiwaanka',
        h('div', { class: 'two' }, fld('Haraaga', open), fld('Taariikhda', openOn))),
      active, fld('Qoraal', note)),
    async onSubmit() {
      if (name.value.trim().length < 2) throw new Error('Geli magaca akoonka.');
      const row = { name: name.value.trim(), kind: kind.value, holder: holder.value.trim() || null, identifier: ident.value.trim() || null,
        is_active: active.querySelector('input').checked, note: note.value.trim() || null };
      if (can.hq()) row.country = country.value();
      if (edit) await write(supabase.from('money_accounts').update(row).eq('id', a.id));
      else await write(supabase.from('money_accounts').insert({ ...row, currency: cur.value, opening_balance: Number(open.value || 0), opening_on: openOn.value || today(), created_by: me.profile.id }));
      toast(edit ? 'Waa la kaydiyay' : 'Akoonka waa lagu daray');
      await ctx.refresh();
    },
  });
}

function transferForm(ctx) {
  const list = (store.accounts || []).filter((a) => a.is_active);
  const from = sel(list.map((a) => [a.id, `${a.name} (${money(expected(a), a.currency)})`]), list[0]?.id);
  const to = sel(list.map((a) => [a.id, a.name]), list[1]?.id);
  const amount = inp({ type: 'number', min: '0.01', step: '0.01', inputmode: 'decimal' });
  const fee = inp({ type: 'number', min: '0', step: '0.01', inputmode: 'decimal', value: '0' });
  const date = inp({ type: 'date', value: today(), max: today() });
  const ref = inp({ maxlength: 120, placeholder: 'Tixraaca SMS-ka ama rasiidka bangiga' });
  const note = ta({ rows: 2, maxlength: 500, placeholder: 'Tusaale: Lacag caddaan ah oo bangiga la dhigay' });
  openDrawer({
    title: 'Wareeji lacag', icon: 'send', sub: 'Lacag ka timid akoon oo galay akoon kale — tusaale wallet → bangi. Kharashka wareejinta waxaa laga jaraa akoonka laga diray.',
    submit: 'Diiwaan geli',
    body: h('div', { style: 'display:grid;gap:16px' },
      h('div', { class: 'two' }, fld('Laga diray', from), fld('Loo diray', to)),
      h('div', { class: 'two' }, fld('Qiimaha', amount), fld('Kharashka wareejinta', fee)),
      h('div', { class: 'two' }, fld('Taariikhda', date), fld('Tixraaca', ref)),
      fld('Qoraal', note)),
    async onSubmit() {
      const n = Number(amount.value);
      if (from.value === to.value) throw new Error('Dooro labo akoon oo kala duwan.');
      if (!(n > 0)) throw new Error('Geli qiimaha.');
      const fa = list.find((a) => a.id === from.value); const ta2 = list.find((a) => a.id === to.value);
      if (fa.currency !== ta2.currency) throw new Error('Labada akoon waa inay isku lacag yihiin.');
      await write(supabase.from('account_transfers').insert({ from_account: from.value, to_account: to.value, amount: n, fee: Number(fee.value || 0),
        transferred_on: date.value || today(), reference: ref.value.trim() || null, note: note.value.trim() || null, recorded_by: me.profile.id }));
      toast('Wareejinta waa la diiwaan geliyay');
      await ctx.refresh();
    },
  });
}

function checkForm(a, ctx) {
  const exp = expected(a);
  const actual = inp({ type: 'number', step: '0.01', inputmode: 'decimal', placeholder: exp.toFixed(2) });
  const date = inp({ type: 'date', value: today(), max: today() });
  const note = ta({ rows: 2, maxlength: 500, placeholder: 'Tusaale: Haraaga SMS-ka EVC ee 30 Nofembar' });
  const live = h('div', { class: 'recon' });
  const paint = () => {
    const v = actual.value === '' ? null : Number(actual.value);
    const d = v == null ? null : v - exp;
    live.replaceChildren(
      h('div', {}, h('small', { text: 'Diiwaanka' }), h('b', { text: money(exp, a.currency) })),
      h('div', {}, h('small', { text: 'Dhab ahaan' }), h('b', { text: v == null ? '—' : money(v, a.currency) })),
      h('div', { class: d == null ? '' : Math.abs(d) < 0.01 ? 'recon-ok' : 'recon-bad' }, h('small', { text: 'Farqi' }),
        d != null && Math.abs(d) < 0.01 ? h('b', {}, icon('check', 16), ' Waa isku mid') : h('b', { text: d == null ? '—' : `${d > 0 ? '+' : ''}${money(d, a.currency)}` })));
  };
  actual.addEventListener('input', paint);
  paint();
  openDrawer({
    title: `Hubi haraaga: ${a.name}`, icon: 'check',
    sub: 'Geli haraaga dhabta ah ee wallet-ka (SMS-ka haraaga) ama bayaanka bangiga. Kaydka xogta ayaa xisaabiya inta ay ahayd inay ahaato.',
    submit: 'Kaydi hubinta',
    body: h('div', { style: 'display:grid;gap:16px' },
      live,
      h('div', { class: 'two' }, fld('Haraaga dhabta ah', actual), fld('Taariikhda', date)),
      fld('Qoraal', note, 'Haddii farqi jiro: sharax sababta, ama qor in la baarayo.')),
    async onSubmit() {
      if (actual.value === '') throw new Error('Geli haraaga dhabta ah.');
      await write(supabase.from('account_checks').insert({ account_id: a.id, checked_on: date.value || today(), actual_balance: Number(actual.value), note: note.value.trim() || null }));
      toast('Hubinta waa la kaydiyay');
      await ctx.refresh();
    },
  });
}

function history(a) {
  const rows = [
    ...store.contributions.filter((c) => c.account_id === a.id && c.status === 'la helay').map((c) => ({ d: c.received_on, t: `Tabaruc · ${c.donor_name}`, v: Number(c.amount) })),
    ...store.expenses.filter((e) => e.account_id === a.id && e.status === 'la ansixiyay').map((e) => ({ d: e.spent_on, t: `Kharash · ${e.title}`, v: -Number(e.amount) })),
    ...(store.transfers || []).filter((t) => t.to_account === a.id).map((t) => ({ d: t.transferred_on, t: `Ka yimid ${accountName(t.from_account)}`, v: Number(t.amount) })),
    ...(store.transfers || []).filter((t) => t.from_account === a.id).map((t) => ({ d: t.transferred_on, t: `Loo diray ${accountName(t.to_account)}${Number(t.fee) ? ' (+kharash)' : ''}`, v: -(Number(t.amount) + Number(t.fee || 0)) })),
  ].filter((r) => r.d >= a.opening_on).sort((x, y) => String(x.d).localeCompare(String(y.d)));
  let run = Number(a.opening_balance);
  const lines = rows.map((r) => { run += r.v; return { ...r, run }; }).reverse();
  const checks = (store.checks || []).filter((c) => c.account_id === a.id);
  openDrawer({
    title: a.name, icon: 'report', size: 'lg', hideSubmit: true, cancel: 'Xir',
    sub: `Buugga akoonka · bilow ${soDate(a.opening_on)} · ${money(a.opening_balance, a.currency)}`,
    body: h('div', { style: 'display:grid;gap:18px' },
      group('Dhaqdhaqaaqa', null, lines.length ? h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl', style: 'min-width:0' },
        h('thead', {}, h('tr', {}, h('th', { text: 'Taariikh' }), h('th', { text: 'Sharaxaad' }), h('th', { class: 'r', text: 'Qiime' }), h('th', { class: 'r', text: 'Haraaga' }))),
        h('tbody', {}, lines.slice(0, 200).map((r) => h('tr', {},
          h('td', { text: soDate(r.d) }), h('td', { text: r.t }),
          h('td', { class: 'r num', style: r.v < 0 ? 'color:#8f2f22' : 'color:#24503f', text: `${r.v > 0 ? '+' : ''}${money(r.v, a.currency)}` }),
          h('td', { class: 'r num', text: money(r.run, a.currency) })))))) : h('p', { class: 'hint', text: 'Weli dhaqdhaqaaq ma jiro.' })),
      checks.length ? group('Hubinnada', null, h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl', style: 'min-width:0' },
        h('thead', {}, h('tr', {}, ['Taariikh', 'Diiwaan', 'Dhab', 'Farqi'].map((x, i) => h('th', { class: i ? 'r' : '', text: x })))),
        h('tbody', {}, checks.map((c) => { const d = Number(c.actual_balance) - Number(c.expected_balance); return h('tr', {},
          h('td', { text: soDate(c.checked_on) }), h('td', { class: 'r num', text: money(c.expected_balance, a.currency) }),
          h('td', { class: 'r num', text: money(c.actual_balance, a.currency) }),
          h('td', { class: 'r num', style: Math.abs(d) < 0.01 ? '' : 'color:#8f2f22', }, Math.abs(d) < 0.01 ? icon('check', 15) : money(d, a.currency))); }))))) : null),
  });
}
