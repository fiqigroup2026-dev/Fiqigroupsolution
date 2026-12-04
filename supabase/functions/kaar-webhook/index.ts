/**
 * kaar-webhook — Stripe tells us what happened; only this records card gifts.
 *
 *   checkout.session.completed   one-time: paid → one gift. monthly / daily:
 *                                the subscription is now active (its invoices
 *                                are the gifts); a daily plan is told when to
 *                                stop (after its n-th charge).
 *   invoice.paid                 a monthly payment → one gift per invoice
 *   checkout.session.expired     the donor left the checkout page
 *   customer.subscription.deleted  the monthly gift stopped
 *   charge.refunded              the gift is marked 'la joojiyay' (never deleted)
 *
 * Every event is checked against STRIPE_WEBHOOK_SECRET (signature and time).
 * Crediting is idempotent: contributions.gateway_ref is unique, so a retried
 * event cannot record a gift twice.
 */
import { createClient } from 'npm:@supabase/supabase-js@2.118.0';
import { eatDate } from '../_shared/credit.ts';
import { cancelAtFor, invoiceSubscription, stripe, verifySignature } from '../_shared/stripe.ts';

type Card = {
  id: string; reference_id: string; campaign_id: string; amount: number; fund: string; donor_name: string; is_anonymous: boolean;
  email: string | null; monthly: boolean; status: string; fundraiser_id: string | null; dedication_kind: string | null; dedication_name: string | null;
  cadence: 'once' | 'monthly' | 'daily'; occurrences: number | null;
};

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('method', { status: 405 });
  const raw = await req.text();
  const secret = (Deno.env.get('STRIPE_WEBHOOK_SECRET') || '').trim();
  if (!(await verifySignature(raw, req.headers.get('stripe-signature'), secret))) return new Response('signature', { status: 400 });

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });
  const event = JSON.parse(raw) as { type: string; data: { object: Record<string, any> } };
  const o = event.data.object;

  const byRef = async (ref: string | null | undefined) => {
    if (!ref) return null;
    const { data } = await admin.from('card_payments').select('*').eq('reference_id', ref).maybeSingle();
    return data as Card | null;
  };
  const credit = async (cp: Card, gatewayRef: string, amount: number) => {
    const { error } = await admin.from('contributions').upsert({
      campaign_id: cp.campaign_id, donor_name: cp.donor_name, is_anonymous: cp.is_anonymous, amount, currency: 'USD', fund: cp.fund,
      method: 'Kaar', reference: gatewayRef, received_on: eatDate(), status: 'la helay',
      note: `Kaar${cp.cadence === 'monthly' ? ' · bil walba' : cp.cadence === 'daily' ? ' · maalin walba' : ''} · ${cp.reference_id}`, source: 'kaar', card_payment_id: cp.id, gateway_ref: gatewayRef,
      fundraiser_id: cp.fundraiser_id, dedication_kind: cp.dedication_name ? cp.dedication_kind : null, dedication_name: cp.dedication_kind ? cp.dedication_name : null,
    }, { onConflict: 'gateway_ref', ignoreDuplicates: true });
    if (error) throw error;
  };

  try {
    if (event.type === 'checkout.session.completed') {
      const cp = await byRef(o.client_reference_id || o.metadata?.reference);
      if (!cp) return new Response('unknown', { status: 200 });
      if (o.mode === 'subscription') {
        await admin.from('card_payments').update({ status: 'active', stripe_subscription_id: o.subscription, stripe_customer_id: o.customer, stripe_session_id: o.id }).eq('id', cp.id);
        // a daily plan (ten nights / ten days) stops by itself after its last charge
        const key = (Deno.env.get('STRIPE_SECRET_KEY') || '').trim();
        if (cp.cadence === 'daily' && cp.occurrences && key && typeof o.subscription === 'string') {
          const sub = await stripe(key, 'GET', `subscriptions/${encodeURIComponent(o.subscription)}`);
          const first = Number(sub.json?.trial_end) || Math.floor(Date.now() / 1000);
          const set = await stripe(key, 'POST', `subscriptions/${encodeURIComponent(o.subscription)}`, { cancel_at: cancelAtFor(first, cp.occurrences) });
          if (!set.ok) throw new Error(`cancel_at: ${set.json?.error?.message || set.status}`);
        }
      } else if (o.payment_status === 'paid') {
        await credit(cp, String(o.payment_intent || o.id), Number(o.amount_total) / 100);
        await admin.from('card_payments').update({ status: 'paid', stripe_session_id: o.id, stripe_customer_id: o.customer ?? null }).eq('id', cp.id);
      }
    } else if (event.type === 'checkout.session.expired') {
      const cp = await byRef(o.client_reference_id || o.metadata?.reference);
      if (cp?.status === 'pending') await admin.from('card_payments').update({ status: 'expired' }).eq('id', cp.id);
    } else if (event.type === 'invoice.paid' || event.type === 'invoice.payment_succeeded') {
      const sub = invoiceSubscription(o);
      let cp: Card | null = null;
      if (sub.id) { const { data } = await admin.from('card_payments').select('*').eq('stripe_subscription_id', sub.id).maybeSingle(); cp = data as Card | null; }
      if (!cp) cp = await byRef(sub.reference);
      if (cp && Number(o.amount_paid) > 0) {
        await credit(cp, String(o.id), Number(o.amount_paid) / 100);
        if (cp.status !== 'active') await admin.from('card_payments').update({ status: 'active', stripe_subscription_id: sub.id ?? undefined }).eq('id', cp.id);
      }
    } else if (event.type === 'customer.subscription.deleted') {
      await admin.from('card_payments').update({ status: 'cancelled' }).eq('stripe_subscription_id', o.id);
    } else if (event.type === 'charge.refunded') {
      const refs = [o.payment_intent, o.invoice].filter((x) => typeof x === 'string');
      if (refs.length) await admin.from('contributions').update({ status: 'la joojiyay' }).in('gateway_ref', refs).eq('source', 'kaar');
    }
  } catch (e) {
    console.error('[kaar-webhook]', event.type, e);
    return new Response('retry', { status: 500 });   // Stripe retries; crediting is idempotent
  }
  return new Response('ok', { status: 200 });
});
