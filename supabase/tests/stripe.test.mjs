/**
 * The Stripe helpers used by kaar-bixi / kaar-webhook (supabase/functions/_shared/stripe.ts),
 * run in Node (which strips the TypeScript types).   npm run db:test
 */
import { createHmac } from 'node:crypto';
import { cancelAtFor, cents, checkoutBody, form, invoiceSubscription, trialEndFor, verifySignature } from '../functions/_shared/stripe.ts';

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { if (cond) { pass++; console.log('  ok  ', name); } else { fail++; console.log('  FAIL', name, extra); } };

console.log('encoding');
ok('nested form encoding', form({ a: { b: [{ c: 'd e' }] }, x: 1 }) === 'a%5Bb%5D%5B0%5D%5Bc%5D=d%20e&x=1');
ok('undefined is left out', form({ a: undefined, b: 2 }) === 'b=2');
ok('dollars to cents', cents(25) === 2500 && cents(10.5) === 1050 && cents(0.01) === 1);
ok('fractions of a cent are refused', cents(10.005) === null && cents(0) === null && cents(NaN) === null);

console.log('checkout');
const once = checkoutBody({ reference: 'KR-1', amount: 25, monthly: false, title: 'Ceel', successUrl: 'https://x/ok', cancelUrl: 'https://x/no' });
ok('a one-time gift is a donate payment', once.mode === 'payment' && once.submit_type === 'donate' && once.payment_intent_data.metadata.reference === 'KR-1');
ok('…for the right amount', once.line_items[0].price_data.unit_amount === 2500 && !once.line_items[0].price_data.recurring);
const monthly = checkoutBody({ reference: 'KR-2', amount: 10, monthly: true, title: 'Ceel', email: 'a@b.so', successUrl: 'https://x/ok', cancelUrl: 'https://x/no' });
ok('a monthly gift is a subscription', monthly.mode === 'subscription' && monthly.line_items[0].price_data.recurring.interval === 'month');
ok('…carrying the reference to every invoice', monthly.subscription_data.metadata.reference === 'KR-2' && monthly.client_reference_id === 'KR-2');
ok('…and the email for Stripe’s receipts', monthly.customer_email === 'a@b.so' && !('submit_type' in monthly));

console.log('daily plans (ten nights)');
const t0 = 1_800_000_000;
const daily = checkoutBody({ reference: 'KR-3', amount: 10, cadence: 'daily', firstChargeAt: t0 + 5 * 86400, title: 'Ceel', successUrl: 'https://x/ok', cancelUrl: 'https://x/no' });
ok('a daily plan is a subscription charged every day', daily.mode === 'subscription' && daily.line_items[0].price_data.recurring.interval === 'day');
ok('a later start uses a trial until the first night', typeof daily.subscription_data.trial_end === 'number');
ok('a start under 48 hours away starts now (Stripe’s minimum)', trialEndFor(t0 + 3600, t0) === null && trialEndFor(t0 + 3 * 86400, t0) === t0 + 3 * 86400);
const stop = cancelAtFor(t0, 10);
ok('ten charges then stop: after the 10th, before an 11th', stop > t0 + 9 * 86400 && stop < t0 + 10 * 86400);
ok('one charge stops the same day', cancelAtFor(t0, 1) < t0 + 86400);
ok('the old monthly flag still means monthly', checkoutBody({ reference: 'KR-4', amount: 5, monthly: true, title: 'x', successUrl: 'https://x', cancelUrl: 'https://x' }).line_items[0].price_data.recurring.interval === 'month');

console.log('webhook signature');
const secret = 'whsec_test_123';
const body = JSON.stringify({ type: 'invoice.paid', data: { object: { id: 'in_1' } } });
const now = 1_800_000_000;
const sig = (t, b = body, s = secret) => `t=${t},v1=${createHmac('sha256', s).update(`${t}.${b}`).digest('hex')}`;
ok('a correct signature is accepted', await verifySignature(body, sig(now), secret, now));
ok('one of several v1 signatures may match (secret rotation)', await verifySignature(body, `${sig(now)},v1=${'0'.repeat(64)}`, secret, now));
ok('a changed body is refused', !(await verifySignature(body.replace('in_1', 'in_2'), sig(now), secret, now)));
ok('the wrong secret is refused', !(await verifySignature(body, sig(now, body, 'whsec_other'), secret, now)));
ok('an old event (replay) is refused', !(await verifySignature(body, sig(now - 3600), secret, now)));
ok('no header or no secret is refused', !(await verifySignature(body, null, secret, now)) && !(await verifySignature(body, sig(now), '', now)));

console.log('invoices');
ok('old API: invoice.subscription', invoiceSubscription({ subscription: 'sub_1', subscription_details: { metadata: { reference: 'KR-2' } } }).id === 'sub_1');
const v2 = invoiceSubscription({ parent: { subscription_details: { subscription: 'sub_2', metadata: { reference: 'KR-3' } } } });
ok('new API: invoice.parent.subscription_details', v2.id === 'sub_2' && v2.reference === 'KR-3');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
