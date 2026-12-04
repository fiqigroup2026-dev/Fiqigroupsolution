/**
 * Fiqi Group portal — online payments (WaafiPay).
 *
 * Two pieces:
 *   payments(ctx)      the list of every online attempt, for reconciliation
 *   onlineSettings(ctx) the Dejinta card: what is configured, the on/off
 *                       switch, and webhook registration
 *
 * The browser never sees a WaafiPay key. "config" reports only whether each
 * secret exists; the values stay in Supabase.
 */
import { icon, h, btn, tag, fld, ta, empty, seg, money, soDate, ago, toast, confirmStep } from './ui.js';
import { supabase, store, me, can, write, campaignTitle, sum } from './data.js';

const F = { status: 'all' };
const STALE_MS = 15 * 60_000;

const STATUS = {
  pending:  ['Sugaya', 'warn'],
  approved: ['La bixiyay', 'ok'],
  declined: ['La diiday', 'mute'],
  failed:   ['Fashil', 'bad'],
  reversed: ['La celiyay', 'bad'],
  expired:  ['Lama xaqiijin', 'mute'],
};

const masked = (p) => (p ? `+252 ${p.slice(3, 5)} ••• ${p.slice(-4)}` : '—');
export const stalePayments = () =>
  (store.intents || []).filter((i) => i.status === 'pending' && Date.now() - Date.parse(i.created_at) > STALE_MS);

async function fn(body) {
  const { data, error } = await supabase.functions.invoke('waafi-bixi', { body });
  if (error) {
    const status = error.context?.status;
    let msg = '';
    try { msg = (await error.context.json()).error; } catch { /* not JSON */ }
    if (status === 404) msg = 'Adeegga "waafi-bixi" weli laguma daabicin Supabase.';
    const e = new Error(msg || 'Adeegga lama gaarin.');
    e.status = status;
    throw e;
  }
  return data;
}

/* =================================================================== */
/* PAYMENTS LIST                                                       */
/* =================================================================== */

export function payments(ctx) {
  const all = store.intents || [];
  const on = Boolean(store.settings?.online_payments_enabled);
  const sub = 'Isku-day kasta oo lacag-bixin online ah — kuwa la bixiyay, la diiday iyo kuwa weli sugaya.';

  if (!all.length) {
    return {
      title: 'Lacag-bixin online', sub, actions: [],
      body: empty({
        ic: 'phone',
        title: on ? 'Weli cidna online uma bixin' : 'Lacag-bixinta online waa dansan tahay',
        text: on
          ? 'Marka bixiye uu ka bixiyo bogga ololaha (EVC Plus, Zaad, Sahal), halkan ayuu ka muuqanayaa — xitaa haddii la diido.'
          : 'Waxay shaqaynaysaa marka furayaasha WaafiPay la geliyo Supabase oo maamuluhu ka shido Dejinta → Online.',
        actions: can.record() || can.admin() ? [btn('Fur Dejinta', 'sec', () => { ctx.go('dejinta'); }, { icon: 'gear' })] : [],
      }),
    };
  }

  const counts = Object.fromEntries(Object.keys(STATUS).map((k) => [k, all.filter((i) => i.status === k).length]));
  const list = F.status === 'all' ? all : F.status === 'stale' ? stalePayments() : all.filter((i) => i.status === F.status);
  const paid = all.filter((i) => i.status === 'approved');
  const stale = stalePayments();

  const kpi = (k, v, s, warn) => h('div', { class: 'kpi' + (warn ? ' kpi-warn' : '') },
    h('div', { class: 'kpi-k' }, h('i'), k), h('div', { class: 'kpi-v', text: v }), h('div', { class: 'kpi-s', text: s }));

  return {
    title: 'Lacag-bixin online', sub, actions: [],
    body: h('div', {},
      on ? null : h('p', { class: 'note', style: 'margin-bottom:16px', text: 'Lacag-bixinta online hadda waa dansan tahay — badhanka "Bixi hadda" kama muuqdo bogga dadweynaha.' }),
      h('div', { class: 'kpis', style: 'margin-bottom:18px' },
        kpi('La bixiyay', money(sum(paid)), `${paid.length} lacag-bixin`),
        kpi('Kharashka WaafiPay', money(sum(paid, (i) => i.merchant_charges || 0)), 'Ka go’ay lacagta la helay'),
        kpi('Sugaya', String(counts.pending), stale.length ? `${stale.length} ka badan 15 daqiiqo` : 'Dhammaan waa cusub', stale.length > 0),
        kpi('La diiday / la celiyay', String(counts.declined + counts.failed + counts.reversed), 'Lacag lama helin')),
      h('div', { class: 'bar' },
        seg([['all', 'Dhammaan', all.length], ['pending', 'Sugaya', counts.pending], ['stale', 'Hubin u baahan', stale.length],
          ['approved', 'La bixiyay', counts.approved], ['declined', 'La diiday', counts.declined], ['reversed', 'La celiyay', counts.reversed]],
        F.status, (v) => { F.status = v; ctx.rerender(); }),
        h('span', { class: 'bar-count', text: `${list.length} isku-day` })),
      list.length
        ? h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' },
            h('thead', {}, h('tr', {},
              h('th', { text: 'Waqtiga' }), h('th', { text: 'Bixiyaha' }), h('th', { text: 'Ololaha' }),
              h('th', { class: 'r', text: 'Qiimaha' }), h('th', { text: 'Xaaladda' }), h('th', { text: '' }))),
            h('tbody', {}, list.map((i) => row(i, ctx)))))
        : empty({ ic: 'check', title: 'Waxba halkan kuma jiraan', text: 'Shaandhayntan wax la mid ah ma jiraan.' }),
      h('p', { class: 'note note-plain', style: 'margin-top:16px', text: 'Lacag-bixin la xaqiijiyay waxay si toos ah u gashaa Tabaruca (habka "WaafiPay"). Qiimaheeda iyo tixraaceeda cidna gacanta kuma bedeli karto; haddii WaafiPay celiyo, waxay noqonaysaa "la joojiyay" oo ka baxaysaa wadarta dadweynaha.' })),
  };
}

