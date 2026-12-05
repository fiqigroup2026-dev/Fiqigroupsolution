/**
 * Fiqi Group portal — data access and permissions.
 *
 * `can` decides what the interface OFFERS. It is never what protects the
 * data: every table re-checks the role in Postgres through Row Level
 * Security, so a hidden button is a courtesy and a direct API call by a
 * member is still refused.
 */
import { supabase, fetchAll } from '../supabase-client.js';
import { ago, toast } from './ui.js';

export { supabase };

export const ROLE = {
  maamule: { label: 'Maamule', blurb: 'Maamulaha guud — wax walba, oo ay ku jiraan doorarka' },
  xisaabiye: { label: 'Xisaabiye', blurb: 'Wuxuu diiwaan geliyaa tabaruca iyo kharashyada' },
  guddi: { label: 'Xubin guddi', blurb: 'Wuxuu ansixiyaa ama diidaa kharashyada' },
  xubin: { label: 'Xubin', blurb: 'Wuxuu arkaa tabarucyadiisa iyo warbixinnada' },
};

export const FUNDS = ['Guud', 'Zakada', 'Sadaqo', 'Gaar'];
export const FUND_LABEL = { Guud: 'Guud', Zakada: 'Zakada', Sadaqo: 'Sadaqo', Gaar: 'Gaar (loo qoondeeyay)' };
export const ZAKAT = ['Fuqaraa', 'Masaakiin', 'Caamiliin', 'Muallafatu quluubuhum', 'Riqaab', 'Gaarimiin', 'Fii sabiilillaah', 'Ibnu sabiil'];
export const METHODS = ['EVC Plus', 'Zaad', 'Sahal', 'eDahab', 'Dahabshiil', 'Taaj', 'Amal', 'Bangi', 'Lacag caddaan', 'Kale'];
export const CATEGORIES = ['Biyo', 'Caafimaad', 'Waxbarasho', 'Masaajid', 'Agoon iyo Carmal', 'Abaar', 'Nabad', 'Aas iyo Duco', 'Dhisme', 'Qurbaan', 'Kale'];
export const CAMPAIGN_STATUS = [['qabyo', 'Qabyo'], ['furan', 'Furan'], ['xiran', 'La xiray']];
export const CONTRIB_STATUS = [['la helay', 'La helay'], ['ballanqaad', 'Ballanqaad'], ['la joojiyay', 'La joojiyay']];
export const EXPENSE_STATUS = { 'qabyo': 'Qabyo', 'la gudbiyay': 'Sugaya ansixin', 'la ansixiyay': 'La ansixiyay', 'la diiday': 'La diiday' };
export const WELL_TYPES = ['Ceel gacmeed', 'Ceel tuuban', 'Berked', 'War', 'Ceel biyo-mareen', 'Nooc kale'];
export const WELL_STATUS = ['Shaqaynaya', 'Dayactir u baahan', 'Burbursan', 'La qalajiyay', 'Lama yaqaan'];

/**
 * me.profile.branch: the staff member's country branch. NULL = head office,
 * who see every country. A branch sees only its own country — the database
 * enforces that (RLS "branch scope"); the portal just labels and filters.
 * me.view: head office's "show one country" filter ('' = all, '-' = head office's own).
 */
export const me = { profile: null, view: (() => { try { return localStorage.getItem('fiqi.portal.view') || ''; } catch { return ''; } })() };

export const can = {
  record: () => ['maamule', 'xisaabiye'].includes(me.profile?.role),
  approve: () => ['maamule', 'guddi'].includes(me.profile?.role),
  staff: () => ['maamule', 'xisaabiye', 'guddi'].includes(me.profile?.role),
  admin: () => me.profile?.role === 'maamule',
  /** Head office: staff with no branch — every country, organisation-wide settings. */
  hq: () => ['maamule', 'xisaabiye', 'guddi'].includes(me.profile?.role) && !me.profile?.branch,
  hqAdmin: () => me.profile?.role === 'maamule' && !me.profile?.branch,
};

export const myBranch = () => me.profile?.branch || null;
export const countryName = (code) => (code ? store.countries.find((c) => c.code === code)?.name || code : 'Xafiiska dhexe');

export function setView(code) {
  me.view = code || '';
  try { localStorage.setItem('fiqi.portal.view', me.view); } catch { /* ignore */ }
}

