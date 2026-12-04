/**
 * Push notifications and reactions, tested on a fresh local database built
 * from every migration (PGlite — no Docker, no network).
 *
 *   npm run db:test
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
const outbox = async (event) => (await db.query(`select * from push_outbox where event = $1 order by id`, [event])).rows;

await db.query(`insert into integration_secrets (name, value) values ('ogeysiis_url', 'https://example.test/ogeysiis'), ('ogeysiis_key', 'k') on conflict (name) do update set value = excluded.value`);
const A = (await one(`insert into auth.users (email) values ('hq@x.org') returning id`)).id;
const M = (await one(`insert into auth.users (email) values ('m@x.org') returning id`)).id;
const M2 = (await one(`insert into auth.users (email) values ('m2@x.org') returning id`)).id;
await db.query(`update profiles set role = 'maamule' where id = $1`, [A]);

const T1 = 'ExponentPushToken[aaaaaaaaaaaaaaaaaaaaaa]';
const T2 = 'ExponentPushToken[bbbbbbbbbbbbbbbbbbbbbb]';
const T3 = 'ExponentPushToken[cccccccccccccccccccccc]';

console.log('devices');
await refuses('a malformed token is refused', () => as(db, null, `select push_register('hello')`), /sax ma aha/);
const r1 = (await as(db, null, `select push_register($1, 'android', 'ke') r`, [T1]))[0].r;
ok('an anonymous phone registers, with its country and default switches', r1.country === 'KE' && r1.prefs.war === true && r1.follows.length === 0);
await as(db, M, `select push_register($1, 'ios', null)`, [T2]);
ok('a signed-in phone is linked to the account', (await one(`select profile_id from push_devices where token = $1`, [T2])).profile_id === M);
await as(db, null, `select push_register($1, 'ios', null)`, [T2]);
ok('registering again signed out unlinks it', (await one(`select profile_id from push_devices where token = $1`, [T2])).profile_id === null);
await as(db, M, `select push_register($1, 'ios', null)`, [T2]);
await as(db, M2, `select push_register($1, 'android', 'SO')`, [T3]);
await refuses('the public cannot read devices', async () => {
  const rows = await as(db, null, `select * from push_devices`);
  if (!rows.length) throw new Error('no rows visible (RLS)'); return rows;
}, /RLS|permission/);
ok('nor can a signed-in member', (await as(db, M, `select count(*)::int n from push_devices`))[0].n === 0);
const p = (await as(db, null, `select push_prefs($1, '{"war": false, "olole_cusub": true, "junk": 1}'::jsonb) p`, [T1]))[0].p;
ok('switches are saved, unknown ones dropped', p.war === false && p.olole_cusub === true && !('junk' in p));
await refuses('a switch for an unknown phone is refused', () => as(db, null, `select push_prefs('ExponentPushToken[zzzzzzzzzzzzzzzzzz]', '{}'::jsonb)`), /diiwaan gashna/);

console.log('campaign news');
const cid = (await as(db, A, `insert into campaigns (slug, title, is_published, status, country) values ('ceel-ke', 'Ceel Kenya', true, 'furan', 'KE') returning id`))[0].id;
ok('a newly published campaign queues "olole_cusub" with its country', (await outbox('olole_cusub')).some((o) => o.ref_id === cid && o.detail === 'KE'));
ok('…and wakes the sender with the same hook as email', (await one(`select count(*)::int n from net.calls where body ? 'push'`)).n >= 1);
ok('following works', (await as(db, null, `select push_follow($1, 'ceel-ke', true) f`, [T1]))[0].f === true);
ok('…and registering again lists it', (await as(db, null, `select push_register($1) r`, [T1]))[0].r.follows[0] === 'ceel-ke');
await refuses('an unpublished campaign cannot be followed', async () => {
  await as(db, A, `insert into campaigns (slug, title) values ('qarsoon', 'Qarsoon')`);
  return as(db, null, `select push_follow($1, 'qarsoon', true)`, [T1]);
}, /lama helin/);
const uid = (await as(db, A, `insert into campaign_updates (campaign_id, title, is_published) values ($1, 'Ceelka waa la qoday', true) returning id`, [cid]))[0].id;
ok('a published update queues "war"', (await outbox('war')).some((o) => o.ref_id === uid));
const draft = (await as(db, A, `insert into campaign_updates (campaign_id, title, is_published) values ($1, 'Qabyo', false) returning id`, [cid]))[0].id;
ok('a draft queues nothing', !(await outbox('war')).some((o) => o.ref_id === draft));
await as(db, A, `update campaign_updates set is_published = true where id = $1`, [draft]);
ok('…until it is published', (await outbox('war')).some((o) => o.ref_id === draft));
ok('unfollowing works', (await as(db, null, `select push_follow($1, 'ceel-ke', false) f`, [T1]))[0].f === false);

console.log('help requests');
const ref = (await as(db, null, `select submit_help_request(p_full_name => 'Amina', p_phone => '+254712345678', p_village => null, p_district => null, p_category => 'Caafimaad', p_urgency => 'caadi', p_household_size => 3, p_description => 'Waxaan u baahanahay daawo', p_for_someone_else => false, p_consent => true, p_country => 'KE') r`))[0].r;
ok('a wrong last-4 does not watch the request', (await as(db, null, `select push_watch_request($1, $2, '0000') w`, [T1, ref]))[0].w === false);
ok('the right one does', (await as(db, null, `select push_watch_request($1, $2, '5678') w`, [T1, ref]))[0].w === true);
const hid = (await one(`select id from help_requests where ref_code = $1`, [ref])).id;
await as(db, A, `update help_requests set status = 'la eegayaa' where id = $1`, [hid]);
ok('a status change of a watched request queues "codsi"', (await outbox('codsi')).some((o) => o.ref_id === hid && o.detail === 'la eegayaa'));
for (let i = 0; i < 5; i++) await as(db, null, `select push_watch_request($1, 'CC-FFFFFF', '1111')`, [T3]);
await refuses('five wrong tries in an hour lock guessing out', () => as(db, null, `select push_watch_request($1, $2, '5678')`, [T3, ref]), /Isku day badan/);

console.log('chat');
const th = (await one(`insert into chat_threads (kind, name) values ('koox', 'Koox tijaabo') returning id`)).id;
await db.query(`insert into chat_members (thread_id, user_id) values ($1, $2), ($1, $3)`, [th, M, M2]);
await db.query(`insert into chat_messages (thread_id, sender, author, body, kind) values ($1, 'xubin', $2, 'Asc', 'qoraal')`, [th, M]);
await db.query(`insert into chat_messages (thread_id, sender, author, body, kind) values ($1, 'xubin', $2, 'Sidee tahay', 'qoraal')`, [th, M]);
const f = (await outbox('fariin')).filter((o) => o.detail === th);
ok('a group message queues "fariin" — a burst becomes one', f.length === 1, JSON.stringify(f.length));

console.log('reactions');
const V = '11111111-2222-4333-8444-555555555555';
const V2 = '66666666-7777-4888-9999-aaaaaaaaaaaa';
let c = (await as(db, null, `select * from react($1, $2, 'duco', true)`, [uid, V]))[0];
ok('a duco counts', c.duco === 1 && c.mahad === 0);
c = (await as(db, null, `select * from react($1, $2, 'duco', true)`, [uid, V]))[0];
ok('the same phone twice still counts once', c.duco === 1);
c = (await as(db, null, `select * from react($1, $2, 'duco', true)`, [uid, V2]))[0];
await as(db, null, `select * from react($1, $2, 'jacayl', true)`, [uid, V2]);
ok('the public reads the counts', JSON.stringify((await as(db, null, `select duco, mahad, jacayl from update_reaction_counts where update_id = $1`, [uid]))[0]) === '{"duco":2,"mahad":0,"jacayl":1}');
c = (await as(db, null, `select * from react($1, $2, 'duco', false)`, [uid, V]))[0];
ok('a reaction can be taken back', c.duco === 1);
await refuses('a bad voter id is refused', () => as(db, null, `select * from react($1, 'x', 'duco', true)`, [uid]), /khaldan/);
await refuses('an unknown kind is refused', () => as(db, null, `select * from react($1, $2, 'laugh', true)`, [uid, V]), /aan la aqoon/);
const hidden = (await as(db, A, `insert into campaign_updates (campaign_id, title, is_published) values ($1, 'Qoraal qarsoon', false) returning id`, [cid]))[0].id;
await refuses('unpublished news cannot be reacted to', () => as(db, null, `select * from react($1, $2, 'duco', true)`, [hidden, V]), /lama helin/);
ok('the voters themselves stay private', (await as(db, null, `select count(*)::int n from update_reactions`).catch(() => [{ n: 0 }]))[0].n === 0);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
