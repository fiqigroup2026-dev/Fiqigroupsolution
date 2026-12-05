/**
 * Donor statements (20261220090000_donor_statements.sql): who can make one,
 * what goes on it, and that it never shows more than the receipts would.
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
const user = async (email, role, branch = null, name = null) => {
  const id = (await one(`insert into auth.users (email) values ($1) returning id`, [email])).id;
  await db.query(`update profiles set role = $2, branch = $3, full_name = coalesce($4, full_name) where id = $1`, [id, role, branch, name]);
  return id;
};
const A = await user('a@x.org', 'maamule');
const KA = await user('ka@x.org', 'maamule', 'KE');
const X = await user('x@x.org', 'xisaabiye');
const G = await user('g@x.org', 'guddi');
const D = await user('d@x.org', 'xubin', null, 'Hodan Cali Warsame');
const E = await user('e@x.org', 'xubin', null, 'Cabdi Nuur');

const camp = async (slug, country) => (await as(db, A, `insert into campaigns (slug, title, is_published, status, country) values ($1, $2, true, 'furan', $3) returning id`, [slug, `Ololaha ${slug}`, country]))[0].id;
const ceel = await camp('ceel', 'SO');
const kenya = await camp('kenya', 'KE');

const gift = async (o) => (await as(db, X, `insert into contributions
  (campaign_id, donor_name, donor_phone, profile_id, amount, currency, fund, received_on, status, is_anonymous, dedication_kind, dedication_name, due_on)
  values ($1, $2, $3, $4, $5, coalesce($6, 'USD'), coalesce($7, 'Guud')::fund_type, coalesce($8::date, date '2026-03-10'), coalesce($9, 'la helay')::contribution_status, coalesce($10, false), $11, $12, $13)
  returning id, receipt_token`,
  [o.camp || ceel, o.name, o.phone || null, o.profile || null, o.amount, o.currency || null, o.fund || null, o.on || null, o.status || null, o.anon ?? null, o.dk || null, o.dn || null, o.due || null]))[0];

// Hodan (account D): three gifts in 2026, one in 2025, one pledge, one recorded under another spelling
const h1 = await gift({ name: 'Hodan Cali', phone: '+252 61 555 1234', profile: D, amount: 10, on: '2026-01-15' });
const h2 = await gift({ name: 'Hodan Cali', phone: '0615551234', profile: D, amount: 25, fund: 'Zakada', on: '2026-03-20' });
const h3 = await gift({ name: 'Hodan C.', phone: '252615551234', profile: D, amount: 50000, currency: 'SOS', fund: 'Sadaqo', on: '2026-04-02', anon: true, dk: 'xus', dn: 'Aabbe Cali' });
await gift({ name: 'Hodan Cali', profile: D, amount: 40, on: '2025-11-01' });
const pledge = await gift({ name: 'Hodan Cali', profile: D, amount: 500, status: 'ballanqaad', due: '2026-12-30' });
// Others
const c1 = await gift({ name: 'Cabdi Nuur', phone: '+252 63 222 0000', profile: E, amount: 7, on: '2026-02-01' });
const q1 = await gift({ name: 'Qof Qarsoodi', amount: 15, anon: true, on: '2026-05-05' });
const k1 = await gift({ name: 'Hodan Cali', phone: '+254 0615551234', amount: 30, camp: kenya, on: '2026-06-01' });

const st = async (uid, year, tokens = [], phone = null) => (await as(db, uid, `select donor_statement($1, $2::uuid[], $3) s`, [year, tokens, phone]))[0].s;
const total = (s, cur) => s.totals.find((t) => t.currency === cur);

/* ---------------------------------------------------------- signed in */
let s = await st(D, 2026);
ok('your own gifts for the year', s.gifts.length === 3, JSON.stringify(s.gifts.map((g) => g.amount)));
ok('pledges are not on a statement', !s.gifts.some((g) => Number(g.amount) === 500));
ok('dollars and shillings are totalled apart', Number(total(s, 'USD').amount) === 35 && Number(total(s, 'SOS').amount) === 50000, JSON.stringify(s.totals));
ok('dollars come first', s.totals[0].currency === 'USD');
ok('the Zakat portion', Number(total(s, 'USD').zakat) === 25 && Number(total(s, 'SOS').zakat) === 0);
ok('split by fund', s.funds.length === 3 && s.funds.some((f) => f.fund === 'Zakada' && Number(f.amount) === 25));
ok('the years you can choose', JSON.stringify(s.years) === '[2026,2025]', JSON.stringify(s.years));
ok('your account name at the top, even with gifts recorded under other spellings', s.donor.name === 'Hodan Cali Warsame' && s.donor.names_differ === false, JSON.stringify(s.donor));
ok('your own anonymous gift still shows your name on its line', s.gifts.find((g) => g.currency === 'SOS').name === 'Hodan C.');
ok('dedications are kept', s.gifts.find((g) => g.currency === 'SOS').dedication_name === 'Aabbe Cali');
ok('receipt numbers in the usual form', /^R-2026-\d{4}$/.test(s.gifts[0].receipt_no), s.gifts[0].receipt_no);
ok('oldest first', s.gifts[0].date === '2026-01-15');
ok('no phone on your own statement', s.donor.phone_tail === null);
ok('organisation details for the letterhead', 'name' in s.org);
ok('another year', (await st(D, 2025)).gifts.length === 1);
ok('a year with nothing is empty, not an error', (await st(D, 2019)).gifts.length === 0 && (await st(D, 2019)).totals.length === 0);
s = await st(E, 2026);
ok('someone else sees only their own', s.gifts.length === 1 && s.donor.name === 'Cabdi Nuur');

