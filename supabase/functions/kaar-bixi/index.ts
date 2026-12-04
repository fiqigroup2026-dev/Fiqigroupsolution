/**
 * kaar-bixi — card, Apple Pay and Google Pay donations through Stripe
 * Checkout, once or every month. For the diaspora, who rarely have a Somali
 * mobile wallet.
 *
 * OFF until BOTH are true:
 *   1. an administrator has switched card payments on (org_settings.card_payments_enabled)
 *   2. the Stripe keys are Edge Function secrets: STRIPE_SECRET_KEY, and for
 *      the webhook STRIPE_WEBHOOK_SECRET (Stripe dashboard → Developers →
 *      Webhooks → endpoint …/functions/v1/kaar-webhook, events:
 *      checkout.session.completed, checkout.session.expired, invoice.paid,
 *      customer.subscription.deleted, charge.refunded).
 * Apple Pay and Google Pay appear on Stripe's own checkout page when they are
 * on in the Stripe dashboard — nothing to install in the app.
 *
 * Public actions:
 *   start   { campaign_id, amount, fund, donor_name, is_anonymous, email?, cadence? ('once' | 'monthly' | 'daily'),
 *             occurrences? (daily: 1–30), starts_on? (daily: the first day), fundraiser?, dedication_kind?, dedication_name? }
 *           → writes a card_payments row FIRST, then asks Stripe for a checkout
 *             page; returns { url, reference }. The gift is recorded only by
 *             the signed webhook.
 *   status  { reference } → pending | paid | active | cancelled | expired, and the receipt
 *   cancel  { reference } → stops a monthly gift (the reference is only on the giver's phone)
 * Staff action:
 *   config  (maamule, xisaabiye) what is configured — never the values
 */
import { createClient } from 'npm:@supabase/supabase-js@2.118.0';
import { cors, reply } from '../_shared/http.ts';
import { newReference, fingerprint } from '../_shared/waafi.ts';
import { eatDate } from '../_shared/credit.ts';
import { checkoutBody, cents, stripe, type Cadence } from '../_shared/stripe.ts';

const FUNDS = ['Guud', 'Zakada', 'Sadaqo'];
const MIN = 1;
const MAX = 10000;
const PER_CLIENT_10MIN = 10;
const GLOBAL_PER_MIN = 40;

