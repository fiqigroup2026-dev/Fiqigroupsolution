/**
 * Fiqi Group portal — the user directory (administrators only).
 *
 * Sign-ups are open, so this page has to answer, at a glance: who has an
 * account, who can do what, who never confirmed, who is blocked, and which
 * staff still sign in without a second step. Every change goes through the
 * maamul-isticmaale function — it checks the administrator's two-step
 * session, writes the activity log, and refuses anything that would leave
 * the organisation without an active administrator (so does the database).
 */
import { h, icon, btn, tag, fld, inp, sel, searchBox, seg, soDate, ago, toast, initials, openDrawer, closeDrawer, dbMessage } from './ui.js';
import { supabase, store, me, ROLE, can, countryName, myBranch } from './data.js';
import { intlPhone } from './views-cases.js';
import { countryField } from './branch.js';
import { accessReview, bulkBar, exportUsers, permissionMatrix, personActivity, roleRequestsPanel } from './views-users-review.js';

const STAFF = ['maamule', 'xisaabiye', 'guddi'];
const F = { show: 'all', q: '', sort: 'recent' };
/** People ticked for a bulk action (ids). */
const SEL = new Set();

/** Sign-in facts from Supabase Auth, loaded once per visit to the page. */
const auth = { byId: null, loading: false, error: '', at: 0 };

const orgName = () => store.settings?.org_name || 'Fiqi Group';
const waLink = (phone, text) => `https://wa.me/${intlPhone(phone) || ''}?text=${encodeURIComponent(text)}`;

