/**
 * Fiqi Group portal — boot, navigation and routing.
 *
 * The sidebar is grouped by job (money, people, community services,
 * administration) and filtered by role: a member sees a short personal
 * portal, not a wall of locked tabs. Badges show what is waiting.
 */
import { h, icon, closeDrawer, toast, initials, labelTables, money } from './ui.js';
import { supabase, me, can, loadAll, store, ROLE, pendingExpenses, newMessages, pendingWells, AREA_KEYS, campaignTitle } from './data.js';
import { onLive } from '../live.js';
import * as M from './views-money.js';
import * as O from './views-ops.js';
import * as W from './views-online.js';
import { proofsToConfirm } from './views-updates.js';
import * as X from './views-members.js';
import * as A from './views-analytics.js';
import * as C from './views-cases.js';
import * as K from './views-accounts.js';
import * as V from './views-volunteers.js';
import * as U from './views-users.js';
import * as E from './views-events.js';
import * as R from './views-users-review.js';
import * as Y from './views-community.js';
import { twoFactorGate } from './mfa-gate.js';
import { guardSession } from './session-guard.js';
import { payChangesForMe } from './pay-changes.js';
import { viewPicker, branchLine } from './branch.js';

/* ------------------------------------------------------------- the map */

const NAV = [
  { items: [
    { id: 'guudmar', label: 'Guudmar', icon: 'home', view: M.overview },
    { id: 'xubinnimo', label: 'Xubinnimadayda', icon: 'user', view: X.members, show: () => !can.staff() && store.members.length > 0 },
    { id: 'sugaya', label: 'Sugaya', icon: 'inbox', view: O.inbox, show: can.staff, badge: () => pendingExpenses().length + newMessages().length + pendingWells().length + C.openCases().length + C.pendingModeration() + (['maamule', 'guddi'].includes(me.profile?.role) ? proofsToConfirm().length : 0) + payChangesForMe().length },
  ] },
  { label: 'Lacagta', items: [
    { id: 'ololeyaasha', label: 'Ololeyaasha', icon: 'flag', view: M.campaigns, show: can.staff },
    { id: 'tabaruca', label: 'Tabaruca', icon: 'heart', view: M.contributions },
    { id: 'kharashyada', label: 'Kharashyada', icon: 'receipt', view: M.expenses, show: can.staff, badge: () => pendingExpenses().length },
    { id: 'sanduuqyada', label: 'Sanduuqyada', icon: 'wallet', view: M.funds, show: can.staff },
    { id: 'xisaabaadka', label: 'Xisaabaadka', icon: 'bank', view: K.accounts, show: can.staff, badge: () => (store.accounts || []).filter((a) => { const c = K.lastCheck(a); return a.is_active && c && Math.abs(Number(c.actual_balance) - Number(c.expected_balance)) >= 0.01; }).length },
    { id: 'online', label: 'Lacag-bixin online', icon: 'phone', view: W.payments, show: can.staff, badge: () => W.stalePayments().length },
  ] },
  { label: 'Dadka', show: can.staff, items: [
    { id: 'xubnaha', label: 'Xubnaha', icon: 'people', view: X.members, show: can.staff, badge: () => store.members.filter((m) => m.is_active && X.standing(m).late.length).length },
    { id: 'bixiyayaasha', label: 'Bixiyayaasha', icon: 'people', view: O.donors, show: can.staff },
    { id: 'ka-faaiidaystayaal', label: 'Ka faa’iidaystayaal', icon: 'user', view: O.beneficiaries, show: can.staff },
  ] },
  { label: 'Adeegyada bulshada', show: can.staff, items: [
    { id: 'codsiyada', label: 'Codsiyada caawimaadda', icon: 'inbox', view: C.cases, show: can.staff, badge: () => C.openCases().length + C.followUpsDue().length },
    { id: 'mutadawiciinta', label: 'Mutadawiciinta', icon: 'hand', view: V.volunteers, show: can.staff, badge: () => V.newVolunteers().length },
    { id: 'munaasabadaha', label: 'Munaasabadaha', icon: 'clock', view: E.events, show: can.staff },
    { id: 'bulshada', label: 'Codbixin iyo ogeysiisyo', icon: 'chart', view: Y.community, show: can.staff, badge: () => Y.pendingNotices().length },
    { id: 'ceelasha', label: 'Diiwaanka Ceelasha', icon: 'water', view: O.wells, show: can.staff, badge: () => pendingWells().length },
    { id: 'fariimaha', label: 'Fariimaha', icon: 'mail', view: O.messages, show: can.staff, badge: () => newMessages().length },
  ] },
  { label: 'Maamulka', show: can.staff, items: [
    { id: 'falanqayn', label: 'Falanqayn', icon: 'chart', view: A.analytics, show: can.staff },
    { id: 'warbixino', label: 'Warbixino', icon: 'report', view: M.reports, show: can.staff },
    { id: 'dhaqdhaqaaqa', label: 'Dhaqdhaqaaqa', icon: 'pulse', view: O.activity, show: can.staff },
    { id: 'isticmaalayaasha', label: 'Isticmaalayaasha', icon: 'people', view: U.users, show: can.admin, badge: () => R.decisionsForMe().length + (R.reviewOverdue() ? 1 : 0) },
  ] },
  { label: 'Akoonka', items: [
    { id: 'dejinta', label: 'Dejinta', icon: 'gear', view: O.settings },
    { id: 'caawimaad', label: 'Caawimaad', icon: 'help', view: O.help },
    { id: 'public', label: 'Bogga dadweynaha', icon: 'globe', href: 'index.html' },
  ] },
];

