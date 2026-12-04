/**
 * Fiqi Group portal — shared UI toolkit.
 *
 * Small on purpose: an element builder, a slide-in drawer for every form, a
 * confirm step for anything destructive, and formatting. Every form in the
 * portal goes through openDrawer(), so validation errors and database
 * refusals are shown the same way everywhere.
 */

/* ------------------------------------------------------------- elements */

/**
 * h('div', { class: 'x', on: { click: fn }, text: 'hi' }, child, [children])
 * Text is always set as text, never parsed as HTML.
 */
export function h(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else if (k === 'style') n.setAttribute('style', v);
    else if (k === 'on') for (const [ev, fn] of Object.entries(v)) n.addEventListener(ev, fn);
    else if (k === 'dataset') Object.assign(n.dataset, v);
    else if (k in n && typeof v !== 'string') n[k] = v;
    else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'selected') n[k] = v;
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat(Infinity)) {
    if (k == null || k === false) continue;
    n.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
  return n;
}

/* ---------------------------------------------------------------- icons */

const PATHS = {
  home: '<rect x="3" y="3" width="6" height="6" rx="1.5"/><rect x="11" y="3" width="6" height="6" rx="1.5"/><rect x="3" y="11" width="6" height="6" rx="1.5"/><rect x="11" y="11" width="6" height="6" rx="1.5"/>',
  pulse: '<path d="M2.5 10h3l2-5 3 10 2-5h5"/>',
  flag: '<path d="M4.5 17V3.5M4.5 4h9l-1.8 3.2L13.5 10.5h-9"/>',
  heart: '<path d="M10 16.5s-6-3.8-6-8a3.4 3.4 0 0 1 6-2.2A3.4 3.4 0 0 1 16 8.5c0 4.2-6 8-6 8Z"/>',
  receipt: '<path d="M5 2.8h10v14.4l-2-1.3-1.7 1.3L10 15.9l-1.3 1.3L7 15.9l-2 1.3V2.8Z"/><path d="M7.5 6.5h5M7.5 9.5h5M7.5 12.5h3"/>',
  wallet: '<rect x="2.5" y="5" width="15" height="11" rx="2"/><path d="M2.5 8.5h15M13 12h2"/>',
  report: '<path d="M5 3h7.5L16 6.5V17H5V3Z"/><path d="M12 3v3.5h4M7.5 10.5h5M7.5 13.5h3.5"/>',
  people: '<circle cx="7.5" cy="7" r="2.7"/><path d="M2.8 16.5c0-2.6 2.1-4.4 4.7-4.4s4.7 1.8 4.7 4.4M13.5 4.5a2.7 2.7 0 0 1 0 5.2M17.2 16.3c0-2-.8-3.3-2.4-4"/>',
  water: '<path d="M10 2.8s5 5.5 5 9.1a5 5 0 1 1-10 0c0-3.6 5-9.1 5-9.1Z"/>',
  inbox: '<path d="M2.8 11 5 4h10l2.2 7v5H2.8v-5Z"/><path d="M2.8 11h4.4l1.3 2h3l1.3-2h4.4"/>',
  user: '<circle cx="10" cy="6.7" r="3"/><path d="M4 17c0-3.1 2.7-5.2 6-5.2s6 2.1 6 5.2"/>',
  gear: '<circle cx="10" cy="10" r="2.6"/><path d="M10 2.5v2M10 15.5v2M2.5 10h2M15.5 10h2M4.7 4.7l1.4 1.4M13.9 13.9l1.4 1.4M4.7 15.3l1.4-1.4M13.9 6.1l1.4-1.4"/>',
  help: '<circle cx="10" cy="10" r="7.3"/><path d="M7.9 7.8a2.1 2.1 0 1 1 3 1.9c-.6.3-.9.8-.9 1.4v.5M10 13.9v.2"/>',
  globe: '<circle cx="10" cy="10" r="7.3"/><path d="M2.7 10h14.6M10 2.7c3.8 4.4 3.8 10.2 0 14.6-3.8-4.4-3.8-10.2 0-14.6Z"/>',
  plus: '<path d="M10 4v12M4 10h12"/>',
  search: '<circle cx="8.7" cy="8.7" r="5.2"/><path d="m16.5 16.5-3.9-3.9"/>',
  close: '<path d="m5 5 10 10M15 5 5 15"/>',
  edit: '<path d="M12.6 3.7 16.3 7.4 7.2 16.5H3.5v-3.7l9.1-9.1Z"/>',
  trash: '<path d="M4 6h12M8 6V4h4v2M5.5 6l.8 10.5h7.4L14.5 6"/>',
  check: '<path d="m4.5 10.3 3.6 3.6 7.4-7.6"/>',
  x: '<path d="m5.5 5.5 9 9M14.5 5.5l-9 9"/>',
  link: '<path d="M8.5 11.5a3.2 3.2 0 0 0 4.6 0l2.5-2.5a3.2 3.2 0 0 0-4.6-4.6l-1 1"/><path d="M11.5 8.5a3.2 3.2 0 0 0-4.6 0L4.4 11a3.2 3.2 0 0 0 4.6 4.6l1-1"/>',
  ext: '<path d="M11 3.5h5.5V9M16.5 3.5 9 11M14 12.5v3.5a1 1 0 0 1-1 1H4.5a1 1 0 0 1-1-1V7.5a1 1 0 0 1 1-1H8"/>',
  arrow: '<path d="m7.5 4.5 5.5 5.5-5.5 5.5"/>',
  download: '<path d="M10 3v10m0 0-4-4m4 4 4-4M3.5 16.5h13"/>',
  send: '<path d="M17 3 3 9l6 2 2 6 6-14Z"/>',
  lock: '<rect x="4" y="9" width="12" height="8" rx="1.8"/><path d="M6.8 9V6.5a3.2 3.2 0 0 1 6.4 0V9"/>',
  clock: '<circle cx="10" cy="10" r="7.3"/><path d="M10 6v4.3l2.8 1.7"/>',
  bank: '<path d="M3 8.2 10 4l7 4.2"/><path d="M4.5 8.5v6.5M8 8.5v6.5M12 8.5v6.5M15.5 8.5v6.5M3 16.5h14"/>',
  alert: '<path d="M10 3.2 17.6 16.4H2.4L10 3.2z"/><path d="M10 8.2v3.6M10 14.1v.1"/>',
  dot: '<circle cx="10" cy="10" r="1.6"/>',
  chart: '<path d="M3.5 16.5h13"/><path d="M6 13.5V9.5M10 13.5V5.5M14 13.5V8"/>',
  phone: '<rect x="5.5" y="2.5" width="9" height="15" rx="2"/><path d="M9 15h2"/>',
  mail: '<rect x="2.5" y="4.5" width="15" height="11" rx="2"/><path d="m3.5 6 6.5 5 6.5-5"/>',
  refresh: '<path d="M16 10a6 6 0 1 1-1.8-4.3"/><path d="M16.5 3.5v3.3h-3.3"/>',
  hand: '<path d="M6.5 10.5V5a1.2 1.2 0 0 1 2.4 0v4.5M8.9 9V3.8a1.2 1.2 0 0 1 2.4 0V9M11.3 9V4.6a1.2 1.2 0 0 1 2.4 0v5.6M13.7 7.4a1.2 1.2 0 0 1 2.4 0v4.1a5.5 5.5 0 0 1-5.5 5.5h-.4a5 5 0 0 1-4.1-2.1L3.8 11.7a1.2 1.2 0 0 1 1.9-1.4l.8 1"/>',
  pin: '<path d="M10 17.5s-5.5-4.2-5.5-9a5.5 5.5 0 0 1 11 0c0 4.8-5.5 9-5.5 9Z"/><circle cx="10" cy="8.4" r="2.1"/>',
};

