/**
 * Fiqi Group portal — country branches in the interface.
 *
 * What a person may see and change is decided by the database (RLS "branch
 * scope"): a branch's staff only ever receive their own country's rows. This
 * file only labels things and offers the right choices:
 *   - head office picks the country of a new campaign, account or member;
 *     a branch doesn't choose — the database files it under the branch;
 *   - head office can narrow the whole portal to one country (top bar).
 */
import { h, sel, fld, tag } from './ui.js';
import { store, me, can, myBranch, countryName, setView } from './data.js';

const HQ = '';   // the select value for "head office / every country"

export const activeCountries = () => store.countries.filter((c) => c.is_active);

/** A small label: the country of a row, or head office. */
export function countryTag(code) {
  return tag(code ? countryName(code) : 'Xafiiska dhexe', code ? 'info' : 'mute');
}

/**
 * The "Dalka / laanta" field of a form.
 * Head office: a choice (head office or a country). A branch: a fixed line.
 * Returns { node, value() } — value() is a code or null (head office).
 */
export function countryField(current, { label = 'Dalka (laanta)', hint } = {}) {
  if (!can.hq()) {
    const mine = myBranch();
    return {
      node: fld(label, h('div', { class: 'inp', style: 'display:flex;align-items:center;gap:8px;background:var(--app-bg-2, #f6f8f7)' }, countryTag(mine)),
        hint || 'Waxaa si toos ah loogu diiwaan gelinayaa laantaada.'),
      value: () => mine,
    };
  }
  const s = sel([[HQ, 'Xafiiska dhexe — dhammaan dalalka'], ...activeCountries().map((c) => [c.code, c.name])], current || HQ);
  return {
    node: fld(label, s, hint || 'Laanta dalkan ayaa arkaysa oo maareynaysa. Xafiiska dhexe wuxuu arkaa dhammaan.'),
    value: () => s.value || null,
  };
}

/** The top-bar filter for head office: every country, head office's own, or one country. */
export function viewPicker(onChange) {
  if (!can.hq()) {
    return h('span', { class: 'branch-pill', title: 'Laantaada — waxaad aragtaa xogta dalkan oo keliya' }, countryName(myBranch()));
  }
  const s = sel([['', 'Dalalka oo dhan'], ['-', 'Xafiiska dhexe oo keliya'], ...activeCountries().map((c) => [c.code, c.name])], me.view,
    { class: 'sel branch-sel', 'aria-label': 'Tus dalka', title: 'Tus xogta hal dal oo keliya' });
  s.addEventListener('change', () => { setView(s.value); onChange(); });
  return s;
}

/** "Kenya" / "Xafiiska dhexe" for the sidebar under the role. */
export const branchLine = () => (me.profile?.branch ? `Laanta ${countryName(me.profile.branch)}` : (can.staff() ? 'Xafiiska dhexe' : ''));