/** Call the account-administration Edge Function. */
export async function adminFn(payload) {
  const { data, error } = await supabase.functions.invoke('maamul-isticmaale', {
    body: { ...payload, redirect_to: `${location.origin}${location.pathname.replace(/maamulka\.html$/, '')}furaha.html` },
  });
  if (error) {
    const status = error.context?.status;
    if (status === 404) throw new Error('Adeegga akoonnada weli laguma daabicin Supabase. Maamulaha farsamada ha daabaco shaqada "maamul-isticmaale".');
    let msg = '';
    try { msg = (await error.context.json()).error; } catch { /* body not JSON */ }
    throw new Error(msg || dbMessage(error));
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

async function loadAuth(ctx, force = false) {
  if (auth.loading || (auth.byId && !force)) return;
  auth.loading = true;
  try {
    const { users } = await adminFn({ action: 'list' });
    auth.byId = new Map(users.map((u) => [u.id, u]));
    auth.error = '';
  } catch (e) {
    auth.error = e.message;
  } finally {
    auth.loading = false;
    auth.at = Date.now();
    if (location.hash.startsWith('#isticmaalayaasha')) ctx.rerenderSoft();
  }
}

/** One person: their profile joined with what Auth knows. */
function person(p) {
  const a = auth.byId?.get(p.id);
  const banned = a?.banned_until && new Date(a.banned_until) > new Date();
  return {
    ...p,
    email: a?.email || '',
    confirmed: a ? Boolean(a.confirmed_at) : null,
    invited: Boolean(a?.invited_at),
    last: a?.last_sign_in_at || null,
    factors: a ? a.factors : null,
    providers: a?.providers || [],
    blocked: !p.is_active || banned,
    staff: STAFF.includes(p.role),
    self: p.id === me.profile.id,
  };
}

function status(u) {
  if (u.blocked) return ['La joojiyay', 'bad'];
  if (u.confirmed === false) return [u.invited ? 'Casuumaad sugaysa' : 'Sugaya xaqiijin', 'warn'];
  if (u.confirmed && !u.last) return ['Weli ma soo gelin', 'mute'];
  return ['Firfircoon', 'ok'];
}

const twoStep = (u) => (u.factors == null ? null : u.factors > 0);

/* ------------------------------------------------------------ the page */

export function users(ctx) {
  if (!auth.byId && !auth.loading && !auth.error) loadAuth(ctx);
  const known = Boolean(auth.byId);
  // A branch administrator manages the people of their branch (the server and database refuse the rest).
  const all = store.profiles.filter((p) => can.hqAdmin() || p.branch === myBranch() || p.id === me.profile.id).map(person);

  const counts = {
    all: all.length,
    staff: all.filter((u) => u.staff && !u.blocked).length,
    members: all.filter((u) => u.role === 'xubin' && !u.blocked).length,
    pending: all.filter((u) => u.confirmed === false && !u.blocked).length,
    blocked: all.filter((u) => u.blocked).length,
  };
  const staffNo2fa = all.filter((u) => u.staff && !u.blocked && twoStep(u) === false);
  const staffWith2fa = all.filter((u) => u.staff && !u.blocked && twoStep(u) === true).length;

  const q = F.q.trim().toLowerCase();
  const list = all
    .filter((u) => F.show === 'all'
      || (F.show === 'staff' && u.staff && !u.blocked)
      || (F.show === 'members' && u.role === 'xubin' && !u.blocked)
      || (F.show === 'pending' && u.confirmed === false && !u.blocked)
      || (F.show === 'blocked' && u.blocked)
      || (F.show === 'no2fa' && u.staff && !u.blocked && twoStep(u) === false))
    .filter((u) => !q || `${u.full_name} ${u.email} ${u.phone || ''} ${ROLE[u.role]?.label || ''} ${countryName(u.branch)}`.toLowerCase().includes(q))
    .sort(F.sort === 'name' ? (a, b) => a.full_name.localeCompare(b.full_name)
      : F.sort === 'seen' ? (a, b) => String(b.last || '').localeCompare(String(a.last || ''))
      : (a, b) => String(b.created_at).localeCompare(String(a.created_at)));

  const kpi = (label, value, sub, warn = false, show) => h('button', {
    type: 'button', class: `kpi kpi-btn${warn ? ' kpi-warn' : ''}`, 'aria-pressed': String(F.show === show),
    on: { click: () => { F.show = F.show === show ? 'all' : show; ctx.rerender(); } },
  }, h('div', { class: 'kpi-k' }, h('i'), label), h('div', { class: 'kpi-v', text: value }), h('div', { class: 'kpi-s', text: sub }));

  const tick = (u) => h('td', { class: 'u-sel', on: { click: (e) => e.stopPropagation() } },
    u.self ? null : h('input', { type: 'checkbox', checked: SEL.has(u.id), 'aria-label': `Dooro ${u.full_name}`,
      on: { change: (e) => { if (e.target.checked) SEL.add(u.id); else SEL.delete(u.id); ctx.rerenderSoft(); } } }));
  const row = (u) => {
    const [st, kind] = status(u);
    const two = twoStep(u);
    return h('tr', { class: 'u-row' + (SEL.has(u.id) ? ' is-sel' : ''), tabindex: '0', on: { click: () => detail(u, ctx), keydown: (e) => { if (e.key === 'Enter') detail(u, ctx); } } },
      tick(u),
      h('td', {}, h('div', { class: 'u-who' },
        h('span', { class: `u-av${u.staff ? ' is-staff' : ''}`, 'aria-hidden': 'true', text: initials(u.full_name) }),
        h('span', {}, h('b', { text: u.full_name }), u.self ? h('em', { class: 'u-you', text: 'Adiga' }) : null,
          h('span', { class: 'sub', text: u.email || (known ? '—' : '…') })))),
      h('td', {}, h('span', { text: ROLE[u.role]?.label || u.role })),
      h('td', { class: u.staff || u.branch ? '' : 'u-dim', text: u.staff ? countryName(u.branch) : (u.branch ? countryName(u.branch) : '—') }),
      h('td', {}, tag(st, kind)),
      h('td', {}, two == null ? h('span', { class: 'u-dim', text: '—' })
        : two ? h('span', { class: 'u-2fa ok' }, icon('lock', 14), 'Haa')
        : h('span', { class: `u-2fa${u.staff ? ' warn' : ''}` }, u.staff ? icon('alert', 14) : null, 'Maya')),
      h('td', { class: 'u-dim', text: u.last ? ago(u.last) : '—', title: u.last ? new Date(u.last).toLocaleString() : '' }),
      h('td', { class: 'u-dim', text: soDate(u.created_at) }),
      h('td', { class: 'acts' }, icon('arrow', 15)));
  };

  for (const id of [...SEL]) if (!all.some((u) => u.id === id)) SEL.delete(id);
  const selected = all.filter((u) => SEL.has(u.id));
  const allTicked = list.filter((u) => !u.self).length > 0 && list.filter((u) => !u.self).every((u) => SEL.has(u.id));
  const tickAll = h('input', { type: 'checkbox', checked: allTicked, 'aria-label': 'Dooro dhammaan inta muuqata',
    on: { change: (e) => { for (const u of list) if (!u.self) { if (e.target.checked) SEL.add(u.id); else SEL.delete(u.id); } ctx.rerenderSoft(); } } });

  const pendingInv = store.invites.filter((i) => !i.used_at && !all.some((u) => u.email && u.email.toLowerCase() === i.email && u.last));

  return {
    title: 'Isticmaalayaasha',
    sub: 'Cid kasta oo akoon leh, waxa ay samayn karto, iyo sida ay u soo gasho. Riix qof si aad u maareyso.',
    actions: [
      btn('Cusboonaysii', 'sec', () => { loadAuth(ctx, true); ctx.refresh(); }, { icon: 'refresh', title: auth.at ? `Ugu dambeysay ${ago(new Date(auth.at).toISOString())}` : '' }),
      btn('CSV', 'sec', () => exportUsers(list), { icon: 'download', title: 'Soo deji liiska muuqda (CSV)' }),
      btn('Casuun qof', 'pri', () => invite(ctx), { icon: 'plus' }),
    ],
    body: h('div', {},
      h('div', { class: 'kpis kpis-5', style: 'margin-bottom:18px' },
        kpi('Dhammaan', String(counts.all), 'akoon', false, 'all'),
        kpi('Shaqaalaha', String(counts.staff), known ? `${staffWith2fa}/${counts.staff} leh laba-tallaabo` : 'maamule · xisaabiye · guddi', staffNo2fa.length > 0, 'staff'),
        kpi('Xubnaha', String(counts.members), 'is-diiwaan geliyay', false, 'members'),
        kpi('Sugaya xaqiijin', known ? String(counts.pending) : '…', 'iimaylka weli lama xaqiijin', counts.pending > 0, 'pending'),
        kpi('La joojiyay', String(counts.blocked), 'ma soo geli karaan', false, 'blocked')),

      roleRequestsPanel({ adminFn, ctx }),
      accessReview(all, known, { adminFn, open: (u) => detail(u, ctx), ctx }),

      auth.error ? h('p', { class: 'note', style: 'margin-bottom:14px', text: `Xogta gelitaanka (iimayl, xaqiijin, laba-tallaabo) lama soo qaadi karin: ${auth.error}` }) : null,
      staffNo2fa.length ? h('div', { class: 'note u-warn', style: 'margin-bottom:14px' },
        h('b', { text: `${staffNo2fa.length} shaqaale ah ayaan weli dejin laba-tallaabo: ` }),
        staffNo2fa.map((u) => u.full_name).join(', '),
        '. Akoon shaqaale oo furo keliya ku xiran ayaa ah meesha ugu fudud ee la jabsado. Ka codso inay dejiyaan Dejinta → Amniga.') : null,

      h('div', { class: 'bar' },
        seg([['all', 'Dhammaan', counts.all], ['staff', 'Shaqaalaha', counts.staff], ['members', 'Xubnaha', counts.members],
          ['pending', 'Sugaya', known ? counts.pending : null], ['blocked', 'La joojiyay', counts.blocked],
          ...(staffNo2fa.length ? [['no2fa', 'Laba-tallaabo la’aan', staffNo2fa.length]] : [])],
        F.show, (v) => { F.show = v; ctx.rerender(); }),
        searchBox('Magac, iimayl, taleefan…', (e) => { F.q = e.target.value; ctx.rerenderSoft(); }),
        sel([['recent', 'Kuwa ugu dambeeyay'], ['seen', 'Ugu dambeysay soo gal'], ['name', 'Magaca (A–Z)']], F.sort,
          { class: 'sel', style: 'width:auto', 'aria-label': 'Kala sooc', on: { change: (e) => { F.sort = e.target.value; ctx.rerender(); } } }),
        h('span', { class: 'bar-count', text: `${list.length} qof` })),

      bulkBar(selected, { adminFn, ctx, clear: () => { SEL.clear(); ctx.rerenderSoft(); } }),

      h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl u-tbl' },
        h('thead', {}, h('tr', {}, h('th', { class: 'u-sel' }, tickAll), ...['Qofka', 'Doorka', 'Laanta', 'Xaalad', 'Laba-tallaabo', 'Ugu dambeysay', 'Ku biiray', ''].map((t) => h('th', { text: t })))),
        h('tbody', {}, list.length ? list.map(row)
          : h('tr', {}, h('td', { colspan: '9', style: 'padding:28px 16px;color:var(--app-mute);text-align:center', text: q ? `Qofna kuma habboona “${F.q.trim()}”.` : 'Qofna kuma jiro qaybtan.' }))))),

      pendingInv.length ? h('div', { class: 'panel', style: 'margin-top:18px' },
        h('div', { class: 'panel-h' }, h('div', {}, h('h2', { text: 'Casuumado aan weli la aqbalin' }), h('p', { text: 'Akoonka waa la sameeyay; qofku weli ma dooran furihiisa' }))),
        h('div', { class: 'panel-b' }, pendingInv.map((i) => h('div', { class: 'todo' },
          h('span', { class: 'todo-n', text: ago(i.created_at) }),
          h('span', { style: 'flex:1' }, h('b', { text: i.full_name || i.email }), h('small', { text: `${i.email} · ${ROLE[i.role]?.label || i.role}` })))))) : null,

      permissionMatrix(),
      h('p', { class: 'note note-plain', style: 'margin-top:16px', text: 'Akoon cusub had iyo jeer waa “Xubin”. Doorarka shaqaalaha waxaa bixiya maamule oo keliya, mana jiro qof bedeli kara doorkiisa. Kharash wuxuu u baahan yahay laba qof: xisaabiye diiwaan geliya iyo xubin guddi oo ansixisa. Laanta (dalka) shaqaalaha waxay go’aamisaa xogta uu arko: laan waxay aragtaa dalkeeda oo keliya, xafiiska dhexe wuxuu arkaa dhammaan. Laanta waxaa bedeli kara xafiiska dhexe oo keliya. Had iyo jeer waa inuu jiraa ugu yaraan hal maamule guud oo firfircoon — nidaamku ma ogola in kan ugu dambeeya la joojiyo, la tirtiro ama laan loo wareejiyo.' })),
  };
}

