/**
 * Fiqi Group portal — member dues (xubinnimo) and matching gifts (isku-dhig).
 *
 * Dues: a welfare association lives on members paying a small amount every
 * month. Each payment is an ordinary contribution tagged with the member and
 * the month it covers, so receipts, funds, the audit log and the public
 * totals all work unchanged. The database refuses to count a month twice.
 *
 * Matching: a sponsor promises to double gifts up to a cap. The public page
 * shows how much matching is left; when it is used up (or ends) the
 * treasurer records the sponsor's own payment, tagged so it is not itself
 * matched.
 */
import { h, icon, btn, tag, fld, inp, ta, sel, chk, empty, searchBox, seg, money, soDate, today, toast, openDrawer, confirmStep } from './ui.js';
import { supabase, store, me, can, write, METHODS, campaignTitle, sum, parseMoneySms } from './data.js';
import { countryField } from './branch.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Lul', 'Ago', 'Seb', 'Okt', 'Nof', 'Dis'];
const F = { show: 'all', q: '' };

/* ------------------------------------------------------------ months */

const monthStart = (iso) => `${String(iso).slice(0, 7)}-01`;
const thisMonth = () => monthStart(today());
function addMonths(m, n) {
  const [y, mo] = m.split('-').map(Number);
  const d = new Date(Date.UTC(y, mo - 1 + n, 1));
  return d.toISOString().slice(0, 10);
}
const monthLabel = (m) => { const [y, mo] = m.split('-').map(Number); return `${MONTHS[mo - 1]} ${String(y).slice(2)}`; };
function monthsBetween(a, b) {                 // inclusive, a <= b
  const out = [];
  for (let m = a; m <= b; m = addMonths(m, 1)) out.push(m);
  return out;
}

/* ------------------------------------------------------------- dues */

const duesOf = (m) => store.contributions.filter((c) => c.member_id === m.id && c.status === 'la helay' && c.period);

/** Paid months, unpaid past months and what is owed, for one member. */
export function standing(m) {
  const paid = new Set(duesOf(m).map((c) => c.period));
  const now = thisMonth();
  const due = m.joined_on <= now ? monthsBetween(m.joined_on, now) : [];
  const unpaid = due.filter((x) => !paid.has(x));
  const late = unpaid.filter((x) => x < now);
  return { paid, unpaid, late, owed: unpaid.length * Number(m.monthly_amount), paidThisMonth: paid.has(now) };
}

const waLink = (phone, text) => {
  const d = String(phone || '').replace(/\D/g, '');
  return `https://wa.me/${d.length >= 7 ? d : ''}?text=${encodeURIComponent(text)}`;
};
const orgName = () => store.settings?.org_name || 'Fiqi Group';

function grid(m, st) {
  const now = thisMonth();
  const cells = [];
  for (let i = 5; i >= 0; i--) {
    const mo = addMonths(now, -i);
    const before = mo < m.joined_on;
    const ok = st.paid.has(mo);
    const cls = before ? 'dg-na' : ok ? 'dg-ok' : mo === now ? 'dg-now' : 'dg-late';
    const what = before ? 'Ka hor intaanu ku biirin' : ok ? 'La bixiyay' : mo === now ? 'Bishan — weli' : 'Lama bixin';
    cells.push(h('span', { class: `dg ${cls}`, title: `${monthLabel(mo)}: ${what}` },
      h('i', { 'aria-hidden': 'true' }, ok ? icon('check', 14) : before ? null : mo === now ? icon('dot', 14) : icon('alert', 13)),
      h('small', { text: MONTHS[Number(mo.slice(5, 7)) - 1] })));
  }
  return h('div', { class: 'dgrid', role: 'img', 'aria-label': `6-da bilood ee ugu dambeeyay: ${cells.map((c) => c.title).join(', ')}` }, cells);
}

