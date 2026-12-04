/**
 * Stripe, without the SDK: form-encoded REST calls and webhook signature
 * checks with Web Crypto. Pure functions — tested in Node too
 * (supabase/tests/stripe.test.mjs).
 */

const enc = new TextEncoder();
const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, '0')).join('');

/** Nested objects → Stripe's bracket form encoding: a[b][0][c]=d. */
export function form(obj: Record<string, unknown>, prefix = ''): string {
  const out: string[] = [];
  const walk = (v: unknown, key: string) => {
    if (v === undefined || v === null) return;
    if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${key}[${i}]`));
    else if (typeof v === 'object') for (const [k, x] of Object.entries(v as Record<string, unknown>)) walk(x, key ? `${key}[${k}]` : k);
    else out.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(v))}`);
  };
  walk(obj, prefix);
  return out.join('&');
}

/** Dollars → cents, refusing anything that is not a whole number of cents. */
export function cents(amount: number): number | null {
  const c = Math.round(amount * 100);
  return Number.isFinite(amount) && Math.abs(c - amount * 100) < 1e-6 && c > 0 ? c : null;
}

export type Cadence = 'once' | 'monthly' | 'daily';
export type Checkout = {
  reference: string; amount: number; monthly?: boolean; cadence?: Cadence; title: string; email?: string | null;
  successUrl: string; cancelUrl: string;
  /** daily plans: the first charge's time (unix seconds), when it is later than now */
  firstChargeAt?: number | null;
};

/** Stripe only accepts a trial end at least 48 hours ahead; nearer than that, the plan starts now. */
export function trialEndFor(firstChargeAt: number | null | undefined, nowSec = Math.floor(Date.now() / 1000)) {
  return firstChargeAt && firstChargeAt - nowSec >= 48 * 3600 ? Math.floor(firstChargeAt) : null;
}

/**
 * When a daily plan of n charges should stop: half a day after the n-th
 * charge, so exactly n invoices are paid. `firstSec` is when the first one is
 * (now, or the trial end).
 */
export function cancelAtFor(firstSec: number, n: number) {
  return Math.floor(firstSec + (n - 1) * 86400 + 12 * 3600);
}

/** The Checkout Session request: one donation, or the same amount every month. */
export function checkoutBody(c: Checkout): Record<string, unknown> {
  const cadence: Cadence = c.cadence ?? (c.monthly ? 'monthly' : 'once');
  const recurring = cadence !== 'once';
  const name = cadence === 'monthly' ? `Deeq bil walba · ${c.title}` : cadence === 'daily' ? `Deeq maalin walba · ${c.title}` : `Tabaruc · ${c.title}`;
  const price: Record<string, unknown> = { currency: 'usd', unit_amount: cents(c.amount), product_data: { name: name.slice(0, 120) } };
  if (recurring) price.recurring = { interval: cadence === 'daily' ? 'day' : 'month' };
  const body: Record<string, unknown> = {
    mode: recurring ? 'subscription' : 'payment',
    line_items: [{ price_data: price, quantity: 1 }],
    success_url: c.successUrl,
    cancel_url: c.cancelUrl,
    client_reference_id: c.reference,
    metadata: { reference: c.reference },
    customer_email: c.email || undefined,
  };
  if (recurring) {
    const trialEnd = cadence === 'daily' ? trialEndFor(c.firstChargeAt) : null;
    body.subscription_data = { metadata: { reference: c.reference }, trial_end: trialEnd ?? undefined };
  } else { body.payment_intent_data = { metadata: { reference: c.reference } }; body.submit_type = 'donate'; }
  return body;
}

export async function stripe(key: string, method: 'GET' | 'POST' | 'DELETE', path: string, body?: Record<string, unknown>) {
  const r = await fetch(`https://api.stripe.com/v1/${path}`, {
    method,
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/x-www-form-urlencoded', 'Stripe-Version': '2024-06-20' },
    body: body ? form(body) : undefined,
  });
  const json = await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, json: json as Record<string, any> };
}

/**
 * Checks a Stripe-Signature header ("t=…,v1=…[,v1=…]") against the raw body:
 * HMAC-SHA256 of `${t}.${body}` with the endpoint secret, and the time within
 * `toleranceSec` of now (default 5 minutes) so an old event cannot be replayed.
 */
export async function verifySignature(rawBody: string, header: string | null, secret: string, nowSec = Math.floor(Date.now() / 1000), toleranceSec = 300) {
  if (!header || !secret) return false;
  const parts = header.split(',').map((p) => p.trim().split('='));
  const t = Number(parts.find(([k]) => k === 't')?.[1]);
  const sigs = parts.filter(([k]) => k === 'v1').map(([, v]) => v);
  if (!Number.isFinite(t) || !sigs.length || Math.abs(nowSec - t) > toleranceSec) return false;
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const want = hex(await crypto.subtle.sign('HMAC', key, enc.encode(`${t}.${rawBody}`)));
  return sigs.some((s) => s.length === want.length && timingSafe(s, want));
}

function timingSafe(a: string, b: string) {
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

/** The subscription an invoice belongs to, across Stripe API versions. */
export function invoiceSubscription(inv: Record<string, any>): { id: string | null; reference: string | null } {
  const id = inv.subscription ?? inv.parent?.subscription_details?.subscription ?? null;
  const reference = inv.subscription_details?.metadata?.reference
    ?? inv.parent?.subscription_details?.metadata?.reference
    ?? inv.lines?.data?.[0]?.metadata?.reference ?? null;
  return { id: typeof id === 'string' ? id : id?.id ?? null, reference };
}
