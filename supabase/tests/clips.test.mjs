/**
 * Clips on campaign news, tested on a fresh local database built from every
 * migration (PGlite — no Docker, no network).   npm run db:test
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
const X = (await one(`insert into auth.users (email) values ('x@x.org') returning id`)).id;
const G = (await one(`insert into auth.users (email) values ('g@x.org') returning id`)).id;
const M = (await one(`insert into auth.users (email) values ('m@x.org') returning id`)).id;
await db.query(`update profiles set role = 'maamule' where id = $1`, [A]);
await db.query(`update profiles set role = 'xisaabiye' where id = $1`, [X]);
await db.query(`update profiles set role = 'guddi' where id = $1`, [G]);
const camp = (await as(db, A, `insert into campaigns (slug, title, is_published, status) values ('ceel', 'Ceel', true, 'furan') returning id`))[0].id;

console.log('bucket');
const b = await one(`select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'olole-muuqaal'`);
ok('the clips bucket is public with a 50 MB limit', b?.public === true && Number(b.file_size_limit) === 52428800);
ok('it takes mp4 and iPhone video', b.allowed_mime_types.includes('video/mp4') && b.allowed_mime_types.includes('video/quicktime'));
await as(db, X, `insert into storage.objects (bucket_id, name) values ('olole-muuqaal', 'wararka/a.mp4')`);
ok('the treasurer may upload a clip', (await one(`select count(*)::int n from storage.objects where bucket_id = 'olole-muuqaal'`)).n === 1);
await refuses('a member may not', () => as(db, M, `insert into storage.objects (bucket_id, name) values ('olole-muuqaal', 'wararka/b.mp4')`), /row-level security/);
await refuses('nor the public', () => as(db, null, `insert into storage.objects (bucket_id, name) values ('olole-muuqaal', 'wararka/c.mp4')`), /row-level security|permission/);

console.log('updates with clips');
const u = (await as(db, X, `insert into campaign_updates (campaign_id, kind, title, videos, is_published) values ($1, 'war', 'Biyihii way soo baxeen', '{wararka/a.mp4}', true) returning id, videos`, [camp]))[0];
ok('a progress update can carry a clip', u.videos.length === 1);
const pub = (await as(db, null, `select videos, country from campaign_updates_public where id = $1`, [u.id]))[0];
ok('the public view shows the clips', pub?.videos?.[0] === 'wararka/a.mp4');
await refuses('at most three clips', () => as(db, X, `insert into campaign_updates (campaign_id, title, videos) values ($1, 'Badan', '{a,b,c,d}')`, [camp]), /campaign_updates_videos_max|check/);

const p = (await as(db, X, `insert into campaign_updates (campaign_id, kind, title, videos) values ($1, 'dhammays', 'Ceelka waa la dhammeeyay', '{wararka/a.mp4}') returning id`, [camp]))[0].id;
await as(db, G, `update campaign_updates set confirmed_by = $1 where id = $2`, [G, p]);
await as(db, X, `update campaign_updates set is_published = true where id = $1`, [p]);
ok('a confirmed proof with a clip can be published', (await one(`select is_published from campaign_updates where id = $1`, [p])).is_published === true);
await as(db, X, `update campaign_updates set videos = '{wararka/other.mp4}' where id = $1`, [p]);
const after = await one(`select confirmed_by, is_published from campaign_updates where id = $1`, [p]);
ok('changing its clip voids the confirmation and takes it down', after.confirmed_by === null && after.is_published === false);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