/** Head office looking at one country: keep that country's rows (and, for transfers, money arriving there). */
function inView(row) {
  if (!can.hq() || !me.view || !row || typeof row !== 'object' || !('country' in row)) return true;
  const want = me.view === '-' ? null : me.view;
  return row.country === want || ('to_country' in row && row.to_country === want);
}

/** Everything the portal shows, loaded according to role. */
export const store = {
  campaigns: [], contributions: [], expenses: [], beneficiaries: [],
  profiles: [], invites: [], audit: [], messages: [], invitations: [],
  wells: [], intents: [], updates: [], members: [], matches: [], countries: [], events: [], rsvps: [], roleRequests: [],
  cases: [], accounts: [], transfers: [], checks: [], closed: [], fundraisers: [], support: [], polls: [], pollResults: [], notices: [], comments: [], fundraiserPosts: [], outbox: [], clientErrors: [], volunteers: [], followers: [], notes: [],
  payChanges: [], contacts: [],
  settings: null, loadedAt: null,
};

let failures = 0;
async function q(promise, fallback = []) {
  const { data, error } = await promise;
  if (error) { failures++; console.warn('[fiqi] load:', error.message); return fallback; }
  return data ?? fallback;
}
/** All rows of a table, ordered, read page by page (see fetchAll). */
const qAll = (build) => q(fetchAll(build));

/**
 * Load what the portal shows. With `only` (store keys), just those: a live
 * update reloads the parts that changed, not all thirty tables.
 */
export async function loadAll(only = null) {
  failures = 0;
  const staff = can.staff();
  const admin = can.admin();

  const jobs = {
    campaigns: () => q(supabase.from('campaigns').select('*').order('created_at', { ascending: false })),
    contributions: () => qAll(() => supabase.from('contributions').select('*').order('received_on', { ascending: false }).order('created_at', { ascending: false }).order('id')),
    expenses: () => qAll(() => supabase.from('expenses').select('*').order('spent_on', { ascending: false }).order('id')),
    settings: () => q(supabase.from('org_settings').select('*').eq('id', 1).maybeSingle(), null),
    countries: () => q(supabase.from('countries').select('*').order('sort')),
    // RLS: staff see every member, a member sees only their own record.
    members: () => q(supabase.from('members').select('*').order('full_name')),
  };
  if (staff) {
    // Who was contacted (receipts sent, reminders, thank-yous): the last two years, newest first.
    jobs.contacts = () => qAll(() => supabase.from('donor_contacts').select('*').order('at', { ascending: false }).order('id'));
    jobs.beneficiaries = () => qAll(() => supabase.from('beneficiaries').select('*').order('created_at', { ascending: false }).order('id'));
    jobs.profiles = () => q(supabase.from('profiles').select('id, full_name, phone, role, is_active, created_at, branch').order('full_name'));
    jobs.audit = () => q(supabase.from('audit_log').select('*').order('at', { ascending: false }).limit(400));
    jobs.messages = () => q(supabase.from('contact_messages').select('*').order('created_at', { ascending: false }).limit(500));
    jobs.invitations = () => q(supabase.from('invitations').select('*').order('created_at', { ascending: false }).limit(500));
    jobs.wells = () => qAll(() => supabase.from('wells').select('*').order('created_at', { ascending: false }).order('id'));
    jobs.cases = () => qAll(() => supabase.from('help_requests').select('*').order('created_at', { ascending: false }).order('id'));
    jobs.accounts = () => q(supabase.from('money_accounts').select('*').order('name'));
    jobs.transfers = () => qAll(() => supabase.from('account_transfers').select('*').order('transferred_on', { ascending: false }).order('id'));
    jobs.checks = () => qAll(() => supabase.from('account_checks').select('*').order('checked_on', { ascending: false }).order('id'));
    jobs.closed = () => q(supabase.from('closed_periods').select('*').order('month', { ascending: false }));
    jobs.fundraisers = () => qAll(() => supabase.from('fundraisers').select('*').order('created_at', { ascending: false }).order('id'));
    jobs.support = () => qAll(() => supabase.from('support_messages').select('*').order('created_at', { ascending: false }).order('id'));
    jobs.matches = () => q(supabase.from('campaign_matches').select('*').order('created_at', { ascending: false }));
    jobs.updates = () => qAll(() => supabase.from('campaign_updates').select('*').order('happened_on', { ascending: false }).order('id'));
    jobs.intents = () => q(supabase.from('payment_intents').select('*').order('created_at', { ascending: false }).limit(500));
    jobs.volunteers = () => qAll(() => supabase.from('volunteers').select('*').order('created_at', { ascending: false }).order('id'));
    jobs.followers = () => qAll(() => supabase.from('followers').select('id, campaign_id, confirmed_at, stopped_at, created_at').order('id'));
    jobs.notes = () => qAll(() => supabase.from('help_request_notes').select('*').order('created_at', { ascending: true }).order('id'));
    jobs.events = () => q(supabase.from('events').select('*').order('starts_at', { ascending: false }).limit(500));
    jobs.rsvps = () => qAll(() => supabase.from('event_rsvps').select('event_id, name, created_at, country').order('event_id').order('voter'));
    jobs.polls = () => q(supabase.from('polls').select('*').order('created_at', { ascending: false }).limit(200));
    jobs.pollResults = () => q(supabase.from('polls_public').select('id, counts, total').limit(200));
    jobs.notices = () => q(supabase.from('notices').select('*').order('created_at', { ascending: false }).limit(500));
    jobs.comments = () => qAll(() => supabase.from('update_comments').select('*').order('created_at', { ascending: true }).order('id'));
    jobs.fundraiserPosts = () => qAll(() => supabase.from('fundraiser_updates').select('*').order('created_at', { ascending: false }).order('id'));
  }
  if (admin) {
    jobs.invites = () => q(supabase.from('user_invites').select('*').order('created_at', { ascending: false }));
    jobs.outbox = () => q(supabase.from('email_outbox').select('*').order('created_at', { ascending: false }).limit(60));
    jobs.clientErrors = () => q(supabase.from('client_errors').select('*').order('last_at', { ascending: false }).limit(100));
    jobs.roleRequests = () => q(supabase.from('role_requests').select('*').order('created_at', { ascending: false }).limit(200));
    jobs.payChanges = () => q(supabase.from('payment_change_requests').select('*').order('created_at', { ascending: false }).limit(100));
  }

  const keys = Object.keys(jobs).filter((k) => !only || only.includes(k));
  const vals = await Promise.all(keys.map((k) => jobs[k]()));
  keys.forEach((k, i) => { store[k] = Array.isArray(vals[i]) && !['countries', 'profiles', 'pollResults', 'payChanges'].includes(k) ? vals[i].filter(inView) : vals[i]; });
  store.loadedAt = new Date();
  store.incomplete = failures > 0;
  failures = 0;
  return store;
}

