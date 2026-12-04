/**
 * Community polls and notices, tested on a fresh local database built from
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

console.log('polls');
const p = (await as(db, KG, `insert into polls (question, options, is_published) values ('Mashruucee xiga?', '{Ceel,Iskuul,Caafimaad}', true) returning id, country, created_by`))[0];
ok('a branch poll takes the branch country and its author', p.country === 'KE' && p.created_by === KG);
await refuses('a treasurer cannot start a poll', () => as(db, SX, `insert into polls (question, options) values ('Su’aal kale?', '{A,B}')`), /row-level security/);
await refuses('a member cannot start a poll', () => as(db, M, `insert into polls (question, options) values ('Su’aal kale?', '{A,B}')`), /row-level security/);
await refuses('a poll needs two choices', () => as(db, A, `insert into polls (question, options) values ('Hal doorasho?', '{A}')`), /check/);
ok('the Somali branch does not see the Kenyan poll', (await as(db, SX, `select count(*)::int n from polls`))[0].n === 0);

ok('a vote returns the counts', JSON.stringify((await as(db, null, `select vote($1, $2, 1) c`, [p.id, V1]))[0].c) === '[0,1,0]');
await as(db, null, `select vote($1, $2, 1)`, [p.id, V2]);
ok('a second phone adds to it', JSON.stringify((await as(db, null, `select counts, total from polls_public where id = $1`, [p.id]))[0].counts) === '[0,2,0]');
await as(db, null, `select vote($1, $2, 0)`, [p.id, V1]);
const after = (await as(db, null, `select counts, total from polls_public where id = $1`, [p.id]))[0];
ok('changing a vote moves it (one vote per phone)', JSON.stringify(after.counts) === '[1,1,0]' && after.total === 2);
await as(db, null, `select vote($1, $2, null)`, [p.id, V2]);
ok('taking a vote back removes it', (await as(db, null, `select total from polls_public where id = $1`, [p.id]))[0].total === 1);
await refuses('a choice out of range is refused', () => as(db, null, `select vote($1, $2, 7)`, [p.id, V1]), /Doorasho khaldan|check/);
await refuses('a bad voter id is refused', () => as(db, null, `select vote($1, 'x', 0)`, [p.id]), /Aqoonsi/);
ok('nobody reads the votes directly', (await as(db, null, `select count(*)::int n from poll_votes`))[0].n === 0);
ok('… not even staff (no policy)', (await as(db, A, `select count(*)::int n from poll_votes`))[0].n === 0);
await refuses('choices are fixed once people voted', () => as(db, A, `update polls set options = '{X,Y}' where id = $1`, [p.id]), /lama beddeli karo/);
await as(db, A, `update polls set closes_at = now() - interval '1 minute' where id = $1`, [p.id]);
await refuses('a closed poll takes no votes', () => as(db, null, `select vote($1, $2, 2)`, [p.id, V2]), /xiray/);
ok('the public sees it as closed', (await as(db, null, `select closed from polls_public where id = $1`, [p.id]))[0].closed === true);
const draft = (await as(db, A, `insert into polls (question, options) values ('Qabyo weli?', '{A,B}') returning id`))[0].id;
ok('a draft poll is not public', (await as(db, null, `select count(*)::int n from polls_public where id = $1`, [draft]))[0].n === 0);
await refuses('and takes no votes', () => as(db, null, `select vote($1, $2, 0)`, [draft, V1]), /lama helin/);

console.log('notices');
const nid = (await as(db, null, `select submit_notice('geeri', 'Geerida Xaaji Cali', 'Aaska waa berri.', 'Hodan', '0615000000', 'ke') id`))[0].id;
const n = await one(`select status, country from notices where id = $1`, [nid]);
ok('anyone can send a notice; it waits, in the right country', n.status === 'sugaya' && n.country === 'KE');
ok('a waiting notice is not public', (await as(db, null, `select count(*)::int n from notices_public`))[0].n === 0);
await refuses('a bad kind is refused', () => as(db, null, `select submit_notice('xxx', 'Cinwaan', null, 'Hodan', '0615000000')`), /check/);
ok('the public cannot read notices (phones)', (await as(db, null, `select count(*)::int n from notices`))[0].n === 0);
ok('the Somali branch does not see the Kenyan notice', (await as(db, SX, `select count(*)::int n from notices`))[0].n === 0);
await as(db, KG, `update notices set status = 'la ansixiyay' where id = $1`, [nid]);
ok('approving stamps who did it', (await one(`select moderated_by from notices where id = $1`, [nid])).moderated_by === KG);
const pub = (await as(db, null, `select * from notices_public where id = $1`, [nid]))[0];
ok('approved, it is public — without the phone', pub && pub.title === 'Geerida Xaaji Cali' && !('contact' in pub));
ok('a tap adds a prayer', (await as(db, null, `select notice_react($1, $2, true) n`, [nid, V1]))[0].n === 1);
ok('the same phone twice still counts once', (await as(db, null, `select notice_react($1, $2, true) n`, [nid, V1]))[0].n === 1);
ok('and can take it back', (await as(db, null, `select notice_react($1, $2, false) n`, [nid, V1]))[0].n === 0);
await refuses('a member cannot approve notices', () => as(db, M, `update notices set status = 'la ansixiyay'`).then(async () => {
  if ((await one(`select count(*)::int n from notices where moderated_by = $1`, [M])).n === 0) throw new Error('row-level security: nothing changed');
}), /row-level/);

console.log('notifications');
const out = (await db.query(`select event, ref_id, detail from push_outbox order by id`)).rows;
ok('publishing a poll queues a notification for its country', out.some((r) => r.event === 'codbixin' && r.ref_id === p.id && r.detail === 'KE'));
ok('a draft poll does not', !out.some((r) => r.event === 'codbixin' && r.ref_id === draft));
ok('approving a notice queues one too', out.some((r) => r.event === 'ogeysiis_bulsho' && r.ref_id === nid && r.detail === 'KE'));
await as(db, KG, `update notices set status = 'la diiday' where id = $1`, [nid]);
await as(db, KG, `update notices set status = 'la ansixiyay' where id = $1`, [nid]);
ok('showing it again after hiding notifies again', (await db.query(`select count(*)::int n from push_outbox where event = 'ogeysiis_bulsho'`)).rows[0].n === 2);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
