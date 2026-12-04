/**
 * waafi-bixi — online donations through WaafiPay (EVC Plus, Zaad, Sahal…).
 *
 * OFF until BOTH are true:
 *   1. an administrator has switched online payments on in Dejinta
 *      (org_settings.online_payments_enabled), and
 *   2. the WaafiPay keys exist as Supabase Edge Function secrets:
 *        WAAFI_MERCHANT_UID, WAAFI_API_USER_ID, WAAFI_API_KEY, WAAFI_BASE_URL
 *      and, for the webhook and look-ups, WAAFI_STORE_ID, WAAFI_HPP_KEY.
 * The keys never reach the browser, the repository or the database.
 *
 * Public actions (anon key):
 *   start   { campaign_id, amount, fund, donor_name, is_anonymous, phone, dedication_kind?, dedication_name? }
 *           -> writes a payment_intent FIRST and returns its reference at once;
 *              WaafiPay is then asked, in the background, to send the PIN prompt.
 *   status  { reference } -> the current state, for polling.
 *
 * Staff actions (signed-in, checked against profiles):
 *   config            (maamule, xisaabiye) what is configured — never the values
 *   register_webhook  (maamule)            registers waafi-webhook with WaafiPay
 *   check             (maamule, xisaabiye) asks WaafiPay about one reference
 *   mark_expired      (maamule, xisaabiye) labels a long-stale pending attempt
 */
import { createClient } from 'npm:@supabase/supabase-js@2.118.0';
import { cors, reply } from '../_shared/http.ts';
import {
  normalizePhone, detectWallet, newReference, endpoint, purchaseBody, readPurchase, declineMessage,
  registerWebhookBody, lookupBody, readLookup, sameAmount, fingerprint, type Creds,
} from '../_shared/waafi.ts';
import { credit, eatDate, type Intent } from '../_shared/credit.ts';

const FUNDS = ['Guud', 'Zakada', 'Sadaqo'];
const MIN = 1;
const MAX = 2000;

// Abuse limits. The worst a stranger can do with this endpoint is make
// someone's phone ring with a PIN prompt, so that is what is limited.
const PER_PHONE_10MIN = 3;
const PER_CLIENT_10MIN = 10;
const GLOBAL_PER_MIN = 30;
const PURCHASE_TIMEOUT_MS = 90_000; // the donor has about a minute to enter the PIN

function creds(): Creds | null {
  const e = (k: string) => (Deno.env.get(k) || '').trim();
  const c = {
    merchantUid: e('WAAFI_MERCHANT_UID'), apiUserId: e('WAAFI_API_USER_ID'), apiKey: e('WAAFI_API_KEY'),
    baseUrl: e('WAAFI_BASE_URL'), storeId: e('WAAFI_STORE_ID') || undefined, hppKey: e('WAAFI_HPP_KEY') || undefined,
  };
  return c.merchantUid && c.apiUserId && c.apiKey && endpoint(c.baseUrl) ? c : null;
}

type Call = { ok: true; json: any } | { ok: false; reason: string };

async function callWaafi(c: Creds, body: unknown, timeoutMs: number): Promise<Call> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetch(endpoint(c.baseUrl)!, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctl.signal,
    });
    const text = await r.text();
    try { return { ok: true, json: JSON.parse(text) }; }
    catch { return { ok: false, reason: `http ${r.status}, not json` }; }
  } catch (e) {
    return { ok: false, reason: (e as Error).name === 'AbortError' ? 'timeout' : 'network' };
  } finally { clearTimeout(timer); }
}

