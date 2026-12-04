/**
 * Fiqi Group — a printable A4 poster for a campaign, with a QR code.
 *
 * Much community giving starts on a mosque noticeboard, at a meeting or in a
 * shop window, not online. The poster carries the campaign, the payment
 * numbers and a QR code that opens the live page, where every gift and
 * every approved expense can be checked.
 *
 * The QR library (qrcode-generator, MIT) is loaded only when a poster is made.
 */
import { money } from './auth.js';

const QR_SRC = '/js/vendor/qrcode-generator-1.4.4.js'; // served from this site (js/vendor/README.md)

const el = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (/^(aria|data)-/.test(k)) { if (v != null && v !== false) n.setAttribute(k, String(v)); } // attributes, not properties
    else n[k] = v;
  }
  for (const k of kids.flat()) if (k != null) n.append(k);
  return n;
};

let qrReady = null;
function loadQr() {
  if (window.qrcode) return Promise.resolve();
  qrReady ??= new Promise((ok, bad) => {
    const s = el('script', { src: QR_SRC, async: true, crossOrigin: 'anonymous' });
    s.onload = ok;
    s.onerror = () => { qrReady = null; bad(new Error('QR')); };
    document.head.append(s);
  });
  return qrReady;
}

function qrSvg(url) {
  const qr = window.qrcode(0, 'M');      // type 0 = smallest that fits; M = 15% error correction
  qr.addData(url);
  qr.make();
  const wrap = el('div', { className: 'pst-qr' });
  wrap.innerHTML = qr.createSvgTag({ cellSize: 6, margin: 0, scalable: true, alt: 'QR' });
  return wrap;
}

/**
 * @param {{c:object, raised:number, goal:number, url:string, org:object}} p
 */
export async function openPoster({ c, raised, goal, url, org = {} }) {
  try { await loadQr(); }
  catch { window.fxToast?.('QR-ka lama soo dejin karin — hubi internetka'); return; }

  const pays = [
    ['EVC Plus', org.evc_number], ['Zaad', org.zaad_number], ['Sahal', org.sahal_number], ['eDahab', org.edahab_number],
  ].filter(([, n]) => n && String(n).trim());
  const pct = goal ? Math.min(100, (raised / goal) * 100) : null;

  const poster = el('div', { className: 'pst', id: 'pst' },
    el('div', { className: 'pst-top' },
      el('img', { src: 'assets/img/mark-wide.png', alt: '', className: 'pst-logo' }),
      el('span', { textContent: org.org_name || 'Fiqi Group' })),
    el('p', { className: 'pst-kick', textContent: c.category || 'Olole' }),
    el('h1', { textContent: c.title }),
    c.summary ? el('p', { className: 'pst-sum', textContent: c.summary }) : null,
    goal ? el('div', { className: 'pst-goal' },
      el('div', { className: 'pst-bar' }, el('i', { style: `width:${Math.max(2, pct)}%` })),
      el('p', {}, el('b', { textContent: money(raised, c.currency) }), document.createTextNode(` laga ururiyay ${money(goal, c.currency)}`))) : null,
    el('div', { className: 'pst-grid' },
      el('div', { className: 'pst-pay' },
        el('h2', { textContent: 'Sida loo bixiyo' }),
        pays.length
          ? el('ul', {}, pays.map(([k, n]) => el('li', {}, el('span', { textContent: k }), el('b', { textContent: n }))))
          : el('p', { textContent: 'Ku sawir QR-ka si aad u aragto hababka lacag-bixinta.' }),
        org.phone ? el('p', { className: 'pst-note', textContent: `Su'aal? ${org.phone}` }) : null),
      el('div', { className: 'pst-scan' },
        qrSvg(url),
        el('p', { textContent: 'Ku sawir telefoonkaaga' }),
        el('small', { textContent: 'Arag lacag kasta oo la helay iyo meel kasta oo ay ku baxday' }))),
    el('p', { className: 'pst-foot', textContent: 'Kharash kasta waxaa ansixiya xubin guddi oo aan ahayn qofka diiwaan geliyay. Magaca ansixiyaha waa la daabacaa.' }));

  const dlg = el('dialog', { className: 'pst-dlg', 'aria-label': 'Boodhka ololaha' },
    el('div', { className: 'pst-bar-top' },
      el('b', { textContent: 'Boodhka ololaha (A4)' }),
      el('div', { className: 'pst-acts' },
        el('button', { type: 'button', className: 'cmp-btn cmp-give pst-print', textContent: 'Daabac / PDF', onclick: () => window.print() }),
        el('button', { type: 'button', className: 'cmp-btn cmp-copy', textContent: 'Xir', onclick: () => dlg.close() }))),
    el('div', { className: 'pst-stage' }, poster));
  dlg.addEventListener('close', () => { document.body.classList.remove('printing-poster'); dlg.remove(); });
  document.body.append(dlg);
  document.body.classList.add('printing-poster');
  dlg.showModal();
}
