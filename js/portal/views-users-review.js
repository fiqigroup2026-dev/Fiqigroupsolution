/**
 * Fiqi Group portal — the parts of the user directory that keep access tidy:
 *
 *   - Access review: who still needs the access they have. Staff who have not
 *     signed in for 60 days, staff without two-step sign-in, invitations
 *     never accepted, blocked people who still hold a staff role. Done once a
 *     month, and recorded in the activity log ("dib u eegay gelitaanka").
 *   - Who can do what: the roles side by side, as the database enforces them.
 *   - Bulk actions and CSV: block, unblock, sign out everywhere, export.
 *   - One person's activity: what they did, and what was done to their account.
 *
 * Every change still goes through maamul-isticmaale, which re-checks the
 * caller's two-step session, the branch and the last-administrator rule.
 */
import { h, icon, btn, tag, soDate, ago, toast, confirmStep } from './ui.js';
import { store, me, can, ROLE, countryName, downloadCsv } from './data.js';

const DAY = 864e5;
const days = (iso) => (iso ? (Date.now() - new Date(iso).getTime()) / DAY : Infinity);
export const INACTIVE_DAYS = 60;

/* ------------------------------------------------------- access review */

export function reviewFindings(all) {
  const active = all.filter((u) => !u.blocked);
  return {
    inactive: active.filter((u) => u.staff && !u.self && (u.last ? days(u.last) > INACTIVE_DAYS : days(u.created_at) > 14)),
    no2fa: active.filter((u) => u.staff && u.factors === 0),
    invites: all.filter((u) => u.confirmed === false && u.invited && days(u.created_at) > 7),
    blockedStaff: all.filter((u) => u.blocked && u.staff),
  };
}

const lastReview = () => (store.audit || []).find((a) => a.action === 'dib u eegay gelitaanka');

export function accessReview(all, known, { adminFn, open, ctx }) {
  if (!known) return null;
  const f = reviewFindings(all);
  const total = f.inactive.length + f.no2fa.length + f.invites.length + f.blockedStaff.length;
  const last = lastReview();
  const overdue = !last || days(last.at) > 31;

  const group = (title, why, people, action) => (people.length ? h('div', { class: 'u-rev-g' },
    h('div', { class: 'u-rev-h' }, h('b', { text: `${title} · ${people.length}` }), h('span', { text: why })),
    people.map((u) => h('div', { class: 'todo' },
      h('span', { class: 'todo-n', text: u.last ? ago(u.last) : 'weligiis' }),
      h('span', { style: 'flex:1' }, h('b', { text: u.full_name }), h('small', { text: [ROLE[u.role]?.label, countryName(u.branch), u.email].filter(Boolean).join(' · ') })),
      action ? action(u) : null,
      btn('Fur', 'sec', () => open(u), { sm: true }))))
    : null);

  const done = btn('Calaamadee: dib-u-eegistu waa dhammaatay', 'pri', async (e) => {
    const b = e.currentTarget; b.disabled = true;
    try {
      await adminFn({ action: 'review_done', summary: `${f.inactive.length} aan soo gelin ${INACTIVE_DAYS}+ maalmood, ${f.no2fa.length} laba-tallaabo la’aan, ${f.invites.length} casuumad sugaysa, ${f.blockedStaff.length} la joojiyay oo door shaqaale leh` });
      toast('Dib-u-eegista waa la diiwaan geliyay');
      await ctx.refresh();
    } catch (err) { toast(err.message); b.disabled = false; }
  }, { icon: 'check', sm: true });

  return h('details', { class: 'panel u-rev', open: overdue && total > 0 ? true : null, style: 'margin-bottom:18px' },
    h('summary', { class: 'panel-h' },
      h('div', {},
        h('h2', {}, 'Dib u eegista gelitaanka ', total ? tag(String(total), 'warn') : tag('Nadiif', 'ok')),
        h('p', { text: last ? `Tii ugu dambeysay: ${soDate(last.at.slice(0, 10))} · ${last.actor_name}${overdue ? ' — waqtigeedii waa la gaaray (bil kasta)' : ''}` : 'Weli lama samayn. Samee bil kasta: qof walba ma u baahan yahay gelitaanka uu haysto?' }))),
    h('div', { class: 'panel-b', style: 'display:grid;gap:14px' },
      total ? null : h('p', { class: 'note note-plain', text: 'Wax laga welwelo ma jiro: shaqaale kasta wuu soo galay 60-kii maalmood ee la soo dhaafay, laba-tallaabo ayuu leeyahay, casuumad duugowdayna ma jirto.' }),
      group(`Shaqaale aan soo gelin ${INACTIVE_DAYS}+ maalmood`, 'Haddii aanay hadda u baahnayn, jooji ama u beddel Xubin.', f.inactive),
      group('Shaqaale aan lahayn laba-tallaabo', 'Akoon lacag maareeya oo furo keliya ku xiran waa khatar — ka codso inay dejiyaan.', f.no2fa),
      group('Casuumado aan la aqbalin (7+ maalmood)', 'Mar kale u dir, ama ka noqo haddii aan loo baahnayn.', f.invites, (u) => u.email
        ? btn('Ka noqo', 'bad', () => confirmStep({
          title: `Ka noqo casuumaadda ${u.full_name}?`, submit: 'Ka noqo',
          text: 'Akoonka aan weli la isticmaalin waa la tirtirayaa. Mar kale ayaad casuumi kartaa.',
          async onConfirm() { await adminFn({ action: 'delete', user_id: u.id, confirm_email: u.email }); toast('Casuumaadda waa laga noqday'); await ctx.refresh(); },
        }), { sm: true }) : null),
      group('La joojiyay laakiin door shaqaale leh', 'U beddel Xubin si haddii dib loo furo aanu gelitaan shaqaale helin.', f.blockedStaff),
      h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;align-items:center' }, done,
        h('span', { class: 'hint', text: 'Waxaa lagu qorayaa Dhaqdhaqaaqa — cidda iyo goorta.' }))));
}

