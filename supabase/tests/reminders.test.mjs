/**
 * Reminders and the contact record (20261221090000_reminders_and_contacts.sql):
 * who may log a contact, what each kind needs, branch scope, and the two app
 * reminder jobs (who gets one, once, and the switches that stop them).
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
const count = async (sql, p = []) => Number((await one(sql, p)).n);
const user = async (email, role, branch = null) => {
  const id = (await one(`insert into auth.users (email) values ($1) returning id`, [email])).id;
  await db.query(`update profiles set role = $2, branch = $3 where id = $1`, [id, role, branch]);
  return id;
};
const A = await user('a@x.org', 'maamule');
const X = await user('x@x.org', 'xisaabiye');
const KX = await user('kx@x.org', 'xisaabiye', 'KE');
const G = await user('g@x.org', 'guddi');
const M1 = await user('m1@x.org', 'xubin');
const M2 = await user('m2@x.org', 'xubin');
const M3 = await user('m3@x.org', 'xubin');
const M4 = await user('m4@x.org', 'xubin');
const D1 = await user('d1@x.org', 'xubin');

const mon = (await one(`select to_char(date_trunc('month', (now() at time zone 'Africa/Mogadishu')), 'YYYY-MM-DD') m`)).m;
const today = (await one(`select to_char((now() at time zone 'Africa/Mogadishu')::date, 'YYYY-MM-DD') d`)).d;
const camp = (await as(db, A, `insert into campaigns (slug, title, is_published, status, country) values ('ceel', 'Ceel', true, 'furan', 'SO') returning id`))[0].id;
const gift = async (o) => (await as(db, X, `insert into contributions (campaign_id, donor_name, donor_phone, profile_id, amount, status, due_on, member_id, period)
  values ($1, $2, $3, $4, $5, coalesce($6, 'la helay')::contribution_status, $7::date, $8, $9::date) returning id`,
  [o.camp || camp, o.name || 'Hodan', o.phone || null, o.profile || null, o.amount || 10, o.status || null, o.due || null, o.member || null, o.period || null]))[0].id;
const member = async (name, profile, o = {}) => (await as(db, X, `insert into members (full_name, phone, monthly_amount, joined_on, profile_id, is_active)
  values ($1, $2, 10, coalesce($3::date, date_trunc('month', current_date - 90)::date), $4, coalesce($5, true)) returning id`,
  [name, o.phone || '0615550000', o.joined || null, profile, o.active ?? null]))[0].id;
const device = (profile, prefs = null) => db.query(`insert into push_devices (token, profile_id, prefs) values ($1, $2, coalesce($3::jsonb, '{"war": true, "olole_cusub": true, "codsi": true, "fariin": true}'::jsonb))`,
  [`ExponentPushToken[${Math.random().toString(36).slice(2, 14)}]`, profile, prefs ? JSON.stringify(prefs) : null]);
const log = (uid, kind, o = {}, opts) => as(db, uid, `select (log_contact($1, $2, $3, $4, coalesce($5, 'whatsapp'))).*`, [kind, o.c || null, o.m || null, o.phone || null, o.channel || null], opts);

/* ------------------------------------------------------------ the contact record */
const received = await gift({ name: 'Hodan Cali', phone: '+252 61 555 1234' });
const pledge = await gift({ name: 'Cabdi', phone: '0632220000', status: 'ballanqaad', due: today, profile: D1 });
const kenya = (await as(db, A, `insert into campaigns (slug, title, is_published, status, country) values ('ke', 'Ceelka Kenya', true, 'furan', 'KE') returning id`))[0].id;
const keGift = await gift({ camp: kenya, phone: '+254 700 000000' });

let r = (await log(X, 'rasiid', { c: received }))[0];
ok('a treasurer records a receipt as sent', r.kind === 'rasiid' && r.channel === 'whatsapp' && r.by_id === X && r.contribution_id === received);
ok('…with the last nine digits of the donor’s number', r.phone_key === '615551234', r.phone_key);
ok('…and the gift’s country', r.country === 'SO');
const again = (await log(X, 'rasiid', { c: received }))[0];
ok('a double click is one record', again.id === r.id && (await count(`select count(*) n from donor_contacts`)) === 1);
ok('another way of sending (SMS, in person) can be marked', (await log(A, 'rasiid', { c: received, channel: 'kale' }))[0].channel === 'kale');
await refuses('only the jobs write "app"', () => log(X, 'rasiid', { c: received, channel: 'app' }), /Habka/);
await refuses('a receipt needs a received gift', () => log(X, 'rasiid', { c: pledge }), /tabaruc la helay/);
ok('a pledge reminder', (await log(X, 'ballanqaad', { c: pledge }))[0].kind === 'ballanqaad');
await refuses('…needs an open pledge', () => log(X, 'ballanqaad', { c: received }), /ballanqaad furan/);
ok('a thank-you by phone number alone', (await log(X, 'mahadsanid', { phone: '061 777 8888' }))[0].phone_key === '617778888');
await refuses('…a too-short number is not enough', () => log(X, 'war', { phone: '1234' }), /Taleefan ama tabaruc/);
await refuses('unknown kinds are refused', () => log(X, 'spam', { c: received }), /Nooca/);
await refuses('committee members cannot log contacts', () => log(G, 'rasiid', { c: received }), /Xisaabiyaha ama maamulaha/);
await refuses('members cannot', () => log(M1, 'rasiid', { c: received }), /Xisaabiyaha ama maamulaha/);
await refuses('the public cannot', () => log(null, 'rasiid', { c: received }), /permission denied|Xisaabiyaha/);
await refuses('without two-step sign-in, a treasurer cannot', () => log(X, 'mahadsanid', { phone: '0615551234' }, { aal: 'aal1' }), /2FA/);
await refuses('a branch treasurer cannot log another branch’s gift', () => log(KX, 'rasiid', { c: received }), /laan kale/);
ok('…but can log their own', (await log(KX, 'rasiid', { c: keGift }))[0].country === 'KE');
ok('committee members read the record', (await count(`select count(*) n from donor_contacts`)) === Number((await as(db, G, `select count(*) n from donor_contacts`))[0].n));
ok('a branch reads only its own', Number((await as(db, KX, `select count(*) n from donor_contacts`))[0].n) === 1);
ok('members read nothing', Number((await as(db, M1, `select count(*) n from donor_contacts`))[0].n) === 0);
await refuses('the public reads nothing', () => as(db, null, `select * from donor_contacts`), /permission denied/);
await refuses('nobody writes it directly', () => as(db, A, `insert into donor_contacts (kind, channel) values ('war', 'whatsapp')`), /permission denied|row-level/);