function row(i, ctx) {
  const [label, kind] = STATUS[i.status] || [i.status, 'mute'];
  const isStale = i.status === 'pending' && Date.now() - Date.parse(i.created_at) > STALE_MS;
  const con = i.contribution_id ? store.contributions.find((c) => c.id === i.contribution_id) : null;
  const old = Date.now() - Date.parse(i.created_at) > 30 * 60_000;

  return h('tr', {},
    h('td', {}, h('span', { text: ago(i.created_at) }), h('span', { class: 'sub', text: soDate(i.created_at) })),
    h('td', {}, h('b', { text: i.donor_name }), i.is_anonymous ? ' ' : null, i.is_anonymous ? tag('Qarsoodi', 'mute') : null,
      h('span', { class: 'sub', text: `${i.wallet} · ${masked(i.payer_phone)}` })),
    h('td', {}, h('span', { text: campaignTitle(i.campaign_id) }), h('span', { class: 'sub', text: i.fund })),
    h('td', { class: 'r num', text: money(i.amount) }),
    h('td', {}, tag(isStale ? 'Hubin u baahan' : label, isStale ? 'warn' : kind),
      h('span', { class: 'sub', style: 'font-family:"IBM Plex Mono",monospace;font-size:11.5px', text: i.reference_id }),
      i.waafi_message ? h('span', { class: 'sub', text: i.waafi_message }) : null),
    h('td', { class: 'acts' },
      con?.receipt_token ? h('a', { class: 'b b-ghost b-sm', target: '_blank', rel: 'noopener', href: `rasiid.html?r=${con.receipt_token}`, text: 'Rasiid' }) : null,
      ['pending', 'declined', 'failed', 'expired'].includes(i.status) && (can.record() || can.admin())
        ? btn('Hubi', 'sec', () => check(i, ctx), { sm: true, title: 'Weydii WaafiPay xaaladda lacag-bixintan' }) : null,
      i.status === 'pending' && old && (can.record() || can.admin())
        ? btn('Dhacay', 'ghost', () => confirmStep({
            title: 'U calaamadee "lama xaqiijin"?', submit: 'Calaamadee',
            text: 'Kaliya muuqaalka ayuu bedelayaa. Haddii WaafiPay hadhow xaqiijiyo, lacagta si toos ah ayaa loo diiwaan gelinayaa.',
            async onConfirm() { await fn({ action: 'mark_expired', reference: i.reference_id }); toast('Waa la calaamadeeyay'); await ctx.refresh(); },
          }), { sm: true }) : null));
}

