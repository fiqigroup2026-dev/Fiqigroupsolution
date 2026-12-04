/**
 * Fiqi Group — public feed of campaign updates and proof of completed work.
 *
 * Reads campaign_updates_public, which only contains published posts on
 * published campaigns. A completion proof shows two names: who wrote it and
 * the second person who confirmed it — the same two-person rule as expenses.
 *
 * Under each post: 🤲 Duco, 🙏 Mahadsanid, ❤️ — the same reactions as the app
 * (react() / update_reaction_counts). Anonymous: a random id in this browser
 * counts each kind once; only totals are public.
 */
import { icon } from './icons.js';
import { supabase } from './supabase-client.js';
import { soDate } from './auth.js';

const el = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (/^(aria|data)-/.test(k)) { if (v != null && v !== false) n.setAttribute(k, String(v)); } // attributes, not properties
    else n[k] = v;
  }
  for (const k of kids.flat()) if (k != null) n.append(k);
  return n;
};

export const photoUrl = (path) => supabase.storage.from('olole-sawirro').getPublicUrl(path).data.publicUrl;
export const clipUrl = (path) => supabase.storage.from('olole-muuqaal').getPublicUrl(path).data.publicUrl;

/** Full-screen photo viewer; Esc or tap to close. */
function viewPhoto(src) {
  const d = el('dialog', { className: 'uf-view', onclick: () => d.close() },
    el('img', { src, alt: '' }));
  d.addEventListener('close', () => d.remove());
  document.body.append(d);
  d.showModal();
}

/* ----------------------------------------------------------- reactions */

const KINDS = [['duco', '🤲', 'Duco'], ['mahad', '🙏', 'Mahadsanid'], ['jacayl', '❤️', 'Jacayl']];
const store = (k, v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem(k) || 'null'); localStorage.setItem(k, JSON.stringify(v)); } catch { return null; } return v; };
function voter() {
  let v = store('fiqi.voter');
  if (!v) { v = crypto.randomUUID ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) => (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16)); store('fiqi.voter', v); }
  return v;
}
const mine = (id) => (store('fiqi.reacted') || {})[id] || [];
function remember(id, kinds) {
  const all = store('fiqi.reacted') || {};
  all[id] = kinds;
  const keys = Object.keys(all);
  for (const k of keys.slice(0, Math.max(0, keys.length - 500))) delete all[k];
  store('fiqi.reacted', all);
}

function reactionRow(id) {
  const row = el('div', { className: 'uf-react', 'data-update': id });
  let counts = { duco: 0, mahad: 0, jacayl: 0 };
  const paint = () => {
    const my = mine(id);
    row.replaceChildren(...KINDS.map(([k, emoji, label]) => {
      const on = my.includes(k);
      const b = el('button', { type: 'button', className: 'uf-rx' + (on ? ' is-on' : ''), title: label },
        el('span', { textContent: emoji, 'aria-hidden': 'true' }), el('b', { textContent: counts[k] ? String(counts[k]) : label }));
      b.setAttribute('aria-pressed', String(on));
      b.setAttribute('aria-label', `${label}${counts[k] ? ', ' + counts[k] : ''}`);
      b.addEventListener('click', async () => {
        const was = { ...counts }; const before = mine(id);
        const now = !on;
        remember(id, now ? [...before, k] : before.filter((x) => x !== k));
        counts = { ...counts, [k]: Math.max(0, counts[k] + (now ? 1 : -1)) };
        paint();
        const { data, error } = await supabase.rpc('react', { p_update: id, p_voter: voter(), p_kind: k, p_on: now });
        if (error) { counts = was; remember(id, before); paint(); return; }
        const r = Array.isArray(data) ? data[0] : data;
        if (r) { counts = { duco: r.duco, mahad: r.mahad, jacayl: r.jacayl }; paint(); }
      });
      return b;
    }));
  };
  row.setCounts = (c) => { counts = { ...counts, ...c }; paint(); };
  paint();
  return row;
}

/** Fill the totals of every reaction row under root (one request). */
async function loadCounts(root) {
  const rows = [...root.querySelectorAll('.uf-react')];
  const ids = rows.map((r) => r.dataset.update).slice(0, 200);
  if (!ids.length) return;
  const { data } = await supabase.from('update_reaction_counts').select('update_id, duco, mahad, jacayl').in('update_id', ids);
  const by = new Map((data || []).map((r) => [r.update_id, r]));
  for (const r of rows) { const c = by.get(r.dataset.update); if (c) r.setCounts(c); }
}

export function updateItem(u, { showCampaign = false } = {}) {
  const proof = u.kind === 'dhammays';
  const photos = (u.photos || []).map((p) => {
    const src = photoUrl(p);
    return el('button', { type: 'button', className: 'uf-ph', 'aria-label': 'Weyneey sawirka', onclick: () => viewPhoto(src) },
      el('img', { src, alt: '', loading: 'lazy' }));
  });
  // Clips load only when played (preload=metadata): data is dear for many visitors.
  const clips = (u.videos || []).map((p) => el('video', { src: clipUrl(p), controls: true, preload: 'metadata', playsInline: true }));
  return el('article', { className: 'uf-item' + (proof ? ' uf-proof' : '') },
    el('div', { className: 'uf-dot', 'aria-hidden': 'true' }),
    el('div', { className: 'uf-main' },
      el('div', { className: 'uf-meta' },
        proof ? el('span', { className: 'uf-badge' }, icon('checkCircle', 14), document.createTextNode(' Shaqada waa la dhammeeyay')) : null,
        el('time', { dateTime: u.happened_on, textContent: soDate(u.happened_on) }),
        u.location ? el('span', { textContent: u.location }) : null),
      el('h3', { textContent: u.title }),
      showCampaign ? el('a', { className: 'uf-camp', href: `olole.html?olole=${encodeURIComponent(u.campaign_slug)}`, textContent: u.campaign_title }) : null,
      u.body ? el('div', { className: 'uf-body' }, u.body.split(/\n{2,}/).map((p) => el('p', { textContent: p.trim() }))) : null,
      photos.length ? el('div', { className: 'uf-photos' + (photos.length === 1 ? ' uf-one' : '') }, photos) : null,
      clips.length ? el('div', { className: 'uf-clips' }, clips) : null,
      el('p', { className: 'uf-by' },
        document.createTextNode(`Waxaa qoray ${u.author_name || 'xubin'}`),
        proof && u.confirmed_by_name ? el('b', { textContent: ` · waxaa xaqiijiyay ${u.confirmed_by_name}` }) : null),
      reactionRow(u.id)));
}

export function updatesFeed(list, opts) {
  const box = el('div', { className: 'uf' }, list.map((u) => updateItem(u, opts)));
  loadCounts(box).catch(() => {});
  return box;
}