const visible = (x) => !x.show || x.show();
const allItems = () => NAV.filter(visible).flatMap((g) => g.items.filter(visible));

/* ---------------------------------------------------------- navigation */

function renderNav(current) {
  const nav = document.getElementById('sideNav');
  nav.replaceChildren(...NAV.filter(visible).map((g) => {
    const items = g.items.filter(visible);
    if (!items.length) return null;
    return h('div', { class: 'side-group' },
      g.label ? h('div', { class: 'side-label', text: g.label }) : null,
      items.map((it) => {
        const n = it.badge ? it.badge() : 0;
        return h('a', {
          class: 'side-link',
          href: it.href || `#${it.id}`,
          target: it.href ? '_blank' : null,
          'aria-current': it.id === current ? 'page' : null,
        }, icon(it.icon), h('span', { text: it.label }),
          it.href ? icon('ext', 14) : h('span', { class: 'side-count', hidden: !n, text: String(n) }));
      }));
  }).filter(Boolean));
}

let current = 'guudmar';
let lastView = null;

const ctx = {
  go(id) { location.hash = id; },
  async refresh() { await loadAll(); render(); },
  async refreshQuiet() { await loadAll(); renderNav(current); },
  rerender() { render(); },
  /** Re-render, but keep the cursor in whatever search box was in use. */
  rerenderSoft() {
    const a = document.activeElement;
    const ph = a?.placeholder;
    const pos = a?.selectionStart;
    render();
    if (ph) {
      const again = [...document.querySelectorAll('#page input')].find((i) => i.placeholder === ph);
      if (again) { again.focus(); try { again.setSelectionRange(pos, pos); } catch { /* not a text input */ } }
    }
  },
};

function render() {
  if (chip) { chip.remove(); chip = null; } // the page about to be drawn is the current one
  const raw = location.hash.replace('#', '') || 'guudmar';
  const [id, arg] = raw.split('/');

  // Detail routes: #olole/<id> lives under Ololeyaasha in the sidebar.
  let item;
  let viewFn;
  if (id === 'olole' && arg && can.staff()) {
    item = allItems().find((x) => x.id === 'ololeyaasha');
    viewFn = () => M.campaignDetail(ctx, arg);
  } else {
    item = allItems().find((x) => x.id === id && x.view) || allItems()[0];
    viewFn = () => item.view(ctx);
  }
  current = item.id;
  renderNav(current);

  let v;
  try {
    v = viewFn();
  } catch (error) {
    console.error('[fiqi] view failed:', error);
    v = { title: item.label, sub: '', actions: [], body: h('p', { class: 'err', text: 'Boggan wuu fashilmay. Cusboonaysii bogga; haddii ay sii socoto, la xiriir maamulaha.' }) };
  }

  const trail = v.crumb || [[item.label]];
  document.getElementById('crumbs').replaceChildren(
    h('span', { text: 'Portalka' }),
    ...trail.flatMap(([label, href], i) => [
      h('span', { 'aria-hidden': 'true', text: '/' }),
      href && i < trail.length - 1 ? h('a', { href, text: label }) : h('b', { text: label }),
    ]));
  document.title = `${trail[trail.length - 1][0]} — Fiqi Group`;

  const page = document.getElementById('page');
  page.replaceChildren(
    h('div', { class: 'page-head' },
      h('div', {}, h('h1', { text: v.title }), v.sub ? h('p', { text: v.sub }) : null),
      h('div', { class: 'page-acts' }, v.actions || [])),
    v.body);
  labelTables(page);
  if (lastView !== raw) { window.scrollTo(0, 0); lastView = raw; }
  closeSide();
}

