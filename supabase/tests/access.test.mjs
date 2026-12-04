/**
 * Totals that stay right at any size (ledger_public, gifts_daily_public),
 * two-step for the committee, two-step reset requests, and API hygiene.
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
const user = async (email, role) => {
  const id = (await one(`insert into auth.users (email) values ($1) returning id`, [email])).id;
  await db.query(`update profiles set role = $2 where id = $1`, [id, role]);
  return id;
};
const A = await user('a@x.org', 'maamule');
const X = await user('x@x.org', 'xisaabiye');
const G = await user('g@x.org', 'guddi');
const M = await user('m@x.org', 'xubin');

/* --------------------------------------------------------- the ledger */

const c1 = (await as(db, A, `insert into campaigns (slug, title, is_published, status, category) values ('ceel', 'Ceel', true, 'furan', 'Biyo') returning id`))[0].id;
const c2 = (await as(db, A, `insert into campaigns (slug, title, is_published, status) values ('qabyo', 'Qabyo', false, 'qabyo') returning id`))[0].id;
// 1,250 gifts: more than one API page, the case the old pages got wrong
await as(db, X, `insert into contributions (campaign_id, donor_name, amount, received_on, fund)
  select $1, 'Bixiye ' || g, (g % 7) + 1, current_date - (g % 60), case when g % 3 = 0 then 'Zakada' else 'Guud' end::public.fund_type from generate_series(1, 1250) g`, [c1]);
await as(db, X, `insert into contributions (campaign_id, donor_name, amount, currency) values ($1, 'Xasan', 10000, 'SOS')`, [c1]);
await as(db, X, `insert into contributions (campaign_id, donor_name, amount) values ($1, 'Qarsoon', 999)`, [c2]); // a draft project
await as(db, X, `insert into contributions (campaign_id, donor_name, amount, status) values ($1, 'Ballan', 500, 'ballanqaad')`, [c1]); // a pledge
await as(db, X, `insert into expenses (campaign_id, title, amount, status, fund) values ($1, 'Tuubooyin', 300, 'la gudbiyay', 'Guud')`, [c1]);
const exp2 = (await as(db, X, `insert into expenses (campaign_id, title, amount, status, fund) values ($1, 'Matoor', 200, 'la gudbiyay', 'Guud') returning id`, [c1]))[0].id;

const raw = await one(`select sum(amount) filter (where currency = 'USD') usd, count(*) filter (where currency = 'USD') n from contributions_public`);
const led = (await as(db, null, `select sum(amount) filter (where kind = 'in' and currency = 'USD') usd, sum(n) filter (where kind = 'in' and currency = 'USD') n, count(*) rows from ledger_public`))[0];
ok('the public can read the ledger sums', led != null);
ok('ledger sums equal the gifts row by row (1,250 gifts, past one API page)', Number(led.usd) === Number(raw.usd) && Number(led.n) === 1250, `${led.usd}/${led.n} vs ${raw.usd}/${raw.n}`);
ok('…in far fewer rows than gifts', Number(led.rows) < 200, String(led.rows));
ok('drafts and pledges stay out', !(await as(db, null, `select 1 from ledger_public where campaign_id = $1`, [c2])).length
  && Number(led.usd) === Number((await one(`select sum(amount) s from contributions where campaign_id = $1 and status = 'la helay' and currency = 'USD'`, [c1])).s));
ok('shillings are a separate currency, never mixed in', Number((await as(db, null, `select sum(amount) s from ledger_public where currency = 'SOS'`))[0].s) === 10000);
ok('only approved expenses count', !(await as(db, null, `select 1 from ledger_public where kind = 'out'`)).length);
const daily = (await as(db, null, `select sum(amount) filter (where currency = 'USD') s, sum(n) filter (where currency = 'USD') n from gifts_daily_public`))[0];
ok('gifts by day add up too', Number(daily.s) === Number(raw.usd) && Number(daily.n) === 1250);
ok('no names in either', !Object.keys((await as(db, null, `select * from ledger_public limit 1`))[0]).some((k) => /name|phone|donor/.test(k)));

/* ------------------------------------------------ two-step: committee */

await refuses('a committee member without two-step cannot approve',
  async () => { const r = await as(db, G, `update expenses set status = 'la ansixiyay' where id = $1 returning id`, [exp2], { aal: 'aal1' }); if (!r.length) throw new Error('row-level security: nothing updated'); },
  /row-level security|nothing updated/);
ok('with two-step, they can', (await as(db, G, `update expenses set status = 'la ansixiyay' where id = $1 returning id`, [exp2])).length === 1);
ok('…and the approval shows in the public ledger', Number((await as(db, null, `select sum(amount) s from ledger_public where kind = 'out'`))[0].s) === 200);
ok('members are not asked for two-step', (await as(db, M, `select public.mfa_ok() ok`, [], { aal: 'aal1' }))[0].ok === true);

/* --------------------------------------------- two-step reset requests */

await db.query(`insert into role_requests (user_id, role, requested_by, kind) values ($1, 'xisaabiye', $2, 'reset_2fa')`, [X, A]);
await db.query(`insert into role_requests (user_id, role, requested_by) values ($1, 'maamule', $2)`, [X, A]);
ok('a reset request and a role request can wait side by side', Number((await one(`select count(*) n from role_requests where user_id = $1 and status = 'sugaya'`, [X])).n) === 2);
await refuses('but only one open reset request per person',
  () => db.query(`insert into role_requests (user_id, role, requested_by, kind) values ($1, 'xisaabiye', $2, 'reset_2fa')`, [X, A]), /duplicate key/);
await refuses('an unknown kind is refused',
  () => db.query(`insert into role_requests (user_id, role, requested_by, kind) values ($1, 'xisaabiye', $2, 'other')`, [G, A]), /check constraint/);
ok('members cannot read requests', !(await as(db, M, `select id from role_requests`)).length);

/* ------------------------------------------------------------ hygiene */

await refuses('trigger functions cannot be called over the API', () => as(db, null, `select public.set_row_country()`), /permission denied|trigger functions/);
await refuses('…not even by staff', () => as(db, A, `select public.set_updated_at()`), /permission denied|trigger functions/);
const leftover = await one(`select count(*) n from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prorettype = 'trigger'::regtype and has_function_privilege('anon', p.oid, 'execute')`);
ok('no trigger function is executable by the public', Number(leftover.n) === 0, String(leftover.n));
ok('campaign_phase has a fixed search_path', (await one(`select proconfig from pg_proc where proname = 'campaign_phase'`)).proconfig?.some((c) => c.startsWith('search_path=')));
ok('…and still works', (await one(`select campaign_phase('xiran', true, null) p`)).p === 'completed');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