export function icon(name, size = 17) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('width', size);
  s.setAttribute('height', size);
  s.setAttribute('viewBox', '0 0 20 20');
  s.setAttribute('fill', 'none');
  s.setAttribute('stroke', 'currentColor');
  s.setAttribute('stroke-width', '1.6');
  s.setAttribute('stroke-linecap', 'round');
  s.setAttribute('stroke-linejoin', 'round');
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = PATHS[name] || '';
  return s;
}

/* -------------------------------------------------------------- pieces */

export const btn = (label, kind = 'sec', on, extra = {}) =>
  h('button', { type: 'button', class: `b b-${kind}${extra.sm ? ' b-sm' : ''}`, on: on ? { click: on } : null, disabled: extra.disabled, title: extra.title },
    extra.icon ? icon(extra.icon, extra.sm ? 15 : 16) : null, label);

export const tag = (text, kind = 'mute') => h('span', { class: `tag t-${kind}`, text });

export function fld(label, control, hint) {
  // the label names the field itself, also when the field sits inside a wrapper (a file picker with its preview)
  const target = /^(INPUT|SELECT|TEXTAREA)$/.test(control.tagName) ? control
    : control.querySelector?.('input:not([type=hidden]), select, textarea') || control;
  if (!target.id) target.id = 'f' + Math.random().toString(36).slice(2, 9);
  return h('div', { class: 'fld' },
    h('label', { for: target.id, text: label }),
    control,
    hint ? h('span', { class: 'hint', text: hint }) : null);
}