/* -------------------------------------------------------- the drawer */

function fact(label, value) {
  return h('div', { class: 'u-fact' }, h('dt', { text: label }), h('dd', {}, value));
}

function detail(u, ctx) {
  const [st, kind] = status(u);
  const two = twoStep(u);
  const after = async (msg) => { toast(msg); closeDrawer(); await loadAuth(ctx, true); await ctx.refresh(); };

  /** A row in the drawer that does one thing. */
  const action = (title, text, label, kindBtn, run, ic) => h('div', { class: 'u-act' },
    h('div', {}, h('b', { text: title }), h('p', { text })),
    btn(label, kindBtn, async (e) => {
      const b = e.currentTarget; b.disabled = true;
      try { await run(); } catch (err) { toast(err.message); b.disabled = false; }
    }, { sm: true, icon: ic }));

  const role = sel(Object.entries(ROLE).map(([k, v]) => [k, `${v.label} — ${v.blurb}`]), u.role, { class: 'sel', disabled: u.self });
  const saveRole = btn('Bedel doorka', 'pri', async (e) => {
    if (role.value === u.role) return;
    const b = e.currentTarget; b.disabled = true;
    try {
      const r = await adminFn({ action: 'set_role', user_id: u.id, role: role.value });
      await after(r.pending ? `Codsi ayaa loo diray maamule labaad: ${u.full_name} → ${ROLE[role.value].label}` : `${u.full_name} hadda waa ${ROLE[role.value].label}`);
    } catch (err) { toast(err.message); b.disabled = false; role.value = u.role; }
  }, { sm: true });
  saveRole.style.display = 'none';
  role.addEventListener('change', () => { saveRole.style.display = role.value === u.role ? 'none' : ''; });

  // The branch: what country's data a member of staff sees. Head office only changes it.
  const branch = can.hqAdmin() && !u.self ? countryField(u.branch, { label: 'Laanta', hint: 'Xafiiska dhexe = dhammaan dalalka. Laan = xogta dalkaas oo keliya.' }) : null;
  const saveBranch = branch ? btn('Bedel laanta', 'pri', async (e) => {
    const to = branch.value();
    if (to === (u.branch || null)) return;
    const b = e.currentTarget; b.disabled = true;
    try {
      await adminFn({ action: 'set_branch', user_id: u.id, branch: to });
      await after(`${u.full_name}: ${countryName(to)}`);
    } catch (err) { toast(err.message); b.disabled = false; }
  }, { sm: true }) : null;

  const access = [];
  if (!u.self && u.email) {
    access.push(action('Xiriir furo cusub', 'Hal-mar xiriir uu ku doorto furo cusub. Waa loo diraa iimaylkiisa, adna WhatsApp ayaad ugu diri kartaa.', 'Samee xiriir', 'sec', async () => {
      const r = await adminFn({ action: 'reset_link', user_id: u.id, send_email: true });
      if (r.withheld) return staffLinkNotice(u.full_name, r.emailed);
      linkResult('Xiriirka furaha', `${u.full_name} wuxuu ku dooran karaa furo cusub.${r.emailed ? ' Xiriirka waxaa loo diray iimaylkiisa.' : ''}`, r.link, u.phone, u.full_name);
    }, 'lock'));
  }
  if (!u.self && u.last) {
    access.push(action('Ka saar meel kasta', 'Kalfadhi kasta oo furan (taleefan, kombiyuutar) waa la xirayaa — waa inuu mar kale soo galaa. Ku isticmaal marka taleefan lumo ama qof shaqada ka tago. Akoonka lama joojinayo.', 'Ka saar', 'sec', async () => {
      const r = await adminFn({ action: 'sign_out', user_id: u.id });
      await after(`${u.full_name}: ${r.sessions} kalfadhi ayaa la xiray`);
    }, 'lock'));
  }
  if (!u.self && u.confirmed === false) {
    access.push(action(u.invited ? 'Mar kale u dir casuumaadda' : 'Mar kale u dir xaqiijinta',
      u.invited ? 'Xiriir cusub oo uu ku doorto furihiisa, iimaylka iyo WhatsApp.' : 'Iimaylkii xaqiijinta ayaa mar kale loo dirayaa.',
      'Dir', 'sec', async () => {
        const r = await adminFn({ action: 'resend_confirm', user_id: u.id });
        if (r.link) linkResult('Casuumaadda', `Xiriir cusub ayaa la sameeyay.${r.emailed ? ' Waxaa loo diray iimaylkiisa.' : ''}`, r.link, u.phone, u.full_name);
        else await after('Iimaylka xaqiijinta waa la diray');
      }, 'mail'));
    access.push(action('Xaqiiji iimaylka adiga', 'Kaliya haddii aad hubto in iimaylku isaga yahay (tusaale, wuu kuu sheegay). Kadib wuu soo geli karaa.', 'Xaqiiji', 'sec', async () => {
      await adminFn({ action: 'confirm_email', user_id: u.id });
      await after('Iimaylka waa la xaqiijiyay');
    }, 'check'));
  }
  if (!u.self && two) {
    access.push(action('Dib u deji laba-tallaabada', 'Marka uu taleefanka lumiyo. Abka xaqiijinta waa laga saarayaa; mar kale ayuu dejin doonaa marka uu soo galo.', 'Dib u deji', 'sec', () => confirm2({
      title: `Dib u deji laba-tallaabada ${u.full_name}?`,
      text: 'Hubi inuu runtii isaga yahay ka hor (wac ama la kulan). Qof sheeganaya inuu taleefan lumiyay waa habka ugu caansan ee akoon lagu xado.',
      submit: 'Dib u deji', ctx,
      run: async () => { const r = await adminFn({ action: 'reset_2fa', user_id: u.id }); return r.pending ? 'Codsi ayaa loo diray maamule labaad — shaqaalaha laba-tallaabadooda waxaa dib u dejiya laba maamule' : `${r.removed} abka xaqiijinta waa laga saaray`; },
    }), 'refresh'));
  }

  const danger = u.self ? [] : [
    action(u.blocked ? 'Dib u fur akoonka' : 'Jooji akoonka',
      u.blocked ? 'Wuxuu dib u soo geli karaa, wuxuuna helayaa ogolaanshaha doorkiisa.' : 'Isla markiiba ma soo geli karo, wax xog ahna ma arki karo. Taariikhdiisu way haraysaa; dib ayaad u furi kartaa.',
      u.blocked ? 'Dib u fur' : 'Jooji', u.blocked ? 'ok' : 'bad', () => confirm2({
        title: u.blocked ? `Dib u fur ${u.full_name}?` : `Jooji ${u.full_name}?`, danger: !u.blocked,
        text: u.blocked ? 'Akoonku wuxuu noqonayaa firfircoon.' : 'Kalfadhigiisa hadda furan wuu dhacayaa, mana soo geli karo ilaa dib loo furo.',
        submit: u.blocked ? 'Dib u fur' : 'Jooji', ctx,
        run: async () => { await adminFn({ action: 'set_active', user_id: u.id, active: u.blocked }); return u.blocked ? 'Akoonka dib ayaa loo furay' : 'Akoonka waa la joojiyay'; },
      }), u.blocked ? 'check' : 'x'),
    u.email ? action('Tirtir akoonka', 'Akoonka iyo gelitaankiisa waa la tirtirayaa. Diiwaannadii uu sameeyay (tabaruc, kharash) way haraysaa. Lama soo celin karo — haddii aad shaki ku jirto, jooji.', 'Tirtir', 'bad', () => remove(u, ctx), 'trash') : null,
  ];

  const facts = h('dl', { class: 'u-facts' },
    fact('Iimaylka', u.email ? h('span', {}, u.email, ' ', u.confirmed === false ? tag('lama xaqiijin', 'warn') : null) : '—'),
    fact('Taleefanka', u.phone || '—'),
    fact('Laanta', u.staff ? countryName(u.branch) : (u.branch ? `${countryName(u.branch)} (dalkiisa)` : '—')),
    fact('Xaalad', tag(st, kind)),
    fact('Laba-tallaabo', two == null ? '—' : two ? 'Haa — abka xaqiijinta' : (u.staff ? h('span', { class: 'u-2fa warn' }, icon('alert', 14), 'Maya — waa in uu dejiyaa') : 'Maya')),
    fact('Habka gelitaanka', u.providers.length ? u.providers.map((p) => (p === 'email' ? 'Iimayl + furo' : p === 'google' ? 'Google' : p)).join(' · ') : '—'),
    fact('Ku biiray', soDate(u.created_at)),
    fact('Ugu dambeysay', u.last ? `${ago(u.last)} · ${new Date(u.last).toLocaleString()}` : 'Weli ma soo gelin'));

  openDrawer({
    title: u.full_name, sub: u.self ? 'Akoonkaaga — wax ka bedel Dejinta → Akoonkayga' : ROLE[u.role]?.blurb,
    hideSubmit: true, cancel: 'Xir', icon: 'user',
    body: h('div', { class: 'u-drawer' },
      facts,
      h('section', { class: 'u-sec' }, h('h3', { text: 'Doorka' }),
        u.self ? h('p', { class: 'u-muted', text: 'Qofna ma bedeli karo doorkiisa — maamule kale ayaa bedeli kara.' })
          : h('div', { class: 'u-role' }, role, saveRole),
        u.role === 'xubin' && !u.self ? h('p', { class: 'u-muted', text: 'Xubin wuxuu arkaa oo keliya tabarucyadiisa iyo warbixinnada. Door shaqaale u bixi qof aad garanayso oo keliya.' }) : null),
      branch ? h('section', { class: 'u-sec' }, h('h3', { text: 'Laanta' }), h('div', { class: 'u-role' }, branch.node, saveBranch)) : null,
      access.length ? h('section', { class: 'u-sec' }, h('h3', { text: 'Gelitaanka' }), access) : null,
      personActivity(u),
      danger.length ? h('section', { class: 'u-sec u-danger' }, h('h3', { text: 'Ka taxaddar' }), danger) : null),
  });
}

