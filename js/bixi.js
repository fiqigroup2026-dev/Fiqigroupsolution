/**
 * Fiqi Group — "Bixi hadda": a donor pays from their own mobile wallet
 * (EVC Plus, Zaad, Sahal) through WaafiPay, without leaving the page.
 *
 * The browser never sees a WaafiPay key. It sends the gift details to the
 * waafi-bixi Edge Function, which records the attempt, asks WaafiPay to put
 * a PIN prompt on the donor's phone, and — only once WaafiPay approves —
 * writes the contribution. The public totals then include it like any other.
 *
 * Shown only when an administrator has switched online payments on.
 *
 * Card / Apple Pay / Google Pay (when card payments are on): the same form,
 * without the phone — once or every month; kaar-bixi gives a Stripe checkout
 * link and the browser goes there (kaar.html brings the donor back with the
 * receipt). The card is never typed into this site.
 */
import { icon } from './icons.js';
import { supabase } from './supabase-client.js';
import { money } from './auth.js';
import { rememberReceipt } from './my-receipts.js';

const PRESETS = [10, 25, 50, 100];
const FUNDS = [
  ['Guud', 'Guud', 'Halka ugu baahida badan'],
  ['Sadaqo', 'Sadaqo', 'Sadaqo ikhtiyaari ah'],
  ['Zakada', 'Zakaat', 'Sanduuq gooni ah, siddeedda qaybood oo keliya'],
];
const POLL_MS = 4000;
const GIVE_UP_MS = 3 * 60_000;

const el = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (/^(aria|data)-/.test(k)) { if (v != null && v !== false) n.setAttribute(k, String(v)); } // attributes, not properties
    else n[k] = v;
  }
  for (const k of kids.flat()) if (k != null) n.append(k);
  return n;
};

/** Mirrors the server's rule so mistakes show before anything is sent. */
function normalizePhone(input) {
  let d = String(input || '').replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('252')) d = d.slice(3);
  if (d.startsWith('0')) d = d.slice(1);
  return /^[1-9][0-9]{8}$/.test(d) ? d : null;
}
function walletName(d) {
  const p = d.slice(0, 2);
  if (p === '61' || p === '77') return 'EVC Plus';
  if (p === '63') return 'Zaad';
  if (p === '90') return 'Sahal';
  return null;
}
const pretty = (d) => `+252 ${d.slice(0, 2)} ${d.slice(2, 5)} ${d.slice(5)}`;
const masked = (d) => `+252 ${d.slice(0, 2)} ••• ${d.slice(-4)}`;

async function call(body) {
  const { data, error } = await supabase.functions.invoke('waafi-bixi', { body });
  if (error) {
    let msg = '';
    try { msg = (await error.context.json()).error; } catch { /* not JSON */ }
    if (!msg && error.context?.status === 404) msg = 'Adeegga lacag-bixinta weli lama daabicin.';
    const e = new Error(msg || 'Xiriirka lama helin. Hubi internetkaaga oo isku day mar kale.');
    // No reply at all: the attempt may have been recorded and the PIN sent.
    e.offline = !error.context;
    throw e;
  }
  return data;
}

/**
 * Open the payment dialog for one campaign.
 * @param {{campaign_id:string,title:string,currency:string}} c
 * @param {{note?:string, onPaid?:()=>void}} opts
 */