/* ------------------------------------------------------------ dues reminders */
await db.query(`delete from donor_contacts`);
const owes = await member('Owes', M1);
const paid = await member('Paid', M2);
const noApp = await member('No app', M3);
const off = await member('Switched off', M4);
await member('Left', D1, { active: false });
await member('Joins next month', null, { joined: (await one(`select (date_trunc('month', current_date) + interval '1 month')::date d`)).d });
await gift({ member: paid, period: mon, name: 'Paid' });
await device(M1); await device(M2); await device(M4, { war: true, xasuusin: false }); await device(D1);

await refuses('the public cannot run the reminder jobs', () => as(db, null, `select job_dues_reminders()`), /permission denied/);
await refuses('…nor staff', () => as(db, A, `select job_pledge_reminders()`), /permission denied/);

let n = (await one(`select job_dues_reminders() n`)).n;
ok('dues: only the member with the app who hasn’t paid this month', n === 1, String(n));
const q = (await db.query(`select * from push_outbox where event = 'xubinnimo'`)).rows;
ok('…queued for the app with the month', q.length === 1 && q[0].ref_id === owes && q[0].detail === mon.slice(0, 7), JSON.stringify(q));
ok('…and written to the record as sent by the app', (await count(`select count(*) n from donor_contacts where kind = 'xubinnimo' and channel = 'app' and member_id = $1 and period = $2`, [owes, mon])) === 1);
ok('…once a month, however often the job runs', (await one(`select job_dues_reminders() n`)).n === 0);
void noApp; void off;

await db.query(`delete from donor_contacts where kind = 'xubinnimo'`);
await db.query(`update org_settings set notify = coalesce(notify, '{}'::jsonb) || '{"xasuusin": false}' where id = 1`);
ok('head office’s switch stops it', (await one(`select job_dues_reminders() n`)).n === 0);
await db.query(`update org_settings set notify = notify - 'xasuusin' where id = 1`);
ok('…and on again by default', (await one(`select job_dues_reminders() n`)).n === 1);

/* ------------------------------------------------------------ pledge reminders */
await db.query(`delete from donor_contacts where kind = 'ballanqaad'`);
await gift({ name: 'Later', profile: D1, status: 'ballanqaad', due: '2099-01-01' });
await gift({ name: 'Long ago', profile: D1, status: 'ballanqaad', due: (await one(`select (current_date - 40)::text d`)).d });
await gift({ name: 'No account', status: 'ballanqaad', due: today });
await gift({ name: 'No date', profile: D1, status: 'ballanqaad' });
await gift({ name: 'Switched off', profile: M4, status: 'ballanqaad', due: today });
n = (await one(`select job_pledge_reminders() n`)).n;
ok('pledges: only the one due now, made while signed in, on a phone that takes reminders', n === 1, String(n));
const pq = (await db.query(`select * from push_outbox where event = 'ballanqaad'`)).rows;
ok('…queued with the pledge', pq.length === 1 && pq[0].ref_id === pledge);
ok('…once per pledge', (await one(`select job_pledge_reminders() n`)).n === 0);
await db.query(`update org_settings set notify = coalesce(notify, '{}'::jsonb) || '{"xasuusin": false}' where id = 1`);
await db.query(`delete from donor_contacts where kind = 'ballanqaad'`);
ok('head office’s switch stops it too', (await one(`select job_pledge_reminders() n`)).n === 0);
await db.query(`update org_settings set notify = notify - 'xasuusin' where id = 1`);

/* ------------------------------------------------------------ the phone's switch */
const tok = (await one(`select token from push_devices where profile_id = $1`, [M1])).token;
const prefs = (await as(db, M1, `select push_prefs($1, '{"war": true, "olole_cusub": true, "codsi": true, "fariin": true, "xasuusin": false}'::jsonb) p`, [tok]))[0].p;
ok('a phone can switch reminders off', prefs.xasuusin === false);
const older = (await as(db, M1, `select push_prefs($1, '{"war": false}'::jsonb) p`, [tok]))[0].p;
ok('an older app that doesn’t know the switch leaves it on', older.xasuusin === true && older.war === false);
ok('new phones start with reminders on', (await one(`select column_default d from information_schema.columns where table_name = 'push_devices' and column_name = 'prefs'`)).d.includes('xasuusin'));

/* ------------------------------------------------------------ tidy-up */
await db.query(`insert into donor_contacts (kind, channel, phone_key, at) values ('war', 'whatsapp', '615551234', now() - interval '3 years')`);
const before = await count(`select count(*) n from donor_contacts`);
await one(`select job_prune() n`);
ok('the record is kept two years', (await count(`select count(*) n from donor_contacts`)) === before - 1);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
