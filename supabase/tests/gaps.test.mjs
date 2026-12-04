/**
 * The benchmark gaps: fundraiser owners, replies under news, GPS on proofs,
 * card payments — on a fresh local database built from every migration
 * (PGlite — no Docker, no network).   npm run db:test
 */
import { fileURLToPath } from 'node:url';
import { freshDb, as } from './db.mjs';

const { db } = await freshDb(process.argv[2] || fileURLToPath(new URL('../migrations', import.meta.url)));
let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { if (cond) { pass++; console.log('  ok  ', name); } else { fail++; console.log('  FAIL', name, extra); } };
async function refuses(name, fn, re) {
  try { await fn(); fail++; console.log('  FAIL', name, '(was allowed)'); }
  catch (e) { if (!re || re.test(e.message)) { pass++; console.log('  ok  ', name, '→', e.message.slice(0, 80)); } else { fail++; console.log('  FAIL', name, 'wrong error:', e.message); } }
}
const one = async (sql, p = []) => (await db.query(sql, p)).rows[0];
const svc = (sql, p = []) => as(db, null, sql, p, { role: 'service_role' });

const A = (await one(`insert into auth.users (email) values ('hq@x.org') returning id`)).id;
const X = (await one(`insert into auth.users (email) values ('x@x.org') returning id`)).id;
const G = (await one(`insert into auth.users (email) values ('g@x.org') returning id`)).id;
const M = (await one(`insert into auth.users (email, raw_user_meta_data) values ('amina@x.org', '{"full_name":"Amina Yusuf"}') returning id`)).id;
const M2 = (await one(`insert into auth.users (email) values ('m2@x.org') returning id`)).id;
await db.query(`update profiles set role = 'maamule' where id = $1`, [A]);
await db.query(`update profiles set role = 'xisaabiye' where id = $1`, [X]);
await db.query(`update profiles set role = 'guddi' where id = $1`, [G]);
await db.query(`update profiles set full_name = 'Amina Yusuf' where id = $1`, [M]);
await db.query(`insert into push_devices (token, profile_id) values ('ExponentPushToken[aminaphone0000000000]', $1)`, [M]).catch(() => db.query(`insert into push_devices (token) values ('ExponentPushToken[aminaphone0000000000]')`));
const camp = (await as(db, A, `insert into campaigns (slug, title, is_published, status) values ('ceel', 'Ceel', true, 'furan') returning id`))[0].id;

console.log('fundraiser owners');
const fslug = (await as(db, M, `select submit_fundraiser('ceel', 'Amina Yusuf', 'Dhalashadayda', null, 500, '0615000000') s`))[0].s;
const fr = await one(`select id, owner_id, status from fundraisers where slug = $1`, [fslug]);
ok('a signed-in person becomes the page’s owner', fr.owner_id === M);
const anonSlug = (await as(db, null, `select submit_fundraiser('ceel', 'Qof Kale', 'Bog kale', null, null, '0615000001') s`))[0].s;
ok('a page sent without signing in has no owner', (await one(`select owner_id from fundraisers where slug = $1`, [anonSlug])).owner_id === null);
const mine = await as(db, M, `select * from my_fundraisers()`);
ok('the owner sees their page while it waits', mine.length === 1 && mine[0].status === 'sugaya');
ok('nobody else sees it there', (await as(db, M2, `select count(*)::int n from my_fundraisers()`))[0].n === 0);
await refuses('the owner cannot post before approval', () => as(db, M, `insert into fundraiser_updates (fundraiser_id, body) values ($1, 'Mahadsanid')`, [fr.id]), /la ansixiyay/);
await as(db, G, `update fundraisers set status = 'la ansixiyay' where id = $1`, [fr.id]);
ok('approval queues a notification for the owner', !!(await one(`select 1 x from push_outbox where event = 'ururiye' and ref_id = $1 and detail = 'ansixin'`, [fr.id])));
await as(db, M, `insert into fundraiser_updates (fundraiser_id, body) values ($1, 'Mahadsanid dhammaantiin!')`, [fr.id]);
ok('once approved, the owner posts a thank-you', (await as(db, null, `select count(*)::int n from fundraiser_updates_public where fundraiser_id = $1`, [fr.id]))[0].n === 1);
await refuses('someone else cannot post on the page', () => as(db, M2, `insert into fundraiser_updates (fundraiser_id, body) values ($1, 'Spam')`, [fr.id]), /la ansixiyay/);
await as(db, X, `insert into contributions (campaign_id, donor_name, amount, fundraiser_id, is_anonymous) values ($1, 'Hodan Cali', 50, $2, false), ($1, 'Cabdi', 25, $2, true)`, [camp, fr.id]);
ok('a gift through the page notifies the owner', (await one(`select count(*)::int n from push_outbox where event = 'ururiye' and ref_id = $1 and detail like 'deeq:%'`, [fr.id])).n === 2);
const gifts = await as(db, M, `select * from my_fundraiser_gifts($1)`, [fr.id]);
ok('the owner sees who gave — anonymous stays anonymous', gifts.length === 2 && gifts.some((g) => g.display_name === 'Qof qarsoodi ah') && gifts.some((g) => g.display_name === 'Hodan Cali'));
ok('…and nobody else does', (await as(db, M2, `select count(*)::int n from my_fundraiser_gifts($1)`, [fr.id]))[0].n === 0);
ok('my_fundraisers adds it up', Number((await as(db, M, `select raised from my_fundraisers()`))[0].raised) === 75);
await as(db, G, `update fundraiser_updates set hidden = true where fundraiser_id = $1`, [fr.id]);
ok('staff can hide an owner’s post', (await as(db, null, `select count(*)::int n from fundraiser_updates_public where fundraiser_id = $1`, [fr.id]))[0].n === 0);

