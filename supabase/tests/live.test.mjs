/**
 * Live updates and safe edits:
 *  - a change moves its area's counter, once per transaction; reactions,
 *    votes and RSVPs don't (they come in bursts);
 *  - the public reads the public counters, never the staff one, and nobody
 *    can write them by hand;
 *  - contributions and expenses carry an updated_at that moves on every
 *    edit, so an edit made from an old copy changes nothing.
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
const v = async () => Object.fromEntries((await db.query('select area, version from live_versions')).rows.map((r) => [r.area, Number(r.version)]));

const A = (await one(`insert into auth.users (email) values ('hq@x.org') returning id`)).id;
const X = (await one(`insert into auth.users (email) values ('x@x.org') returning id`)).id;
const G = (await one(`insert into auth.users (email) values ('g@x.org') returning id`)).id;
const M = (await one(`insert into auth.users (email) values ('m@x.org') returning id`)).id;
await db.query(`update profiles set role = 'maamule' where id = $1`, [A]);
await db.query(`update profiles set role = 'xisaabiye' where id = $1`, [X]);
await db.query(`update profiles set role = 'guddi' where id = $1`, [G]);

const v0 = await v();
ok('every area has a counter', ['campaigns', 'money', 'updates', 'events', 'community', 'wells', 'settings', 'staff'].every((k) => k in v0), JSON.stringify(v0));

/* -------------------------------------------------- what moves which */

const camp = (await as(db, A, `insert into campaigns (slug, title, is_published, status, category) values ('ceel', 'Ceel', true, 'furan', 'Biyo') returning id`))[0].id;
let now = await v();
ok('a new project moves the projects counter', now.campaigns === v0.campaigns + 1);
ok('…and not the money one', now.money === v0.money);

let was = now;
await as(db, X, `insert into contributions (campaign_id, donor_name, amount) values ($1, 'Hodan Cali', 10), ($1, 'Cabdi', 20), ($1, 'Amina', 30)`, [camp]);
now = await v();
ok('three gifts entered together move the money counter once', now.money === was.money + 1, `${was.money} → ${now.money}`);

was = now;
await as(db, X, `insert into contributions (campaign_id, donor_name, amount) values ($1, 'Xasan', 5)`, [camp]);
await as(db, X, `insert into contributions (campaign_id, donor_name, amount) values ($1, 'Faadumo', 5)`, [camp]);
now = await v();
ok('two separate saves move it twice', now.money === was.money + 2);

was = now;
const exp = (await as(db, X, `insert into expenses (campaign_id, title, amount, status) values ($1, 'Tuubooyin', 15, 'la gudbiyay') returning id, updated_at`, [camp]))[0];
now = await v();
ok('an expense moves the money counter', now.money === was.money + 1);

was = now;
const upd = (await as(db, A, `insert into campaign_updates (campaign_id, kind, title, is_published) values ($1, 'war', 'Ceelka waa la qoday', true) returning id`, [camp]))[0].id;
now = await v();
ok('news moves the news counter', now.updates === was.updates + 1);

was = now;
const V1 = '11111111-2222-4333-8444-555555555555';
await as(db, null, `select * from react($1, $2, 'duco', true)`, [upd, V1]);
now = await v();
ok('a reaction does not (bursts would make every phone refresh)', now.updates === was.updates && now.community === was.community);

const p = (await as(db, A, `insert into polls (question, options, is_published) values ('Mashruucee xiga?', '{Ceel,Iskuul}', true) returning id`))[0].id;
was = await v();
await as(db, null, `select vote($1, $2, 1)`, [p, V1]);
now = await v();
ok('a poll vote does not either', now.community === was.community);

const ev = (await as(db, A, `insert into events (title, starts_at, is_published) values ('Kulanka', now() + interval '3 days', true) returning id`))[0].id;
was = await v();
await as(db, null, `select rsvp($1, $2, true, 'Amina')`, [ev, V1]);
now = await v();
ok('nor an RSVP', now.events === was.events);
ok('a new event moves the events counter', was.events === v0.events + 1);

was = await v();
await as(db, null, `select public.submit_help_request(p_full_name => 'Amina', p_phone => '0712345678', p_village => 'Eastleigh', p_district => null, p_category => 'Caafimaad', p_urgency => 'caadi', p_household_size => 4, p_description => 'Waxaan u baahanahay daawo ilmaha', p_for_someone_else => false, p_consent => true)`);
now = await v();
ok('a help request moves the staff counter', now.staff === was.staff + 1);
ok('…and no public one', ['campaigns', 'money', 'updates', 'events', 'community', 'wells', 'settings'].every((k) => now[k] === was[k]));

/* --------------------------------------------------- who reads, who writes */

const pub = await as(db, null, `select area from live_versions order by area`);
ok('the public reads the public counters', pub.length === 7 && !pub.some((r) => r.area === 'staff'), JSON.stringify(pub));
ok('a member does not see the staff counter', !(await as(db, M, `select area from live_versions`)).some((r) => r.area === 'staff'));
ok('staff see it', (await as(db, G, `select area from live_versions`)).some((r) => r.area === 'staff'));
ok('nothing personal in a counter row', Object.keys((await as(db, null, `select * from live_versions limit 1`))[0]).sort().join() === 'area,changed_at,version');
await refuses('the public cannot move a counter', () => as(db, null, `update live_versions set version = version + 1`), /permission denied/);
await refuses('staff cannot either (only changes do)', () => as(db, A, `update live_versions set version = 0 where area = 'money'`), /permission denied/);
await refuses('nobody adds an area', () => as(db, A, `insert into live_versions (area) values ('money2')`), /permission denied/);
await refuses('the bump function cannot be called directly', () => as(db, null, `select public.bump_live()`), /permission denied|trigger functions can only be called as triggers/);

/* ------------------------------------------------------------ safe edits */

const g = (await as(db, X, `select id, updated_at from contributions where donor_name = 'Hodan Cali'`))[0];
ok('gifts carry an updated_at', g.updated_at != null);
await new Promise((r) => setTimeout(r, 5));
await as(db, X, `update contributions set note = 'Waa la xaqiijiyay' where id = $1`, [g.id]);
const g2 = (await as(db, X, `select updated_at from contributions where id = $1`, [g.id]))[0];
ok('an edit moves it', new Date(g2.updated_at) > new Date(g.updated_at));
const stale = await as(db, A, `update contributions set amount = 99 where id = $1 and updated_at = $2 returning id`, [g.id, g.updated_at]);
ok('an edit made from the old copy changes nothing', stale.length === 0 && Number((await one(`select amount from contributions where id = $1`, [g.id])).amount) === 10);
const fresh = await as(db, A, `update contributions set amount = 12 where id = $1 and updated_at = $2 returning id`, [g.id, g2.updated_at]);
ok('one made from the current copy saves', fresh.length === 1);

await new Promise((r) => setTimeout(r, 5));
// once submitted, an administrator may still correct it, while a committee member is deciding
ok('an administrator corrects the amount', (await as(db, A, `update expenses set amount = 150 where id = $1 returning id`, [exp.id])).length === 1);
const approve = await as(db, G, `update expenses set status = 'la ansixiyay' where id = $1 and updated_at = $2 returning id`, [exp.id, exp.updated_at]);
ok('an approval of an expense whose amount just changed saves nothing', approve.length === 0
  && (await one(`select status from expenses where id = $1`, [exp.id])).status === 'la gudbiyay');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