/**
 * Which parts of the store each live area (see js/live.js) changes. The
 * activity log changes with everything staff do.
 */
export const AREA_KEYS = {
  campaigns: ['campaigns', 'audit'],
  money: ['contributions', 'expenses', 'matches', 'contacts', 'audit'],
  updates: ['updates', 'comments', 'audit'],
  events: ['events', 'rsvps', 'audit'],
  community: ['fundraisers', 'support', 'polls', 'pollResults', 'notices', 'fundraiserPosts', 'audit'],
  wells: ['wells', 'audit'],
  settings: ['settings', 'countries', 'audit'],
  staff: ['cases', 'notes', 'messages', 'volunteers', 'intents', 'accounts', 'transfers', 'checks', 'closed',
    'beneficiaries', 'members', 'invitations', 'roleRequests', 'invites', 'profiles', 'audit', 'payChanges'],
};

/** Run a write; throw a readable error, or return the data. */
export async function write(promise) {
  const { data, error } = await promise;
  if (error) throw error;
  return data;
}

/* ---------------------------------------------------------- safe edits */

const FIELD = {
  title: 'cinwaanka', summary: 'soo koobidda', description: 'faahfaahinta', category: 'qaybta', location: 'goobta',
  goal_amount: 'yoolka', starts_on: 'taariikhda bilowga', ends_on: 'taariikhda dhammaadka', status: 'xaaladda',
  is_published: 'daabacaadda', cover_url: 'sawirka', country: 'dalka', slug: 'sumadda', impact: 'waxa tabarucu qabto',
  amount: 'qiimaha', currency: 'lacagta', fund: 'sanduuqa', method: 'habka', reference: 'tixraaca',
  received_on: 'taariikhda', donor_name: 'magaca bixiyaha', donor_phone: 'taleefanka', note: 'qoraalka',
  campaign_id: 'ololaha', payee: 'cidda loo bixiyay', spent_on: 'taariikhda', receipt_url: 'rasiidka',
  zakat_category: 'qaybta zakada', account_id: 'akoonka', decision_note: 'qoraalka go’aanka', closed_note: 'qoraalka xiridda',
};