console.log('replies under news');
const u = (await as(db, X, `insert into campaign_updates (campaign_id, title, is_published, latitude, longitude) values ($1, 'Qodista waa la bilaabay', true, 2.0469, 45.3182) returning id`, [camp]))[0].id;
await refuses('the public cannot reply (sign in first)', () => as(db, null, `insert into update_comments (update_id, profile_id, name, body) values ($1, $2, 'x', 'Hambalyo')`, [u, M]), /row-level|permission|Soo gal/);
await as(db, M, `insert into update_comments (update_id, profile_id, name, body) values ($1, $2, 'Someone Else', 'Alle ha idiin abaal mariyo')`, [u, M2]);
const c = (await as(db, M, `select * from update_comments_public where update_id = $1`, [u]))[0];
ok('a member replies in their own name, whatever they send', c && c.name === 'Amina Yusuf' && c.mine === true);
ok('another reader sees it is not theirs', (await as(db, M2, `select mine from update_comments_public where update_id = $1`, [u]))[0].mine === false);
ok('the news shows how many replies it has', (await as(db, null, `select replies from campaign_updates_public where id = $1`, [u]))[0].replies === 1);
await as(db, M2, `delete from update_comments where update_id = $1`, [u]);
ok('someone else cannot delete it', (await one(`select count(*)::int n from update_comments where update_id = $1`, [u])).n === 1);
await as(db, M, `update update_comments set body = 'changed' where update_id = $1`, [u]);
ok('the author cannot edit it afterwards', (await one(`select body from update_comments where update_id = $1`, [u])).body === 'Alle ha idiin abaal mariyo');
await as(db, G, `update update_comments set hidden = true, body = 'changed by staff' where update_id = $1`, [u]);
const h = await one(`select hidden, hidden_by, body from update_comments where update_id = $1`, [u]);
ok('staff hide it (stamped), but cannot rewrite it', h.hidden === true && h.hidden_by === G && h.body === 'Alle ha idiin abaal mariyo');
ok('a hidden reply is not public', (await as(db, null, `select count(*)::int n from update_comments_public where update_id = $1`, [u]))[0].n === 0);
const draft = (await as(db, X, `insert into campaign_updates (campaign_id, title) values ($1, 'Qabyo') returning id`, [camp]))[0].id;
await refuses('no replies on unpublished news', () => as(db, M, `insert into update_comments (update_id, profile_id, name, body) values ($1, $2, 'x', 'Hi')`, [draft, M]), /lama helin/);
await as(db, M, `delete from update_comments where update_id = $1`, [u]);
ok('the author can delete their own reply', (await one(`select count(*)::int n from update_comments where update_id = $1`, [u])).n === 0);

console.log('GPS on proofs');
const pub = (await as(db, null, `select latitude, longitude from campaign_updates_public where id = $1`, [u]))[0];
ok('the public sees where the news happened', Math.abs(pub.latitude - 2.0469) < 1e-6 && Math.abs(pub.longitude - 45.3182) < 1e-6);
await refuses('latitude without longitude is refused', () => as(db, X, `insert into campaign_updates (campaign_id, title, latitude) values ($1, 'Xxx', 2.1)`, [camp]), /gps_pair|check/);
const p = (await as(db, X, `insert into campaign_updates (campaign_id, kind, title, photos, latitude, longitude) values ($1, 'dhammays', 'Ceelka waa diyaar', '{a.jpg}', 2.0, 45.0) returning id`, [camp]))[0].id;
await as(db, G, `update campaign_updates set confirmed_by = $1 where id = $2`, [G, p]);
await as(db, X, `update campaign_updates set is_published = true where id = $1`, [p]);
await as(db, X, `update campaign_updates set latitude = 3.0, longitude = 46.0 where id = $1`, [p]);
const after = await one(`select confirmed_by, is_published from campaign_updates where id = $1`, [p]);
ok('moving a confirmed proof’s GPS voids the confirmation', after.confirmed_by === null && after.is_published === false);