/* --------------------------------------------------- who can do what */

const MATRIX = [
  ['Arag lacagta, ololeyaasha, codsiyada iyo xubnaha', ['maamule', 'xisaabiye', 'guddi']],
  ['Diiwaan geli tabaruc, kharash iyo wareejin', ['maamule', 'xisaabiye']],
  ['Ansixi ama diid kharash (ma aha kii qoray)', ['maamule', 'guddi']],
  ['Go’aami codsiyada caawimaadda', ['maamule', 'guddi']],
  ['Xaqiiji caddaynta shaqada la dhammeeyay', ['maamule', 'guddi']],
  ['Samee ololeyaal, war iyo munaasabado', ['maamule', 'xisaabiye', 'guddi']],
  ['Casuun dad, beddel doorar, jooji akoon', ['maamule']],
  ['Deji hababka lacag-bixinta ee dalka', ['maamule']],
  ['Arag tabarucyadiisa iyo xubinnimadiisa', ['xubin']],
];

export function permissionMatrix() {
  const roles = ['maamule', 'xisaabiye', 'guddi', 'xubin'];
  return h('details', { class: 'panel', style: 'margin-top:18px' },
    h('summary', { class: 'panel-h' }, h('div', {}, h('h2', { text: 'Yaa samayn kara maxay' }), h('p', { text: 'Doorarka sida xogta (database-ka) ay u xaqiijiso — badhan qarsoon ma aha.' }))),
    h('div', { class: 'panel-b' },
      h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl u-matrix' },
        h('thead', {}, h('tr', {}, h('th', { text: 'Awoodda' }), roles.map((r) => h('th', { class: 'c', text: ROLE[r].label })))),
        h('tbody', {}, MATRIX.map(([what, who]) => h('tr', {},
          h('td', { text: what }),
          roles.map((r) => h('td', { class: 'c' }, who.includes(r) ? h('span', { class: 'u-yes', 'aria-label': 'Haa' }, icon('check', 15)) : h('span', { class: 'u-dim', 'aria-label': 'Maya', text: '—' })))))))),
      h('ul', { class: 'u-rules' },
        h('li', { text: 'Maamulayaasha iyo xisaabiyayaasha waa inay ku soo galaan laba-tallaabo (2FA) ka hor inta aanay lacag beddelin.' }),
        h('li', { text: 'Laan (dal) waxay aragtaa oo beddeshaa xogta dalkeeda oo keliya; xafiiska dhexe ayaa arka dhammaan. Laanta qofka waxaa beddela xafiiska dhexe.' }),
        h('li', { text: 'Kharash wuxuu u baahan yahay laba qof; caddaynta shaqadu sidoo kale. Qofna ma beddeli karo doorkiisa.' }),
        h('li', { text: 'Doorka Maamule ama Xisaabiye waxaa bixiya laba maamule: mid codsada iyo mid kale oo ansixiya (haddii ururku hal maamule oo keliya leeyahay, si toos ah ayuu u dhacaa, waana la qoraa).' }),
        h('li', { text: 'Had iyo jeer waxaa jira ugu yaraan hal maamule guud oo firfircoon.' }))));
}