async function check(i, ctx) {
  try {
    const r = await fn({ action: 'check', reference: i.reference_id });
    toast(r.status === 'approved' ? 'WaafiPay wuu xaqiijiyay — waa la diiwaan geliyay' : (r.waafi || `Xaaladda: ${r.status}`));
    await ctx.refresh();
  } catch (e) { toast(e.message); }
}

/* =================================================================== */
/* SETTINGS CARD                                                       */
/* =================================================================== */

const SECRET_LABEL = {
  WAAFI_MERCHANT_UID: 'Merchant UID',
  WAAFI_API_USER_ID: 'API User ID',
  WAAFI_API_KEY: 'API Key',
  WAAFI_BASE_URL: 'Cinwaanka API-ga (https)',
  WAAFI_STORE_ID: 'Store ID (webhook iyo hubin)',
  WAAFI_HPP_KEY: 'HPP Key (webhook iyo hubin)',
};

export function onlineSettings(ctx) {
  const box = h('div', { class: 'fc-b' }, h('div', { class: 'sk', style: 'width:70%' }), h('div', { class: 'sk', style: 'width:45%' }));
  const card = h('div', { class: 'setcard' },
    h('div', { class: 'fc-h' }, h('h2', { text: 'Lacag-bixinta online (WaafiPay)' }),
      h('p', { text: 'Bixiyuhu wuxuu ka bixiyaa EVC Plus, Zaad ama Sahal isagoo joogo bogga ololaha. Waxay shaqaynaysaa kaliya marka furayaashu diyaar yihiin oo halkan laga shido.' })),
    box);

  (async () => {
    let cfg;
    try { cfg = await fn({ action: 'config' }); }
    catch (e) {
      box.replaceChildren(h('p', { class: 'err', text: e.message }), steps());
      return;
    }
    const s = store.settings || {};
    const admin = can.hqAdmin();   // online payments are organisation-wide: head office

    const checklist = h('div', { class: 'olist' }, Object.entries(SECRET_LABEL).map(([k, label]) =>
      h('div', { class: 'olist-row' }, h('span', { class: `tag t-${cfg.secrets[k] ? 'ok' : 'mute'}` }, cfg.secrets[k] ? icon('check', 13) : '—'), h('span', { text: label }),
        h('code', { text: k }))));

    const host = cfg.host
      ? h('p', {}, 'Wuxuu la hadlayaa ', h('b', { text: cfg.host }), ' ', cfg.sandbox ? tag('Tijaabo (sandbox)', 'warn') : tag('Dhab ah', 'ok'))
      : null;

    const hook = h('div', { class: 'olist-row', style: 'margin-top:6px' },
      h('span', { class: `tag t-${cfg.webhook.registered ? 'ok' : 'mute'}` }, cfg.webhook.registered ? icon('check', 13) : '—'),
      h('span', { text: cfg.webhook.registered ? `Webhook waa diiwaan gashan yahay (${soDate(cfg.webhook.registered_at)})` : 'Webhook weli lama diiwaan gelin' }),
      admin && cfg.secrets.WAAFI_STORE_ID && cfg.secrets.WAAFI_HPP_KEY
        ? btn(cfg.webhook.registered ? 'Dib u diiwaan geli' : 'Diiwaan geli', 'sec', async (e) => {
            const b = e.currentTarget;
            b.disabled = true;
            try { await fn({ action: 'register_webhook' }); toast('Webhook-ga waa la diiwaan geliyay'); ctx.rerender(); }
            catch (err) { toast(err.message); b.disabled = false; }
          }, { sm: true }) : null);

    const note = ta({ value: s.online_payment_note || '', rows: 2, maxlength: 300, readonly: !admin, placeholder: 'Ikhtiyaari: qoraal gaaban oo ka muuqda foomka lacag-bixinta' });
    const toggle = admin ? btn(cfg.enabled ? 'Dami lacag-bixinta online' : 'Shid lacag-bixinta online', cfg.enabled ? 'bad' : 'pri', () => confirmStep({
      title: cfg.enabled ? 'Dami?' : 'Shid?',
      submit: cfg.enabled ? 'Dami' : 'Shid',
      text: cfg.enabled
        ? 'Badhanka "Bixi hadda" wuu ka baxayaa bogagga ololaha isla markiiba. Lacag-bixinnadii hore way sii jiraan.'
        : `Badhanka "Bixi hadda" wuxuu ka muuqanayaa olole kasta oo furan. ${cfg.sandbox ? 'Fiiro: furayaashu waa kuwa tijaabada — lacag dhab ah lama qaadi doono.' : 'Lacag dhab ah ayaa la qaadi doonaa.'}`,
      async onConfirm() {
        await write(supabase.from('org_settings').update({
          online_payments_enabled: !cfg.enabled, online_payment_note: note.value.trim() || null,
          updated_at: new Date().toISOString(), updated_by: me.profile.id,
        }).eq('id', 1));
        toast(cfg.enabled ? 'Waa la damiyay' : 'Waa la shiday');
        await ctx.refreshQuiet(); ctx.rerender();
      },
    }), { disabled: !cfg.enabled && !cfg.ready, title: !cfg.ready ? 'Marka hore geli furayaasha WaafiPay' : '' }) : null;

    box.replaceChildren(
      h('p', {}, cfg.enabled ? tag('Waa shaqaynaysaa', 'ok') : tag('Waa dansan tahay', 'mute'), ' ',
        cfg.ready ? 'Furayaasha lacag-bixinta waa diyaar.' : 'Furayaasha WaafiPay weli lama gelin.'),
      host,
      checklist,
      hook,
      fld('Qoraal foomka', note),
      h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' }, toggle,
        admin && cfg.enabled ? btn('Kaydi qoraalka', 'sec', async () => {
          await write(supabase.from('org_settings').update({ online_payment_note: note.value.trim() || null, updated_at: new Date().toISOString(), updated_by: me.profile.id }).eq('id', 1));
          toast('Waa la kaydiyay'); await ctx.refreshQuiet();
        }) : null),
      cfg.ready ? null : steps());
  })();
  return card;
}

