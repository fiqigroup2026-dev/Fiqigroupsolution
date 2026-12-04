/**
 * Fiqi Group portal — changing where the public's money goes.
 *
 * The payment numbers (EVC Plus, Zaad, Sahal, eDahab, hawala, bank, and each
 * country's payment methods) change only through a request that a second
 * administrator approves; the database refuses a direct edit. Every
 * administrator of that place is emailed, the one who asked included, and
 * the public sees the old numbers until it is approved. With no other
 * administrator, the change applies at once and is still announced.
 * See supabase/migrations/20261217090000_payment_guard_and_exports.sql.
 */
import { h, btn, tag, fld, ta, ago, toast, openDrawer } from './ui.js';
import { supabase, store, me, can, write, personName, countryName } from './data.js';

export const PAY_FIELDS = ['evc_number', 'zaad_number', 'sahal_number', 'edahab_number', 'hawala_details', 'bank_details'];
const LABEL = {
  evc_number: 'EVC Plus', zaad_number: 'Zaad', sahal_number: 'Sahal', edahab_number: 'eDahab',
  hawala_details: 'Hawaala', bank_details: 'Bangi', payment_methods: 'Hababka lacag-bixinta',
};

const placeName = (target) => (target === 'org' ? 'Xafiiska dhexe' : countryName(target) || target);
const show = (v) => (Array.isArray(v) ? (v.length ? v.map((m) => `${m.name}: ${m.details}`).join(' · ') : 'madhan') : (v == null || v === '' ? 'madhan' : String(v)));

/** Open requests, for one place or all. */
export const openPayChanges = (target) => (store.payChanges || []).filter((r) => r.status === 'sugaya' && (!target || r.target === target));
/** The ones waiting for me to decide (not my own). */
export const payChangesForMe = () => (can.admin() ? openPayChanges().filter((r) => r.requested_by !== me.profile?.id) : []);

/**
 * Ask for a change. `changes`: only the payment fields (others save as
 * before). Says what happened in words; returns the status.
 */
export async function requestPayChange(target, changes) {
  const res = await write(supabase.rpc('request_payment_change', { p_target: target, p_changes: changes }));
  if (res?.status === 'sugaya') toast('Codsiga waa la diray — maamule kale ayaa ansixinaya. Ilaa markaas dadweynuhu waxay arkaan lambarradii hore.');
  else if (res?.status === 'la ansixiyay') toast('Waa la beddelay. Maamule kale ma jiro, sidaas darteed isla markiiba wuu dhaqan galay — maamulayaasha waa loo diray iimayl.');
  return res?.status || 'same';
}

/** One request, with what it changes, who asked, and what I can do about it. */
export function payChangeCard(r, ctx) {
  const mine = r.requested_by === me.profile?.id;
  return h('div', { class: 'paychg', role: 'group', 'aria-label': `Codsi beddel lambarro: ${placeName(r.target)}` },
    h('div', { class: 'paychg-h' },
      tag('Sugaya maamule labaad', 'warn'),
      h('b', { text: placeName(r.target) }),
      h('small', { text: `${personName(r.requested_by)} · ${ago(r.created_at)}` })),
    h('dl', { class: 'paychg-l' }, Object.keys(r.changes || {}).flatMap((k) => [
      h('dt', { text: LABEL[k] || k }),
      h('dd', {}, h('s', { text: show(r.before?.[k]) }), h('span', { 'aria-hidden': 'true', text: ' → ' }), h('b', { text: show(r.changes[k]) })),
    ])),
    h('div', { class: 'paychg-a' },
      mine
        ? [h('small', { text: 'Adigaa codsaday — maamule kale ayaa go’aaminaya.' }), btn('Jooji codsiga', 'sec', () => withdraw(r, ctx), { sm: true, icon: 'x' })]
        : [btn('Ansixi', 'ok', () => decidePayChange(r, true, ctx), { sm: true, icon: 'check' }), btn('Diid', 'bad', () => decidePayChange(r, false, ctx), { sm: true, icon: 'x' })]));
}

function decidePayChange(r, ok, ctx) {
  const note = ta({ maxlength: 300, rows: 3, placeholder: ok ? 'Tusaale: Waan wacay Cali, $1 ayaan ku tijaabiyay' : 'Sababta' });
  openDrawer({
    title: ok ? 'Ansixi lambarrada cusub' : 'Diid codsiga', sub: placeName(r.target), size: 'sm',
    submit: ok ? 'Ansixi' : 'Diid', danger: !ok, icon: ok ? 'check' : 'x',
    body: h('div', { style: 'display:grid;gap:14px' },
      ok ? h('p', { class: 'note', text: `Markaad ansixiso, bogga dadweynaha iyo app-ku isla markiiba waxay muujinayaan lambarrada cusub, lacagtana halkaas ayay u socon doontaa. Ka hor: wac ${personName(r.requested_by)} oo lambarka cusub ku tijaabi lacag yar.` } ) : null,
      payChangeSummary(r),
      fld(ok ? 'Qoraal (ikhtiyaari)' : 'Sababta (ikhtiyaari)', note)),
    async onSubmit() {
      const d = await write(supabase.rpc('decide_payment_change', { p_id: r.id, p_ok: ok, p_note: note.value.trim() || null }));
      if (d === 'duugoobay') toast('Lambarradu way isbeddeleen tan iyo markii la codsaday — waxba lama beddelin. Codsi cusub ha la sameeyo.');
      else toast(ok ? 'Waa la ansixiyay — lambarrada cusub hadda way muuqdaan' : 'Codsiga waa la diiday');
      await ctx.refresh();
    },
  });
}

function withdraw(r, ctx) {
  openDrawer({
    title: 'Jooji codsiga', sub: placeName(r.target), size: 'sm', submit: 'Jooji', danger: true, icon: 'x',
    body: h('div', { style: 'display:grid;gap:14px' }, payChangeSummary(r), h('p', { class: 'note note-plain', text: 'Lambarrada hadda jira ayaa sii jira.' })),
    async onSubmit() {
      await write(supabase.rpc('cancel_payment_change', { p_id: r.id }));
      toast('Codsiga waa la joojiyay');
      await ctx.refresh();
    },
  });
}

const payChangeSummary = (r) => h('dl', { class: 'paychg-l' }, Object.keys(r.changes || {}).flatMap((k) => [
  h('dt', { text: LABEL[k] || k }),
  h('dd', {}, h('s', { text: show(r.before?.[k]) }), h('span', { 'aria-hidden': 'true', text: ' → ' }), h('b', { text: show(r.changes[k]) })),
]));

/** Shown above a payment form: what is waiting for this place. */
export function pendingNotice(target, ctx) {
  const open = openPayChanges(target);
  return open.length ? h('div', { style: 'display:grid;gap:10px;margin-bottom:16px' }, open.map((r) => payChangeCard(r, ctx))) : null;
}