Deno.serve(async (req) => {
  const origin = req.headers.get('origin');
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(origin) });
  if (req.method !== 'POST') return reply({ error: 'method' }, 405, origin);

  const url = Deno.env.get('SUPABASE_URL')!;
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const key = (Deno.env.get('STRIPE_SECRET_KEY') || '').trim();
  const site = (Deno.env.get('SITE_URL') || 'https://fiqigroup.org').replace(/\/$/, '');
  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return reply({ error: 'Codsi khaldan.' }, 400, origin); }
  const action = String(body.action || '');

  /* ============================================================ start == */
  if (action === 'start') {
    const { data: s } = await admin.from('org_settings').select('card_payments_enabled').eq('id', 1).single();
    if (!s?.card_payments_enabled) return reply({ error: 'Lacag-bixinta kaarka hadda ma shaqaynayso.' }, 403, origin);
    if (!key) return reply({ error: 'Lacag-bixinta kaarka weli lama dhammaystirin.' }, 503, origin);

    const amount = Number(body.amount);
    if (!(amount >= MIN && amount <= MAX) || cents(amount) === null) return reply({ error: `Lacagtu waa inay u dhexeyso $${MIN} iyo $${MAX.toLocaleString('en-US')}.` }, 400, origin);
    const fund = String(body.fund || 'Guud');
    if (!FUNDS.includes(fund)) return reply({ error: 'Sanduuq aan la aqoon.' }, 400, origin);
    const isAnon = body.is_anonymous === true;
    let name = String(body.donor_name || '').replace(/\s+/g, ' ').trim().slice(0, 160);
    if (!name && isAnon) name = 'Bixiye aan magaciisa la sheegin';
    if (name.length < 2) return reply({ error: 'Geli magacaaga (ama dooro "magac la\'aan").' }, 400, origin);
    const email = String(body.email || '').trim().slice(0, 200) || null;
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return reply({ error: 'Iimaylku sax ma aha.' }, 400, origin);
    const cadence: Cadence = ['once', 'monthly', 'daily'].includes(String(body.cadence)) ? String(body.cadence) as Cadence : body.monthly === true ? 'monthly' : 'once';
    const monthly = cadence !== 'once';
    const occurrences = cadence === 'daily' ? Math.round(Number(body.occurrences)) : null;
    if (cadence === 'daily' && !(occurrences! >= 1 && occurrences! <= 30)) return reply({ error: 'Tirada maalmaha waa inay u dhexeyso 1 iyo 30.' }, 400, origin);
    const startsOn = cadence === 'daily' && /^\d{4}-\d{2}-\d{2}$/.test(String(body.starts_on || '')) ? String(body.starts_on) : null;
    // the first charge on the evening of the chosen day (18:00 East Africa = 15:00 UTC), if that is still ahead
    const firstChargeAt = startsOn ? Math.floor(Date.parse(`${startsOn}T15:00:00Z`) / 1000) : null;

    const campaignId = String(body.campaign_id || '');
    if (!/^[0-9a-f-]{36}$/i.test(campaignId)) return reply({ error: 'Mashruuc aan la aqoon.' }, 400, origin);
    const { data: camp } = await admin.from('campaigns').select('id, slug, title, status, is_published, ends_on, zakat_eligible').eq('id', campaignId).maybeSingle();
    if (!camp || !camp.is_published) return reply({ error: 'Mashruucan lama helin.' }, 404, origin);
    if (camp.status !== 'furan' || (camp.ends_on && camp.ends_on < eatDate())) return reply({ error: 'Mashruucan waa xiran yahay; tabaruc cusub ma qaato.' }, 409, origin);
    if (fund === 'Zakada' && !camp.zakat_eligible) return reply({ error: 'Mashruucan zakada ma qaato. Dooro Guud ama Sadaqo.' }, 400, origin);

    let fundraiserId: string | null = null;
    const fslug = String(body.fundraiser || '');
    if (/^[a-z0-9]+(-[a-z0-9]+)*$/.test(fslug)) {
      const { data: fr } = await admin.from('fundraisers').select('id').eq('campaign_id', camp.id).eq('slug', fslug).eq('status', 'la ansixiyay').maybeSingle();
      fundraiserId = fr?.id ?? null;
    }
    const dedKind = ['xus', 'sharaf', 'qurbaan'].includes(String(body.dedication_kind)) ? String(body.dedication_kind) : null;
    const dedName = dedKind ? String(body.dedication_name || '').replace(/\s+/g, ' ').trim().slice(0, dedKind === 'qurbaan' ? 400 : 120) : '';
    if (dedKind && dedName.length < 2) return reply({ error: 'Geli magaca qofka aad u bixinayso.' }, 400, origin);

    const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || req.headers.get('cf-connecting-ip') || 'unknown';
    const client = await fingerprint(ip, Deno.env.get('RATE_LIMIT_SALT') || serviceKey);
    const since = (ms: number) => new Date(Date.now() - ms).toISOString();
    const [{ count: mine }, { count: all }] = await Promise.all([
      admin.from('card_payments').select('id', { count: 'exact', head: true }).eq('client_hash', client).gte('created_at', since(600_000)),
      admin.from('card_payments').select('id', { count: 'exact', head: true }).gte('created_at', since(60_000)),
    ]);
    if ((mine ?? 0) >= PER_CLIENT_10MIN) return reply({ error: 'Isku-dayo badan ayaa la sameeyay. Fadlan sug 10 daqiiqo.' }, 429, origin);
    if ((all ?? 0) >= GLOBAL_PER_MIN) return reply({ error: 'Nidaamku hadda wuu mashquulsan yahay. Isku day dhowr daqiiqo kadib.' }, 503, origin);

    // 1. our record first
    const reference = newReference().replace(/^FX-/, 'KR-');
    const { data: cp, error: insErr } = await admin.from('card_payments').insert({
      reference_id: reference, campaign_id: camp.id, amount, fund, donor_name: name, is_anonymous: isAnon, email, monthly, cadence, occurrences, starts_on: startsOn,
      fundraiser_id: fundraiserId, dedication_kind: dedKind, dedication_name: dedKind ? dedName : null, client_hash: client,
    }).select('id').single();
    if (insErr || !cp) return reply({ error: 'Lama bilaabi karin. Isku day mar kale.' }, 500, origin);

    // 2. Stripe's checkout page
    const back = `${site}/kaar.html?ref=${encodeURIComponent(reference)}&olole=${encodeURIComponent(camp.slug)}`;
    const r = await stripe(key, 'POST', 'checkout/sessions', checkoutBody({
      reference, amount, cadence, firstChargeAt, title: camp.title, email, successUrl: back, cancelUrl: `${back}&jooji=1`,
    }));
    if (!r.ok || !r.json.url) {
      await admin.from('card_payments').update({ status: 'failed', message: String(r.json?.error?.message || `stripe ${r.status}`).slice(0, 500) }).eq('id', cp.id);
      return reply({ error: 'Bogga lacag-bixinta lama furi karin. Isku day mar kale.' }, 502, origin);
    }
    await admin.from('card_payments').update({ stripe_session_id: r.json.id }).eq('id', cp.id);
    return reply({ url: r.json.url, reference }, 200, origin);
  }

  /* =========================================================== status == */
  if (action === 'status' || action === 'cancel') {
    const reference = String(body.reference || '');
    if (!/^[A-Za-z0-9._-]{8,50}$/.test(reference)) return reply({ error: 'Tixraac khaldan.' }, 400, origin);
    const { data: cp } = await admin.from('card_payments').select('id, status, amount, monthly, cadence, occurrences, stripe_subscription_id').eq('reference_id', reference).maybeSingle();
    if (!cp) return reply({ error: 'Lama helin.' }, 404, origin);

    if (action === 'cancel') {
      if (!cp.monthly || !cp.stripe_subscription_id || cp.status !== 'active') return reply({ error: 'Deeq bil walba ah oo socota lama helin.' }, 409, origin);
      if (!key) return reply({ error: 'Lacag-bixinta kaarka weli lama dhammaystirin.' }, 503, origin);
      const r = await stripe(key, 'DELETE', `subscriptions/${encodeURIComponent(cp.stripe_subscription_id)}`);
      if (!r.ok && r.json?.error?.code !== 'resource_missing') return reply({ error: 'Lama joojin karin. Isku day mar kale.' }, 502, origin);
      await admin.from('card_payments').update({ status: 'cancelled' }).eq('id', cp.id);
      return reply({ state: 'cancelled', reference }, 200, origin);
    }

    const { data: gifts } = await admin.from('contributions').select('receipt_token, amount, received_on')
      .eq('card_payment_id', cp.id).eq('status', 'la helay').order('created_at', { ascending: false }).limit(1);
    const last = gifts?.[0];
    const state = cp.status === 'pending' && last ? (cp.monthly ? 'active' : 'paid') : cp.status;
    const { count: paid } = await admin.from('contributions').select('id', { count: 'exact', head: true }).eq('card_payment_id', cp.id).eq('status', 'la helay');
    return reply({ state, reference, amount: cp.amount, monthly: cp.monthly, cadence: cp.cadence, occurrences: cp.occurrences, paid: paid ?? 0, receipt_token: last?.receipt_token ?? null }, 200, origin);
  }

  /* =========================================================== config == */
  if (action === 'config') {
    const jwt = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
    const { data: who } = jwt ? await admin.auth.getUser(jwt) : { data: null };
    if (!who?.user) return reply({ error: 'Fadlan soo gal.' }, 401, origin);
    const { data: caller } = await admin.from('profiles').select('role, is_active').eq('id', who.user.id).maybeSingle();
    if (!caller?.is_active || !['maamule', 'xisaabiye'].includes(caller.role)) return reply({ error: 'Kuma lihid ogolaansho.' }, 403, origin);
    const { data: s } = await admin.from('org_settings').select('card_payments_enabled').eq('id', 1).single();
    return reply({
      enabled: !!s?.card_payments_enabled,
      secret_key: !!key, test_mode: key.startsWith('sk_test_'),
      webhook_secret: !!(Deno.env.get('STRIPE_WEBHOOK_SECRET') || '').trim(),
      webhook_url: `${url}/functions/v1/kaar-webhook`,
    }, 200, origin);
  }

  return reply({ error: 'Ficil aan la aqoon.' }, 400, origin);
});