/** Ask once, run, then refresh. */
function confirm2({ title, text, submit, danger = true, run, ctx }) {
  openDrawer({
    title, submit, danger, size: 'sm', icon: danger ? 'alert' : 'check',
    body: h('p', { class: 'note', text }),
    async onSubmit() {
      const msg = await run();
      toast(msg);
      await loadAuth(ctx, true);
      await ctx.refresh();
    },
  });
}

/** Deleting asks for the address to be typed — never one stray click. */
function remove(u, ctx) {
  const typed = inp({ type: 'email', autocomplete: 'off', placeholder: u.email, spellcheck: 'false' });
  openDrawer({
    title: `Tirtir ${u.full_name}?`, submit: 'Tirtir akoonka', danger: true, size: 'sm', icon: 'trash',
    body: h('div', { style: 'display:grid;gap:14px' },
      h('p', { class: 'note', text: 'Akoonka, furaha iyo laba-tallaabada waa la tirtirayaa. Tabarucyada, kharashyada iyo diiwaannada kale ee uu sameeyay way haraysaa, laakiin magaciisu kama muuqan doono. Tan lama soo celin karo.' }),
      fld(`Si aad u xaqiijiso, qor ${u.email}`, typed)),
    async onSubmit() {
      if (typed.value.trim().toLowerCase() !== u.email.toLowerCase()) throw new Error('Iimaylku isma laha. Si sax ah u qor.');
      await adminFn({ action: 'delete', user_id: u.id, confirm_email: typed.value.trim() });
      toast(`${u.full_name} waa la tirtiray`);
      await loadAuth(ctx, true);
      await ctx.refresh();
    },
  });
}

