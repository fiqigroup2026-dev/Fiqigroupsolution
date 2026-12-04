/**
 * Community events and RSVP, tested on a fresh local database built from
 * every migration (PGlite — no Docker, no network).   npm run db:test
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

const A = (await one(`insert into auth.users (email) values ('hq@x.org') returning id`)).id;
const KG = (await one(`insert into auth.users (email) values ('ke@x.org') returning id`)).id;
const SX = (await one(`insert into auth.users (email) values ('so@x.org') returning id`)).id;
const M = (await one(`insert into auth.users (email) values ('m@x.org') returning id`)).id;
await db.query(`update profiles set role = 'maamule' where id = $1`, [A]);
await db.query(`update profiles set role = 'guddi', branch = 'KE' where id = $1`, [KG]);
await db.query(`update profiles set role = 'xisaabiye', branch = 'SO' where id = $1`, [SX]);
await db.query(`insert into push_devices (token, country) values ('ExponentPushToken[kenyaphone000000000]', 'KE')`);

const V1 = '11111111-2222-4333-8444-555555555555';
const V2 = '66666666-7777-4888-9999-aaaaaaaaaaaa';
const V3 = '77777777-7777-4888-9999-aaaaaaaaaaaa';
const soon = "now() + interval '3 days'";

console.log('events');
const e1 = (await as(db, KG, `insert into events (title, kind, starts_at, location, capacity, is_published) values ('Kulanka bulshada Nairobi', 'kulan', ${soon}, 'Eastleigh', 2, true) returning id, country, created_by`))[0];
ok('a branch event takes the branch country and its author', e1.country === 'KE' && e1.created_by === KG);
ok('the Somali branch does not see it', (await as(db, SX, `select count(*)::int n from events`))[0].n === 0);
ok('head office does', (await as(db, A, `select count(*)::int n from events`))[0].n === 1);
await refuses('a Kenyan officer cannot add a Somali event', () => as(db, KG, `insert into events (title, starts_at, country) values ('Xxx', ${soon}, 'SO')`), /row-level security/);
await refuses('a member cannot add events', () => as(db, M, `insert into events (title, starts_at) values ('Xxx', ${soon})`), /row-level security/);
const draft = (await as(db, A, `insert into events (title, starts_at) values ('Qabyo', ${soon}) returning id`))[0].id;
ok('the public sees published events only', JSON.stringify((await as(db, null, `select title from events_public`)).map((r) => r.title)) === '["Kulanka bulshada Nairobi"]');
await refuses('ends before it starts is refused', () => as(db, A, `insert into events (title, starts_at, ends_at) values ('Xxx', now() + interval '2 days', now() + interval '1 day')`), /check/);
await refuses('an online link must be https', () => as(db, A, `insert into events (title, starts_at, online_url) values ('Xxx', ${soon}, 'http://x.com')`), /check/);
ok('publishing notifies phones in its country ("munaasabad")', (await one(`select count(*)::int n from push_outbox where event = 'munaasabad' and ref_id = $1 and detail = 'KE'`, [e1.id])).n === 1);
ok('a draft does not', (await one(`select count(*)::int n from push_outbox where ref_id = $1`, [draft])).n === 0);

console.log('rsvp');
ok('saying "I am coming" counts', (await as(db, null, `select rsvp($1, $2, true, 'Amina') n`, [e1.id, V1]))[0].n === 1);
ok('saying it twice still counts once', (await as(db, null, `select rsvp($1, $2, true, null) n`, [e1.id, V1]))[0].n === 1);
ok('…and keeps the name given first', (await one(`select name from event_rsvps where voter = $1`, [V1])).name === 'Amina');
ok('the public sees how many are coming', (await as(db, null, `select going from events_public where id = $1`, [e1.id]))[0].going === 1);
await as(db, null, `select rsvp($1, $2, true, null)`, [e1.id, V2]);
await refuses('a full event takes no more', () => as(db, null, `select rsvp($1, $2, true, null)`, [e1.id, V3]), /buuxsantay/);
ok('taking it back frees the place', (await as(db, null, `select rsvp($1, $2, false) n`, [e1.id, V2]))[0].n === 1);
ok('the Kenyan branch sees who is coming', (await as(db, KG, `select name from event_rsvps`)).map((r) => r.name).join() === 'Amina');
ok('the Somali branch does not', (await as(db, SX, `select count(*)::int n from event_rsvps`))[0].n === 0);
ok('the public cannot read names', (await as(db, null, `select count(*)::int n from event_rsvps`).catch(() => [{ n: 0 }]))[0].n === 0);
await refuses('an unpublished event takes no RSVP', () => as(db, null, `select rsvp($1, $2, true, null)`, [draft, V1]), /lama helin/);
await refuses('a bad voter id is refused', () => as(db, null, `select rsvp($1, 'me', true, null)`, [e1.id]), /khaldan/);
const past = (await as(db, A, `insert into events (title, starts_at, is_published) values ('Hore', now() - interval '2 days', true) returning id`))[0].id;
await refuses('a past event takes no RSVP', () => as(db, null, `select rsvp($1, $2, true, null)`, [past, V1]), /dhammaatay/);
ok('a past event is not announced', (await one(`select count(*)::int n from push_outbox where ref_id = $1`, [past])).n === 0);
await as(db, A, `update events set country = 'SO' where id = $1`, [e1.id]);
ok('moving an event moves its RSVPs', (await one(`select country from event_rsvps where voter = $1`, [V1])).country === 'SO');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
