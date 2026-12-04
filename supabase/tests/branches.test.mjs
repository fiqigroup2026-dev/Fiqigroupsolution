/**
 * Country branches: who can see and change what, tested on a fresh local
 * database built from every migration (PGlite — no Docker, no network).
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
  catch (e) { const m = e.message; if (!re || re.test(m)) { pass++; console.log('  ok  ', name, '→', m.slice(0, 90)); } else { fail++; console.log('  FAIL', name, 'wrong error:', m); } }
}
const one = async (sql, p = []) => (await db.query(sql, p)).rows[0];

// ---- people (inserted as the auth service; the sign-up trigger makes profiles)
async function person(email, meta = {}) {
  return (await one(`insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id`, [email, meta])).id;
}
const A = await person('hq@x.org');                       // head-office maamule
const A2 = await person('hq2@x.org');                     // second head-office maamule
const K = await person('ke-admin@x.org');                 // Kenya branch maamule
const KX = await person('ke-treasurer@x.org');            // Kenya xisaabiye
const KG = await person('ke-committee@x.org');            // Kenya guddi
const SX = await person('so-treasurer@x.org');            // Somalia xisaabiye
const M = await person('member@x.org', { country: 'ke', full_name: 'Xubin Kenya' }); // member, says Kenya
const SET = `update public.profiles set role = $2, branch = $3 where id = $1`;
await db.query(SET, [A, 'maamule', null]);
await db.query(SET, [A2, 'maamule', null]);
await db.query(SET, [K, 'maamule', 'KE']);
await db.query(SET, [KX, 'xisaabiye', 'KE']);
await db.query(SET, [KG, 'guddi', 'KE']);
await db.query(SET, [SX, 'xisaabiye', 'SO']);

console.log('sign-up');
ok('member sign-up keeps their country (members only)', (await one(`select branch, role from profiles where id = $1`, [M])).branch === 'KE');
ok('my_branch() is null for a member', (await as(db, M, `select public.my_branch() b`))[0].b === null);
ok('my_branch() is KE for the Kenyan treasurer', (await as(db, KX, `select public.my_branch() b`))[0].b === 'KE');

console.log('campaigns');
const cSO = (await as(db, A, `insert into campaigns (slug, title, country, is_published, status) values ('so-ceel', 'Ceel Nugaal', 'SO', true, 'furan') returning id`))[0].id;
const cHQ = (await as(db, A, `insert into campaigns (slug, title, is_published, status) values ('guud', 'Olole guud', true, 'furan') returning id`))[0].id;
const cKE = (await as(db, KX, `insert into campaigns (slug, title, is_published, status) values ('ke-iskuul', 'Iskuul Nairobi', true, 'furan') returning id, country`))[0];
ok('a branch campaign takes the branch country', cKE.country === 'KE');
await refuses('a Kenyan officer cannot create a Somali campaign', () => as(db, KX, `insert into campaigns (slug, title, country) values ('x', 'Xxx', 'SO')`), /row-level security/);
ok('Kenyan officer sees only Kenyan campaigns', JSON.stringify((await as(db, KX, `select country from campaigns`)).map((r) => r.country)) === '["KE"]');
ok('head office sees all campaigns', (await as(db, A, `select count(*)::int n from campaigns`))[0].n === 3);
ok('updating a Somali campaign from Kenya changes nothing', (await as(db, KX, `update campaigns set title = 'Hacked' where id = $1 returning id`, [cSO])).length === 0);
await refuses('a Kenyan officer cannot move their campaign to Somalia', () => as(db, KX, `update campaigns set country = 'SO' where id = $1`, [cKE.id]), /row-level security/);
ok('the public sees every published campaign, with its country',
  JSON.stringify((await as(db, null, `select country from campaign_totals order by country nulls first`)).map((r) => r.country)) === '[null,"KE","SO"]');

console.log('money');
const g = (await as(db, KX, `insert into contributions (campaign_id, donor_name, amount, received_on, status) values ($1, 'Cali', 50, current_date, 'la helay') returning country`, [cKE.id]))[0];
ok('a gift takes its campaign country', g.country === 'KE');
await refuses('a Kenyan officer cannot record a gift for a Somali campaign', () => as(db, KX, `insert into contributions (campaign_id, donor_name, amount, received_on, status) values ($1, 'Cali', 50, current_date, 'la helay')`, [cSO]), /row-level security/);
await refuses('…nor by naming the country themselves', () => as(db, KX, `insert into contributions (campaign_id, donor_name, amount, country, received_on, status) values ($1, 'Cali', 50, 'KE', current_date, 'la helay')`, [cSO]), /row-level security/);
await as(db, SX, `insert into contributions (campaign_id, donor_name, amount, received_on, status) values ($1, 'Faadumo', 70, current_date, 'la helay')`, [cSO]);
ok('each branch sees only its own gifts', (await as(db, KX, `select count(*)::int n from contributions`))[0].n === 1 && (await as(db, SX, `select count(*)::int n from contributions`))[0].n === 1);
ok('head office sees both', (await as(db, A, `select count(*)::int n from contributions`))[0].n === 2);
ok('the public totals still include every country', (await as(db, null, `select sum(total_raised)::int n from campaign_totals`))[0].n === 120);

const accKE = (await as(db, KX, `insert into money_accounts (name, kind, currency) values ('M-Pesa Nairobi', 'mobile', 'USD') returning id, country`))[0];
ok('a branch account takes the branch country', accKE.country === 'KE');
const accHQ = (await as(db, A, `insert into money_accounts (name, kind, currency) values ('Bangiga xarunta', 'bank', 'USD') returning id`))[0].id;
await refuses('a Somali gift cannot go into a Kenyan account', () => as(db, A, `insert into contributions (campaign_id, donor_name, amount, account_id, received_on, status) values ($1, 'Xasan', 10, $2, current_date, 'la helay')`, [cSO, accKE.id]), /laan kale/);
await as(db, A, `insert into contributions (campaign_id, donor_name, amount, account_id, received_on, status) values ($1, 'Xasan', 10, $2, current_date, 'la helay')`, [cKE.id, accHQ]);
ok('a branch gift may go into a head-office account', true);
await refuses('a Kenyan officer cannot move money to head office', () => as(db, KX, `insert into account_transfers (from_account, to_account, amount) values ($1, $2, 5)`, [accKE.id, accHQ]), /row-level security/);
await as(db, A, `insert into account_transfers (from_account, to_account, amount) values ($1, $2, 25)`, [accHQ, accKE.id]);
ok('head office sends money to a branch, and the branch sees it arrive', (await as(db, KX, `select to_country from account_transfers`)).map((r) => r.to_country).join() === 'KE');
ok('…but the Somali branch does not', (await as(db, SX, `select count(*)::int n from account_transfers`))[0].n === 0);

const exp = (await as(db, KX, `insert into expenses (campaign_id, title, amount, status) values ($1, 'Buugaag', 20, 'la gudbiyay') returning id, country`, [cKE.id]))[0];
ok('an expense takes its campaign country', exp.country === 'KE');
ok('the Kenyan committee approves the Kenyan expense', (await as(db, KG, `update expenses set status = 'la ansixiyay', approved_by = $2 where id = $1 returning status`, [exp.id, KG])).length === 1);
ok('the Somali officer cannot see it', (await as(db, SX, `select count(*)::int n from expenses`))[0].n === 0);

console.log('members and dues');
const memKE = (await as(db, KX, `insert into members (full_name, monthly_amount) values ('Xubin Nairobi', 10) returning id, country`))[0];
ok('a member registered by Kenya belongs to Kenya', memKE.country === 'KE');
const dues = (await as(db, KX, `insert into contributions (campaign_id, donor_name, amount, member_id, period, received_on, status) values ($1, 'Xubin Nairobi', 10, $2, date_trunc('month', current_date), current_date, 'la helay') returning country`, [cHQ, memKE.id]))[0];
ok('Kenyan dues into the head-office dues campaign stay in Kenya’s books', dues.country === 'KE');

console.log('moving between countries');
await refuses('a campaign with money cannot change country', () => as(db, A, `update campaigns set country = 'SO' where id = $1`, [cKE.id]), /lacag/);
const cEmpty = (await as(db, A, `insert into campaigns (slug, title, country) values ('qorshe', 'Qorshe cusub', 'SO') returning id`))[0].id;
await as(db, A, `insert into campaign_updates (campaign_id, title) values ($1, 'War hore')`, [cEmpty]);
await as(db, A, `update campaigns set country = 'KE' where id = $1`, [cEmpty]);
ok('an empty campaign moves, and its updates follow', (await one(`select country from campaign_updates where campaign_id = $1`, [cEmpty])).country === 'KE');
await refuses('an account with money cannot change branch', () => as(db, A, `update money_accounts set country = 'SO' where id = $1`, [accKE.id]), /dhaqdhaqaaq/);

console.log('public forms');
const ref = (await as(db, null, `select public.submit_help_request(p_full_name => 'Amina', p_phone => '0712345678', p_village => 'Eastleigh', p_district => null, p_category => 'Caafimaad', p_urgency => 'caadi', p_household_size => 4, p_description => 'Waxaan u baahanahay daawo ilmaha', p_for_someone_else => false, p_consent => true, p_country => 'ke') as r`))[0].r;
ok('a help request carries the country the person chose', (await one(`select country from help_requests where ref_code = $1`, [ref])).country === 'KE');
ok('the Kenyan committee sees it; Somalia does not',
  (await as(db, KG, `select count(*)::int n from help_requests`))[0].n === 1 && (await as(db, SX, `select count(*)::int n from help_requests`))[0].n === 0);
const ref2 = (await as(db, null, `select public.submit_help_request(p_full_name => 'Cumar', p_phone => '0615555555', p_village => 'Garoowe', p_district => null, p_category => 'Biyo', p_urgency => 'degdeg', p_household_size => 7, p_description => 'Tuulada biyo ma leh muddo bil ah', p_for_someone_else => false, p_consent => true) as r`))[0].r;
ok('the old app (no country) still submits; the request goes to head office', (await one(`select country from help_requests where ref_code = $1`, [ref2])).country === null);
ok('an unknown country code is ignored', (await as(db, null, `select public.submit_help_request(p_full_name => 'Test', p_phone => '0619999999', p_village => null, p_district => null, p_category => 'Kale', p_urgency => 'caadi', p_household_size => 1, p_description => 'Tijaabo codsi oo dheer oo sax ah', p_for_someone_else => false, p_consent => true, p_country => 'ZZ') as r`)).length === 1
  && (await one(`select country from help_requests where full_name = 'Test'`)).country === null);
await as(db, null, `select public.submit_volunteer('Mutadawac', '+4670111222', null, 'Stockholm', array['Tarjumaad'], array['Habeenka'], null, true, 'SE')`);
await as(db, null, `select public.submit_volunteer('Mutadawac Hore', '+252615550000', null, 'Garoowe', array['Tarjumaad'], array['Habeenka'], null, true)`);
ok('volunteers carry the country, and the old call still works',
  (await one(`select string_agg(coalesce(country, '-'), ',' order by full_name) s from volunteers`)).s === 'SE,-');
await as(db, null, `insert into contact_messages (full_name, contact, reason, message, status, country) values ('Ayaan', 'a@b.co', 'Wax kale', 'Salaan', 'new', 'KE')`);
ok('a contact message for Kenya reaches the Kenyan branch', (await as(db, K, `select count(*)::int n from contact_messages`))[0].n === 1);
ok('…and not Somalia', (await as(db, SX, `select count(*)::int n from contact_messages`))[0].n === 0);
await as(db, null, `insert into wells (name, well_type, status, is_approved) values ('Ceel Buurtinle', 'Ceel gacmeed', 'Shaqaynaya', false)`); ok('the public can still submit a well', true);
ok('…and it is filed under Somalia', (await one(`select country from wells limit 1`)).country === 'SO');

console.log('audit log');
const kLog = await as(db, KX, `select distinct country from audit_log`);
ok('the Kenyan branch reads only Kenyan lines of the log', kLog.length > 0 && kLog.every((r) => r.country === 'KE'), JSON.stringify(kLog));
ok('head office reads every line', (await as(db, A, `select count(distinct coalesce(country, '-'))::int n from audit_log`))[0].n >= 3);

console.log('country settings');
const pm = JSON.stringify([{ kind: 'mobile', name: 'M-Pesa', details: '+254 700 000000' }]);
ok('the Kenyan admin sets Kenya’s contact details', (await as(db, K, `update countries set whatsapp = '+254700000000' where code = 'KE' returning code`)).length === 1);
// payment methods: asked for by the branch, approved by a second administrator (payment.test.mjs has the rest)
const kReq = (await as(db, K, `select request_payment_change('KE', jsonb_build_object('payment_methods', $1::jsonb)) r`, [pm]))[0].r;
ok('the Kenyan admin asks for Kenya’s payment methods; head office approves', kReq.status === 'sugaya'
  && (await as(db, A, `select decide_payment_change($1, true) d`, [kReq.id]))[0].d === 'la ansixiyay'
  && (await one(`select payment_methods from countries where code = 'KE'`)).payment_methods[0].name === 'M-Pesa');
ok('…but not Somalia’s', (await as(db, K, `update countries set whatsapp = '1' where code = 'SO' returning code`)).length === 0);
await refuses('…and cannot rename or switch off a country', () => as(db, K, `update countries set is_active = false where code = 'KE'`), /maamulaha guud/);
await refuses('a malformed payment method is refused', () => as(db, K, `select request_payment_change('KE', '{"payment_methods": [{"name":"x"}]}')`), /qaabkoodu/);
ok('two-step verification is required', (await as(db, K, `update countries set whatsapp = '2' where code = 'KE' returning code`, [], { aal: 'aal1' })).length === 0);
ok('the Kenyan admin cannot change organisation-wide settings', (await as(db, K, `update org_settings set tagline = 'x' where id = 1 returning id`)).length === 0);
ok('head office can', (await as(db, A, `update org_settings set tagline = 'Garasho' where id = 1 returning id`)).length === 1);
ok('the public reads countries', (await as(db, null, `select count(*)::int n from countries`))[0].n === 19);
await refuses('the Kenyan admin cannot close a month for everyone', () => as(db, K, `insert into closed_periods (month) values (date_trunc('month', current_date - 40))`), /row-level security/);

console.log('people and roles');
await refuses('a branch admin cannot touch someone from another branch', () => as(db, K, `update profiles set role = 'xubin' where id = $1`, [SX]), /laantaada/);
await refuses('…nor demote a head-office admin', () => as(db, K, `update profiles set role = 'xubin' where id = $1`, [A]), /laantaada/);
await refuses('…nor move themselves to head office', () => as(db, K, `update profiles set branch = null where id = $1`, [K]), /maamulaha guud/);
ok('a branch admin changes roles inside their branch', (await as(db, K, `update profiles set role = 'guddi' where id = $1 returning role`, [KX]))[0].role === 'guddi');
await refuses('granting a money role directly is refused — it needs a second administrator', () => as(db, K, `update profiles set role = 'xisaabiye' where id = $1`, [KX]), /maamule labaad/);
await refuses('…so is granting administrator', () => as(db, A, `update profiles set role = 'maamule' where id = $1`, [M]), /maamule labaad/);
await as(db, null, `update profiles set role = 'xisaabiye' where id = $1`, [KX], { role: 'service_role' });
ok('the server grants it after the two-person check', (await one(`select role from profiles where id = $1`, [KX])).role === 'xisaabiye');
ok('administrators can read open role requests; others cannot', (await as(db, A, `select count(*)::int n from role_requests`))[0].n === 0 && (await as(db, SX, `select count(*)::int n from role_requests`))[0].n === 0);
ok('a branch admin cannot delete head-office people', (await as(db, K, `delete from profiles where id = $1 returning id`, [A2])).length === 0);
ok('a member may change their own home country', (await as(db, M, `update profiles set branch = 'SE' where id = $1 returning branch`, [M]))[0].branch === 'SE');
await refuses('a treasurer cannot give themselves another branch', () => as(db, SX, `update profiles set branch = 'KE' where id = $1`, [SX]), /maamulaha guud/);
ok('head office moves a person to a branch', (await as(db, A, `update profiles set branch = 'KE' where id = $1 returning branch`, [A2]))[0].branch === 'KE');
await refuses('the last head-office admin cannot leave head office', () => as(db, A2, `update profiles set branch = 'KE' where id = $1`, [A]), /laantaada|maamulaha keliya/);
await refuses('…nor be demoted by anyone', () => db.query(`update profiles set role = 'xubin' where id = $1`, [A]), /maamulaha keliya/);
ok('role and branch changes are written to the log', (await one(`select count(*)::int n from audit_log where entity = 'isticmaale'`)).n >= 3);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