export function members(ctx) {
  const list = store.members || [];
  const s = store.settings || {};
  // The dues campaign belongs to head office; a branch can't read it, but its members' dues still go there
  // (the database files each payment under the member's branch).
  const duesCampaign = s.dues_campaign_id
    ? store.campaigns.find((c) => c.id === s.dues_campaign_id) || (can.hq() ? null : { id: s.dues_campaign_id, title: 'Xubinnimada (xafiiska dhexe)' })
    : null;

  // A member (not staff) sees only their own record.
  if (!can.staff()) return myDues(list[0]);

  const setup = !duesCampaign ? h('div', { class: 'note', style: 'margin-bottom:16px;display:grid;gap:10px' },
    h('b', { text: 'Dooro ololaha xubinnimada' }),
    h('span', { text: 'Lacagta xubinnimadu waa inay gasho olole (sanduuq). Abuur olole sida "Xubinnimada bishii" (waxaad ka dhigi kartaa mid aan la daabicin), kadibna halkan ku dooro.' }),
    can.hqAdmin() && store.campaigns.length ? (() => {
      const pick = sel([['', '— Dooro —'], ...store.campaigns.map((c) => [c.id, c.title])], '', { style: 'max-width:320px', 'aria-label': 'Ololaha xubinnimada' });
      return h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' }, pick, btn('Kaydi', 'pri', async () => {
        if (!pick.value) return toast('Dooro olole');
        try { await write(supabase.from('org_settings').update({ dues_campaign_id: pick.value, updated_at: new Date().toISOString(), updated_by: me.profile.id }).eq('id', 1)); toast('Waa la kaydiyay'); await ctx.refresh(); }
        catch (e) { toast(e.message); }
      }, { sm: true }));
    })() : null) : null;

  const actions = can.record() ? [btn('Xubin cusub', 'pri', () => memberForm(null, ctx), { icon: 'plus' })] : [];

  if (!list.length) {
    return { title: 'Xubnaha', sub: 'Xubinnimada bishii — cidda bixisay, cidda ka dambeysa iyo inta la sugayo.', actions,
      body: h('div', {}, setup, empty({ ic: 'people', title: 'Weli xubin lama diiwaan gelin',
        text: 'Ku dar xubin kasta iyo inta uu bishii bixiyo. Nidaamku wuxuu muujinayaa bilaha la bixiyay, kuwa dhaafay iyo inta lagu leeyahay — oo xasuusin WhatsApp ah oo diyaar ah.',
        actions: actions.length ? [btn('Ku dar xubinta ugu horreysa', 'pri', () => memberForm(null, ctx), { icon: 'plus' })] : [] })) };
  }

  const rows = list.map((m) => ({ m, st: standing(m) }));
  const active = rows.filter((r) => r.m.is_active);
  const usd = active.filter((r) => r.m.currency === 'USD');
  const expected = sum(usd, (r) => r.m.monthly_amount);
  const got = sum(usd.filter((r) => r.st.paidThisMonth), (r) => r.m.monthly_amount);
  const behind = active.filter((r) => r.st.late.length);
  const owed = sum(behind.filter((r) => r.m.currency === 'USD'), (r) => r.st.late.length * r.m.monthly_amount);

  const q = F.q.trim().toLowerCase();
  const shown = rows.filter((r) =>
    (F.show === 'all' ? r.m.is_active : F.show === 'behind' ? r.m.is_active && r.st.late.length : F.show === 'paid' ? r.m.is_active && r.st.paidThisMonth : !r.m.is_active)
    && (!q || r.m.full_name.toLowerCase().includes(q) || String(r.m.phone || '').includes(q)))
    .sort((a, b) => b.st.late.length - a.st.late.length || a.m.full_name.localeCompare(b.m.full_name));

  const kpi = (k, v, sub, warn) => h('div', { class: 'kpi' + (warn ? ' kpi-warn' : '') },
    h('div', { class: 'kpi-k' }, h('i'), k), h('div', { class: 'kpi-v', text: v }), h('div', { class: 'kpi-s', text: sub }));

  const remindAll = behind.filter((r) => r.m.phone).length;

  return {
    title: 'Xubnaha',
    sub: 'Xubinnimada bishii — cidda bixisay, cidda ka dambeysa iyo inta la sugayo.',
    actions,
    body: h('div', {},
      setup,
      h('div', { class: 'kpis', style: 'margin-bottom:18px' },
        kpi('Xubno firfircoon', String(active.length), `${rows.length - active.length} la joojiyay`),
        kpi('Bishan la filayo', money(expected), 'Wadarta xubinnimada (USD)'),
        kpi('Bishan la helay', money(got), expected ? `${Math.round((got / expected) * 100)}% ee la filayo` : '—'),
        kpi('Ka dambeeya', String(behind.length), behind.length ? `${money(owed)} bilihii hore` : 'Cidna kama dambayso', behind.length > 0)),
      h('div', { class: 'bar' },
        searchBox('Magac ama taleefan…', (e) => { F.q = e.target.value; ctx.rerenderSoft(); }),
        seg([['all', 'Firfircoon', active.length], ['behind', 'Ka dambeeya', behind.length], ['paid', 'Bishan bixiyay', active.filter((r) => r.st.paidThisMonth).length], ['off', 'La joojiyay', rows.length - active.length]],
          F.show, (v) => { F.show = v; ctx.rerender(); }),
        h('span', { class: 'bar-count', text: `${shown.length} xubin` })),
      shown.length ? h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' },
        h('thead', {}, h('tr', {},
          h('th', { text: 'Xubinta' }), h('th', { class: 'r', text: 'Bishii' }), h('th', { text: '6-da bilood' }),
          h('th', { class: 'r', text: 'Lagu leeyahay' }), h('th', { text: '' }))),
        h('tbody', {}, shown.map(({ m, st }) => h('tr', {},
          h('td', {}, h('b', { text: m.full_name }), h('span', { class: 'sub', text: [m.phone, `ka dib ${soDate(m.joined_on).split(' ').slice(1).join(' ')}`].filter(Boolean).join(' · ') })),
          h('td', { class: 'r num', text: money(m.monthly_amount, m.currency) }),
          h('td', {}, grid(m, st)),
          h('td', { class: 'r num' }, st.late.length ? h('span', { style: 'color:#8f2f22', text: money(st.late.length * m.monthly_amount, m.currency) }) : '—',
            st.late.length ? h('span', { class: 'sub', text: `${st.late.length} bil` }) : null),
          h('td', { class: 'acts' },
            can.record() && m.is_active ? btn('Bixi', 'ok', () => duesForm(m, ctx), { sm: true, icon: 'check', title: 'Diiwaan geli xubinnimo' }) : null,
            m.phone && st.unpaid.length ? h('a', { class: 'b b-ghost b-sm', target: '_blank', rel: 'noopener', title: 'Xasuusi WhatsApp',
              href: waLink(m.phone, `Asc ${m.full_name}, xasuusin xubinnimo: ${st.unpaid.length} bil (${st.unpaid.slice(0, 4).map(monthLabel).join(', ')}${st.unpaid.length > 4 ? '…' : ''}) — ${money(st.unpaid.length * m.monthly_amount, m.currency)}. Haddii aad bixisay, noo soo dir tixraaca SMS-ka. Mahadsanid — ${orgName()}.`) }, icon('send', 15)) : null,
            can.record() ? btn('', 'ghost', () => memberForm(m, ctx), { sm: true, icon: 'edit', title: 'Wax ka bedel' }) : null))))))
        : empty({ ic: 'check', title: F.show === 'behind' ? 'Cidna kama dambayso' : 'Waxba lama helin', text: F.show === 'behind' ? 'Xubin kasta wuu bixiyay bilihii hore.' : 'Bedel shaandhaynta ama raadinta.' }),
      remindAll > 1 ? h('p', { class: 'note note-plain', style: 'margin-top:14px', text: `${remindAll} xubnood oo ka dambeeya ayaa taleefan leh — riix calaamadda WhatsApp ee saf kasta si aad xasuusin shakhsi ah ugu dirto. Fariin shakhsi ah ayaa ka shaqeysa fariin guud.` }) : null),
  };
}

