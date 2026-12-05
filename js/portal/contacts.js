/**
 * Fiqi Group portal — who was contacted, and when (public.donor_contacts).
 *
 * Every button that writes to a donor or member on WhatsApp records the contact
 * through log_contact(), so the next person sees "sent yesterday · Faadumo"
 * instead of sending it again, and the portal can list the receipts nobody has
 * sent. WhatsApp can't tell us a message really went: pressing the button
 * counts, and "Calaamadi" marks one sent another way (SMS, in person). The app's
 * own reminders (dues on the 1st, pledges when due) show here as "App-ka".
 *
 * Links go to the donor's number in international form (intlPhone): wa.me
 * opens nothing for a number written 061…
 */
import { h, icon, ago } from './ui.js';
import { supabase, store, can } from './data.js';
import { intlPhone } from './views-cases.js';

/** The last nine digits, the same key the database and the donors page use. */
export const phoneKey = (phone) => {
  const d = String(phone || '').replace(/\D/g, '');
  return d.length >= 7 ? d.slice(-9) : null;
};

export const waHref = (phone, text, country) => `https://wa.me/${intlPhone(phone, country) || ''}?text=${encodeURIComponent(text)}`;

/** Record a contact; the store gets the row at once, so the "sent" line shows on the next render. */
export async function logContact(kind, { contribution = null, member = null, phone = null, channel = 'whatsapp' } = {}) {
  if (!can.record()) return null;
  const { data, error } = await supabase.rpc('log_contact', {
    p_kind: kind, p_contribution: contribution, p_member: member, p_phone: phone, p_channel: channel,
  });
  if (error) { console.warn('[fiqi] contact not recorded:', error.message); return null; }
  if (data && !store.contacts.some((x) => x.id === data.id)) store.contacts.unshift(data);
  return data;
}

const latest = (pred) => store.contacts.filter(pred).sort((a, b) => String(b.at).localeCompare(String(a.at)))[0] || null;
export const receiptSent = (c) => latest((x) => x.kind === 'rasiid' && x.contribution_id === c.id);
export const pledgeReminded = (c) => latest((x) => x.kind === 'ballanqaad' && x.contribution_id === c.id);
export const duesReminded = (m) => latest((x) => x.kind === 'xubinnimo' && x.member_id === m.id);
export const donorContacted = (phone) => { const k = phoneKey(phone); return k ? latest((x) => x.phone_key === k) : null; };

const WHO = (x) => (x.channel === 'app' ? 'App-ka' : (x.by_name || '').split(' ')[0]);
const KIND = { rasiid: 'Rasiid', ballanqaad: 'Xasuusin', xubinnimo: 'Xasuusin', mahadsanid: 'Mahadnaq', war: 'War' };

/** "Rasiid la diray 2 maalmood kahor · Faadumo" — or null. */
export function contactNote(x, verb = null) {
  if (!x) return null;
  return h('span', { class: 'sub', style: 'display:block;color:var(--app-mute);font-size:12.5px', title: new Date(x.at).toLocaleString('en-GB') },
    icon('check', 12), ` ${verb || KIND[x.kind] || 'Xiriir'} ${ago(x.at)} · ${WHO(x)}${x.channel === 'kale' ? ' (gacan)' : ''}`);
}

/**
 * A WhatsApp link that records the contact when pressed. Inside a clickable row,
 * the press doesn't also open the row.
 */
export function waButton({ phone, country, text, kind, contribution = null, member = null, label, cls = 'b b-sec b-sm', ic = 'send', title, ctx }) {
  return h('a', {
    class: cls, target: '_blank', rel: 'noopener', title: title || label || 'WhatsApp', href: waHref(phone, text, country),
    on: { click: (e) => { e.stopPropagation(); logContact(kind, { contribution, member, phone }).then((r) => { if (r) ctx?.rerenderSoft?.(); }); } },
  }, icon(ic, 15), label || null);
}

/** Mark as sent another way (SMS, in person). */
export function markButton({ kind, contribution = null, member = null, phone = null, ctx, label = 'Calaamadi' }) {
  return h('button', {
    type: 'button', class: 'b b-ghost b-sm', title: 'Waxaan u diray si kale (SMS, gacan)',
    on: { click: async (e) => { e.stopPropagation(); const r = await logContact(kind, { contribution, member, phone, channel: 'kale' }); if (r) ctx?.rerenderSoft?.(); } },
  }, icon('check', 14), label);
}

/**
 * Receipts a donor hasn't been sent: gifts recorded by hand (online donors see
 * theirs at once) in the last 60 days, with a phone number to send to.
 */
export function unsentReceipts() {
  const since = new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10);
  return store.contributions.filter((c) => c.status === 'la helay' && (c.source || 'gacan') === 'gacan' && c.receipt_token
    && phoneKey(c.donor_phone) && String(c.received_on) >= since && !receiptSent(c));
}

/** The receipt message, shared by the receipt drawer and the "not sent" lists. */
export function receiptText(c, money) {
  const url = `${location.href.replace(/maamulka\.html.*$/, '')}rasiid.html?r=${c.receipt_token}`;
  return { url, text: `Asc ${c.donor_name}, mahadsanid. Rasiidka tabarucaaga ${money(c.amount, c.currency)}: ${url} — ${store.settings?.org_name || 'Fiqi Group'}` };
}