/* ------------------------------------------------------------ invite */

/** A staff member's password link went only to their own email (or couldn't): say so instead of showing a link. */
function staffLinkNotice(name, emailed) {
  openDrawer({
    title: 'Xiriirka furaha', submit: 'Xir', hideSubmit: true, cancel: 'Dhammaatay', size: 'sm',
    body: h('div', { style: 'display:grid;gap:14px' },
      h('p', { class: 'note note-plain', text: emailed
        ? `Xiriirka waxaa loo diray iimaylka ${name} oo keliya.`
        : `Iimaylka portalka weli lama dejin, sidaas darteed xiriirka lama diri karo. ${name} ha isticmaalo “Ilowday furaha” bogga soo-galka.` }),
      h('p', { class: 'note', text: 'Shaqaalaha (maamule, xisaabiye, guddi) xiriirkooda furaha cid kale lama siiyo: qofkii haysta wuxuu u soo geli karaa sidii iyaga, kana ansixin karaa wax uu isagu codsaday.' })),
  });
}

function linkResult(title, intro, link, phone, name) {
  const text = `Asc ${name || ''}, waa kan xiriirkaaga portalka ${orgName()}. Fur oo dooro furahaaga: ${link}`;
  openDrawer({
    title, submit: 'Xir', hideSubmit: true, cancel: 'Dhammaatay',
    body: h('div', { style: 'display:grid;gap:16px' },
      h('p', { class: 'note note-plain', text: intro }),
      fld('Xiriirka (hal mar oo keliya ayuu shaqeeyaa)', inp({ value: link, readonly: true, on: { focus: (e) => e.target.select() } })),
      h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' },
        btn('Koobi', 'sec', async () => { try { await navigator.clipboard.writeText(link); toast('Waa la koobiyeeyay'); } catch { toast('Ka koobi sanduuqa kore'); } }, { icon: 'link' }),
        h('a', { class: 'b b-pri', target: '_blank', rel: 'noopener', href: waLink(phone, text) }, icon('send', 16), 'U dir WhatsApp')),
      h('p', { class: 'note', text: 'U dir qofka oo keliya. Qof kasta oo xiriirkan haysta wuxuu dooran karaa furaha akoonkan ilaa la isticmaalo ama uu dhaco.' })),
  });
}

