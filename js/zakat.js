/**
 * Fiqi Group — zakat calculator (Taageer page).
 *
 * Benchmarked on the calculators Muslim giving platforms put next to their
 * zakat campaigns: add up zakatable wealth, subtract debts due now, compare
 * with the nisab (85 g of gold), and 2.5% is due. Then give it, straight to a
 * campaign the committee has marked as zakat-eligible, into the separate
 * Zakada fund.
 *
 * The nisab is entered by the administrator in Dejinta (gold prices move);
 * if it is not set, the calculator asks for today's gold price per gram.
 * Nothing typed here is sent anywhere.
 */
import { icon } from './icons.js';
import { supabase } from './supabase-client.js';
import { money, soDate } from './auth.js';

const GOLD_GRAMS = 85;
const RATE = 0.025;

const el = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (/^(aria|data)-/.test(k)) { if (v != null && v !== false) n.setAttribute(k, String(v)); } // attributes, not properties
    else n[k] = v;
  }
  for (const k of kids.flat()) if (k != null) n.append(k);
  return n;
};
const num = (v) => { const n = Number(String(v).replace(/[, ]/g, '')); return Number.isFinite(n) && n > 0 ? n : 0; };

const FIELDS = [
  ['cash', 'Lacag caddaan, bangi iyo mobile (EVC, Zaad, Sahal…)', 'Wixii aad hadda haysato'],
  ['gold', 'Dahab iyo lacag (qiimaha maanta)', 'Aan ahayn dahabka la xirto ee caadiga ah, haddii aad raacdo madhabka sidaas qaba'],
  ['trade', 'Alaabta ganacsiga', 'Qiimaha iibka ee alaabta loo hayo iib'],
  ['owed', 'Lacag lagu leeyahay oo la filayo', 'Deyn aad hubto in lagu soo celin doono'],
  ['invest', 'Saamiyo iyo maalgashi kale', 'Qiimaha suuqa ee qaybta zakada leh'],
];

