/**
 * Fiqi Group — the receipts this browser has seen, so a donor without an
 * account can still get their giving statement (bayaan.html).
 *
 * Only the receipt tokens are kept: the same thing the receipt link itself
 * holds. They stay in this browser and are sent nowhere until the donor opens
 * their statement. Staff browsers don't keep them (rasiid.js checks), and the
 * statement page has a "forget" button for shared computers.
 */
const KEY = 'fiqi.receipts';
const OK = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function myReceipts() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(v) ? v.filter((t) => OK.test(String(t))) : [];
  } catch { return []; }
}

export function rememberReceipt(token) {
  if (!OK.test(String(token || ''))) return;
  try { localStorage.setItem(KEY, JSON.stringify([token, ...myReceipts().filter((t) => t !== token)].slice(0, 200))); } catch { /* private mode: nothing kept */ }
}

export function forgetReceipts() {
  try { localStorage.removeItem(KEY); } catch { /* nothing to do */ }
}