/**
 * Save an edit only if the row is still the one the form was opened on.
 * When someone else saved in between, nothing is saved and the error says
 * who changed what. For an ordinary edit, pressing save again keeps yours
 * (the form now knows the newer copy); with { strict: true } — approving or
 * refusing — the person has to reopen it and look at the new figures first.
 */
export async function saveEdit(table, row, patch, { strict = false } = {}) {
  let query = supabase.from(table).update(patch).eq('id', row.id);
  if (row.updated_at) query = query.eq('updated_at', row.updated_at);
  const saved = await write(query.select('*')); // '*': also fine before a table has updated_at
  if (saved?.length) { row.updated_at = saved[0].updated_at; return saved[0]; }

  const [{ data: latest }, { data: log }] = await Promise.all([
    supabase.from(table).select('*').eq('id', row.id).maybeSingle(),
    supabase.from('audit_log').select('actor_name, at').eq('record_id', row.id).order('at', { ascending: false }).limit(1),
  ]);
  if (!latest) throw new Error('Xogtan waa la tirtiray (ama lagaa xiray) intaad furnayd. Xir oo cusboonaysii bogga.');
  const changed = Object.keys(FIELD).filter((k) => k in latest && JSON.stringify(latest[k] ?? null) !== JSON.stringify(row[k] ?? null));
  const by = log?.[0];
  const when = by ? ago(by.at) : '';
  const who = by?.actor_name ? `${by.actor_name} (${when === 'hadda' ? 'hadda' : `${when} kahor`})` : 'Qof kale';
  const what = changed.length ? ` Waxaa la beddelay: ${changed.slice(0, 5).map((k) => FIELD[k]).join(', ')}.` : '';
  if (strict) throw new Error(`${who} ayaa wax ka beddelay intaad eegaysay.${what} Xir oo dib u fur si aad u aragto xogta cusub ka hor intaadan go’aamin.`);
  row.updated_at = latest.updated_at; // the next press saves over it, knowingly
  throw new Error(`${who} ayaa wax ka beddelay intaad foomkan furnayd.${what} Hubi foomka; haddii aad weli rabto kaaga, riix badhanka mar kale.`);
}

/* ------------------------------------------------------------- lookups */

export const campaignById = (id) => store.campaigns.find((c) => c.id === id);
export const campaignTitle = (id) => campaignById(id)?.title
  // a branch can't read head office's dues campaign, but its members pay into it
  || (id && id === store.settings?.dues_campaign_id ? 'Xubinnimada' : '—');
export const personName = (id) => store.profiles.find((p) => p.id === id)?.full_name
  || (id === me.profile?.id ? me.profile.full_name : '—');

/** One person = one phone number (last 9 digits); the name only when no phone is known. Same rule everywhere. */
export const donorKey = (c) => { const p = String(c.donor_phone || '').replace(/\D/g, ''); return p.length >= 7 ? 'p:' + p.slice(-9) : 'n:' + String(c.donor_name || '').trim().toLowerCase().replace(/\s+/g, ' '); };
export const donorCount = (rows) => new Set(rows.map(donorKey)).size;

export const sum = (rows, f = (r) => r.amount) => rows.reduce((t, r) => t + Number(f(r) || 0), 0);

export const received = () => store.contributions.filter((c) => c.status === 'la helay');
export const approved = () => store.expenses.filter((e) => e.status === 'la ansixiyay');
export const pendingExpenses = () => store.expenses.filter((e) => e.status === 'la gudbiyay');
export const newMessages = () => store.messages.filter((m) => m.status === 'new');
export const pendingWells = () => store.wells.filter((w) => !w.is_approved);