/** A table that couldn't be read makes the totals built on it wrong: say so. */
const INCOMPLETE = 'Xogta qaar lama soo dejin karin — tirooyinka qaar ma dhammaystirna. Cusboonaysii bogga.';

/* ---------------------------------------------------------- live updates */

const openedAt = new Date().toISOString();
const ids = (list) => new Set((list || []).map((x) => x.id));

/** What arrived from outside (not what I did myself), said once. */
function arrivals(before) {
  const fresh = (list, seen) => (list || []).filter((x) => x.id && !seen.has(x.id) && String(x.created_at) > openedAt);
  const gifts = fresh(store.contributions, before.gifts).filter((c) => c.recorded_by !== me.profile?.id);
  const cases = fresh(store.cases, before.cases);
  const msgs = fresh(store.messages, before.msgs);
  const said = [];
  if (gifts.length === 1) said.push(`Tabaruc cusub: ${money(gifts[0].amount, gifts[0].currency)} · ${campaignTitle(gifts[0].campaign_id)}`);
  else if (gifts.length) said.push(`${gifts.length} tabaruc oo cusub`);
  if (cases.length) said.push(cases.length === 1 ? 'Codsi caawimaad oo cusub' : `${cases.length} codsi caawimaad oo cusub`);
  if (msgs.length) said.push(msgs.length === 1 ? 'Fariin cusub' : `${msgs.length} fariimood oo cusub`);
  if (said.length) toast(said.join(' · '));
}

/** True when redrawing the page would lose nothing: no form open, nothing being typed or selected. */
function quietMoment() {
  if (document.getElementById('drawer')?.classList.contains('on') || document.getElementById('palette')) return false;
  const a = document.activeElement;
  if (a?.closest?.('#page') && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.type !== 'search') return false;
  return !String(window.getSelection?.() || '').trim();
}

let chip = null;
function offerRedraw() {
  if (chip) return;
  chip = h('button', { type: 'button', class: 'live-chip', on: { click: () => ctx.rerenderSoft() } },
    icon('refresh', 15), 'Xog cusub ayaa timid · Muuji');
  document.body.append(chip);
}

/**
 * Someone records a gift, a request comes in, a colleague approves an
 * expense: the badges, the lists and the figures follow within seconds.
 * Only the parts that changed are reloaded.
 */
function goLive() {
  const areas = can.staff() ? Object.keys(AREA_KEYS) : ['campaigns', 'money', 'settings'];
  onLive(areas, async (changed) => {
    const keys = [...new Set([...changed].flatMap((a) => AREA_KEYS[a] || []))];
    const before = { gifts: ids(store.contributions), cases: ids(store.cases), msgs: ids(store.messages) };
    await loadAll(keys);
    if (store.incomplete) toast(INCOMPLETE);
    renderNav(current);
    arrivals(before);
    if (quietMoment()) ctx.rerenderSoft();
    else offerRedraw();
  });
}

/* ----------------------------------------------------- quick add menu */

function quickAdd() {
  const box = document.getElementById('topAct');
  const items = [];
  if (can.record()) {
    items.push(['Tabaruc', 'heart', () => (store.campaigns.length ? M.contributionForm(null, ctx) : M.campaignForm(null, ctx))]);
    items.push(['Kharash', 'receipt', () => (store.campaigns.length ? M.expenseForm(null, ctx) : M.campaignForm(null, ctx))]);
    items.push(['Olole', 'flag', () => M.campaignForm(null, ctx)]);
  }
  const search = h('button', { type: 'button', class: 'top-search', on: { click: openPalette }, 'aria-keyshortcuts': 'Control+K' },
    icon('search', 15), h('span', { text: 'Raadi…' }), h('kbd', { text: 'Ctrl K' }));
  // Head office: narrow everything to one country. A branch: its name (the database shows it nothing else).
  const view = can.staff() ? viewPicker(() => ctx.refresh()) : null;
  if (!items.length) { box.replaceChildren(...[view, search].filter(Boolean)); return; }

  const menu = h('div', { class: 'qa-menu', role: 'menu', hidden: true },
    items.map(([label, ic, fn]) => h('button', { type: 'button', role: 'menuitem', on: { click: () => { menu.hidden = true; fn(); } } }, icon(ic, 16), label)));
  const trigger = h('button', {
    type: 'button', class: 'b b-pri', 'aria-haspopup': 'menu', 'aria-expanded': 'false',
    on: { click: (e) => {
      e.stopPropagation();
      menu.hidden = !menu.hidden;
      trigger.setAttribute('aria-expanded', String(!menu.hidden));
      if (!menu.hidden) menu.querySelector('button')?.focus();
    } },
  }, icon('plus', 16), 'Cusub');
  document.addEventListener('click', () => { menu.hidden = true; trigger.setAttribute('aria-expanded', 'false'); });
  box.replaceChildren(...[view, search].filter(Boolean), h('div', { class: 'qa' }, trigger, menu));
}