console.log('card payments');
await refuses('the public cannot write a card payment', () => as(db, null, `insert into card_payments (reference_id, campaign_id, amount, donor_name) values ('KAAR-TEST-0001', $1, 10, 'Xx')`, [camp]), /row-level|permission/);
const cp = (await svc(`insert into card_payments (reference_id, campaign_id, amount, donor_name, monthly, fundraiser_id) values ('KAAR-TEST-0002', $1, 30, 'Faadumo Xasan', true, $2) returning id`, [camp, fr.id]))[0].id;
ok('a member cannot read card payments', (await as(db, M, `select count(*)::int n from card_payments`))[0].n === 0);
ok('the treasurer can', (await as(db, X, `select count(*)::int n from card_payments`))[0].n === 1);
await svc(`insert into contributions (campaign_id, donor_name, amount, method, source, card_payment_id, gateway_ref, reference, fundraiser_id) values ($1, 'Faadumo Xasan', 30, 'Kaar', 'kaar', $2, 'in_001', 'in_001', $3)`, [camp, cp, fr.id]);
await refuses('the same Stripe invoice cannot be credited twice', () => svc(`insert into contributions (campaign_id, donor_name, amount, method, source, card_payment_id, gateway_ref) values ($1, 'Faadumo Xasan', 30, 'Kaar', 'kaar', $2, 'in_001')`, [camp, cp]), /duplicate|unique/);
await svc(`insert into contributions (campaign_id, donor_name, amount, method, source, card_payment_id, gateway_ref, reference) values ($1, 'Faadumo Xasan', 30, 'Kaar', 'kaar', $2, 'in_002', 'in_002')`, [camp, cp]);
ok('next month’s invoice is a second gift', (await one(`select count(*)::int n from contributions where card_payment_id = $1`, [cp])).n === 2);
await refuses('the treasurer cannot change a card gift’s amount', () => as(db, X, `update contributions set amount = 1 where gateway_ref = 'in_001'`), /lama bedeli karo/);
await refuses('nor delete it', () => as(db, A, `delete from contributions where gateway_ref = 'in_001'`), /lama tirtiri karo/);
ok('card gifts show in the public list', (await as(db, null, `select count(*)::int n from contributions_public where campaign_id = $1`, [camp]))[0].n >= 4);
ok('the card setting starts off', (await one(`select card_payments_enabled from org_settings where id = 1`))?.card_payments_enabled !== true);

console.log('seasons and qurbani');
await as(db, X, `insert into contributions (campaign_id, donor_name, amount, dedication_kind, dedication_name) values ($1, 'Hodan Cali', 140, 'qurbaan', 'Cali Maxamed, Faadumo Xasan, Cabdi Nuur, Hodan Cali, Axmed Yuusuf, Amina Yusuf, Xaawo Cumar')`, [camp]);
ok('a gift can be a qurbani for seven named people', (await one(`select count(*)::int n from contributions where dedication_kind = 'qurbaan'`)).n === 1);
await refuses('a qurbani needs the names', () => as(db, X, `insert into contributions (campaign_id, donor_name, amount, dedication_kind) values ($1, 'Hodan', 70, 'qurbaan')`, [camp]), /dedication_pair|check/);
await refuses('an unknown dedication is refused', () => as(db, X, `insert into contributions (campaign_id, donor_name, amount, dedication_kind, dedication_name) values ($1, 'Hodan', 70, 'kale', 'Xx')`, [camp]), /dedication_kind|check/);
const night = (await svc(`insert into card_payments (reference_id, campaign_id, amount, donor_name, monthly, cadence, occurrences, starts_on) values ('KAAR-NIGHTS-001', $1, 10, 'Faadumo', true, 'daily', 10, '2027-02-27') returning cadence, occurrences`, [camp]))[0];
ok('a ten-nights card plan is daily × 10', night.cadence === 'daily' && night.occurrences === 10);
await refuses('a daily plan needs its number of days', () => svc(`insert into card_payments (reference_id, campaign_id, amount, donor_name, cadence) values ('KAAR-NIGHTS-002', $1, 10, 'Xx', 'daily')`, [camp]), /cadence_shape|check/);
await refuses('at most 30 days', () => svc(`insert into card_payments (reference_id, campaign_id, amount, donor_name, cadence, occurrences) values ('KAAR-NIGHTS-003', $1, 10, 'Xx', 'daily', 31)`, [camp]), /check/);
ok('older monthly card plans read as monthly', (await one(`select cadence from card_payments where reference_id = 'KAAR-TEST-0002'`)).cadence === 'monthly');
await svc(`insert into card_payments (reference_id, campaign_id, amount, donor_name, dedication_kind, dedication_name) values ('KAAR-QURB-001', $1, 70, 'Hodan', 'qurbaan', 'Cali Maxamed')`, [camp]);
ok('a qurbani can be paid by card', (await one(`select count(*)::int n from card_payments where dedication_kind = 'qurbaan'`)).n === 1);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