async function boot() {
  const box = document.getElementById('zakat-calc');
  if (!box) return;

  const [settings, camps] = await Promise.all([
    supabase.from('org_settings').select('nisab_usd, nisab_updated_on, online_payments_enabled').eq('id', 1).maybeSingle(),
    supabase.from('campaigns').select('slug, title, status, summary').eq('zakat_eligible', true).eq('is_published', true).eq('status', 'furan').order('created_at', { ascending: false }).limit(6),
  ]);
  const s = settings.data || {};
  const zakatCamps = camps.data || [];
  const online = Boolean(s.online_payments_enabled);

  const inputs = {};
  const fieldNodes = FIELDS.map(([k, label, hint]) => {
    inputs[k] = el('input', { type: 'text', inputMode: 'decimal', placeholder: '0', autocomplete: 'off', id: `zk-${k}` });
    return el('label', { className: 'zk-f', htmlFor: `zk-${k}` },
      el('span', { className: 'zk-l', textContent: label }),
      el('span', { className: 'zk-in' }, el('i', { textContent: '$' }), inputs[k]),
      el('small', { textContent: hint }));
  });
  inputs.debt = el('input', { type: 'text', inputMode: 'decimal', placeholder: '0', autocomplete: 'off', id: 'zk-debt' });
  const debtNode = el('label', { className: 'zk-f zk-minus', htmlFor: 'zk-debt' },
    el('span', { className: 'zk-l', textContent: 'Ka jar: deymaha hadda lagaa rabo' }),
    el('span', { className: 'zk-in' }, el('i', { textContent: '−$' }), inputs.debt),
    el('small', { textContent: 'Kirada, biilasha iyo deynta waqtigeedu yimid — ma aha deynta muddada dheer oo dhan' }));

  // nisab: the admin's figure, or the visitor's gold price
  const goldPrice = el('input', { type: 'text', inputMode: 'decimal', placeholder: 'tusaale 100', id: 'zk-goldprice' });
  const nisabNode = s.nisab_usd
    ? el('p', { className: 'zk-nisab' }, 'Nisaabka: ', el('b', { textContent: money(s.nisab_usd) }),
        document.createTextNode(` (${GOLD_GRAMS}g dahab${s.nisab_updated_on ? `, ${soDate(s.nisab_updated_on)}` : ''})`))
    : el('label', { className: 'zk-f', htmlFor: 'zk-goldprice' },
        el('span', { className: 'zk-l', textContent: 'Qiimaha dahabka garaamkii maanta (USD)' }),
        el('span', { className: 'zk-in' }, el('i', { textContent: '$' }), goldPrice),
        el('small', { textContent: `Nisaabku waa ${GOLD_GRAMS} garaam oo dahab ah. Ka eeg qiimaha suuqa ama dahab-iibiyaha.` }));

  const hawl = el('input', { type: 'checkbox', id: 'zk-hawl', checked: true });

  // result
  const outTotal = el('b', {});
  const outNisab = el('b', {});
  const outDue = el('strong', { className: 'zk-due' });
  const outNote = el('p', { className: 'zk-note' });
  const giveBox = el('div', { className: 'zk-give' });

  function giveLinks(amount) {
    if (!zakatCamps.length) {
      return [el('p', { className: 'zk-note', textContent: 'Weli olole zakada qaata lama daabicin. Waxaad zakadaada ku diri kartaa lambarrada kor ku qoran — xusuuso inaad sheegto "zakada" si sanduuqa saxda ah loo geliyo.' }),
        el('a', { className: 'zk-btn zk-btn-sec', href: '#siyaabaha', textContent: 'Eeg lambarrada lacag-bixinta' })];
    }
    return [el('p', { className: 'zk-give-h', textContent: online ? 'Ku bixi zakadaada hadda:' : 'Ololeyaasha zakada qaata:' }),
      zakatCamps.map((c) => el('a', {
        className: 'zk-camp',
        href: `olole.html?olole=${encodeURIComponent(c.slug)}${online && amount >= 1 ? `&bixi=1&sanduuq=Zakada&lacag=${Math.min(2000, Math.ceil(amount))}` : ''}`,
      }, el('span', {}, el('b', { textContent: c.title }), c.summary ? el('small', { textContent: c.summary }) : null),
        el('em', {}, document.createTextNode(online && amount >= 1 ? `Bixi ${money(Math.min(2000, Math.ceil(amount)))} ` : 'Fur '), icon('arrow', 15))))];
  }

  function calc() {
    const assets = FIELDS.reduce((t, [k]) => t + num(inputs[k].value), 0);
    const net = Math.max(0, assets - num(inputs.debt.value));
    const nisab = s.nisab_usd ? Number(s.nisab_usd) : num(goldPrice.value) * GOLD_GRAMS;
    outTotal.textContent = money(net);
    outNisab.textContent = nisab ? money(nisab) : '—';
    giveBox.replaceChildren();
    if (!assets) {
      outDue.textContent = '—';
      outNote.textContent = 'Geli hantidaada si aad u aragto zakada.';
      return;
    }
    if (!nisab) {
      outDue.textContent = '—';
      outNote.textContent = 'Geli qiimaha dahabka si loo ogaado nisaabka.';
      return;
    }
    if (net < nisab) {
      outDue.textContent = money(0);
      outNote.textContent = `Hantidaadu kama gaarin nisaabka (${money(nisab)}) — zakadu kuguma waajibin hadda. Sadaqo waa la qaataa mar walba.`;
      return;
    }
    if (!hawl.checked) {
      outDue.textContent = money(0);
      outNote.textContent = 'Zakadu waxay waajibtaa marka hantidu kaa haysay sannad hijri ah oo buuxa (xawl).';
      return;
    }
    const due = Math.round(net * RATE * 100) / 100;
    outDue.textContent = money(due);
    outNote.textContent = due > 2000 ? 'Online waxaa hal mar lagu bixin karaa ilaa $2,000 — inta kale qaybi ama isticmaal lambarrada.' : '2.5% hantida zakada leh.';
    giveBox.replaceChildren(...giveLinks(due));
  }

  for (const i of [...Object.values(inputs), goldPrice]) i.addEventListener('input', calc);
  hawl.addEventListener('change', calc);

  box.replaceChildren(
    el('div', { className: 'zk-form' },
      el('div', { className: 'zk-fields' }, fieldNodes, debtNode),
      el('div', { className: 'zk-extra' },
        nisabNode,
        el('label', { className: 'zk-check', htmlFor: 'zk-hawl' }, hawl, el('span', { textContent: 'Hantidan waxay i haysay sannad hijri ah (xawl)' })))),
    el('aside', { className: 'zk-out', 'aria-live': 'polite' },
      el('dl', {},
        el('dt', { textContent: 'Hantida zakada leh' }), el('dd', {}, outTotal),
        el('dt', { textContent: 'Nisaabka' }), el('dd', {}, outNisab)),
      el('p', { className: 'zk-due-l', textContent: 'Zakadaada' }),
      outDue, outNote, giveBox,
      el('p', { className: 'zk-fine', textContent: 'Xisaabiye tilmaan ah. Xaaladaha adag (dahabka la xirto, hanti wadaag, deyn dheer) culimada la tasho. Waxa aad halkan geliso meelna looma diro.' })));
  calc();
}

boot().catch((e) => console.error('[fiqi] zakat:', e));