export const inp = (attrs = {}) => h('input', { class: 'inp', type: 'text', ...attrs });
export const ta = (attrs = {}) => h('textarea', { class: 'ta', ...attrs });

/** <select>; options are strings or [value, label] pairs. */
export function sel(options, value, attrs = {}) {
  const s = h('select', { class: 'sel', ...attrs });
  for (const o of options) {
    const [v, l] = Array.isArray(o) ? o : [o, o];
    s.append(new Option(l, v));
  }
  if (value != null) s.value = value;
  return s;
}

export function chk(label, hint, checked = false) {
  const box = h('input', { type: 'checkbox', checked });
  const node = h('label', { class: 'chk' }, box, h('span', {}, h('b', { text: label }), hint ? h('small', { text: hint }) : null));
  node.input = box;
  return node;
}

export function empty({ ic = 'flag', title, text, actions = [] }) {
  const e = h('div', { class: 'empty' },
    h('div', { class: 'empty-ic' }, icon(ic, 22)),
    h('h3', { text: title }),
    text ? h('p', { text }) : null);
  if (actions.length) e.append(h('div', { class: 'row' }, actions));
  return e;
}

export function searchBox(placeholder, oninput) {
  const i = h('input', { type: 'search', placeholder, on: { input: oninput } });
  return h('div', { class: 'search' }, icon('search', 16), i);
}

/** Segmented filter; returns the node, calls onpick(value). */
export function seg(options, current, onpick) {
  const s = h('div', { class: 'seg', role: 'group' });
  for (const [v, l, n] of options) {
    s.append(h('button', {
      type: 'button', 'aria-pressed': String(v === current),
      on: { click: () => onpick(v) },
    }, l, n != null ? h('em', { text: String(n) }) : null));
  }
  return s;
}

/* -------------------------------------------------------------- format */

