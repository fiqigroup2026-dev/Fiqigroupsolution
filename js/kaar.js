/**
 * Fiqi Group — back from Stripe's checkout page (kaar.html?ref=…&olole=…).
 * The gift is recorded by the signed webhook, not by this page: here we only
 * ask kaar-bixi for the state of our reference (every 3 s for up to a
 * minute) and show the receipt, or say it is still on its way. People who
 * came from the app get a button back into it.
 */
import { supabase } from './supabase-client.js';
import { rememberReceipt } from './my-receipts.js';

const box = document.getElementById('kr');
const q = new URLSearchParams(location.search);
const ref = q.get('ref') || '';
const slug = q.get('olole') || '';
const cancelled = q.get('jooji') === '1';

function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (/^(aria|data)-/.test(k)) { if (v != null && v !== false) n.setAttribute(k, String(v)); } // attributes, not properties
    else n[k] = v;
  }
  for (const k of kids.flat()) if (k != null && k !== false) n.append(k);
  return n;
}
const money = (n) => `$${Number(n).toLocaleString('en-US', { minimumFractionDigits: Number(n) % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
const back = () => el('div', { className: 'acts' },
  slug ? el('a', { className: 'btn', href: `olole.html?olole=${encodeURIComponent(slug)}`, textContent: 'Ku noqo mashruuca' }) : null,
  el('a', { className: 'btn', href: `fiqigroup://saamayn`, textContent: 'Fur app-ka' }));

function show(kind, title, text, extra) {
  box.replaceChildren(
    el('img', { src: 'assets/img/mark.png', alt: 'Fiqi Group' }),
    kind === 'ok' ? el('div', { className: 'tick', textContent: '✓', ariaHidden: 'true' }) : kind === 'wait' ? el('div', { className: 'wait', ariaHidden: 'true' }) : null,
    el('h1', { textContent: title }),
    el('p', { textContent: text }),
    extra || null,
    back());
}

async function status() {
  const { data, error } = await supabase.functions.invoke('kaar-bixi', { body: { action: 'status', reference: ref } });
  if (error) return null;
  return data;
}

(async () => {
  if (!/^[A-Za-z0-9._-]{8,50}$/.test(ref)) return show('no', 'Tixraac lama helin', 'Xiriirkan ma laha tixraac lacag-bixin.');
  if (cancelled) return show('no', 'Lacag lama bixin', 'Waad ka noqotay bogga lacag-bixinta — waxba lagaama jarin. Mar kale ayaad isku dayi kartaa.');
  for (let i = 0; i < 20; i++) {
    const s = await status();
    if (s && (s.state === 'paid' || s.state === 'active')) {
      if (s.receipt_token) rememberReceipt(s.receipt_token); // for the year's giving statement
      const receipt = s.receipt_token ? el('div', { className: 'acts' }, el('a', { className: 'btn pri', href: `rasiid.html?r=${encodeURIComponent(s.receipt_token)}`, textContent: 'Fur rasiidkaaga' })) : null;
      return show('ok', 'Mahadsanid',
        s.monthly ? `${money(s.amount)} bil walba — deeqdaada joogtada ah way bilaabatay. Rasiid ayaa bil kasta la diiwaan gelinayaa.` : `${money(s.amount)} ayaa la helay. Alle ha ka aqbalo.`,
        receipt || el('small', { textContent: 'Rasiidku wuxuu soo muuqanayaa daqiiqad gudaheed — Stripe sidoo kale iimayl ayuu kuu soo diray.' }));
    }
    if (s && ['expired', 'failed', 'cancelled'].includes(s.state)) return show('no', 'Lacag lama bixin', 'Lacag-bixintu ma dhammaystirmin — waxba lagaama jarin.');
    if (i === 0) show('wait', 'Waa la hubinayaa…', 'Fadlan sug — waxaan Stripe ka sugaynaa xaqiijinta.');
    await new Promise((r) => setTimeout(r, 3000));
  }
  show('wait', 'Weli waa la sugayaa', 'Haddii lacag lagaa jaray, waa la diiwaan gelin doonaa marka Stripe xaqiijiyo — looma baahna inaad mar kale bixiso.');
})();