/* --------------------------------------------------------- bulk + CSV */

export function exportUsers(people, name = 'isticmaalayaasha') {
  downloadCsv(`fiqi-${name}-${new Date().toISOString().slice(0, 10)}.csv`,
    ['Magac', 'Iimayl', 'Taleefan', 'Door', 'Laan', 'Xaalad', 'Laba-tallaabo', 'Ugu dambeysay', 'Ku biiray', 'Habka'],
    people.map((u) => [u.full_name, u.email, u.phone || '', ROLE[u.role]?.label || u.role, u.staff ? countryName(u.branch) : (u.branch || ''),
      u.blocked ? 'La joojiyay' : u.confirmed === false ? 'Sugaya xaqiijin' : 'Firfircoon',
      u.factors == null ? '' : u.factors > 0 ? 'Haa' : 'Maya', u.last ? u.last.slice(0, 16).replace('T', ' ') : '', String(u.created_at).slice(0, 10),
      (u.providers || []).join(' ')]));
}

/** Run one action for several people (never yourself); report what happened. */
export async function bulk(people, label, run, ctx) {
  const list = people.filter((u) => u.id !== me.profile.id);
  let done = 0; const failed = [];
  for (const u of list) {
    try { await run(u); done++; } catch (e) { failed.push(`${u.full_name}: ${e.message}`); }
  }
  toast(failed.length ? `${label}: ${done} waa la sameeyay, ${failed.length} lama samayn` : `${label}: ${done} qof`);
  if (failed.length) console.warn('[fiqi] bulk:', failed);
  await ctx.refresh();
  return { done, failed };
}

export function bulkBar(selected, { adminFn, ctx, clear }) {
  if (!selected.length) return null;
  const go = (label, text, run, danger = true) => () => confirmStep({
    title: `${label} — ${selected.length} qof?`, submit: label, danger, text,
    async onConfirm() { await bulk(selected, label, run, ctx); clear(); },
  });
  return h('div', { class: 'u-bulk', role: 'region', 'aria-label': 'Ficillada la doortay' },
    h('b', { text: `${selected.length} la doortay` }),
    btn('Jooji', 'bad', go('Jooji', 'Ma soo geli karaan, kalfadhiyadooda furanna waa la xirayaa. Dib ayaad u furi kartaa.', (u) => adminFn({ action: 'set_active', user_id: u.id, active: false })), { sm: true, icon: 'x' }),
    btn('Dib u fur', 'sec', go('Dib u fur', 'Waxay dib u soo geli karaan doorkooda.', (u) => adminFn({ action: 'set_active', user_id: u.id, active: true }), false), { sm: true, icon: 'check' }),
    btn('Ka saar meel kasta', 'sec', go('Ka saar meel kasta', 'Kalfadhi kasta oo furan waa la xirayaa — waa inay mar kale soo galaan. Akoonka lama joojinayo.', (u) => adminFn({ action: 'sign_out', user_id: u.id }), false), { sm: true, icon: 'lock' }),
    btn('CSV', 'sec', () => exportUsers(selected, 'la-doortay'), { sm: true, icon: 'download' }),
    btn('Ka saar doorashada', 'ghost', clear, { sm: true }));
}