export function money(amount, currency = 'USD') {
  const n = Number(amount || 0);
  // A negative amount reads −$585.00, not $-585.00.
  const sign = n < 0 ? '−' : '';
  const s = Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return currency === 'SOS' ? `${sign}${s} SOS` : `${sign}$${s}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Abr', 'Maj', 'Jun', 'Luu', 'Ago', 'Seb', 'Okt', 'Nof', 'Dis'];
export function soDate(iso) {
  if (!iso) return '—';
  const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number);
  return y && m && d ? `${d} ${MONTHS[m - 1]} ${y}` : String(iso);
}

export function ago(iso) {
  if (!iso) return '';
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'hadda';
  const m = Math.round(s / 60); if (m < 60) return `${m} daq`;
  const hr = Math.round(m / 60); if (hr < 24) return `${hr} saac`;
  const d = Math.round(hr / 24); if (d < 30) return `${d} maalin`;
  return soDate(iso);
}

export const today = () => new Date().toISOString().slice(0, 10);
export const initials = (n) => (n || '?').split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

/* --------------------------------------------------------------- toast */

let toastTimer;
export function toast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.style.opacity = '1';
  el.style.transform = 'translateX(-50%) translateY(0)';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.style.opacity = '0';
    el.style.transform = 'translateX(-50%) translateY(20px)';
  }, 2800);
}

/* ------------------------------------------------------- error messages */

/** Turn a database refusal into a sentence a treasurer can act on. */
export function dbMessage(error) {
  const m = error?.message || String(error || '');
  if (/Sanduuqa .* kuma filna/.test(m)) return m;
  if (m.includes('Qofka kharashka diiwaan geliyay')) return 'Qofka kharashka diiwaan geliyay ma ansixin karo isagu — waa inuu ansixiyo xubin guddi kale.';
  if (m.includes('Doorka iyo xaaladda')) return 'Doorarka iyo xaaladda akoonnada waxaa bedeli kara maamulaha oo keliya.';
  if (m.includes('expenses_zakat_category_required')) return 'Kharashka zakada waa inuu sheego qaybta zakada ee uu ku baxayo; kharash aan zakada ahayn ma yeelan karo qayb zakada.';
  // Country branches: the database's own Somali sentences, and its branch rule.
  if (/laan kale|laantaada|maamulaha guud|dal kale looma|laan kale looma|maamulaha keliya ee guud/.test(m)) return m;
  if (m.includes('"branch scope') || m.includes('"head office')) return 'Tani waxay ka tirsan tahay laan (dal) kale ama xafiiska dhexe. Waxaad maamuli kartaa xogta laantaada oo keliya.';
  if (m.includes('row-level security') || m.includes('42501')) return 'Ogolaanshahaagu kuma filna hawshan. Maamulayaasha, xisaabiyayaasha iyo guddigu waa inay ku jiraan xaqiijinta labaad (2FA) — dib u soo gal adigoo isticmaalaya koodka.';
  if (m.includes('duplicate key') && m.includes('slug')) return 'Sumaddan olole kale ayaa haysta. Dooro mid kale.';
  if (m.includes('duplicate key') && m.includes('user_invites')) return 'Iimaylkan horay ayaa loo casuumay.';
  if (m.includes('user_invites_email_check')) return 'Iimaylku sax ma aha.';
  if (m.includes('campaigns_dates_ordered')) return 'Taariikhda dhammaadku waa inay ka dambayso tan bilowga.';
  if (m.includes('violates check constraint')) return 'Mid ka mid ah xogta aad gelisay ma ahan qaab la aqbali karo. Hubi tirooyinka iyo dhererka qoraalka.';
  if (m.includes('Failed to fetch') || m.includes('NetworkError')) return 'Internetka ayaa go’ay. Hubi xiriirkaaga oo isku day mar kale.';
  return m || 'Khalad baa dhacay. Isku day mar kale.';
}

/**
 * On phones every table becomes a stack of cards; each cell shows its column
 * name. Called after every render, so no view has to think about it.
 */
export function labelTables(root = document) {
  for (const t of root.querySelectorAll('table.tbl')) {
    const heads = [...t.querySelectorAll('thead th')].map((th) => th.textContent.trim());
    for (const tr of t.querySelectorAll('tbody tr, tfoot tr')) {
      [...tr.children].forEach((td, i) => { if (!td.hasAttribute('data-label')) td.setAttribute('data-label', heads[i] || ''); });
    }
  }
}

/* --------------------------------------------------------------- drawer */

const drawer = () => document.getElementById('drawer');
const scrim = () => document.getElementById('scrim');
let lastFocus = null;

export function closeDrawer() {
  const d = drawer();
  const s = scrim();
  if (!d || !d.classList.contains('on')) return;
  d.classList.remove('on');
  d.setAttribute('aria-hidden', 'true');
  s.classList.remove('on');
  setTimeout(() => { s.hidden = true; d.replaceChildren(); }, 240);
  document.body.style.overflow = '';
  lastFocus?.focus?.();
}

/**
 * A titled group of fields inside a drawer form — "what the campaign is",
 * "money and dates" — so a long form reads as a few short ones.
 */
export function group(title, hint, ...kids) {
  return h('fieldset', { class: 'fs' },
    h('legend', { class: 'fs-h' }, h('span', { text: title }), hint ? h('small', { text: hint }) : null),
    h('div', { class: 'fs-b' }, kids));
}

let dirty = false;
let pendingClose = null;

/** Close, unless something was typed and not saved — then ask, inline. */
function requestClose() {
  const d = drawer();
  if (!d || !d.classList.contains('on')) return;
  if (!dirty) { closeDrawer(); return; }
  pendingClose?.();
}

/**
 * Open a form in the side drawer.
 * onSubmit may throw; its message is shown in the drawer and the drawer
 * stays open so nothing typed is lost.
 *   icon  — a portal icon name shown beside the title
 *   size  — 'md' (default) or 'lg' for long forms
 *   aside — optional node shown above the fields (e.g. a live preview)
 */
export function openDrawer({ title, sub, body, submit = 'Kaydi', danger = false, onSubmit, cancel = 'Jooji', hideSubmit = false, icon: ic, size = 'md', aside = null }) {
  const d = drawer();
  const s = scrim();
  lastFocus = document.activeElement;
  dirty = false;

  const err = h('div', { class: 'err', hidden: true, role: 'alert' });
  const go = h('button', { type: 'submit', class: `b ${danger ? 'b-bad' : 'b-pri'}`, text: submit });
  const form = h('form', { class: 'drawer-form', novalidate: true });
  const leave = h('div', { class: 'drawer-leave', hidden: true, role: 'alert' },
    h('span', { text: 'Isbeddellada lama kaydin. Ka bax?' }),
    h('button', { type: 'button', class: 'b b-sec b-sm', text: 'Sii wad', on: { click: () => { leave.hidden = true; foot.hidden = false; go.focus(); } } }),
    h('button', { type: 'button', class: 'b b-bad b-sm', text: 'Haa, ka bax', on: { click: () => { dirty = false; closeDrawer(); } } }));
  const foot = h('div', { class: 'drawer-acts' },
    hideSubmit ? null : h('span', { class: 'drawer-kbd', 'aria-hidden': 'true' }, h('kbd', { text: 'Ctrl' }), '+', h('kbd', { text: 'Enter' })),
    h('button', { type: 'button', class: 'b b-sec', text: cancel, on: { click: requestClose } }),
    hideSubmit ? null : go);
  pendingClose = () => { foot.hidden = true; leave.hidden = false; leave.querySelector('.b-sec').focus(); };

  form.append(
    h('div', { class: 'drawer-h' },
      ic ? h('span', { class: 'drawer-ic' + (danger ? ' is-bad' : '') }, icon(ic, 20)) : null,
      h('div', { class: 'drawer-t' }, h('h2', { id: 'drawer-title', text: title }), sub ? h('p', { text: sub }) : null),
      h('button', { type: 'button', class: 'drawer-x', 'aria-label': 'Xir', on: { click: requestClose } }, icon('close', 18))),
    h('div', { class: 'drawer-b' }, aside, err, body),
    h('div', { class: 'drawer-f' }, leave, foot));

  form.addEventListener('input', () => { dirty = true; });
  form.addEventListener('change', () => { dirty = true; });
  form.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !hideSubmit) { e.preventDefault(); form.requestSubmit(); }
    if (e.key === 'Tab') {                       // keep focus inside the open drawer
      const f = [...d.querySelectorAll('button:not([disabled]):not([hidden]), [href], input:not([type=hidden]):not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])')]
        .filter((x) => x.offsetParent !== null);
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    }
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!onSubmit) { closeDrawer(); return; }
    err.hidden = true;
    go.disabled = true;
    const label = go.textContent;
    go.replaceChildren(h('span', { class: 'spin', 'aria-hidden': 'true' }), 'Waa la kaydinayaa…');
    try {
      await onSubmit();
      dirty = false;
      closeDrawer();
    } catch (error) {
      console.error('[fiqi]', error);
      err.textContent = dbMessage(error);
      err.hidden = false;
      err.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      go.disabled = false;
      go.textContent = label;
    }
  });

  d.className = `drawer drawer-${size}`;
  d.setAttribute('aria-labelledby', 'drawer-title');
  d.replaceChildren(form);
  labelTables(d);
  s.hidden = false;
  requestAnimationFrame(() => {
    s.classList.add('on');
    d.classList.add('on');
    d.setAttribute('aria-hidden', 'false');
    d.querySelector('.drawer-b input:not([type=checkbox]):not([type=file]), .drawer-b select, .drawer-b textarea')?.focus({ preventScroll: true });
  });
  document.body.style.overflow = 'hidden';
}

/** A destructive or irreversible step always asks first. */
export function confirmStep({ title, text, submit, danger = true, onConfirm }) {
  openDrawer({
    title, submit, danger, icon: danger ? 'x' : 'check', size: 'sm',
    body: h('p', { class: 'note', text }),
    onSubmit: onConfirm,
  });
}

document.addEventListener('keydown', (e) => { if (e.key === 'Escape') requestClose(); });
document.addEventListener('click', (e) => { if (e.target?.id === 'scrim') requestClose(); });
