/**
 * Fiqi Group — live updates, shared by the website and the portal.
 *
 * When something changes (a gift recorded, a project edited, news posted),
 * the database moves a counter for that area in live_versions. A page that
 * listens with onLive() refreshes itself quietly a moment later: no reload,
 * and never in the middle of something the visitor is doing (each page
 * decides what that means, and can say "not now" by returning LATER).
 *
 * One small connection per page; nothing personal travels on it, only area
 * names and numbers. With "save data" on, or where the connection is
 * blocked, a page still catches up each time it comes back to the front.
 *
 *   areas: campaigns · money · updates · events · community · wells ·
 *          settings · staff (staff only)
 */
import { supabase } from './supabase-client.js';

/** Return this from a listener to be asked again a little later. */
export const LATER = Symbol('later');

const SETTLE = 1200; // let a burst of changes settle into one refresh
const MIN_GAP = 5000; // and refresh a page at most every 5 seconds
const RETRY = 4000; // when the page said "not now"

const listeners = new Set();
const known = new Map();
let started = false;

function schedule(l, wait = Math.max(SETTLE, MIN_GAP - (Date.now() - l.last))) {
  clearTimeout(l.timer);
  l.timer = setTimeout(() => run(l), wait);
}

async function run(l) {
  if (document.hidden) { l.pending = true; return; }
  if (l.busy) { l.again = true; return; }
  l.busy = true;
  l.pending = false;
  let later = false;
  try { later = (await l.fn(l.changed)) === LATER; } catch (e) { console.warn('[fiqi] live refresh:', e); }
  l.busy = false;
  if (later) { l.pending = true; schedule(l, RETRY); return; }
  l.last = Date.now();
  l.changed = new Set();
  if (l.again) { l.again = false; schedule(l); }
}

function note(rows) {
  const changed = new Set();
  for (const r of rows) {
    const v = Number(r.version);
    const was = known.get(r.area);
    known.set(r.area, v);
    if (was != null && was !== v) changed.add(r.area);
  }
  if (!changed.size) return;
  for (const l of listeners) {
    const hit = l.areas.filter((a) => changed.has(a));
    if (!hit.length) continue;
    hit.forEach((a) => l.changed.add(a));
    if (document.hidden) l.pending = true;
    else schedule(l);
  }
}

let channel = null;

/** Open the connection, once the database has shown it has live updates. */
function subscribe() {
  if (channel || navigator.connection?.saveData) return;
  channel = supabase.channel('live')
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'live_versions' }, (m) => { if (m.new?.area) note([m.new]); })
    .subscribe((status) => { if (status === 'SUBSCRIBED') catchUp(); }); // also after a reconnect
}

async function catchUp() {
  const { data, error } = await supabase.from('live_versions').select('area, version');
  // offline, or the site went live before the database: stay quiet, try again on the next return
  if (error || !data) return;
  note(data);
  subscribe();
}

function start() {
  if (started) return;
  started = true;
  catchUp();
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    for (const l of listeners) if (l.pending) schedule(l, SETTLE);
    catchUp(); // whatever changed while the tab was in the background
  });
}

/**
 * Call fn(changedAreas) after any of `areas` changes. Returns a function
 * that stops listening.
 */
export function onLive(areas, fn) {
  const l = { areas, fn, timer: 0, last: 0, pending: false, busy: false, again: false, changed: new Set() };
  listeners.add(l);
  start();
  return () => { clearTimeout(l.timer); listeners.delete(l); };
}

/**
 * True while the visitor is in the middle of something a redraw would
 * spoil: a dialog, a playing clip, typing, or selecting text.
 */
export function busyHere(root = document.body) {
  if (document.querySelector('dialog[open]')) return true;
  if ([...document.querySelectorAll('video')].some((v) => !v.paused && !v.ended)) return true;
  const a = document.activeElement;
  if (a && root.contains(a) && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable)) return true;
  return String(window.getSelection?.() || '').trim().length > 0;
}