/* =================================================================== */
/* CARD PAYMENTS (Stripe: card, Apple Pay, Google Pay, monthly)        */
/* =================================================================== */

/** The Dejinta card for card payments: what is configured, and the switch. */
export function cardSettings(ctx) {
  const box = h('div', { class: 'fc-b' }, h('div', { class: 'sk', style: 'width:60%' }));
  const card = h('div', { class: 'setcard', style: 'margin-top:16px' },
    h('div', { class: 'fc-h' }, h('h2', { text: 'Kaar, Apple Pay iyo Google Pay (Stripe)' }),
      h('p', { text: 'Qurbajoogtu waxay ku bixin karaan kaar ama Apple Pay / Google Pay — mar keliya ama bil walba si toos ah. Lacagta waxaa qaada Stripe; tabaruc kasta waxaa diiwaan geliya webhook la saxeexay.' })),
    box);
  (async () => {
    let cfg;
    try {
      const { data, error } = await supabase.functions.invoke('kaar-bixi', { body: { action: 'config' } });
      if (error) throw new Error(error.context?.status === 404 ? 'Adeegga "kaar-bixi" weli laguma daabicin Supabase.' : 'Adeegga lama gaarin.');
      cfg = data;
    } catch (e) { box.replaceChildren(h('p', { class: 'err', text: e.message }), cardSteps()); return; }
    const s = store.settings || {};
    const admin = can.hqAdmin();
    const ready = cfg.secret_key && cfg.webhook_secret;
    const row = (on, label, code) => h('div', { class: 'olist-row' }, h('span', { class: `tag t-${on ? 'ok' : 'mute'}` }, on ? icon('check', 13) : '—'), h('span', { text: label }), code ? h('code', { text: code }) : null);
    const note = ta({ value: s.card_payment_note || '', rows: 2, maxlength: 300, readonly: !admin, placeholder: 'Ikhtiyaari: qoraal gaaban oo ka muuqda foomka kaarka' });
    const toggle = admin ? btn(cfg.enabled ? 'Dami lacag-bixinta kaarka' : 'Shid lacag-bixinta kaarka', cfg.enabled ? 'bad' : 'pri', () => confirmStep({
      title: cfg.enabled ? 'Dami?' : 'Shid?', submit: cfg.enabled ? 'Dami' : 'Shid',
      text: cfg.enabled ? 'Ikhtiyaarka kaarka wuu ka baxayaa app-ka isla markiiba. Deeqaha bishii ee socda way sii socdaan ilaa la joojiyo.'
        : `Ikhtiyaarka "Kaar / Apple Pay / Google Pay" wuxuu ka muuqanayaa app-ka. ${cfg.test_mode ? 'Fiiro: furaha waa kan tijaabada (sk_test) — lacag dhab ah lama qaadi doono.' : 'Lacag dhab ah ayaa la qaadi doonaa.'}`,
      async onConfirm() {
        await write(supabase.from('org_settings').update({ card_payments_enabled: !cfg.enabled, card_payment_note: note.value.trim() || null, updated_at: new Date().toISOString(), updated_by: me.profile.id }).eq('id', 1));
        toast(cfg.enabled ? 'Waa la damiyay' : 'Waa la shiday');
        await ctx.refreshQuiet(); ctx.rerender();
      },
    }), { disabled: !cfg.enabled && !ready, title: !ready ? 'Marka hore geli furayaasha Stripe' : '' }) : null;
    box.replaceChildren(
      h('p', {}, cfg.enabled ? tag('Waa shaqaynaysaa', 'ok') : tag('Waa dansan tahay', 'mute'), ' ', cfg.secret_key ? (cfg.test_mode ? tag('Tijaabo (sk_test)', 'warn') : tag('Dhab ah', 'ok')) : null),
      h('div', { class: 'olist' }, row(cfg.secret_key, 'Furaha sirta ah ee Stripe', 'STRIPE_SECRET_KEY'), row(cfg.webhook_secret, 'Sirta webhook-ga', 'STRIPE_WEBHOOK_SECRET')),
      h('p', { class: 'hint' }, 'Webhook URL: ', h('code', { text: cfg.webhook_url })),
      fld('Qoraal foomka', note),
      h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' }, toggle),
      ready ? null : cardSteps());
  })();
  return card;
}