/** A member's own view: the months they paid and what is outstanding. */
function myDues(m) {
  if (!m) {
    return { title: 'Xubinnimadayda', sub: '', actions: [],
      body: empty({ ic: 'user', title: 'Akoonkaaga laguma xirin xubinnimo', text: 'Haddii aad tahay xubin bishii bixisa, xisaabiyaha ka codso inuu akoonkaaga ku xiro diiwaanka xubnaha.' }) };
  }
  const st = standing(m);
  const months = m.joined_on <= thisMonth() ? monthsBetween(m.joined_on, thisMonth()).reverse().slice(0, 24) : [];
  return {
    title: 'Xubinnimadayda',
    sub: `${money(m.monthly_amount, m.currency)} bishii · ka dib ${soDate(m.joined_on).split(' ').slice(1).join(' ')}`,
    actions: [],
    body: h('div', {},
      st.late.length
        ? h('p', { class: 'note', style: 'margin-bottom:16px', text: `${st.late.length} bil ayaa weli furan: ${money(st.late.length * m.monthly_amount, m.currency)}. Haddii aad bixisay, xisaabiyaha u dir tixraaca SMS-ka.` })
        : h('p', { class: 'note note-plain', style: 'margin-bottom:16px', text: 'Mahadsanid — bilihii hore oo dhan waa la bixiyay.' }),
      h('div', { class: 'dgrid dgrid-lg' }, months.map((mo) => {
        const ok = st.paid.has(mo);
        return h('span', { class: `dg ${ok ? 'dg-ok' : mo === thisMonth() ? 'dg-now' : 'dg-late'}` }, h('i', { 'aria-hidden': 'true' }, ok ? icon('check', 16) : mo === thisMonth() ? icon('dot', 16) : icon('alert', 15)), h('small', { text: monthLabel(mo) }));
      }))),
  };
}