function invite(ctx) {
  const name = inp({ maxlength: 120, placeholder: 'Magaca oo dhan' });
  const email = inp({ type: 'email', maxlength: 160, autocomplete: 'off', placeholder: 'magac@tusaale.com' });
  const phone = inp({ type: 'tel', maxlength: 32, placeholder: '+252… (si xiriirka loogu diro WhatsApp)' });
  const role = sel(Object.entries(ROLE).map(([k, v]) => [k, `${v.label} — ${v.blurb}`]), 'guddi');
  const branch = countryField(myBranch(), { label: 'Laanta', hint: can.hqAdmin() ? 'Xafiiska dhexe = dhammaan dalalka. Laan = xogta dalkaas oo keliya.' : 'Qofka waxaa lagu darayaa laantaada.' });
  openDrawer({
    title: 'Casuun qof', sub: 'Waxaa la samaynayaa akoon iyo xiriir hal-mar ah oo uu ku doorto furihiisa.', submit: 'Samee xiriirka', icon: 'plus',
    body: h('div', { style: 'display:grid;gap:16px' },
      fld('Magaca', name), fld('Iimaylka', email, 'Wuxuu ku soo gelayaa iimaylkan. Xiriirka waa loo diraa iimaylkiisa; WhatsApp-na waad ugu diri kartaa.'),
      fld('Taleefanka', phone), fld('Doorka', role), branch.node,
      h('p', { class: 'note note-plain', text: 'Doorka iyo laanta waxaa dejinaya server-ka, maaha qofka. Haddii qofku horay akoon u lahaa (is-diiwaan geliyay), doorkiisa iyo laantiisa ayaa la cusboonaysiinayaa.' })),
    async onSubmit() {
      const r = await adminFn({ action: 'invite', email: email.value, full_name: name.value, role: role.value, branch: branch.value(), send_email: true });
      await loadAuth(ctx, true);
      await ctx.refresh();
      if (r.withheld) { setTimeout(() => staffLinkNotice(name.value, r.emailed), 280); return; }
      setTimeout(() => linkResult('Xiriirka waa diyaar', (r.existed ? 'Akoonkan horay ayuu u jiray — doorka waa la cusboonaysiiyay, waxaana la sameeyay xiriir furaha.' : 'Akoonka waa la sameeyay.') + (r.pending ? ` Doorka ${ROLE[role.value].label} wuxuu sugayaa ansixinta maamule labaad — ilaa markaas waa Xubin.` : '') + (r.emailed ? ` Xiriirka waxaa loo diray ${email.value.trim()} — sidoo kale WhatsApp ugu dir haddii aad rabto.` : ' U dir xiriirkan si uu u doorto furihiisa.'), r.link, phone.value, name.value), 280);
    },
  });
}