export function campaignMoney(id) {
  const r = sum(received().filter((c) => c.campaign_id === id));
  const s = sum(approved().filter((e) => e.campaign_id === id));
  const pledged = sum(store.contributions.filter((c) => c.campaign_id === id && c.status === 'ballanqaad'));
  return { raised: r, spent: s, balance: r - s, pledged };
}

export function fundMoney(fund, campaignId) {
  const rr = received().filter((c) => c.fund === fund && (!campaignId || c.campaign_id === campaignId));
  const ss = approved().filter((e) => e.fund === fund && (!campaignId || e.campaign_id === campaignId));
  const r = sum(rr); const s = sum(ss);
  return { raised: r, spent: s, balance: r - s };
}

/** The short campaign link: /o/<slug>, with its own link preview (api/share.js). */
export function publicUrl(slug) {
  return `${location.origin}/o/${encodeURIComponent(slug)}`;
}

export function slugify(s) {
  return (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
}

/* ------------------------------------------------------------- photos */

/**
 * Shrink a phone photo before upload: a camera image is often 3-5 MB, and a
 * receipt needs to be legible, not print-quality. Longest edge 1600px, JPEG
 * at 0.8 lands around 200-400 KB — kinder on a metered connection. PDFs and
 * files the browser can't decode are sent as they are.
 */
export async function compressImage(file, maxEdge = 1600, quality = 0.8) {
  if (!file.type.startsWith('image/') || file.type === 'image/gif') return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, maxEdge / Math.max(bmp.width, bmp.height));
    if (scale === 1 && file.size < 450_000) return file;
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * scale);
    c.height = Math.round(bmp.height * scale);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', quality));
    return blob && blob.size < file.size ? new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : file;
  } catch { return file; }
}

/** Upload to a bucket; returns the stored path. Never overwrites. */
export async function uploadFile(bucket, file, prefix) {
  const small = await compressImage(file);
  const ext = (small.type === 'application/pdf' ? 'pdf' : small.type.split('/')[1] || 'jpg').replace('jpeg', 'jpg');
  const path = `${prefix}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from(bucket).upload(path, small, { contentType: small.type, upsert: false });
  if (error) throw error;
  return path;
}

/** Receipts are stored as "storage:rasiidyo/<path>"; older rows may hold a plain URL. */
export const RECEIPT_PREFIX = 'storage:rasiidyo/';

/** A link someone on staff can open: signed for ten minutes if it is ours. */
export async function receiptLink(stored) {
  if (!stored) return null;
  if (!stored.startsWith(RECEIPT_PREFIX)) return stored;
  const { data, error } = await supabase.storage.from('rasiidyo').createSignedUrl(stored.slice(RECEIPT_PREFIX.length), 600);
  if (error) throw error;
  return data.signedUrl;
}

export const coverUrl = (path) => supabase.storage.from('olole-sawirro').getPublicUrl(path).data.publicUrl;

/** Short video clips on campaign news: uploaded as they are (no re-encoding in a browser), 50 MB at most. */
export const CLIP_MAX = 50 * 1024 * 1024;
export async function uploadClip(file, prefix) {
  if (!file.type.startsWith('video/')) throw new Error(`"${file.name}" ma aha muuqaal.`);
  if (file.size > CLIP_MAX) throw new Error(`"${file.name}" wuu ka weyn yahay 50 MB — gaabi muuqaalka (qiyaastii 1½ daqiiqo).`);
  const ext = ({ 'video/quicktime': 'mov', 'video/webm': 'webm', 'video/3gpp': '3gp' })[file.type] || 'mp4';
  const path = `${prefix}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from('olole-muuqaal').upload(path, file, { contentType: file.type, upsert: false });
  if (error) throw error;
  return path;
}
export const clipUrl = (path) => supabase.storage.from('olole-muuqaal').getPublicUrl(path).data.publicUrl;

/* -------------------------------------------------------------- series */

const MONTH = ['Jan', 'Feb', 'Mar', 'Abr', 'Maj', 'Jun', 'Luu', 'Ago', 'Seb', 'Okt', 'Nof', 'Dis'];