export function memberForm(m, ctx) {
  const edit = !!m;
  const v = (k, d = '') => (edit && m[k] != null ? m[k] : d);
  const name = inp({ value: v('full_name'), maxlength: 160, autocomplete: 'off' });
  const phone = inp({ type: 'tel', value: v('phone'), maxlength: 32, placeholder: '+252…' });
  const amount = inp({ type: 'number', min: '0.01', step: '0.01', inputmode: 'decimal', value: v('monthly_amount'), placeholder: '10.00' });
  const cur = sel(['USD', 'SOS'], v('currency', 'USD'));
  const joined = inp({ type: 'month', value: String(v('joined_on', thisMonth())).slice(0, 7) });
  const account = sel([['', '— Ma laha akoon —'], ...store.profiles.filter((p) => p.is_active).map((p) => [p.id, p.full_name])], v('profile_id'));
  const active = chk('Waa firfircoon yahay', 'Xubin la joojiyay laguma xisaabiyo bilaha cusub; taariikhdiisu way haraysaa.', v('is_active', true));
  const note = ta({ value: v('note'), maxlength: 1000, rows: 2 });
  const country = countryField(v('country', null), { label: 'Laanta xubinta', hint: 'Xubinnimadiisa waxaa lagu xisaabiyaa laantan.' });
  openDrawer({
    title: edit ? 'Wax ka bedel xubinta' : 'Xubin cusub', icon: 'user',
    sub: 'Taleefanku waa qarsoodi — waxaa loo isticmaalaa xasuusinta oo keliya.',
    submit: edit ? 'Kaydi' : 'Ku dar',
    body: h('div', { style: 'display:grid;gap:15px' },
      h('div', { class: 'two' }, fld('Magaca', name), fld('Taleefanka', phone)),
      h('div', { class: 'two' }, fld('Xubinnimada bishii', amount), fld('Lacagta', cur)),
      h('div', { class: 'two' }, fld('Bisha uu ku biiray', joined, 'Bilaha laga bilaabo xisaabinta'), fld('Akoonka portalka', account, 'Xubintu wuxuu arkayaa xubinnimadiisa')),
      country.node, active, fld('Qoraal', note)),
    async onSubmit() {
      const amt = Number(amount.value);
      if (name.value.trim().length < 2) throw new Error('Geli magaca.');
      if (!(amt > 0)) throw new Error('Geli xubinnimada bishii.');
      const row = {
        full_name: name.value.trim(), phone: phone.value.trim() || null, monthly_amount: amt, currency: cur.value,
        joined_on: `${joined.value || thisMonth().slice(0, 7)}-01`, profile_id: account.value || null,
        is_active: active.input.checked, note: note.value.trim() || null,
      };
      if (can.hq()) row.country = country.value();
      if (edit) await write(supabase.from('members').update(row).eq('id', m.id));
      else await write(supabase.from('members').insert({ ...row, created_by: me.profile.id }));
      toast(edit ? 'Waa la kaydiyay' : 'Xubinta waa lagu daray');
      await ctx.refresh();
    },
  });
}