export function openGive(c, opts = {}) {
  const dlg = el('dialog', { className: 'gv', 'aria-labelledby': 'gv-title' });
  const body = el('div', { className: 'gv-body' });
  const close = el('button', { type: 'button', className: 'gv-x', 'aria-label': 'Xir', onclick: () => dlg.close() }, icon('close', 18));
  dlg.append(close, body);
  document.body.append(dlg);
  dlg.addEventListener('close', () => { stop = true; dlg.remove(); });
  let stop = false;

  const funds = FUNDS.filter(([k]) => k !== 'Zakada' || c.zakat_eligible);
  // A campaign can say what each amount does; those amounts become the buttons.
  const impact = (Array.isArray(c.impact) ? c.impact : []).map((x) => ({ amount: Number(x.amount), label: String(x.label || '') }))
    .filter((x) => x.amount >= 1 && x.amount <= 2000 && x.label).sort((a, b) => a.amount - b.amount).slice(0, 4);
  const presets = impact.length ? impact.map((x) => x.amount) : PRESETS;
  const impactFor = (v) => impact.find((x) => x.amount === v)?.label || '';
  const amt0 = Number(opts.amount);
  const state = {
    amount: amt0 >= 1 && amt0 <= 2000 ? Math.round(amt0 * 100) / 100 : (presets[1] ?? presets[0]),
    fund: funds.some(([k]) => k === opts.fund) ? opts.fund : 'Guud',
    name: '', anon: false, phone: '',
    ded: false, dedKind: 'xus', dedName: '',
    // mobile money first in Somalia; card first elsewhere (opts.preferCard)
    method: opts.online === false || (opts.card && opts.preferCard) ? 'kaar' : 'mobile',
    monthly: false, email: '',
  };

  /* ------------------------------------------------------------ form */
  function form(errorText) {
    const amountOut = el('b', {});
    const submit = el('button', { type: 'submit', className: 'gv-pay' });
    const err = el('p', { className: 'gv-err', role: 'alert', textContent: errorText || '' });
    const custom = el('input', {
      type: 'number', inputMode: 'decimal', min: '1', max: '2000', step: '1', placeholder: 'Qiime kale',
      className: 'gv-custom', 'aria-label': 'Qiime kale (USD)',
      value: presets.includes(state.amount) ? '' : String(state.amount),
    });
    const impactOut = el('p', { className: 'gv-impact', 'aria-live': 'polite' });
    const chips = presets.map((v) => el('button', {
      type: 'button', className: 'gv-chip', textContent: `$${v}`,
      onclick: () => { state.amount = v; custom.value = ''; sync(); },
    }));
    custom.addEventListener('input', () => { state.amount = Number(custom.value) || 0; sync(); });

    const fundRow = el('div', { className: 'gv-funds', role: 'radiogroup', 'aria-label': 'Sanduuqa' },
      funds.map(([key, label, hint]) => {
        const r = el('input', { type: 'radio', name: 'gv-fund', value: key, checked: state.fund === key, onchange: () => { state.fund = key; } });
        return el('label', { className: 'gv-fund' }, r, el('span', {}, el('b', { textContent: label }), el('small', { textContent: hint })));
      }));

    const name = el('input', { type: 'text', autocomplete: 'name', maxLength: 160, value: state.name, placeholder: 'Magacaaga', oninput: (e) => { state.name = e.target.value; } });
    const anon = el('input', { type: 'checkbox', checked: state.anon, onchange: (e) => { state.anon = e.target.checked; } });
    const dedName = el('input', { type: 'text', maxLength: 120, value: state.dedName, placeholder: 'Magaca qofka', oninput: (e) => { state.dedName = e.target.value; } });
    const dedKinds = el('div', { className: 'gv-dedk', role: 'radiogroup', 'aria-label': 'Nooca' },
      [['xus', 'Xus', 'Qof dhintay — sadaqo jaariya'], ['sharaf', 'Sharaf', 'Qof nool oo aad sharfayso']].map(([k, l, h]) => {
        const r = el('input', { type: 'radio', name: 'gv-dedk', value: k, checked: state.dedKind === k, onchange: () => { state.dedKind = k; } });
        return el('label', {}, r, el('span', {}, el('b', { textContent: l }), el('small', { textContent: h })));
      }));
    const dedBox = el('div', { className: 'gv-ded', hidden: !state.ded }, dedKinds,
      el('label', { className: 'gv-field' }, el('span', { textContent: 'Magaca' }), dedName),
      el('small', { className: 'gv-hint', textContent: 'Magacan wuxuu ka muuqanayaa rasiidka iyo liiska bixiyayaasha.' }));
    const ded = el('input', { type: 'checkbox', checked: state.ded, onchange: (e) => { state.ded = e.target.checked; dedBox.hidden = !state.ded; if (state.ded) dedName.focus(); } });
    const phone = el('input', { type: 'tel', inputMode: 'tel', autocomplete: 'tel-national', value: state.phone, placeholder: '61 512 3456' });
    const walletHint = el('small', { className: 'gv-hint' });
    const phoneSync = () => {
      state.phone = phone.value;
      const d = normalizePhone(phone.value);
      walletHint.textContent = d ? `${walletName(d) || 'Lambar'} · ${pretty(d)}` : 'Lambarka xisaabta lacagta ee aad ka bixinayso';
    };
    phone.addEventListener('input', phoneSync);
    phoneSync();

    function sync() {
      for (const [i, b] of chips.entries()) b.setAttribute('aria-pressed', String(state.amount === presets[i]));
      const what = impactFor(state.amount);
      impactOut.textContent = what ? `${money(state.amount, 'USD')} — ${what}` : '';
      const ok = state.amount >= 1 && state.amount <= 2000;
      amountOut.textContent = ok ? money(state.amount, 'USD') : '—';
      submit.textContent = ok ? `Bixi ${money(state.amount, 'USD')}${state.method === 'kaar' && state.monthly ? ' bil walba' : ''}` : 'Dooro qiime';
      submit.disabled = !ok;
    }

    const card = state.method === 'kaar';
    const methods = opts.card && opts.online !== false ? el('div', { className: 'gv-funds', role: 'radiogroup', 'aria-label': 'Habka lacag-bixinta', style: 'margin-bottom:4px' },
      [['mobile', 'Lacag mobile', 'EVC Plus, Zaad, Sahal'], ['kaar', 'Kaar · Apple/Google Pay', 'Mar keliya ama bil walba']].map(([k, l, h]) => {
        const r = el('input', { type: 'radio', name: 'gv-method', value: k, checked: state.method === k, onchange: () => { state.method = k; show(form()); } });
        return el('label', { className: 'gv-fund' }, r, el('span', {}, el('b', { textContent: l }), el('small', { textContent: h })));
      })) : null;
    const email = el('input', { type: 'email', autocomplete: 'email', maxLength: 200, value: state.email, placeholder: 'magac@tusaale.com', oninput: (e) => { state.email = e.target.value; } });
    const monthly = el('input', { type: 'checkbox', checked: state.monthly, onchange: (e) => { state.monthly = e.target.checked; sync(); } });

    const f = el('form', { className: 'gv-form', noValidate: true },
      el('p', { className: 'gv-kick', textContent: 'Tabaruc online' }),
      el('h2', { id: 'gv-title', textContent: c.title }),
      methods,
      el('fieldset', {}, el('legend', { textContent: 'Qiimaha (USD)' }), el('div', { className: 'gv-chips' }, chips, custom), impactOut),
      el('fieldset', {}, el('legend', { textContent: 'Sanduuqa' }), fundRow),
      card ? el('label', { className: 'gv-check' }, monthly, el('span', { textContent: 'Bil walba si toos ah — waad joojin kartaa goor walba' })) : null,
      el('div', { className: 'gv-grid' },
        el('label', { className: 'gv-field' }, el('span', { textContent: 'Magaca' }), name),
        card ? el('label', { className: 'gv-field' }, el('span', { textContent: 'Iimaylka (rasiidka Stripe · ikhtiyaari)' }), email)
          : el('label', { className: 'gv-field' }, el('span', { textContent: 'Lambarka telefoonka' }),
            el('div', { className: 'gv-tel' }, el('i', { textContent: '+252' }), phone), walletHint)),
      el('label', { className: 'gv-check' }, anon, el('span', { textContent: 'Ha muujin magacayga bogga dadweynaha' })),
      el('label', { className: 'gv-check' }, ded, el('span', { textContent: 'U bixi magaca qof kale (xus ama sharaf)' })),
      dedBox,
      err,
      submit,
      card ? el('p', { className: 'gv-fine' },
        document.createTextNode('Waxaad u gudbaysaa bogga lacag-bixinta Stripe — '),
        el('b', { textContent: 'kaarkaaga Fiqi Group ma arko.' }),
        document.createTextNode(' Apple Pay iyo Google Pay way ka muuqdaan haddii qalabkaagu leeyahay.'),
        opts.cardNote ? document.createTextNode(' ' + opts.cardNote) : null)
      : el('p', { className: 'gv-fine' },
        document.createTextNode('Telefoonkaaga ayaa lagu weydiin doonaa PIN-ka. Lacagta waxaa qaada WaafiPay — '),
        el('b', { textContent: 'Fiqi Group ma arko PIN-kaaga.' }),
        opts.note ? document.createTextNode(' ' + opts.note) : null));

    f.addEventListener('submit', (e) => {
      e.preventDefault();
      const d = normalizePhone(phone.value);
      const nm = name.value.trim();
      if (!(state.amount >= 1 && state.amount <= 2000)) return show(form('Lacagtu waa inay u dhexeyso $1 iyo $2,000.'));
      if (Math.round(state.amount * 100) / 100 !== state.amount) return show(form('Isticmaal ugu badnaan laba jajab tobanle.'));
      if (state.method === 'kaar') {
        if (nm.length < 2 && !state.anon) return show(form('Geli magacaaga, ama dooro in aan magacaaga la muujin.'));
        if (state.email.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(state.email.trim())) return show(form('Iimaylku sax ma aha.'));
        if (state.ded && state.dedName.trim().length < 2) return show(form('Geli magaca qofka aad u bixinayso.'));
        return payCard(nm);
      }
      if (!d) return show(form('Lambarka telefoonku sax ma aha. Tusaale: 61 512 3456'));
      if (nm.length < 2 && !state.anon) return show(form('Geli magacaaga, ama dooro in aan magacaaga la muujin.'));
      if (state.ded && state.dedName.trim().length < 2) return show(form('Geli magaca qofka aad u bixinayso.'));
      pay(d, nm);
    });

    sync();
    return f;
  }

  /* ------------------------------------------------------------ card */
  async function payCard(nm) {
    show(el('div', { className: 'gv-wait', 'aria-live': 'polite' }, el('h2', { id: 'gv-title', textContent: 'Waxaa la furayaa bogga lacag-bixinta…' }),
      el('p', { className: 'gv-fine', textContent: 'Stripe — kaar, Apple Pay ama Google Pay.' })));
    const { data, error } = await supabase.functions.invoke('kaar-bixi', { body: {
      action: 'start', campaign_id: c.campaign_id, amount: state.amount, fund: state.fund, donor_name: nm, is_anonymous: state.anon,
      email: state.email.trim() || null, cadence: state.monthly ? 'monthly' : 'once', fundraiser: opts.fundraiser || null,
      dedication_kind: state.ded ? state.dedKind : null, dedication_name: state.ded ? state.dedName.trim() : null,
    } });
    if (error || !data?.url) {
      let msg = '';
      try { msg = (await error?.context?.json())?.error || ''; } catch { /* not JSON */ }
      return show(form(msg || 'Bogga lacag-bixinta lama furi karin. Isku day mar kale.'));
    }
    location.href = data.url;
  }

  /* --------------------------------------------------------- waiting */
  function waiting(d) {
    return el('div', { className: 'gv-wait', 'aria-live': 'polite' },
      el('div', { className: 'gv-phone', 'aria-hidden': 'true' }, el('span', {})),
      el('h2', { id: 'gv-title', textContent: 'Eeg telefoonkaaga' }),
      el('p', {}, document.createTextNode('Codsi ayaa loo diray '), el('b', { textContent: masked(d) }),
        document.createTextNode(`. Geli PIN-kaaga si aad u xaqiijiso ${money(state.amount, 'USD')}.`)),
      el('p', { className: 'gv-fine', textContent: 'Ha xirin daaqaddan. Inta badan waxay qaadataa hal daqiiqo.' }));
  }

  function done(r) {
    const link = `rasiid.html?r=${encodeURIComponent(r.receipt_token)}`;
    rememberReceipt(r.receipt_token); // for the year's giving statement (bayaan.html)
    opts.onPaid?.();
    return el('div', { className: 'gv-done' },
      el('div', { className: 'gv-tick', 'aria-hidden': 'true' }, icon('check', 30)),
      el('h2', { id: 'gv-title', textContent: 'Mahadsanid' }),
      el('p', {}, document.createTextNode(`${money(r.amount ?? state.amount, 'USD')} ayaa la helay oo lagu daray `), el('b', { textContent: c.title }), document.createTextNode('.')),
      state.ded && state.dedName.trim() ? el('p', { className: 'gv-fine', textContent: state.dedKind === 'xus' ? `Xuska ${state.dedName.trim()} — Alle ha ka aqbalo, hana u noqoto sadaqo jaariya.` : `Sharafta ${state.dedName.trim()}.` }) : null,
      el('a', { className: 'gv-pay', href: link, target: '_blank', rel: 'noopener', textContent: 'Fur rasiidkaaga' }),
      el('p', { className: 'gv-fine', textContent: `Tixraac: ${r.reference}` }));
  }

  function declined(message) {
    return el('div', { className: 'gv-done' },
      el('div', { className: 'gv-tick gv-tick-no', 'aria-hidden': 'true', textContent: '!' }),
      el('h2', { id: 'gv-title', textContent: 'Lacag lama bixin' }),
      el('p', { textContent: message || 'Lacag-bixintu ma dhicin.' }),
      el('p', { className: 'gv-fine', textContent: 'Wax lacag ah lagama jarin xisaabtaada.' }),
      el('button', { type: 'button', className: 'gv-pay', textContent: 'Isku day mar kale', onclick: () => show(form()) }));
  }

  function unsure(reference) {
    return el('div', { className: 'gv-done' },
      el('div', { className: 'gv-tick gv-tick-wait', 'aria-hidden': 'true', textContent: '…' }),
      el('h2', { id: 'gv-title', textContent: 'Weli lama xaqiijin' }),
      el('p', { textContent: 'Haddii aad PIN-ka gelisay oo lacag lagaa jaray, si toos ah ayaa loo diiwaan gelin doonaa marka WaafiPay xaqiijiyo — looma baahna inaad mar kale bixiso.' }),
      el('p', {}, document.createTextNode('Tixraacaaga: '), el('b', { textContent: reference })),
      el('p', { className: 'gv-fine', textContent: 'Haddii aad su\'aal qabto, tixraacan noogu soo dir WhatsApp.' }));
  }

  const show = (node) => { body.replaceChildren(node); node.querySelector('input,button,a')?.focus({ preventScroll: true }); };

  /* ------------------------------------------------------------ flow */
  async function pay(d, nm) {
    show(waiting(d));
    let reference = null;
    let settled = false;
    const finish = (r) => {
      if (settled || stop) return;
      settled = true;
      if (r.state === 'approved') show(done(r));
      else if (r.state === 'declined') show(declined(r.message));
      else show(unsure(r.reference || reference || '—'));
    };

    // The server records the attempt and answers at once with a reference;
    // the PIN prompt is sent from there. The page then only polls.
    try {
      const r = await call({
        action: 'start', campaign_id: c.campaign_id, amount: state.amount, fund: state.fund,
        donor_name: nm, is_anonymous: state.anon, phone: d, fundraiser: opts.fundraiser || null,
        dedication_kind: state.ded ? state.dedKind : null, dedication_name: state.ded ? state.dedName.trim() : null,
      });
      reference = r.reference;
      if (r.state !== 'pending') return finish(r);
    } catch (e) {
      if (!stop) show(e.offline ? unsure('—') : form(e.message));
      return;
    }

    const t0 = Date.now();
    while (!settled && !stop && Date.now() - t0 < GIVE_UP_MS) {
      await new Promise((ok) => setTimeout(ok, POLL_MS));
      try {
        const r = await call({ action: 'status', reference });
        if (r.state !== 'pending') finish(r);
      } catch { /* a dropped poll is fine: try again */ }
    }
    finish({ state: 'pending', reference });
  }

  show(form());
  dlg.showModal();
}