/* -------------------------------------------------- command palette --- */

function paletteIndex() {
  const out = [];
  for (const it of allItems()) if (it.view) out.push({ kind: 'Bog', label: it.label, hint: '', go: () => ctx.go(it.id) });
  for (const c of store.campaigns) out.push({ kind: 'Olole', label: c.title, hint: [c.category, c.location].filter(Boolean).join(' · '), go: () => ctx.go('olole/' + c.id) });
  const seen = new Set();
  for (const c of store.contributions) {
    const k = c.donor_name.trim().toLowerCase();
    if (!seen.has(k)) { seen.add(k); out.push({ kind: 'Bixiye', label: c.donor_name, hint: c.donor_phone || '', go: () => ctx.go('bixiyayaasha') }); }
    if (c.reference) out.push({ kind: 'Tixraac', label: c.reference, hint: `${c.donor_name} · ${Number(c.amount).toLocaleString('en-US')} ${c.currency}`, go: () => ctx.go('tabaruca') });
  }
  for (const e of store.expenses) out.push({ kind: 'Kharash', label: e.title, hint: e.payee || '', go: () => ctx.go('kharashyada') });
  for (const b of store.beneficiaries) out.push({ kind: 'Qoys', label: b.full_name, hint: [b.village, b.district].filter(Boolean).join(', '), go: () => ctx.go('ka-faaiidaystayaal') });
  if (can.record()) {
    out.push({ kind: 'Ficil', label: 'Diiwaan geli tabaruc', hint: '', go: () => M.contributionForm(null, ctx) });
    out.push({ kind: 'Ficil', label: 'Diiwaan geli kharash', hint: '', go: () => M.expenseForm(null, ctx) });
    out.push({ kind: 'Ficil', label: 'Olole cusub', hint: '', go: () => M.campaignForm(null, ctx) });
  }
  return out;
}

function openPalette() {
  if (document.getElementById('palette')) return;
  const all = paletteIndex();
  const input = h('input', { type: 'search', placeholder: 'Raadi olole, bixiye, tixraac, kharash ama bog…', autocomplete: 'off', 'aria-label': 'Raadi' });
  const list = h('div', { class: 'pal-list', role: 'listbox' });
  let hits = [];
  let at = 0;
  let wrap;
  const close = () => wrap.remove();
  const run = (i) => { const x = hits[i]; if (!x) return; close(); x.go(); };
  const draw = () => {
    const q = input.value.trim().toLowerCase();
    hits = (q ? all.filter((x) => `${x.label} ${x.hint}`.toLowerCase().includes(q)) : all.filter((x) => x.kind === 'Bog' || x.kind === 'Ficil')).slice(0, 40);
    at = Math.min(at, Math.max(0, hits.length - 1));
    list.replaceChildren(...(hits.length ? hits.map((x, i) => h('button', {
      type: 'button', role: 'option', class: 'pal-row', 'aria-selected': String(i === at),
      on: { click: () => run(i), mousemove: () => { if (at !== i) { at = i; draw(); } } },
    }, h('span', { class: 'pal-kind', text: x.kind }), h('b', { text: x.label }), x.hint ? h('small', { text: x.hint }) : null))
      : [h('p', { class: 'pal-none', text: 'Wax lama helin.' })]));
    list.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  };
  input.addEventListener('input', () => { at = 0; draw(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); at = Math.min(hits.length - 1, at + 1); draw(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); at = Math.max(0, at - 1); draw(); }
    else if (e.key === 'Enter') { e.preventDefault(); run(at); }
    else if (e.key === 'Escape') { e.preventDefault(); close(); }
  });
  wrap = h('div', { id: 'palette', class: 'pal-wrap', on: { click: (e) => { if (e.target === wrap) close(); } } },
    h('div', { class: 'pal', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Raadi portalka' },
      h('div', { class: 'pal-in' }, icon('search', 18), input, h('kbd', { text: 'Esc' })),
      list,
      h('div', { class: 'pal-foot' }, h('span', {}, h('kbd', { text: '↑↓' }), ' u dhex mar'), h('span', {}, h('kbd', { text: 'Enter' }), ' fur'))));
  document.body.append(wrap);
  draw();
  input.focus();
}