/** Record dues for one or more months, oldest unpaid month first. */
export function duesForm(m, ctx) {
  const campaignId = store.settings?.dues_campaign_id;
  if (!campaignId) { toast('Marka hore dooro ololaha xubinnimada (bogga Xubnaha, kor).'); return; }
  const st = standing(m);
  const first = st.unpaid[0] || addMonths(thisMonth(), 1);
  const count = inp({ type: 'number', min: '1', max: '12', step: '1', value: String(Math.max(1, st.late.length || 1)), inputmode: 'numeric' });
  const from = inp({ type: 'month', value: first.slice(0, 7) });
  const method = sel(METHODS, 'EVC Plus');
  const ref = inp({ maxlength: 120, placeholder: 'Lambarka SMS-ka' });
  const date = inp({ type: 'date', value: today(), max: today() });
  const sms = ta({ rows: 2, placeholder: 'Ikhtiyaari: ku dheji SMS-ka', style: 'min-height:56px;font-size:13.5px' });
  const total = h('b', {});
  const covers = h('span', { class: 'hint' });
  const sync = () => {
    const n = Math.min(12, Math.max(1, Number(count.value) || 1));
    const start = `${from.value || first.slice(0, 7)}-01`;
    const ms = Array.from({ length: n }, (_, i) => addMonths(start, i));
    const dupe = ms.filter((x) => st.paid.has(x));
    total.textContent = money(n * m.monthly_amount, m.currency);
    covers.textContent = `Bilaha: ${ms.map(monthLabel).join(', ')}${dupe.length ? ` — fiiro: ${dupe.map(monthLabel).join(', ')} horay ayaa loo bixiyay` : ''}`;
    covers.style.color = dupe.length ? '#8f2f22' : '';
    return { ms, dupe };
  };
  count.addEventListener('input', sync); from.addEventListener('input', sync);
  sms.addEventListener('paste', () => setTimeout(() => {
    const x = parseMoneySms(sms.value);
    if (x.reference) ref.value = x.reference;
    if (x.method) method.value = x.method;
    if (x.amount && m.monthly_amount) count.value = String(Math.max(1, Math.round(x.amount / m.monthly_amount)));
    sync();
  }, 0));
  sync();

  openDrawer({
    title: `Xubinnimo: ${m.full_name}`, icon: 'check',
    sub: `${money(m.monthly_amount, m.currency)} bishii · waxay gelaysaa "${campaignTitle(campaignId)}"`,
    submit: 'Diiwaan geli',
    body: h('div', { style: 'display:grid;gap:15px' },
      fld('SMS-ka', sms, 'Haddii aad dhejiso, tirada bilaha waxaa laga xisaabinayaa qiimaha'),
      h('div', { class: 'two' }, fld('Imisa bilood', count), fld('Laga bilaabo', from)),
      h('p', { style: 'margin:0;display:grid;gap:4px' }, h('span', {}, 'Wadarta: ', total), covers),
      h('div', { class: 'two' }, fld('Habka', method), fld('Tixraaca', ref)),
      fld('Taariikhda la helay', date)),
    async onSubmit() {
      const { ms, dupe } = sync();
      if (dupe.length) throw new Error(`${dupe.map(monthLabel).join(', ')} horay ayaa loo bixiyay. Bedel bisha laga bilaabo.`);
      const r = ref.value.trim();
      const rows = ms.map((period, i) => ({
        campaign_id: campaignId, donor_name: m.full_name, donor_phone: m.phone, profile_id: m.profile_id,
        amount: m.monthly_amount, currency: m.currency, fund: 'Guud', method: method.value,
        reference: r ? (ms.length > 1 ? `${r} (${i + 1}/${ms.length})` : r) : null,
        received_on: date.value || today(), status: 'la helay', member_id: m.id, period,
        recorded_by: me.profile.id, note: `Xubinnimo ${monthLabel(period)}`,
      }));
      try { await write(supabase.from('contributions').insert(rows)); }
      catch (e) {
        if (/contributions_member_period_uidx|duplicate/i.test(e.message || '')) throw new Error('Mid ka mid ah bilahan horay ayaa loo diiwaan geliyay (qof kale ayaa laga yaabaa inuu hadda geliyay). Dib u cusboonaysii.');
        throw e;
      }
      toast(`${ms.length} bil ayaa la diiwaan geliyay`);
      await ctx.refresh();
    },
  });
}