/* ----------------------------------------------------- one person's log */

export function personActivity(u) {
  const rows = (store.audit || []).filter((a) => a.actor === u.id || a.record_id === u.id).slice(0, 10);
  return h('section', { class: 'u-sec' }, h('h3', { text: 'Dhaqdhaqaaqa' }),
    rows.length ? h('ol', { class: 'case-tl' }, rows.map((a) => h('li', {},
      h('b', { text: a.actor === u.id ? `${a.action} · ${a.entity}` : `${a.actor_name}: ${a.action}` }),
      h('span', { text: [a.summary, ago(a.at)].filter(Boolean).join(' · ') }))))
      : h('p', { class: 'u-muted', text: can.staff() ? 'Wax dhaqdhaqaaq ah kuma jiraan 400-ka ugu dambeeya.' : '—' }));
}

/* ------------------------------------------------ two people to grant power */

export const decisionsForMe = () => (store.roleRequests || []).filter((r) => r.status === 'sugaya' && r.requested_by !== me.profile?.id && r.user_id !== me.profile?.id);
export const reviewOverdue = () => { const last = lastReview(); return can.admin() && (!last || days(last.at) > 31); };

/** Requests to make someone maamule or xisaabiye: a second administrator decides. */
export function roleRequestsPanel({ adminFn, ctx }) {
  const open = (store.roleRequests || []).filter((r) => r.status === 'sugaya');
  if (!open.length) return null;
  const person = (id) => store.profiles.find((p) => p.id === id);
  const decide = (r, action) => async (e) => {
    const b = e.currentTarget; b.disabled = true;
    try {
      await adminFn({ action, request_id: r.id });
      const who = person(r.user_id)?.full_name || 'Qofka';
      toast(action !== 'approve_role' ? 'Codsiga waa la diiday' : r.kind === 'reset_2fa' ? `Laba-tallaabada ${who} waa la dib u dejiyay` : `${who} hadda waa ${ROLE[r.role].label}`);
      await ctx.refresh();
    } catch (err) { toast(err.message); b.disabled = false; }
  };
  return h('div', { class: 'panel', style: 'margin-bottom:18px;border-color:var(--app-warn, #b7791f)' },
    h('div', { class: 'panel-h' }, h('div', {},
      h('h2', {}, 'Codsiyada sugaya maamule labaad ', tag(String(open.length), 'warn')),
      h('p', { text: 'Doorarka maamule iyo xisaabiye, iyo dib u dejinta laba-tallaabada shaqaalaha — waxaa go’aamiya laba maamule: mid codsada, mid kale oo ansixiya.' }))),
    h('div', { class: 'panel-b' }, open.map((r) => {
      const mine = r.requested_by === me.profile?.id;
      return h('div', { class: 'todo' },
        h('span', { class: 'todo-n', text: ago(r.created_at) }),
        h('span', { style: 'flex:1' },
          h('b', { text: r.kind === 'reset_2fa' ? `${person(r.user_id)?.full_name || '—'} — dib u dejinta laba-tallaabada` : `${person(r.user_id)?.full_name || '—'} → ${ROLE[r.role].label}` }),
          h('small', { text: `Waxaa codsaday ${person(r.requested_by)?.full_name || '—'}${r.branch ? ` · ${countryName(r.branch)}` : ''}${mine ? ' · adiga — maamule kale ayaa go’aaminaya' : ''}` })),
        mine ? null : btn('Ansixi', 'ok', decide(r, 'approve_role'), { sm: true, icon: 'check' }),
        mine ? null : btn('Diid', 'bad', decide(r, 'decline_role'), { sm: true, icon: 'x' }));
    })));
}
