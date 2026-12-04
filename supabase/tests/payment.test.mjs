/**
 * Where the money goes needs two administrators; every export is recorded.
 *   npm run db:test
 */
import { fileURLToPath } from 'node:url';
import { freshDb, as } from './db.mjs';

const { db } = await freshDb(process.argv[2] || fileURLToPath(new URL('../migrations', import.meta.url)));
let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { if (cond) { pass++; console.log('  ok  ', name); } else { fail++; console.log('  FAIL', name, extra); } };
const refuses = async (name, fn, re) => {
  try { await fn(); fail++; console.log('  FAIL', name, '(was allowed)'); }
  catch (e) { if (!re || re.test(e.message)) { pass++; console.log('  ok  ', name); } else { fail++; console.log('  FAIL', name, e.message); } }
};
const one = async (sql, p = []) => (await db.query(sql, p)).rows[0];
const user = async (email, role, branch = null) => {
  const id = (await one(`insert into auth.users (email) values ($1) returning id`, [email])).id;
  await db.query(`update profiles set role = $2, branch = $3, full_name = $4 where id = $1`, [id, role, branch, email.split('@')[0]]);
  return id;
};
const evc = async () => (await one(`select evc_number from org_settings where id = 1`)).evc_number;
const outbox = async () => Number((await one(`select count(*) n from email_outbox where event = 'lacag_beddel'`)).n);

await db.query(`insert into countries (code, name, name_en, dial_code, sort) values ('KE', 'Kenya', 'Kenya', '254', 20) on conflict (code) do nothing`);
const A = await user('cali@x.org', 'maamule');         // head office
const B = await user('hodan@x.org', 'maamule');        // head office, the second administrator
const K = await user('kenya@x.org', 'maamule', 'KE');  // Kenya branch
const X = await user('xisaab@x.org', 'xisaabiye');
const M = await user('xubin@x.org', 'xubin');
const evc0 = await evc();

/* ------------------------------------------------- the numbers are guarded */

await refuses('an administrator cannot change the EVC number directly',
  () => as(db, A, `update org_settings set evc_number = '+252 61 000 0000' where id = 1`), /codsi uu maamule kale ansixiyo/);
await refuses('nor the bank details', () => as(db, A, `update org_settings set bank_details = 'Bank X 123' where id = 1`), /codsi/);
ok('other settings still save directly', (await as(db, A, `update org_settings set payment_note = 'Noo soo dir tixraaca' where id = 1 returning id`)).length === 1);
await refuses('a country’s payment methods cannot be changed directly',
  () => as(db, K, `update countries set payment_methods = '[{"kind":"mobile","name":"M-Pesa","details":"0700 000 000"}]' where code = 'KE'`), /codsi/);
ok('a country’s phone still saves directly', (await as(db, K, `update countries set phone = '+254 700 111 222' where code = 'KE' returning code`)).length === 1);
await refuses('a new country cannot arrive with payment methods',
  () => as(db, A, `insert into countries (code, name, name_en, dial_code, payment_methods) values ('ZA', 'Koonfur Afrika', 'South Africa', '27', '[{"kind":"bank","name":"FNB","details":"123"}]')`), /Ku dar dalka marka hore/);
ok('…but can without', (await as(db, A, `insert into countries (code, name, name_en, dial_code) values ('ZA', 'Koonfur Afrika', 'South Africa', '27') returning code`)).length === 1);
await db.query(`update org_settings set evc_number = '+252 61 555 0001' where id = 1`); // the server (no signed-in user) still can
ok('the server can still write them (migrations, SQL editor)', (await evc()) === '+252 61 555 0001');

/* ---------------------------------------------------------- the request */

const r1 = (await as(db, A, `select request_payment_change('org', '{"evc_number": " +252 61 999 9999 ", "zaad_number": null}') r`))[0].r;
ok('with a second administrator, a change waits', r1.status === 'sugaya', JSON.stringify(r1));
ok('…and the public still sees the old number', (await evc()) === '+252 61 555 0001');
const req = await one(`select * from payment_change_requests where id = $1`, [r1.id]);
ok('the request keeps the old and the new value (trimmed)', req.before.evc_number === '+252 61 555 0001' && req.changes.evc_number === '+252 61 999 9999');
ok('an unchanged field is not part of it', !('zaad_number' in req.changes), JSON.stringify(req.changes));
ok('administrators are emailed', (await outbox()) === 1);
ok('the activity log says who asked', (await one(`select count(*) n from audit_log where record_id = $1 and action = 'codsaday beddel' and actor = $2`, [r1.id, A])).n == 1);
ok('asking for what is already there is a no-op', (await as(db, A, `select request_payment_change('org', '{"evc_number": "+252 61 555 0001"}') r`))[0].r.status === 'same');
await refuses('only administrators may ask', () => as(db, X, `select request_payment_change('org', '{"evc_number": "1"}')`), /Maamulaha oo keliya/);
await refuses('the public may not', () => as(db, null, `select request_payment_change('org', '{"evc_number": "1"}')`), /permission denied|Maamulaha/);
await refuses('without 2FA, no', () => as(db, A, `select request_payment_change('org', '{"evc_number": "1"}')`, [], { aal: 'aal1' }), /2FA/);
await refuses('an unknown field is refused', () => as(db, A, `select request_payment_change('org', '{"org_name": "X"}')`), /lama beddeli karo/);

/* ------------------------------------------------------------- deciding */