/* ------------------------------------------------------------ matching */

export const activeMatch = (campaignId) => (store.matches || []).find((x) => x.campaign_id === campaignId && x.is_active);

/** Same rule as the database's match_used(): received, same currency, in window, not the sponsor's own payment. */
export function matchUsed(x) {
  const c = store.campaigns.find((k) => k.id === x.campaign_id);
  const gifts = store.contributions.filter((g) => g.campaign_id === x.campaign_id && g.status === 'la helay' && !g.match_id
    && g.currency === (c?.currency || 'USD') && g.received_on >= x.starts_on && (!x.ends_on || g.received_on <= x.ends_on));
  return Math.min(Number(x.cap), sum(gifts));
}

export function matchPanel(c, ctx) {
  const x = activeMatch(c.id);
  if (!x || !can.staff()) return null;
  const used = matchUsed(x);
  const paid = sum(store.contributions.filter((g) => g.match_id === x.id && g.status === 'la helay'));
  const ended = x.ends_on && x.ends_on < today();
  const full = used >= Number(x.cap);
  return h('div', { class: 'panel match-panel', style: 'margin-top:18px' },
    h('div', { class: 'panel-h' },
      h('div', {}, h('h2', {}, 'Isku-dhig · ', x.sponsor_name, ' ', x.is_anonymous ? tag('Qarsoodi', 'mute') : null),
        h('p', { text: `Tabaruc kasta waa la labanlaabayaa ilaa ${money(x.cap, c.currency)} · ${soDate(x.starts_on)}${x.ends_on ? ' – ' + soDate(x.ends_on) : ''}` })),
      h('div', { style: 'display:flex;gap:6px;flex-wrap:wrap' },
        can.record() ? btn('Deeq-bixiyuhu wuu bixiyay', 'ok', () => matchPaidForm(x, c, used - paid, ctx), { sm: true, icon: 'check', disabled: used - paid <= 0 }) : null,
        can.record() ? btn('', 'ghost', () => matchForm(x, c, ctx), { sm: true, icon: 'edit', title: 'Wax ka bedel' }) : null,
        can.record() ? btn('Xir', 'sec', () => confirmStep({
          title: 'Xir isku-dhigga?', submit: 'Xir',
          text: `Bogga dadweynaha kama muuqanayo. ${used - paid > 0 ? `Deeq-bixiyuhu weli wuxuu leeyahay ${money(used - paid, c.currency)} — diiwaan geli marka uu bixiyo.` : ''}`,
          async onConfirm() { await write(supabase.from('campaign_matches').update({ is_active: false }).eq('id', x.id)); toast('Waa la xiray'); await ctx.refresh(); },
        }), { sm: true }) : null)),
    h('div', { class: 'panel-pad' },
      h('div', { class: 'meter', role: 'meter', 'aria-valuemin': 0, 'aria-valuemax': x.cap, 'aria-valuenow': used, 'aria-label': 'Inta isku-dhigga la isticmaalay' },
        h('i', { style: `width:${Math.max(0.8, (used / x.cap) * 100)}%;background:var(--gold, #c2902f)` })),
      h('p', { class: 'hint', style: 'margin-top:8px' },
        `${money(used, c.currency)} la isticmaalay · ${money(Math.max(0, x.cap - used), c.currency)} hadhay · deeq-bixiyuhu wuxuu bixiyay ${money(paid, c.currency)}`,
        full ? ' — xadkii waa la gaaray' : '', ended ? ' — muddadii way dhammaatay' : '')));
}

