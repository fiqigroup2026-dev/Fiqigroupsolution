/**
 * public_impact(): the one summary the website and app both show — phases,
 * money, proofs, people — and that it never leaks names or drafts.
 *   npm run db:test
 */
import { fileURLToPath } from 'node:url';
import { freshDb, as } from './db.mjs';

const { db } = await freshDb(process.argv[2] || fileURLToPath(new URL('../migrations', import.meta.url)));
let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { if (cond) { pass++; console.log('  ok  ', name); } else { fail++; console.log('  FAIL', name, extra); } };
const one = async (sql, p = []) => (await db.query(sql, p)).rows[0];

const A = (await one(`insert into auth.users (email) values ('hq@x.org') returning id`)).id;
const X = (await one(`insert into auth.users (email) values ('x@x.org') returning id`)).id;
await db.query(`update profiles set role = 'maamule' where id = $1`, [A]);
await db.query(`update profiles set role = 'xisaabiye' where id = $1`, [X]);

const empty = (await as(db, null, `select public_impact() i`))[0].i;
ok('an empty organisation says zeros, not errors', Number(empty.raised) === 0 && empty.projects.ongoing === 0 && empty.months.length === 12);

const mk = async (slug, extra) => (await as(db, A, `insert into campaigns (slug, title, is_published, status, category, starts_on) values ($1, $1, true, 'furan', 'Biyo', current_date - 10) returning id`, [slug]))[0].id && extra;
const ceel = (await as(db, A, `insert into campaigns (slug, title, is_published, status, category, starts_on, country) values ('ceel', 'Ceel', true, 'furan', 'Biyo', current_date - 10, 'SO') returning id`))[0].id;
await as(db, A, `insert into campaigns (slug, title, is_published, status, category, starts_on) values ('dugsi', 'Dugsi', true, 'furan', 'Waxbarasho', current_date + 20)`);
const old = (await as(db, A, `insert into campaigns (slug, title, is_published, status, category, starts_on, country) values ('hore', 'Hore', true, 'furan', 'Caafimaad', current_date - 90, 'KE') returning id`))[0].id;
await as(db, A, `insert into campaigns (slug, title, is_published, status) values ('qabyo', 'Qabyo', false, 'qabyo')`);
void mk;

await as(db, X, `insert into contributions (campaign_id, donor_name, amount) values ($1, 'Hodan Cali', 100), ($1, 'Cabdi', 50), ($2, 'Amina', 25)`, [ceel, old]);
await as(db, X, `insert into contributions (campaign_id, donor_name, amount, currency) values ($1, 'Xasan', 10000, 'SOS')`, [ceel]);
await as(db, X, `insert into campaign_updates (campaign_id, kind, title, is_published) values ($1, 'war', 'War', true)`, [ceel]);
// close the old project (lifecycle may require a closing note)
await as(db, A, `update campaigns set status = 'xiran', closed_note = 'Waa la dhammeeyay — mahadsanid' where id = $1`, [old]).catch((e) => console.log('  (close:', e.message.slice(0, 90), ')'));

const i = (await as(db, null, `select public_impact() i`))[0].i;
ok('money in dollars only (shillings left out)', Number(i.raised) === 175, JSON.stringify(i.raised));
ok('three gifts', i.gifts === 3);
ok('a project starting later is upcoming', i.projects.upcoming === 1, JSON.stringify(i.projects));
ok('a closed project is completed', i.projects.completed === 1, JSON.stringify(i.projects));
ok('an open, started project is ongoing', i.projects.ongoing === 1);
ok('drafts are not counted anywhere', i.projects.upcoming + i.projects.ongoing + i.projects.completed === 3);
ok('news published', i.news === 1);
ok('countries the projects are in', i.countries === 2);
ok('this month’s money shows in the 12-month series', Number(i.months[11].raised) === 175);
ok('no names anywhere in it', !JSON.stringify(i).includes('Hodan') && !JSON.stringify(i).includes('Amina'));
ok('the phase rule: draft', (await one(`select campaign_phase('furan', false, null) p`)).p === 'draft');
ok('the phase rule: upcoming', (await one(`select campaign_phase('furan', true, (now() at time zone 'Africa/Mogadishu')::date + 1) p`)).p === 'upcoming');
ok('the phase rule: ongoing', (await one(`select campaign_phase('furan', true, (now() at time zone 'Africa/Mogadishu')::date) p`)).p === 'ongoing');
ok('the phase rule: completed', (await one(`select campaign_phase('xiran', true, null) p`)).p === 'completed');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
