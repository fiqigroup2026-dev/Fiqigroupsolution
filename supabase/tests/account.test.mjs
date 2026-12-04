/**
 * Self-service account deletion and data export, and "sign out everywhere",
 * tested on a fresh local database built from every migration.   npm run db:test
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

const A = (await one(`insert into auth.users (email, raw_user_meta_data) values ('hq@x.org', '{"full_name":"Maamule"}') returning id`)).id;
const M = (await one(`insert into auth.users (email, raw_user_meta_data) values ('amina@x.org', '{"full_name":"Amina Cali"}') returning id`)).id;
const M2 = (await one(`insert into auth.users (email) values ('other@x.org') returning id`)).id;
await db.query(`update profiles set role = 'maamule' where id = $1`, [A]);
const camp = (await as(db, A, `insert into campaigns (slug, title, is_published, status) values ('ceel', 'Ceel', true, 'furan') returning id`))[0].id;
await as(db, A, `insert into contributions (campaign_id, donor_name, amount, received_on, status, profile_id) values ($1, 'Amina Cali', 40, current_date, 'la helay', $2)`, [camp, M]);
const th = (await one(`insert into chat_threads (kind, name) values ('koox', 'Koox') returning id`)).id;
await db.query(`insert into chat_members (thread_id, user_id) values ($1, $2), ($1, $3)`, [th, M, M2]);
await db.query(`insert into chat_messages (thread_id, sender, author, body, kind) values ($1, 'xubin', $2, 'Asc walaalayaal', 'qoraal'), ($1, 'xubin', $3, 'Wcs', 'qoraal')`, [th, M, M2]);
await db.query(`insert into push_devices (token, profile_id) values ('ExponentPushToken[aminaphone0000000000]', $1)`, [M]);
await db.query(`insert into auth.sessions (user_id) values ($1), ($1), ($2)`, [M, M2]);

console.log('export');
await refuses('the public cannot export anything', () => as(db, null, `select my_data_export()`), /permission|soo gal/);
const x = (await as(db, M, `select my_data_export() x`))[0].x;
ok('a member exports their account, profile and gifts', x.account.email === 'amina@x.org' && x.profile.full_name === 'Amina Cali' && x.gifts.length === 1 && x.gifts[0].campaign === 'Ceel');
ok('…their own messages and groups, nobody else’s', x.messages.length === 1 && x.messages[0].text === 'Asc walaalayaal' && x.groups.includes('Koox'));   // plus the community group everyone joins
ok('…and how many phones get notifications', x.notification_phones === 1);

console.log('deletion');
await refuses('deleting needs the word TIRTIR', () => as(db, M, `select delete_my_account('yes')`), /TIRTIR/);
await refuses('staff cannot delete themselves here', () => as(db, A, `select delete_my_account('TIRTIR')`), /maamule kale/);
await refuses('the public cannot delete', () => as(db, null, `select delete_my_account('TIRTIR')`), /permission|soo gal/);
ok('a member deletes their account', (await as(db, M, `select delete_my_account('tirtir') d`))[0].d === true);
ok('the account and profile are gone', (await one(`select count(*)::int n from auth.users where id = $1`, [M])).n === 0 && (await one(`select count(*)::int n from profiles where id = $1`, [M])).n === 0);
ok('their messages and phones are gone, the other member’s stay', (await one(`select count(*)::int n from chat_messages where thread_id = $1`, [th])).n === 1
  && (await one(`select count(*)::int n from push_devices`)).n === 0);
ok('their sessions are gone', (await one(`select count(*)::int n from auth.sessions where user_id = $1`, [M])).n === 0);
const g = await one(`select amount, profile_id from contributions where campaign_id = $1`, [camp]);
ok('the gift stays in the ledger, unlinked from the account', Number(g.amount) === 40 && g.profile_id === null);
ok('the deletion is in the activity log', (await one(`select count(*)::int n from audit_log where action = 'tirtiray akoonkiisa'`)).n === 1);
ok('the head-office administrator is still there', (await one(`select count(*)::int n from profiles where role = 'maamule'`)).n === 1);

console.log('sign out everywhere');
await refuses('a signed-in admin cannot call it directly (server only)', () => as(db, A, `select admin_sign_out_everywhere($1)`, [M2]), /permission/);
ok('the server ends every session of that person', (await as(db, null, `select admin_sign_out_everywhere($1) n`, [M2], { role: 'service_role' }))[0].n === 1
  && (await one(`select count(*)::int n from auth.sessions`)).n === 0);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
