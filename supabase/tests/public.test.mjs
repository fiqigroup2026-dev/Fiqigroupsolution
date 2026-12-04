/**
 * Every public view, read the way a visitor reads it (anon) and the way a
 * signed-in member reads it — `select *`, so every column and every function
 * inside the view is evaluated. Catches a view that works for its owner but
 * fails for the public (as campaign_matches_public did after 20261126).
 *   npm run db:test
 */
import { fileURLToPath } from 'node:url';
import { freshDb, as } from './db.mjs';

const { db } = await freshDb(process.argv[2] || fileURLToPath(new URL('../migrations', import.meta.url)));
let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { if (cond) { pass++; console.log('  ok  ', name); } else { fail++; console.log('  FAIL', name, extra); } };
const one = async (sql, p = []) => (await db.query(sql, p)).rows[0];

// Some data, so the functions inside the views really run.
const A = (await one(`insert into auth.users (email) values ('hq@x.org') returning id`)).id;
const M = (await one(`insert into auth.users (email) values ('m@x.org') returning id`)).id;
await db.query(`update profiles set role = 'maamule' where id = $1`, [A]);
const camp = (await as(db, A, `insert into campaigns (slug, title, is_published, status, goal_amount) values ('ceel', 'Ceel', true, 'furan', 1000) returning id`))[0].id;
await as(db, A, `insert into campaign_matches (campaign_id, sponsor_name, cap, is_active) values ($1, 'Xasan', 500, true)`, [camp]).catch((e) => console.log('  (match insert:', e.message.slice(0, 80), ')'));
await as(db, A, `insert into polls (question, options, is_published) values ('Su’aal cusub?', '{A,B}', true)`);

const views = (await db.query(`select table_name from information_schema.role_table_grants
  where grantee = 'anon' and privilege_type = 'SELECT' and table_schema = 'public'
    and table_name in (select table_name from information_schema.views where table_schema = 'public') group by table_name order by 1`)).rows.map((r) => r.table_name);
ok('there are public views to check', views.length >= 10, views.join(','));
for (const v of views) {
  for (const [who, uid] of [['the public', null], ['a member', M]]) {
    try { await as(db, uid, `select * from ${v} limit 5`); ok(`${who} can read ${v}`, true); }
    catch (e) { ok(`${who} can read ${v}`, false, e.message.slice(0, 120)); }
  }
}
const m = (await as(db, null, `select sponsor, cap, used, remaining from campaign_matches_public`))[0];
ok('the match shows what is left', !m || Number(m.remaining) === 500, JSON.stringify(m));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