Deno.serve(async (req) => {
  const origin = req.headers.get('origin');
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(origin) });
  if (req.method !== 'POST') return reply({ error: 'method' }, 405, origin);

  const url = Deno.env.get('SUPABASE_URL')!;
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return reply({ error: 'Codsi khaldan.' }, 400, origin); }
  const action = String(body.action || '');

  /* ================================================== public: start == */
  if (action === 'start') {
    const { data: s } = await admin.from('org_settings').select('online_payments_enabled').eq('id', 1).single();
    if (!s?.online_payments_enabled) return reply({ error: 'Lacag-bixinta online hadda ma shaqaynayso. Isticmaal lambarrada bogga ku qoran.' }, 403, origin);
    const c = creds();
    if (!c) return reply({ error: 'Lacag-bixinta online weli lama dhammaystirin.' }, 503, origin);

    // ---- validate everything before anything is written -------------
    const amount = Number(body.amount);
    if (!Number.isFinite(amount) || amount < MIN || amount > MAX || Math.abs(Math.round(amount * 100) - amount * 100) > 1e-6) {
      return reply({ error: `Lacagtu waa inay u dhaxaysaa $${MIN} iyo $${MAX}.` }, 400, origin);
    }
    const fund = String(body.fund || 'Guud');
    if (!FUNDS.includes(fund)) return reply({ error: 'Sanduuq aan la aqoon.' }, 400, origin);
    const phone = normalizePhone(String(body.phone || ''));
    if (!phone) return reply({ error: 'Lambarka telefoonku sax ma aha. Tusaale: 61 512 3456' }, 400, origin);
    const isAnon = body.is_anonymous === true;
    let name = String(body.donor_name || '').replace(/\s+/g, ' ').trim().slice(0, 160);
    if (!name && isAnon) name = 'Bixiye aan magaciisa la sheegin';
    if (name.length < 2) return reply({ error: 'Geli magacaaga (ama dooro "magac la\'aan").' }, 400, origin);

    const campaignId = String(body.campaign_id || '');
    if (!/^[0-9a-f-]{36}$/i.test(campaignId)) return reply({ error: 'Olole aan la aqoon.' }, 400, origin);
    const { data: camp } = await admin.from('campaigns')
      .select('id, title, status, is_published, ends_on, zakat_eligible').eq('id', campaignId).maybeSingle();
    if (!camp || !camp.is_published) return reply({ error: 'Ololahan lama helin.' }, 404, origin);
    if (camp.status !== 'furan' || (camp.ends_on && camp.ends_on < eatDate())) {
      return reply({ error: 'Ololahan waa xiran yahay; tabaruc cusub ma qaato.' }, 409, origin);
    }
    if (fund === 'Zakada' && !camp.zakat_eligible) {
      return reply({ error: 'Ololahan zakada ma qaato. Dooro Guud ama Sadaqo.' }, 400, origin);
    }

    // A gift made from a personal fundraiser page counts towards that page.
    let fundraiserId: string | null = null;
    const fslug = String(body.fundraiser || '');
    if (/^[a-z0-9]+(-[a-z0-9]+)*$/.test(fslug)) {
      const { data: fr } = await admin.from('fundraisers').select('id').eq('campaign_id', camp.id).eq('slug', fslug).eq('status', 'la ansixiyay').maybeSingle();
      fundraiserId = fr?.id ?? null;
    }

    // Given in someone's name: "xus" (memory) or "sharaf" (honour).
    const dedKind = ['xus', 'sharaf', 'qurbaan'].includes(String(body.dedication_kind)) ? String(body.dedication_kind) : null;
    const dedName = dedKind ? String(body.dedication_name || '').replace(/\s+/g, ' ').trim().slice(0, dedKind === 'qurbaan' ? 400 : 120) : '';
    if (dedKind && dedName.length < 2) return reply({ error: 'Geli magaca qofka aad u bixinayso.' }, 400, origin);

    // ---- rate limits -------------------------------------------------
    const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || req.headers.get('cf-connecting-ip') || 'unknown';
    const client = await fingerprint(ip, Deno.env.get('RATE_LIMIT_SALT') || serviceKey);
    const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
    const count = async (col: string, val: string | null, sinceMs: number) => {
      let q = admin.from('payment_intents').select('id', { count: 'exact', head: true }).gte('created_at', ago(sinceMs));
      if (col) q = q.eq(col, val);
      const { count: n } = await q;
      return n ?? 0;
    };
    const [byPhone, byClient, overall, waiting] = await Promise.all([
      count('payer_phone', phone, 600_000),
      count('client_hash', client, 600_000),
      count('', null, 60_000),
      admin.from('payment_intents').select('id', { count: 'exact', head: true })
        .eq('payer_phone', phone).eq('status', 'pending').gte('created_at', ago(120_000)).then((r) => r.count ?? 0),
    ]);
    if (waiting > 0) return reply({ error: 'Codsi PIN ah ayaa horeba telefoonkan ugu socda. Sug daqiiqad.' }, 409, origin);
    if (byPhone >= PER_PHONE_10MIN || byClient >= PER_CLIENT_10MIN) {
      return reply({ error: 'Isku-dayo badan ayaa la sameeyay. Fadlan sug 10 daqiiqo.' }, 429, origin);
    }
    if (overall >= GLOBAL_PER_MIN) return reply({ error: 'Nidaamku hadda wuu mashquulsan yahay. Isku day dhowr daqiiqo kadib.' }, 503, origin);

    // ---- 1. our record first ----------------------------------------
    const reference = newReference();
    const { data: intent, error: insErr } = await admin.from('payment_intents').insert({
      reference_id: reference, campaign_id: camp.id, amount, fund, donor_name: name, is_anonymous: isAnon,
      payer_phone: phone, wallet: detectWallet(phone), client_hash: client, fundraiser_id: fundraiserId,
      dedication_kind: dedKind, dedication_name: dedKind ? dedName : null,
    }).select('*').single();
    if (insErr || !intent) return reply({ error: 'Lama bilaabi karin. Isku day mar kale.' }, 500, origin);

    // ---- 2. the PIN prompt, finished in the background ---------------
    // WaafiPay holds the request open until the donor enters the PIN (or
    // gives up). The donor's browser should not have to hold a connection
    // open over mobile data for that long, so the reference is returned at
    // once and the page polls `status` while this completes.
    const settle = async () => {
      const call = await callWaafi(c, purchaseBody(c, {
        phone, amount, reference, description: `Tabaruc · ${camp.title}`,
      }), PURCHASE_TIMEOUT_MS);

      if (!call.ok) {
        // We do not know whether money moved. Leave it pending: the signed
        // webhook, or a staff "check", settles it. Never guess "failed" here.
        await admin.from('payment_intents').update({ waafi_message: `jawaab lama helin (${call.reason})` }).eq('id', intent.id);
        return;
      }

      const out = readPurchase(call.json);
      if (out.kind === 'declined') {
        await admin.from('payment_intents').update({
          status: 'declined', waafi_code: out.code.slice(0, 40), waafi_message: out.message.slice(0, 500),
        }).eq('id', intent.id).eq('status', 'pending');
        return;
      }

      // ---- 3. approved: credit it -----------------------------------
      try {
        await credit(admin, intent as Intent, out.transactionId, out.charges);
      } catch (e) {
        // Money was taken but the ledger write failed. Keep the transaction
        // id so the webhook (which retries) or staff can finish the job.
        await admin.from('payment_intents').update({
          waafi_transaction_id: out.transactionId,
          waafi_message: `la bixiyay, diiwaangelintu way fashilantay: ${(e as Error).message}`.slice(0, 500),
        }).eq('id', intent.id);
      }
    };

    const rt = (globalThis as { EdgeRuntime?: { waitUntil(p: Promise<unknown>): void } }).EdgeRuntime;
    if (rt?.waitUntil) rt.waitUntil(settle().catch((e) => console.error('[waafi-bixi] settle', e)));
    else await settle();
    return reply({ state: 'pending', reference }, 202, origin);
  }

  /* ================================================= public: status == */
  if (action === 'status') {
    const reference = String(body.reference || '');
    if (!/^[A-Za-z0-9._-]{8,50}$/.test(reference)) return reply({ error: 'Tixraac khaldan.' }, 400, origin);
    const { data: it } = await admin.from('payment_intents')
      .select('status, amount, waafi_code, waafi_message, contribution_id').eq('reference_id', reference).maybeSingle();
    if (!it) return reply({ error: 'Lama helin.' }, 404, origin);
    if (it.status === 'approved' && it.contribution_id) {
      const { data: con } = await admin.from('contributions').select('receipt_token').eq('id', it.contribution_id).single();
      return reply({ state: 'approved', reference, receipt_token: con?.receipt_token, amount: it.amount }, 200, origin);
    }
    if (it.status === 'declined' || it.status === 'failed') {
      return reply({ state: 'declined', reference, message: declineMessage({ code: it.waafi_code || '', message: it.waafi_message || '' }) }, 200, origin);
    }
    if (it.status === 'reversed') return reply({ state: 'reversed', reference }, 200, origin);
    return reply({ state: 'pending', reference }, 200, origin);
  }

  /* ============================================== staff actions below == */
  const jwt = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const { data: who } = jwt ? await admin.auth.getUser(jwt) : { data: null };
  if (!who?.user) return reply({ error: 'Fadlan soo gal.' }, 401, origin);
  const { data: caller } = await admin.from('profiles').select('id, full_name, role, is_active').eq('id', who.user.id).maybeSingle();
  if (!caller?.is_active) return reply({ error: 'Xisaabtaadu ma shaqaynayso.' }, 403, origin);
  const may = (...roles: string[]) => roles.includes(caller.role);
  const log = (verb: string, summary: string, recordId?: string) => admin.from('audit_log').insert({
    actor: caller.id, actor_name: caller.full_name, action: verb, entity: 'lacag-bixin online', record_id: recordId ?? null, summary,
  });
  const webhookUrl = `${url}/functions/v1/waafi-webhook`;

  if (action === 'config') {
    if (!may('maamule', 'xisaabiye')) return reply({ error: 'Kuma lihid ogolaansho.' }, 403, origin);
    const has = (k: string) => Boolean((Deno.env.get(k) || '').trim());
    const base = (Deno.env.get('WAAFI_BASE_URL') || '').trim();
    const ep = base ? endpoint(base) : null;
    const { data: sec } = await admin.from('integration_secrets').select('updated_at').eq('name', 'waafi_webhook_secret').maybeSingle();
    const { data: s } = await admin.from('org_settings').select('online_payments_enabled').eq('id', 1).single();
    return reply({
      ready: Boolean(creds()),
      secrets: {
        WAAFI_MERCHANT_UID: has('WAAFI_MERCHANT_UID'), WAAFI_API_USER_ID: has('WAAFI_API_USER_ID'),
        WAAFI_API_KEY: has('WAAFI_API_KEY'), WAAFI_BASE_URL: Boolean(ep),
        WAAFI_STORE_ID: has('WAAFI_STORE_ID'), WAAFI_HPP_KEY: has('WAAFI_HPP_KEY'),
      },
      host: ep ? new URL(ep).host : null,
      sandbox: ep ? /sandbox/i.test(ep) : null,
      webhook: { url: webhookUrl, registered: Boolean(sec), registered_at: sec?.updated_at ?? null },
      enabled: Boolean(s?.online_payments_enabled),
    }, 200, origin);
  }

  if (action === 'register_webhook') {
    if (!may('maamule')) return reply({ error: 'Maamulaha oo keliya.' }, 403, origin);
    const c = creds();
    if (!c || !c.storeId || !c.hppKey) return reply({ error: 'Furayaasha WaafiPay (oo ay ku jiraan STORE_ID iyo HPP_KEY) weli lama gelin.' }, 409, origin);
    const call = await callWaafi(c, registerWebhookBody(c, webhookUrl), 20_000);
    if (!call.ok) return reply({ error: `WaafiPay lama gaarin (${call.reason}).` }, 502, origin);
    const secret = call.json?.params?.secret;
    if (String(call.json?.responseCode) !== '2001' || !secret) {
      return reply({ error: `WaafiPay wuu diiday: ${call.json?.responseMsg || 'sabab lama sheegin'}` }, 502, origin);
    }
    const now = new Date().toISOString();
    const rows = [{ name: 'waafi_webhook_secret', value: String(secret), updated_at: now }];
    if (call.json.params.webhookId) rows.push({ name: 'waafi_webhook_id', value: String(call.json.params.webhookId), updated_at: now });
    const { error } = await admin.from('integration_secrets').upsert(rows);
    if (error) return reply({ error: 'Furaha webhook-ga lama kaydin karin.' }, 500, origin);
    await log('diiwaangeliyay webhook', webhookUrl);
    return reply({ ok: true }, 200, origin);
  }

  if (action === 'check' || action === 'mark_expired') {
    if (!may('maamule', 'xisaabiye')) return reply({ error: 'Kuma lihid ogolaansho.' }, 403, origin);
    const reference = String(body.reference || '');
    const { data: it } = await admin.from('payment_intents').select('*').eq('reference_id', reference).maybeSingle();
    if (!it) return reply({ error: 'Lama helin.' }, 404, origin);

    if (action === 'mark_expired') {
      if (it.status !== 'pending' || Date.now() - Date.parse(it.created_at) < 30 * 60_000) {
        return reply({ error: 'Kaliya isku-day sugaya oo ka badan 30 daqiiqo.' }, 409, origin);
      }
      await admin.from('payment_intents').update({ status: 'expired' }).eq('id', it.id).eq('status', 'pending');
      await log('u calaamadeeyay dhacay', `${reference} · ${it.amount} USD`, it.id);
      return reply({ ok: true, status: 'expired' }, 200, origin);
    }

    if (it.status === 'approved' || it.status === 'reversed') return reply({ status: it.status }, 200, origin);
    const c = creds();
    if (!c || !c.storeId || !c.hppKey) return reply({ error: 'Hubinta waxay u baahan tahay STORE_ID iyo HPP_KEY.' }, 409, origin);
    const call = await callWaafi(c, lookupBody(c, reference), 20_000);
    if (!call.ok) return reply({ error: `WaafiPay lama gaarin (${call.reason}).` }, 502, origin);
    const found = readLookup(call.json);
    if (found.kind === 'approved' && sameAmount(found.amount, it.amount) && found.currency === 'USD') {
      const row = await credit(admin, it as Intent, found.transactionId, null);
      await log('xaqiijiyay lacag-bixin', `${reference} · ${it.amount} USD`, row.id);
      return reply({ status: 'approved', receipt_token: row.receipt_token }, 200, origin);
    }
    const note = found.kind === 'approved'
      ? `WaafiPay: APPROVED laakiin qiimuhu kuma eka (${found.amount} ${found.currency})`
      : `WaafiPay: ${found.description}`;
    await admin.from('payment_intents').update({ waafi_message: note.slice(0, 500) }).eq('id', it.id);
    return reply({ status: it.status, waafi: note }, 200, origin);
  }

  return reply({ error: 'Hawl aan la aqoon.' }, 400, origin);
});