/** Money received per calendar month, for the last n months, gaps as zero. */
export function monthlyRaised(rows, n = 12) {
  const now = new Date();
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    const key = d.toISOString().slice(0, 7);
    const inMonth = rows.filter((r) => String(r.received_on).slice(0, 7) === key);
    out.push({ key, label: `${MONTH[d.getUTCMonth()]}${d.getUTCMonth() === 0 || i === n - 1 ? ' ' + String(d.getUTCFullYear()).slice(2) : ''}`, value: sum(inMonth), sub: `${inMonth.length} tabaruc` });
  }
  return out;
}

/** Running total for one campaign, one point per day that money arrived. */
export function cumulative(rows) {
  const byDay = new Map();
  for (const r of rows) byDay.set(r.received_on, (byDay.get(r.received_on) || 0) + Number(r.amount));
  let run = 0;
  return [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([day, v]) => {
    run += v;
    const [y, m, d] = day.split('-').map(Number);
    return { t: Date.UTC(y, m - 1, d), label: `${d} ${MONTH[m - 1]} ${y}`, value: run, sub: `+${v.toLocaleString('en-US')} maalintaas` };
  });
}

/* --------------------------------------------------------------- donors */

/** Known donors, newest first, for the name autocomplete. */
export function knownDonors() {
  const seen = new Map();
  for (const c of store.contributions) {
    const k = c.donor_name.trim().toLowerCase();
    if (!seen.has(k)) seen.set(k, { name: c.donor_name.trim(), phone: c.donor_phone || '' });
    else if (!seen.get(k).phone && c.donor_phone) seen.get(k).phone = c.donor_phone;
  }
  return [...seen.values()];
}

/**
 * Pull amount, reference and sender out of a pasted mobile-money SMS.
 * Formats differ between EVC Plus, Zaad, Sahal and eDahab and change over
 * time, so this never saves anything by itself: it fills the form, and the
 * treasurer checks it. Returns only what it is reasonably sure of.
 */
export function parseMoneySms(text) {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  if (!t) return {};
  const out = {};
  const amt = t.match(/(?:\$|USD\s?)\s?([\d,]+(?:\.\d{1,2})?)/i) || t.match(/([\d,]+(?:\.\d{1,2})?)\s?(?:\$|USD|dollar)/i);
  if (amt) out.amount = Number(amt[1].replace(/,/g, ''));
  const sos = !out.amount && t.match(/([\d,]{3,})\s?(?:SOS|Sh\.?So|shilin)/i);
  if (sos) { out.amount = Number(sos[1].replace(/,/g, '')); out.currency = 'SOS'; }
  const ref = t.match(/(?:tix(?:raac)?|ref(?:erence)?|txn|trans(?:action)?\s?id|tid|id)\s*[:#.-]?\s*([A-Z0-9]{6,})/i);
  if (ref) out.reference = ref[1];
  else {
    const tok = t.match(/\b(?=[A-Z0-9]*\d)(?=[A-Z0-9]*[A-Z])[A-Z0-9]{8,}\b/);
    if (tok) out.reference = tok[0];
  }
  const phone = t.match(/(?:\+?252|0)?\s?(6[1-9]\d{7}|9\d{8}|7\d{8})/);
  if (phone) out.phone = phone[0].replace(/\s/g, '');
  if (/evc/i.test(t)) out.method = 'EVC Plus';
  else if (/zaad/i.test(t)) out.method = 'Zaad';
  else if (/sahal/i.test(t)) out.method = 'Sahal';
  else if (/e-?dahab/i.test(t)) out.method = 'eDahab';
  return out;
}

/** Download rows as CSV, with a BOM so Excel reads Somali text correctly. */
/**
 * Personal data leaving the portal leaves a trace: a staff export is written
 * to the activity log (who, what, how many rows) before the file is made. If
 * that fails, there is no file. (Until the database has log_export, exports
 * still work.)
 */
export async function logExport(what, rows) {
  if (!can.staff()) return true; // a member's own records
  const { error } = await supabase.rpc('log_export', { p_what: what, p_rows: rows });
  if (!error || error.code === 'PGRST202') return true;
  toast('Soo dejinta lama diiwaan gelin karin — isku day mar kale.');
  return false;
}

export async function downloadCsv(filename, header, rows) {
  if (!(await logExport(filename.replace(/(-\d{4}-\d{2}-\d{2})?\.csv$/i, ''), rows.length))) return;
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const text = [header, ...rows].map((r) => r.map(esc).join(',')).join('\r\n');
  const blob = new Blob(['﻿' + text], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
