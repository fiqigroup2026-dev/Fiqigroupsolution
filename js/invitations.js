/**
 * Fiqi Group — Casuumadda Caaqillada (elder invitations).
 *
 * Composes a Somali invitation from the form, previews it live, opens it in
 * WhatsApp, and logs the invitation to public.invitations. That table is
 * INSERT-only for the anon key (see the migration), so names and phone numbers
 * written here can never be read back through the public API.
 */
import { icon } from './icons.js';
import { supabase, GENERIC_ERROR } from './supabase-client.js';
import { current } from './country.js';

const CHANNELS = [
  ['whatsapp', 'WhatsApp'],
  ['sms', 'SMS'],
  ['wicitaan', 'Wicitaan'],
  ['kale', 'Hab kale'],
];

const $ = (id) => document.getElementById(id);
const toast = (m) => (window.fxToast ? window.fxToast(m) : undefined);
const val = (id) => ($(id)?.value || '').trim();

const form = $('invForm');
const textEl = $('invText');
const noteEl = $('invMsg');
const waBtn = $('waBtn');
const copyBtn = $('copyBtn');

const say = (text, ok) => {
  if (!noteEl) return;
  noteEl.replaceChildren(icon(ok ? 'checkCircle' : 'alert', 16), document.createTextNode(' ' + text));
  noteEl.style.color = ok ? 'var(--mint)' : '#b3261e';
  noteEl.style.display = 'block';
};

/* Channel options come from the CHECK constraint on public.invitations. */
const channelEl = $('i-channel');
if (channelEl) {
  channelEl.replaceChildren();
  for (const [value, label] of CHANNELS) channelEl.append(new Option(label, value));
}

/** Somali long-form date, e.g. "Khamiis, 4 Diseembar 2026". */
const SO_DAYS = ['Axad', 'Isniin', 'Talaado', 'Arbaco', 'Khamiis', 'Jimco', 'Sabti'];
const SO_MONTHS = [
  'Jannaayo', 'Febraayo', 'Maarso', 'Abriil', 'Maajo', 'Juun',
  'Luuliyo', 'Agoosto', 'Sebtembar', 'Oktoobar', 'Nofembar', 'Diseembar',
];

function formatDate(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return `${SO_DAYS[dt.getUTCDay()]}, ${d} ${SO_MONTHS[m - 1]} ${y}`;
}

/** Build the invitation text shown in the preview and sent to WhatsApp. */
function compose() {
  const name = val('i-name') || '[magaca caaqilka]';
  const title = val('i-title') || '[cinwaanka kulanka]';
  const date = formatDate(val('i-date'));
  const time = val('i-time');
  const place = val('i-location');
  const extra = val('i-note');
  const sender = val('i-sender');

  const lines = [
    'Bismillaahi Raxmaanka Raxiim',
    '',
    `Mudane ${name},`,
    '',
    `Waxaan farxad weyn ku casuumaynaa inaad ka qayb gasho: ${title}.`,
  ];

  const when = [date, time].filter(Boolean).join(' — ');
  if (when) lines.push('', `Taariikhda: ${when}`);
  if (place) lines.push(`Goobta: ${place}`);
  if (extra) lines.push('', extra);

  lines.push(
    '',
    'Joogitaankaaga iyo xikmaddaada waxay qiimo weyn u leeyihiin kulankan.',
    '',
    'Mahadsanid,',
    sender ? `${sender} — Fiqi Group` : 'Fiqi Group',
    'Garasho Dhaqan iyo Guri Nabaddeed'
  );

  return lines.join('\n');
}

function refresh() {
  if (textEl) textEl.textContent = compose();
}

/** Digits only, as wa.me expects (no +, spaces or dashes). */
function waNumber() {
  const digits = val('i-phone').replace(/\D/g, '');
  return digits.length >= 7 ? digits : '';
}

/** Log the invitation; never block the WhatsApp hand-off on a failed write. */
async function log() {
  const payload = {
    elder_name: val('i-name'),
    phone: val('i-phone') || null,
    event_title: val('i-title'),
    event_date: val('i-date') || null,
    event_time: val('i-time') || null,
    location: val('i-location') || null,
    note: val('i-note') || null,
    channel: channelEl?.value || 'whatsapp',
    sent_by: val('i-sender') || null,
    country: current(),
  };

  const { error } = await supabase.from('invitations').insert(payload);
  if (error) throw error;
}

/** Both required fields present? Report the first gap if not. */
function validate() {
  if (val('i-name').length < 2) {
    say('Fadlan geli magaca caaqilka.', false);
    $('i-name')?.focus();
    return false;
  }
  if (val('i-title').length < 2) {
    say('Fadlan geli cinwaanka kulanka.', false);
    $('i-title')?.focus();
    return false;
  }
  return true;
}

if (form) {
  for (const el of form.querySelectorAll('input, textarea, select')) {
    el.addEventListener('input', refresh);
  }
  // The form itself never navigates; the two buttons below do the work.
  form.addEventListener('submit', (event) => event.preventDefault());
}

waBtn?.addEventListener('click', async () => {
  if (!validate()) return;

  const text = compose();
  const number = waNumber();
  const url = `https://wa.me/${number}?text=${encodeURIComponent(text)}`;

  // Open first, while still inside the click gesture, so the popup blocker
  // does not swallow the tab on a slow network.
  window.open(url, '_blank', 'noopener');

  try {
    await log();
    say('Casuumadda waa la diiwaan geliyay, WhatsApp-na waa la furay.', true);
    toast('Casuumadda waa la diray!');
  } catch (error) {
    console.error('[fiqi] logging the invitation failed:', error);
    say('WhatsApp waa la furay, laakiin diiwaan gelinta way fashilantay. ' + GENERIC_ERROR, false);
  }
});

copyBtn?.addEventListener('click', async () => {
  const text = compose();
  try {
    await navigator.clipboard.writeText(text);
    toast('Qoraalka waa la koobiyeeyay');
    say('Qoraalka waa la koobiyeeyay.', true);
  } catch {
    // Clipboard is blocked without a secure context or permission: fall back
    // to selecting the preview so the visitor can copy it by hand.
    if (textEl) {
      const range = document.createRange();
      range.selectNodeContents(textEl);
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
    }
    say('Koobiga tooska ah ma suurtoobin — qoraalka waa la xulay, riix Ctrl+C.', false);
  }
});

refresh();
