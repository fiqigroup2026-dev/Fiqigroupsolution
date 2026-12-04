/**
 * Scheduled jobs and the error log (20261219090000_jobs_and_error_log.sql).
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
  await db.query(`update profiles set role = $2, branch = $3 where id = $1`, [id, role, branch]);
  return id;
};
const A = await user('a@x.org', 'maamule');
const KA = await user('ka@x.org', 'maamule', 'KE');
const X = await user('x@x.org', 'xisaabiye');
const G = await user('g@x.org', 'guddi');
const M = await user('m@x.org', 'xubin');
const calls = async () => Number((await one(`select count(*) n from net.calls`)).n);

/* ------------------------------------------------------------ the error log */

await as(db, null, `select log_client_error('site', 'TypeError: x is undefined', '/olole.html?slug=ceel&t=abc#top', 'at load (olole.js:12:3)', null)`);
await as(db, null, `select log_client_error('site', 'TypeError: x is undefined', '/olole.html?slug=other', 'at load (olole.js:12:3)', null)`);
let r = (await db.query(`select * from client_errors`)).rows;
ok('the public can report an error', r.length === 1);
ok('the same error on the same page is one row with a count', r[0]?.hits === 2, JSON.stringify(r[0]));
ok('the query string is not kept (no slugs, no tokens)', r[0]?.where_at === '/olole.html', r[0]?.where_at);

await as(db, null, `select log_client_error('app', 'Failed for amina@example.org, phone +252 61 555 1234, jwt eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig and /rasiid.html?token=secret123', 'rasiid/[token]', null, '1.4.0')`);
const scrub = (await one(`select message from client_errors where source = 'app'`)).message;
ok('emails are removed', !/amina@example\.org/.test(scrub) && /\[email\]/.test(scrub), scrub);
ok('phone numbers are removed', !/555 1234/.test(scrub) && /\[number\]/.test(scrub), scrub);
ok('sign-in tokens are removed', !/eyJhbGci/.test(scrub) && /\[token\]/.test(scrub), scrub);
ok('receipt tokens in links are removed', !/secret123/.test(scrub), scrub);

await as(db, null, `select log_client_error('server', 'x', null, null, null)`);
await as(db, null, `select log_client_error('site', '   ', null, null, null)`);
ok('unknown sources and empty messages are ignored', Number((await one(`select count(*) n from client_errors`)).n) === 2);
await as(db, null, `select log_client_error('portal', repeat('a', 5000), repeat('/x', 500), repeat('s', 9000), repeat('v', 99))`);
const big = await one(`select length(message) m, length(where_at) w, length(detail) d, length(app_version) v from client_errors where source = 'portal'`);
ok('long reports are cut to size', big.m <= 300 && big.w <= 160 && big.d <= 1200 && big.v <= 40, JSON.stringify(big));

// flood: at most 300 distinct rows a day; after that only counts go up
await db.query(`insert into client_errors (source, fingerprint, message) select 'site', 'f' || g, 'm' || g from generate_series(1, 300) g`);
const before = Number((await one(`select count(*) n from client_errors`)).n);
await as(db, null, `select log_client_error('site', 'brand new error after the cap', '/x.html', null, null)`);
ok('a flood cannot grow the table past the daily cap', Number((await one(`select count(*) n from client_errors`)).n) === before);
await as(db, null, `select log_client_error('site', 'TypeError: x is undefined', '/olole.html', null, null)`);
ok('…but a known error still counts', (await one(`select hits from client_errors where message = 'TypeError: x is undefined'`)).hits === 3);
await db.query(`delete from client_errors where fingerprint like 'f%'`);

ok('head office administrator reads the log', (await as(db, A, `select count(*) n from client_errors`))[0].n > 0);
ok('a branch administrator does not', Number((await as(db, KA, `select count(*) n from client_errors`))[0].n) === 0);
ok('a treasurer does not', Number((await as(db, X, `select count(*) n from client_errors`))[0].n) === 0);
ok('a member does not', Number((await as(db, M, `select count(*) n from client_errors`))[0].n) === 0);
await refuses('the public cannot read it', () => as(db, null, `select * from client_errors`), /permission denied/);
await refuses('nobody writes it directly (only through the function)', () => as(db, A, `insert into client_errors (source, fingerprint, message) values ('site', 'z', 'z')`), /permission denied|row-level security/);
await refuses('nobody edits it', () => as(db, A, `update client_errors set hits = 0`).then(async () => {
  if (Number((await one(`select count(*) n from client_errors where hits = 0`)).n) === 0) throw new Error('permission denied (no rows changed)');
}), /permission denied/);

/* ------------------------------------------------------------ retries */