await refuses('the one who asked cannot approve it', () => as(db, A, `select decide_payment_change($1, true)`, [r1.id]), /Qofka codsaday/);
await refuses('a branch administrator cannot decide head office’s numbers', () => as(db, K, `select decide_payment_change($1, true)`, [r1.id]), /dalkaaga/);
ok('the second administrator approves', (await as(db, B, `select decide_payment_change($1, true, 'Waan hubiyay') d`, [r1.id]))[0].d === 'la ansixiyay');
ok('…and the new number is live', (await evc()) === '+252 61 999 9999');
ok('approval is recorded and emailed', (await one(`select status, decided_by from payment_change_requests where id = $1`, [r1.id])).decided_by === B && (await outbox()) === 2);
await refuses('a decided request cannot be decided again', () => as(db, B, `select decide_payment_change($1, true)`, [r1.id]), /horay ayaa loo go/);

const r2 = (await as(db, A, `select request_payment_change('org', '{"sahal_number": "+252 90 123 4567"}') r`))[0].r;
ok('a refusal changes nothing', (await as(db, B, `select decide_payment_change($1, false, 'Lambarkan ma aqaanno') d`, [r2.id]))[0].d === 'la diiday'
  && (await one(`select sahal_number from org_settings where id = 1`)).sahal_number === null);

const r3 = (await as(db, A, `select request_payment_change('org', '{"edahab_number": "+252 62 111 2222"}') r`))[0].r;
await db.query(`update org_settings set edahab_number = '+252 62 000 0000' where id = 1`); // changed meanwhile
ok('a request made against old numbers is not applied', (await as(db, B, `select decide_payment_change($1, true) d`, [r3.id]))[0].d === 'duugoobay'
  && (await one(`select edahab_number from org_settings where id = 1`)).edahab_number === '+252 62 000 0000');

const r4 = (await as(db, A, `select request_payment_change('org', '{"bank_details": "Premier Bank 1"}') r`))[0].r;
const r5 = (await as(db, A, `select request_payment_change('org', '{"bank_details": "Premier Bank 2"}') r`))[0].r;
ok('a new request replaces an open one for the same place', (await one(`select status from payment_change_requests where id = $1`, [r4.id])).status === 'la joojiyay' && r5.status === 'sugaya');
await as(db, A, `select cancel_payment_change($1)`, [r5.id]);
ok('the one who asked can withdraw it', (await one(`select status from payment_change_requests where id = $1`, [r5.id])).status === 'la joojiyay');

/* ---------------------------------------------------- branches, one admin */

const methods = '[{"kind":"mobile","name":"M-Pesa","details":"Paybill 123456"}]';
const rk = (await as(db, K, `select request_payment_change('KE', jsonb_build_object('payment_methods', $1::jsonb)) r`, [methods]))[0].r;
ok('a branch asks for its own country; head office can approve', rk.status === 'sugaya');
await refuses('a branch cannot ask for head office’s numbers', () => as(db, K, `select request_payment_change('org', '{"evc_number": "1"}')`), /xafiiska dhexe/);
await refuses('nor for another country', () => as(db, K, `select request_payment_change('ZA', '{"payment_methods": []}')`), /dalkaaga/);
await refuses('bad payment methods are refused', () => as(db, K, `select request_payment_change('KE', '{"payment_methods": [{"kind":"x"}]}')`), /qaabkoodu/);
ok('the branch sees its own requests only', (await as(db, K, `select target from payment_change_requests`)).every((r) => r.target === 'KE'));
ok('head office sees them all', (await as(db, B, `select distinct target from payment_change_requests order by 1`)).length === 2);
ok('the public and the treasurer see none', (await as(db, X, `select id from payment_change_requests`)).length === 0
  && (await as(db, null, `select id from payment_change_requests`).catch(() => [])).length === 0);
ok('head office approves the branch’s methods', (await as(db, A, `select decide_payment_change($1, true) d`, [rk.id]))[0].d === 'la ansixiyay'
  && (await one(`select payment_methods from countries where code = 'KE'`)).payment_methods[0].name === 'M-Pesa');

await db.query(`update profiles set is_active = false where id = $1`, [B]);
const solo = (await as(db, A, `select request_payment_change('org', '{"evc_number": "+252 61 777 7777"}') r`))[0].r;
ok('with no other administrator, the change applies at once', solo.status === 'la ansixiyay' && (await evc()) === '+252 61 777 7777');
ok('…and is still emailed and logged as such', Number((await one(`select count(*) n from email_outbox where event = 'lacag_beddel' and ref_id = $1 and detail = 'la ansixiyay'`, [solo.id])).n) === 1
  && (await one(`select summary from audit_log where record_id = $1`, [solo.id])).summary.includes('maamule kale ma jiro'));
await db.query(`update profiles set is_active = true where id = $1`, [B]);

ok('a request moves the staff live counter', Number((await one(`select version from live_versions where area = 'staff'`)).version) > 0);
void evc0;

/* --------------------------------------------------------------- exports */

await as(db, X, `select log_export('tabaruca', 120)`);
const ex = await one(`select actor, action, entity, summary from audit_log where action = 'soo dejiyay' order by at desc limit 1`);
ok('an export is recorded with who, what and how many rows', ex.actor === X && ex.entity === 'xog' && ex.summary === 'tabaruca · 120 saf', JSON.stringify(ex));
await refuses('a member cannot write export lines', () => as(db, M, `select log_export('x', 1)`), /Shaqaalaha/);
await refuses('nor the public', () => as(db, null, `select log_export('x', 1)`), /permission denied|Shaqaalaha/);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
