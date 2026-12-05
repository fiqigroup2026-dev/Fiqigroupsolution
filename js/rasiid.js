/**
 * Fiqi Group — a donor's receipt (rasiid.html?r=<token>).
 *
 * Reads through the public receipt() function, which needs the unguessable
 * token in the link: the receipt number alone opens nothing. The function
 * never returns the donor's phone, hides the name of an anonymous gift, and
 * gives only the last four characters of the payment reference.
 *
 * The donor's browser remembers the receipt (js/my-receipts.js) so the year's
 * giving statement can be made without an account. A staff member opening a
 * donor's receipt from the portal is not that donor, so their browser doesn't.
 */
import { supabase } from './supabase-client.js';
import { rememberReceipt } from './my-receipts.js';

const $ = (id) => document.getElementById(id);
const MONTHS = ['Jannaayo', 'Febraayo', 'Maarso', 'Abriil', 'Maajo', 'Juun', 'Luuliyo', 'Agoosto', 'Sebtembar', 'Oktoobar', 'Nofembar', 'Diseembar'];
const soDate = (iso) => { const [y, m, d] = String(iso).split('-').map(Number); return y ? `${d} ${MONTHS[m - 1]} ${y}` : iso; };
const money = (n, c) => { const s = Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); return c === 'SOS' ? `${s} SOS` : `$${s}`; };
const FUND = { Guud: 'Guud', Zakada: 'Zakada', Sadaqo: 'Sadaqo', Gaar: 'Gaar (loo qoondeeyay)' };

function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (/^(aria|data)-/.test(k)) { if (v != null && v !== false) n.setAttribute(k, String(v)); } // attributes, not properties
    else n[k] = v;
  }
  for (const k of kids) if (k != null) n.append(k);
  return n;
}

/** Staff open donors' receipts from the portal: those aren't theirs to keep. */
async function isStaff() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return false;
  const { data } = await supabase.from('profiles').select('role').eq('id', session.user.id).maybeSingle();
  return ['maamule', 'xisaabiye', 'guddi'].includes(data?.role);
}

async function showStatementLink(token, year) {
  if (await isStaff().catch(() => true)) return;
  rememberReceipt(token);
  const a = $('stmtLink');
  a.href = `bayaan.html?sannad=${year}`;
  a.textContent = `Bayaanka sannadka ${year}`;
  a.hidden = false;
}

function state(text) {
  $('view').replaceChildren(el('div', { className: 'rc-state' },
    el('h1', { textContent: 'Rasiidkan lama helin', style: 'font-size:24px;margin-bottom:10px' }),
    el('p', { textContent: text })));
}

(async () => {
  const token = new URLSearchParams(location.search).get('r') || '';
  if (!/^[0-9a-f-]{36}$/i.test(token)) { state('Xiriirku ma dhammaystirna. Hubi inaad koobiyeysay xiriirka oo dhan.'); return; }

  const { data, error } = await supabase.rpc('receipt', { p_token: token });
  if (error) { state('Rasiidka lama soo dejin karin hadda. Isku day mar kale.'); return; }
  const r = Array.isArray(data) ? data[0] : data;
  if (!r) { state('Rasiidkan ma jiro, ama tabaruca weli lama xaqiijin.'); return; }

  document.title = `Rasiid ${r.receipt_no} — ${r.org_name || 'Fiqi Group'}`;
  const row = (k, v) => (v ? el('div', {}, el('span', { textContent: k }), el('span', { textContent: v })) : null);

  $('view').replaceChildren(
    el('div', { className: 'rc-top' },
      el('div', { className: 'rc-brand' },
        el('img', { src: 'assets/img/mark-wide.png', alt: '' }),
        el('div', {}, el('b', { textContent: r.org_name || 'Fiqi Group' }), el('small', { textContent: r.org_address || '' }))),
      el('div', { className: 'rc-no' }, el('small', { textContent: 'Rasiid' }), el('b', { textContent: r.receipt_no }))),
    el('div', { className: 'rc-amt' },
      el('small', { textContent: 'Waxaa la helay' }),
      el('b', { textContent: money(r.amount, r.currency) })),
    el('div', { className: 'rc-rows' },
      row('Bixiyaha', r.is_anonymous ? 'Bixiye qarsoodi ah' : r.donor_name),
      r.dedication_name ? row(r.dedication_kind === 'xus' ? 'Xuska' : r.dedication_kind === 'qurbaan' ? 'Qurbaanka' : 'Sharafta', r.dedication_name) : null,
      row('Ololaha', r.campaign_title),
      row('Sanduuqa', FUND[r.fund] || r.fund),
      row('Habka', r.method),
      row('Tixraaca', r.reference_tail ? `••••${r.reference_tail}` : null),
      row('Taariikhda', soDate(r.received_on)),
      row('Waxaa diiwaan geliyay', r.recorded_by)),
    el('div', { className: 'rc-foot' },
      'Mahadsanid. Lacagtan waxaa lagu diiwaan geliyay diiwaanka xisaabtanka ee ',
      el('b', { textContent: r.org_name || 'Fiqi Group' }),
      '. Kharash kasta oo laga bixiyo waxaa ansixiya xubin guddi oo aan ahayn qofka diiwaan geliyay.',
      r.org_phone ? el('div', { textContent: `Su'aal: ${r.org_phone}`, style: 'margin-top:6px' }) : null));

  $('act').hidden = false;
  showStatementLink(token, String(r.received_on).slice(0, 4));
  $('printBtn').addEventListener('click', () => window.print());
  if (r.campaign_public && r.campaign_slug) {
    const a = $('campLink');
    a.href = `olole.html?olole=${encodeURIComponent(r.campaign_slug)}`;
    a.hidden = false;
  }
})();