/* ---------------------------------------------------------- receipt links */
s = await st(null, 2026);
ok('no account and no receipts: nothing', s.gifts.length === 0 && s.donor.name === null);
s = await st(null, 2026, [h1.receipt_token, h2.receipt_token]);
ok('receipts kept on the phone make a statement', s.gifts.length === 2 && Number(total(s, 'USD').amount) === 35);
ok('…under the name on the gifts', s.donor.name === 'Hodan Cali', JSON.stringify(s.donor));
s = await st(null, 2026, [h1.receipt_token, h3.receipt_token]);
ok('an anonymous gift keeps its name hidden, as on its receipt', s.gifts.find((g) => g.currency === 'SOS').name === null && s.donor.name === 'Hodan Cali');
s = await st(null, 2026, [h1.receipt_token, c1.receipt_token]);
ok('receipts of two different people: no name at the top', s.donor.name === null && s.donor.names_differ === true, JSON.stringify(s.donor));
ok('…each line shows its own name instead', s.gifts.map((g) => g.name).sort().join() === 'Cabdi Nuur,Hodan Cali');
s = await st(E, 2026, [h1.receipt_token]);
ok('signed in plus someone else’s receipt: not under your account name', s.donor.name === null && s.donor.names_differ === true, JSON.stringify(s.donor));
s = await st(null, 2026, [q1.receipt_token]);
ok('a fully anonymous statement has no name at all', s.donor.name === null && s.gifts[0].name === null);
s = await st(null, 2026, [pledge.receipt_token]);
ok('a pledge’s token adds nothing', s.gifts.length === 0);
const many = Array.from({ length: 250 }, () => crypto.randomUUID());
s = await st(null, 2026, [...many, h1.receipt_token]);
ok('at most 200 receipt links are read', s.gifts.length === 0);

/* ---------------------------------------------------------- staff, by phone */
const audits = async () => Number((await one(`select count(*) n from audit_log where summary like 'Bayaanka bixiyaha%'`)).n);
let a0 = await audits();
s = await st(X, 2026, [], '061 555 1234');
ok('treasurer: every way of writing the number finds the donor', s.gifts.length === 4, JSON.stringify(s.gifts.map((g) => g.amount)));
ok('…including the anonymous gift, with its name', s.gifts.find((g) => g.currency === 'SOS').name === 'Hodan C.');
ok('…names recorded differently: shown on each line', s.donor.name === null && s.donor.names_differ === true);
ok('…only the last four digits come back', s.donor.phone_tail === '1234');
ok('the lookup is in the audit log', (await audits()) === a0 + 1);
const log = (await one(`select summary from audit_log where summary like 'Bayaanka bixiyaha%' order by id desc limit 1`)).summary;
ok('…without the full number', /••••1234/.test(log) && !/555/.test(log), log);
s = await st(A, 2026, [], '+252615551234');
ok('head office administrator can too', s.gifts.length === 4);
s = await st(KA, 2026, [], '+252615551234');
ok('a branch sees only its own branch’s gifts', s.gifts.length === 1 && Number(s.gifts[0].amount) === 30, JSON.stringify(s.gifts));
await refuses('committee members cannot look donors up', () => st(G, 2026, [], '0615551234'), /xisaabiyaha ama maamulaha/);
await refuses('members cannot', () => st(D, 2026, [], '0632220000'), /xisaabiyaha ama maamulaha/);
await refuses('the public cannot', () => st(null, 2026, [], '0615551234'), /xisaabiyaha ama maamulaha/);
a0 = await audits();
await refuses('a short number is refused', () => st(X, 2026, [], '1234'), /lambarka/);
ok('…and a refused lookup leaves no log line', (await audits()) === a0);
await refuses('a nonsense year is refused', () => st(D, 1900), /Sannad/);
await db.query(`update profiles set is_active = false where id = $1`, [X]);
await refuses('a deactivated treasurer cannot', () => st(X, 2026, [], '0615551234'), /xisaabiyaha ama maamulaha/);
await db.query(`update profiles set is_active = true where id = $1`, [X]);

/* ---------------------------------------------------------- nothing else opened */
ok('the table itself stays closed to the public', await as(db, null, `select count(*) n from contributions`).then((r) => Number(r[0].n) === 0, () => true));
ok('members still read only their own rows', Number((await as(db, E, `select count(*) n from contributions`))[0].n) === 1);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