await refuses('the public cannot run the jobs', () => as(db, null, `select job_retry_outbox()`), /permission denied/);
await refuses('…nor staff', () => as(db, A, `select job_weekly_summary()`), /permission denied/);
await refuses('…nor read the weekly numbers', () => as(db, A, `select week_summary(7)`), /permission denied/);

ok('no hook configured: the retry job does nothing', (await one(`select job_retry_outbox() n`)).n === 0);
await db.query(`insert into integration_secrets (name, value) values ('ogeysiis_url', 'https://fn.example/ogeysiis'), ('ogeysiis_key', 'k1')
  on conflict (name) do update set value = excluded.value`);
let c0 = await calls();
ok('nothing waiting: no call', (await one(`select job_retry_outbox() n`)).n === 0 && (await calls()) === c0);

await db.query(`insert into email_outbox (event, status, attempts, created_at) values ('tijaabo', 'sugaya', 0, now())`);
ok('a brand-new email is left to its first send', (await one(`select job_retry_outbox() n`)).n === 0);
await db.query(`insert into email_outbox (event, status, attempts, created_at) values ('tijaabo', 'khalad', 2, now() - interval '20 minutes')`);
c0 = await calls();
ok('a failed email: one call to send what is waiting', (await one(`select job_retry_outbox() n`)).n === 1 && (await calls()) === c0 + 1);
const last = await one(`select url, body from net.calls order by id desc limit 1`);
ok('…to ogeysiis, asking it to flush', last.url === 'https://fn.example/ogeysiis' && JSON.stringify(last.body) === '{}', JSON.stringify(last));
await db.query(`update email_outbox set attempts = 5 where status = 'khalad'`);
await db.query(`insert into email_outbox (event, status, attempts, created_at) values ('tijaabo', 'sugaya', 0, now() - interval '5 days')`);
ok('given up (5 tries) or too old: no more calls', (await one(`select job_retry_outbox() n`)).n === 0);
await db.query(`insert into push_outbox (event, ref_id, status, created_at) values ('war', '1', 'sugaya', now() - interval '10 minutes')`);
ok('a waiting push: a push flush', (await one(`select job_retry_outbox() n`)).n === 1
  && JSON.stringify((await one(`select body from net.calls order by id desc limit 1`)).body) === '{"push":0}');

/* ------------------------------------------------------------ the week */

const c1 = (await as(db, A, `insert into campaigns (slug, title, is_published, status) values ('ceel', 'Ceel', true, 'furan') returning id`))[0].id;
await as(db, X, `insert into contributions (campaign_id, donor_name, amount) values ($1, 'Cali', 100), ($1, 'Xaawo', 50)`, [c1]);
await as(db, X, `insert into contributions (campaign_id, donor_name, amount, currency) values ($1, 'Xasan', 20000, 'SOS')`, [c1]);
await as(db, X, `insert into contributions (campaign_id, donor_name, amount, status) values ($1, 'Ballan', 500, 'ballanqaad')`, [c1]);
await as(db, X, `insert into expenses (campaign_id, title, amount, status, fund) values ($1, 'Tuubooyin', 30, 'la gudbiyay', 'Guud')`, [c1]);
const s = (await one(`select week_summary(7) s`)).s;
const usd = s.gifts.find((g) => g.currency === 'USD');
ok('the week: gifts per currency, received only', usd?.n === 2 && Number(usd.amount) === 150 && s.gifts.find((g) => g.currency === 'SOS')?.n === 1, JSON.stringify(s.gifts));
ok('…expenses waiting for a second person', s.expenses_waiting === 1, String(s.expenses_waiting));
ok('…and the error log', s.errors >= 2 && s.error_hits >= 4, `${s.errors} ${s.error_hits}`);

ok('the weekly email is queued', (await one(`select job_weekly_summary() q`)).q === true);
ok('…once a week, however often the job runs', (await one(`select job_weekly_summary() q`)).q === false
  && Number((await one(`select count(*) n from email_outbox where event = 'toddobaad'`)).n) === 1);
await db.query(`delete from email_outbox where event = 'toddobaad'`);
await db.query(`update org_settings set notify = coalesce(notify, '{}'::jsonb) || '{"toddobaad": false}' where id = 1`);
ok('switched off in Dejinta → Email: nothing is queued', (await one(`select job_weekly_summary() q`)).q === false
  && Number((await one(`select count(*) n from email_outbox where event = 'toddobaad'`)).n) === 0);

/* ------------------------------------------------------------ housekeeping */

await db.query(`insert into client_errors (day, source, fingerprint, message) values (current_date - 61, 'site', 'old', 'old one'), (current_date - 59, 'site', 'kept', 'recent one')`);
ok('the prune job removes errors older than 60 days', (await one(`select job_prune() n`)).n === 1
  && !(await one(`select 1 x from client_errors where fingerprint = 'old'`)) && !!(await one(`select 1 x from client_errors where fingerprint = 'kept'`)));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