document.addEventListener('keydown', (e) => {
  const typing = /input|textarea|select/i.test(document.activeElement?.tagName || '');
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openPalette(); }
  else if (e.key === '/' && !typing && !document.getElementById('drawer').classList.contains('on')) { e.preventDefault(); openPalette(); }
});

/* --------------------------------------------------------------- mobile */

const side = () => document.getElementById('side');
function closeSide() {
  side().classList.remove('on');
  document.getElementById('menuBtn').setAttribute('aria-expanded', 'false');
}
document.getElementById('menuBtn').addEventListener('click', () => {
  const on = side().classList.toggle('on');
  document.getElementById('menuBtn').setAttribute('aria-expanded', String(on));
});
document.addEventListener('click', (e) => {
  if (side().classList.contains('on') && !side().contains(e.target) && e.target.id !== 'menuBtn' && !e.target.closest('#menuBtn')) closeSide();
});

window.addEventListener('hashchange', () => { closeDrawer(); render(); });

document.getElementById('signOut').addEventListener('click', async () => {
  try { localStorage.setItem('fiqi.portal.active', 'out'); } catch { /* ignore */ }   // the other portal tabs follow
  await supabase.auth.signOut();
  location.href = 'soo-gal.html';
});

/* ----------------------------------------------------------------- boot */

function deny(title, text) {
  document.body.replaceChildren(h('div', { style: 'max-width:520px;margin:16vh auto;padding:0 24px;text-align:center;font-family:inherit' },
    h('img', { src: 'assets/img/mark.png', alt: '', width: 56, height: 56, style: 'border-radius:12px;margin-bottom:18px' }),
    h('h1', { style: 'font-size:26px', text: title }),
    h('p', { style: 'color:#6d7871;margin-top:10px;line-height:1.6', text }),
    h('p', { style: 'margin-top:22px;display:flex;gap:10px;justify-content:center' },
      h('a', { class: 'b b-sec', href: 'index.html', text: 'Bogga hore' }),
      h('button', { class: 'b b-pri', type: 'button', text: 'Ka bax', on: { click: async () => { await supabase.auth.signOut(); location.href = 'soo-gal.html'; } } }))));
}

(async () => {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) {
    location.replace(`soo-gal.html?ku-noqo=${encodeURIComponent('maamulka.html' + location.hash)}`);
    return;
  }

  // Anyone with 2FA turned on must finish the code step before entering.
  const aal = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal.data && aal.data.nextLevel === 'aal2' && aal.data.currentLevel !== 'aal2') {
    location.replace(`soo-gal.html?2fa=1&ku-noqo=${encodeURIComponent('maamulka.html' + location.hash)}`);
    return;
  }

  const { data: profile, error } = await supabase.from('profiles')
    .select('id, full_name, phone, role, is_active, branch').eq('id', session.user.id).maybeSingle();
  if (error || !profile) { deny('Akoonka lama helin', 'Akoonkaaga xogtiisa lama soo dejin karin. Isku day mar kale, ama la xiriir maamulaha.'); return; }
  if (!profile.is_active) { deny('Akoonkaaga waa la joojiyay', 'Maamulaha ayaa joojiyay akoonkan. Haddii aad u malaynayso inay khalad tahay, la xiriir isaga.'); return; }

  // Money roles must be on their second factor before the portal opens.
  if (!(await twoFactorGate(profile))) return;
  // Idle 15 minutes or signed in 12 hours: out (see session-guard.js).
  guardSession(supabase, session);

  me.profile = profile;
  document.getElementById('meName').textContent = profile.full_name;
  document.getElementById('meAv').textContent = initials(profile.full_name);

  try {
    await loadAll();
    if (store.incomplete) toast(INCOMPLETE);
  } catch (e) {
    console.error(e);
    toast(INCOMPLETE);
  }
  // After loading: the branch's name and the country filter need the list of countries.
  document.getElementById('meRole').textContent = [ROLE[profile.role]?.label || profile.role, branchLine()].filter(Boolean).join(' · ');
  quickAdd();
  render();
  goLive();

  // A full reload now and then, in case a live update was missed (live
  // updates already refresh what changes within seconds).
  setInterval(async () => {
    if (document.hidden || document.getElementById('drawer').classList.contains('on')) return;
    try { await loadAll(); renderNav(current); } catch { /* offline; try again next tick */ }
  }, 10 * 60_000);
})();