function cardSteps() {
  return h('details', { class: 'guide', style: 'margin-top:6px' },
    h('summary', { style: 'cursor:pointer;font-weight:600', text: 'Sida loo diyaariyo' }),
    h('ol', {},
      h('li', { text: 'Ka fur akoon Stripe (stripe.com) magaca ururka — waxay u baahan tahay dal Stripe ka shaqeeyo (tusaale Maraykan, UK, Kenya).' }),
      h('li', { text: 'Stripe → Developers → API keys: koobi "Secret key". Supabase → Edge Functions → Secrets: ku dar STRIPE_SECRET_KEY.' }),
      h('li', { text: 'Stripe → Developers → Webhooks: ku dar endpoint-ka kor ku qoran, dhacdooyinka: checkout.session.completed, checkout.session.expired, invoice.paid, customer.subscription.deleted, charge.refunded. Koobi "Signing secret" oo ku dar STRIPE_WEBHOOK_SECRET.' }),
      h('li', { text: 'Stripe → Settings → Payment methods: shid Apple Pay iyo Google Pay.' }),
      h('li', { text: 'Marka hore ku tijaabi furayaasha sk_test (kaarka 4242 4242 4242 4242), kadib ku bedel kuwa dhabta ah oo shid.' })));
}

function steps() {
  return h('details', { class: 'guide', style: 'margin-top:6px' },
    h('summary', { style: 'cursor:pointer;font-weight:600', text: 'Sida loo diyaariyo' }),
    h('ol', {},
      h('li', { text: 'Xafiiska WAAFI (Hormuud, Telesom ama Golis) ka fur akoon ganacsi (merchant). Waxay ku siinayaan Merchant UID, API User ID, API Key, Store ID, HPP Key iyo cinwaanka API-ga.' }),
      h('li', { text: 'Supabase → Edge Functions → Secrets: ku dar mid kasta oo magacyada kor ku qoran leh. Furayaasha halkan ha ku qorin, WhatsApp-na ha ugu dirin.' }),
      h('li', { text: 'Ku soo laabo boggan: riix "Diiwaan geli" webhook-ga.' }),
      h('li', { text: 'Marka hore isticmaal furayaasha tijaabada (sandbox) oo ku tijaabi lacag yar. Kadib ku bedel kuwa dhabta ah, oo shid.' })),
    h('p', { class: 'hint', text: 'Faahfaahin buuxda: docs/WAAFIPAY.md ee kaydka koodka.' }));
}