export function matchForm(x, c, ctx) {
  const edit = !!x;
  const v = (k, d = '') => (edit && x[k] != null ? x[k] : d);
  const name = inp({ value: v('sponsor_name'), maxlength: 160 });
  const phone = inp({ type: 'tel', value: v('sponsor_phone'), maxlength: 32 });
  const cap = inp({ type: 'number', min: '1', step: '0.01', inputmode: 'decimal', value: v('cap') });
  const starts = inp({ type: 'date', value: v('starts_on', today()) });
  const ends = inp({ type: 'date', value: v('ends_on') });
  const anon = chk('Ha muujin magaca deeq-bixiyaha', 'Bogga dadweynaha wuxuu qorayaa "Deeq-bixiye aan magaciisa la sheegin".', v('is_anonymous', false));
  const note = ta({ value: v('note'), maxlength: 1000, rows: 2 });
  openDrawer({
    title: edit ? 'Wax ka bedel isku-dhigga' : 'Isku-dhig cusub', icon: 'people',
    sub: `${c.title} — deeq-bixiye ayaa ballan qaaday inuu labanlaabo tabaruc kasta ilaa xad. Bogga dadweynaha wuxuu muujinayaa inta hadhay.`,
    submit: edit ? 'Kaydi' : 'Bilow isku-dhigga',
    body: h('div', { style: 'display:grid;gap:15px' },
      h('div', { class: 'two' }, fld('Deeq-bixiyaha', name), fld('Taleefanka', phone, 'Qarsoodi')),
      fld(`Xadka (${c.currency})`, cap, 'Ugu badnaan inta uu labanlaabayo'),
      h('div', { class: 'two' }, fld('Laga bilaabo', starts), fld('Dhammaad', ends, 'Madhan = ilaa xadka la gaaro')),
      anon, fld('Qoraal', note)),
    async onSubmit() {
      const n = Number(cap.value);
      if (name.value.trim().length < 2) throw new Error('Geli magaca deeq-bixiyaha.');
      if (!(n > 0)) throw new Error('Geli xadka.');
      if (ends.value && ends.value < starts.value) throw new Error('Dhammaadku waa inuu ka dambeeyaa bilowga.');
      const row = { campaign_id: c.id, sponsor_name: name.value.trim(), sponsor_phone: phone.value.trim() || null, cap: n,
        starts_on: starts.value || today(), ends_on: ends.value || null, is_anonymous: anon.input.checked, note: note.value.trim() || null };
      if (edit) await write(supabase.from('campaign_matches').update(row).eq('id', x.id));
      else await write(supabase.from('campaign_matches').insert({ ...row, created_by: me.profile.id }));
      toast(edit ? 'Waa la kaydiyay' : 'Isku-dhigga waa la bilaabay — bogga dadweynaha ayuu ka muuqdaa');
      await ctx.refresh();
    },
  });
}

function matchPaidForm(x, c, owed, ctx) {
  const amount = inp({ type: 'number', min: '0.01', step: '0.01', value: owed.toFixed(2), inputmode: 'decimal' });
  const method = sel(METHODS, 'EVC Plus');
  const ref = inp({ maxlength: 120 });
  const date = inp({ type: 'date', value: today(), max: today() });
  openDrawer({
    title: 'Deeq-bixiyaha isku-dhigga wuu bixiyay',
    sub: `${x.sponsor_name} · lagu leeyahay ${money(owed, c.currency)}. Waxaa loo diiwaan gelinayaa si aan isaga laftiisa loo labanlaabin.`,
    submit: 'Diiwaan geli',
    body: h('div', { style: 'display:grid;gap:15px' },
      h('div', { class: 'two' }, fld('Qiimaha', amount), fld('Habka', method)),
      h('div', { class: 'two' }, fld('Tixraaca', ref), fld('Taariikhda', date))),
    async onSubmit() {
      const n = Number(amount.value);
      if (!(n > 0)) throw new Error('Geli qiimaha.');
      await write(supabase.from('contributions').insert({
        campaign_id: c.id, donor_name: x.sponsor_name, donor_phone: x.sponsor_phone, is_anonymous: x.is_anonymous,
        amount: n, currency: c.currency, fund: 'Guud', method: method.value, reference: ref.value.trim() || null,
        received_on: date.value || today(), status: 'la helay', match_id: x.id, recorded_by: me.profile.id,
        note: 'Isku-dhig (labanlaabid)',
      }));
      toast('Waa la diiwaan geliyay');
      await ctx.refresh();
    },
  });
}
