/**
 * Everything the app reads from the public side of the database. These are
 * the same aggregate-only views the website uses — no phone numbers, no
 * private records. Staff data lives in src/lib/staff.ts.
 */
import { useEffect, useRef, useState } from 'react';

import { SITE } from './config';
import { tr } from './i18n';
import { type Area, useLive } from './live';
import { getPref, setPref } from './prefs';
import { supabase } from './supabase';

export type Impact = { amount: number; label: string };
export type Campaign = {
  campaign_id: string; slug: string; title: string; summary: string | null; description: string | null; category: string;
  status: 'furan' | 'xiran' | 'qabyo'; currency: string; goal_amount: number | null; starts_on: string | null; ends_on: string | null;
  closed_at: string | null; closed_note: string | null; location: string | null; cover_url: string | null; organiser: string | null;
  created_at: string; total_raised: number; total_pledged: number; contributor_count: number; last_gift_at: string | null;
  total_spent: number; expense_count: number; balance: number; percent_funded: number | null; days_left: number | null;
  impact: Impact[] | null;
  /** The campaign's country (branch); null = head office / everyone. */
  country: string | null;
  /** Can take zakat (kept in its own fund, spent on the eight categories). */
  zakat_eligible?: boolean;
};
export type Gift = {
  id: string; campaign_id: string; campaign_slug: string; display_name: string; is_anonymous: boolean; amount: number;
  currency: string; fund: string; received_on: string; created_at: string; dedication_kind: 'xus' | 'sharaf' | 'qurbaan' | null; dedication_name: string | null;
};
export type Spend = {
  id: string; campaign_id: string; title: string; description: string | null; amount: number; currency: string; fund: string;
  spent_on: string; payee: string | null; zakat_category: string | null; approved_by_name: string | null;
};
export type Update = {
  id: string; campaign_id: string; campaign_slug: string; campaign_title: string; kind: 'war' | 'dhammays'; title: string; body: string | null;
  photos: string[] | null; happened_on: string | null; location: string | null; author_name: string | null; confirmed_by_name: string | null; created_at: string;
  country: string | null;
  /** Short clips (olole-muuqaal bucket). */
  videos: string[] | null;
  /** Where it happened (proof GPS), when staff posted from the field. */
  latitude?: number | null; longitude?: number | null;
  /** How many replies people wrote under it. */
  replies?: number;
};
export type Support = { id: string; campaign_id: string; name: string; message: string; created_at: string };
export type Org = {
  org_name: string; tagline: string | null; phone: string | null; whatsapp: string | null; email: string | null; address: string | null;
  evc_number: string | null; zaad_number: string | null; sahal_number: string | null; edahab_number: string | null;
  hawala_details: string | null; bank_details: string | null; payment_note: string | null;
  online_payments_enabled: boolean; online_payment_note: string | null; nisab_usd: number | null;
  card_payments_enabled?: boolean; card_payment_note?: string | null;
};

/**
 * Every row of a query, a page at a time. The API returns at most 1,000 rows
 * per request, so anything that adds rows up must read them all. `build`
 * makes a fresh query each time, ordered to end on a unique column.
 */
type Page<T> = { range: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }> };
export async function fetchAll<T>(build: () => Page<T>, page = 1000): Promise<{ data: T[] | null; error: { message: string } | null }> {
  const rows: T[] = [];
  for (let from = 0; ; from += page) {
    const { data, error } = await build().range(from, from + page - 1);
    if (error) return { data: null, error };
    rows.push(...(data || []));
    if (!data || data.length < page) return { data: rows, error: null };
  }
}

const must = <T,>(r: { data: T | null; error: { message: string } | null }): T => {
  if (r.error) throw new Error(r.error.message);
  return r.data as T;
};

export async function getCampaigns() {
  const [rows, zak] = await Promise.all([
    supabase.from('campaign_totals').select('*').order('created_at', { ascending: false }),
    supabase.from('campaigns').select('id, zakat_eligible').eq('zakat_eligible', true),
  ]);
  const zakat = new Set(((zak.data || []) as { id: string }[]).map((z) => z.id));
  return (must(rows) as Campaign[]).map((c) => ({ ...c, zakat_eligible: zakat.has(c.campaign_id) }));
}

export async function getCampaign(slug: string) {
  const c = must(await supabase.from('campaign_totals').select('*').eq('slug', slug).maybeSingle()) as Campaign | null;
  if (!c) return null;
  const [gifts, spends, updates, support, zak] = await Promise.all([
    supabase.from('contributions_public').select('*').eq('campaign_id', c.campaign_id).order('created_at', { ascending: false }).limit(200),
    supabase.from('expenses_public').select('*').eq('campaign_id', c.campaign_id).order('spent_on', { ascending: false }).limit(200),
    supabase.from('campaign_updates_public').select('*').eq('campaign_id', c.campaign_id).order('happened_on', { ascending: false }).limit(50),
    supabase.from('support_public').select('*').eq('campaign_id', c.campaign_id).order('created_at', { ascending: false }).limit(60),
    supabase.from('campaigns').select('zakat_eligible').eq('id', c.campaign_id).maybeSingle(),
  ]);
  return {
    campaign: c,
    gifts: (gifts.data || []) as Gift[],
    spends: (spends.data || []) as Spend[],
    updates: (updates.data || []) as Update[],
    support: (support.data || []) as Support[],
    zakat: Boolean((zak.data as { zakat_eligible?: boolean } | null)?.zakat_eligible),
  };
}

export async function getRecentGifts(limit = 8) {
  return must(await supabase.from('contributions_public').select('*').order('created_at', { ascending: false }).limit(limit)) as Gift[];
}

/** The newest news first; with `before`, the page after that moment (the feed's "older posts"). */
export async function getUpdates(limit = 10, before?: string) {
  let q = supabase.from('campaign_updates_public').select('*').order('created_at', { ascending: false }).limit(limit);
  if (before) q = q.lt('created_at', before);
  return must(await q) as Update[];
}

export type SupportWord = Support & { campaign_slug: string };
export async function getSupportWords(limit = 30) {
  return must(await supabase.from('support_public').select('*').order('created_at', { ascending: false }).limit(limit)) as SupportWord[];
}

/** Gifts of the last `weeks` weeks by day (summed in the database, n = how many), for the community chart. */
export async function getPulse(weeks = 8) {
  const since = new Date(Date.now() - weeks * 7 * 864e5).toISOString().slice(0, 10);
  const rows = must(await supabase.from('gifts_daily_public').select('day, amount, n').eq('currency', 'USD').gte('day', since)) as { day: string; amount: number; n: number }[];
  return rows.map((r) => ({ amount: Number(r.amount), received_on: r.day, n: r.n }));
}

export async function getOrg() {
  return must(await supabase.from('org_settings')
    .select('org_name, tagline, phone, whatsapp, email, address, evc_number, zaad_number, sahal_number, edahab_number, hawala_details, bank_details, payment_note, online_payments_enabled, online_payment_note, nisab_usd, card_payments_enabled, card_payment_note')
    .eq('id', 1).maybeSingle()) as Org | null;
}

export type Event = {
  id: string; title: string; description: string | null; kind: 'kulan' | 'tababar' | 'xaflad' | 'duco' | 'mutadawac' | 'kale';
  starts_at: string; ends_at: string | null; location: string | null; online_url: string | null; cover_url: string | null;
  capacity: number | null; country: string | null; campaign_slug: string | null; campaign_title: string | null; going: number;
};

/** Published events still to come (and those that ended in the last month), soonest first. */
export async function getEvents() {
  return must(await supabase.from('events_public').select('*').order('starts_at', { ascending: true }).limit(100)) as Event[];
}

export async function getEvent(id: string) {
  return must(await supabase.from('events_public').select('*').eq('id', id).maybeSingle()) as Event | null;
}

export const eventEnd = (e: Pick<Event, 'starts_at' | 'ends_at'>) => new Date(e.ends_at || new Date(new Date(e.starts_at).getTime() + 3 * 3600e3).toISOString());

export async function getWells() {
  const r = await supabase.from('wells').select('status');
  return (r.data || []) as { status: string }[];
}

/* ------------------------------------------------------------ progress */

/**
 * What a published project is now. The same rule as public.campaign_phase()
 * in the database, the website (horumarka.html) and the portal, so a change
 * staff make shows the same everywhere:
 *   draft      not published, or still qabyo (nobody sees it)
 *   completed  closed (xiran)
 *   upcoming   open, but its start date is still ahead (Mogadishu time)
 *   ongoing    everything else
 */
export type Phase = 'draft' | 'upcoming' | 'ongoing' | 'completed';
export const mogadishuToday = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);
export function phaseOf(c: Pick<Campaign, 'status' | 'starts_on'>, today = mogadishuToday()): Phase {
  if (c.status === 'qabyo') return 'draft';
  if (c.status === 'xiran') return 'completed';
  return c.starts_on && c.starts_on > today ? 'upcoming' : 'ongoing';
}

/** The community's progress in one read: exactly the figures the website shows (US dollars only). */
export type PublicImpact = {
  raised: number; spent: number; gifts: number;
  projects: { upcoming: number; ongoing: number; completed: number };
  proofs: number; news: number; wells: number; countries: number;
  households: number; people: number; helped: number; volunteers: number; events_upcoming: number;
  months: { month: string; raised: number; spent: number }[];
  causes: { category: string; spent: number }[];
  updated_at: string;
};

/** null when it can't be read (offline with nothing saved): screens fall back to their own sums. */
export async function getImpact(): Promise<PublicImpact | null> {
  const { data, error } = await supabase.rpc('public_impact');
  if (error || !data) return null;
  return data as PublicImpact;
}

/** Public file URL for a storage path (campaign covers, update photos). */
/** A news clip's public address. */
export const clipFile = (path: string) => publicFile(path, 'olole-muuqaal')!;

export function publicFile(path?: string | null, bucket = 'olole-sawirro') {
  if (!path) return null;
  if (/^https?:\/\//.test(path)) return path;
  if (path.startsWith('/')) return SITE + path; // a site asset, e.g. /assets/img/hero.webp
  return supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl;
}

/**
 * A tiny data hook: load, refresh (pull-to-refresh), error. Re-runs when `deps` change.
 *
 * With a `cache` name, the screen opens at once with what it showed last time
 * (kept on the phone), then refreshes in the background — and stays readable
 * offline, with a short note instead of an empty screen. Connections in much
 * of Somalia drop often; this is the difference between a blank page and a
 * useful one.
 *
 * With `live` areas, the screen also refreshes itself, quietly, when one of
 * them changes (a gift recorded in the portal, news posted): see lib/live.ts.
 */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[] = [], cache?: string, live?: readonly Area[]) {
  const key = JSON.stringify(deps);
  const cacheKey = cache ? `cache:${cache}:${key}` : null;
  const [s, setS] = useState<{ data: T | null; error: string | null; loading: boolean; refreshing: boolean }>(() => {
    const hit = cacheKey ? getPref<{ at: number; data: T } | null>(cacheKey, null) : null;
    return hit ? { data: hit.data, error: null, loading: false, refreshing: false } : { data: null, error: null, loading: true, refreshing: false };
  });
  const [n, setN] = useState(0);
  const fnRef = useRef(fn);
  const tick = useLive(live);
  useEffect(() => { fnRef.current = fn; });
  useEffect(() => {
    let alive = true;
    fnRef.current().then(
      (d) => {
        if (!alive) return;
        setS({ data: d, error: null, loading: false, refreshing: false });
        if (cacheKey) { try { setPref(cacheKey, { at: Date.now(), data: d }); } catch { /* too big or no storage: fine */ } }
      },
      (e) => {
        if (!alive) return;
        const offline = /fetch|network/i.test(String((e as Error)?.message));
        setS((x) => ({
          ...x,
          // with something already on screen, say so gently instead of failing
          error: x.data != null
            ? tr('Internet la’aan — waxaa muuqda xogtii ugu dambeysay.', 'Offline — showing what was loaded last.')
            : offline ? tr('Internetka ayaa go’ay.', 'You’re offline.') : tr('Xogta lama soo dejin karin.', 'Couldn’t load the data.'),
          loading: false, refreshing: false,
        }));
      });
    return () => { alive = false; };
  }, [key, n, cacheKey, tick]);
  return {
    ...s,
    refresh: () => { setS((x) => ({ ...x, refreshing: true })); setN((v) => v + 1); },
    reload: () => { setS((x) => ({ ...x, loading: true })); setN((v) => v + 1); },
    setData: (d: T) => setS((x) => ({ ...x, data: d })),
  };
}

/* ------------------------------------------------- personal fundraisers */

/** A person rallying their own circle for a campaign (approved by staff before it shows). */
export type Fundraiser = {
  id: string; campaign_id: string; campaign_slug: string; slug: string; display_name: string; title: string; story: string | null;
  goal: number | null; raised: number; givers: number; approved_at: string | null; country: string | null;
};

export async function getFundraisers(campaignId?: string) {
  let q = supabase.from('fundraisers_public').select('*').order('raised', { ascending: false }).limit(60);
  if (campaignId) q = q.eq('campaign_id', campaignId);
  return must(await q) as Fundraiser[];
}

export async function getFundraiser(campaignSlug: string, slug: string) {
  return must(await supabase.from('fundraisers_public').select('*').eq('campaign_slug', campaignSlug).eq('slug', slug).maybeSingle()) as Fundraiser | null;
}

/** Returns the new page's slug; it shows once a member of staff approves it. */
export async function submitFundraiser(p: { campaign: string; name: string; title: string; story: string; goal: number | null; phone: string }) {
  const { data, error } = await supabase.rpc('submit_fundraiser', {
    p_campaign_slug: p.campaign, p_display_name: p.name, p_title: p.title, p_story: p.story, p_goal: p.goal, p_phone: p.phone,
  });
  if (error) throw new Error(error.message);
  return String(data);
}

/* ------------------------------------------------------- matched gifts */

/** A sponsor doubling gifts to a campaign up to a cap. */
export type Match = { id: string; campaign_id: string; campaign_slug: string; sponsor: string; cap: number; currency: string; starts_on: string | null; ends_on: string | null; used: number; remaining: number };

export async function getMatches(campaignId?: string) {
  let q = supabase.from('campaign_matches_public').select('*');
  if (campaignId) q = q.eq('campaign_id', campaignId);
  const rows = must(await q) as Match[];
  const today = new Date().toISOString().slice(0, 10);
  return rows.filter((m) => Number(m.remaining) > 0 && (!m.starts_on || m.starts_on <= today) && (!m.ends_on || m.ends_on >= today));
}

/* ------------------------------------------------------- the community */

export type Poll = { id: string; question: string; note: string | null; options: string[]; closes_at: string | null; country: string | null; created_at: string; counts: number[]; total: number; closed: boolean };

export async function getPolls() {
  return must(await supabase.from('polls_public').select('*').order('created_at', { ascending: false }).limit(20)) as Poll[];
}

export type NoticeKind = 'geeri' | 'aroos' | 'dhalasho' | 'guul' | 'ogeysiis';
export type Notice = { id: string; kind: NoticeKind; title: string; body: string | null; name: string; country: string | null; created_at: string; reactions: number };

export async function getNotices(limit = 30) {
  return must(await supabase.from('notices_public').select('*').order('created_at', { ascending: false }).limit(limit)) as Notice[];
}

/* ----------------------------------------------------- the open ledger */

/**
 * Money in and out (no names), for the transparency charts: sums by month,
 * fund, project and zakat category from the database (ledger_public), so
 * they stay exact however many gifts there are. Each row says how many
 * gifts or expenses it sums (n).
 */
export async function getLedger() {
  type Row = { kind: 'in' | 'out'; month: string; fund: string; currency: string; campaign_id: string; zakat_category: string | null; amount: number; n: number };
  const rows = must(await fetchAll<Row>(() => supabase.from('ledger_public').select('*')
    .order('kind').order('month').order('fund').order('currency').order('campaign_id').order('zakat_category', { nullsFirst: true })));
  return {
    gifts: rows.filter((r) => r.kind === 'in').map((r) => ({ amount: Number(r.amount), currency: r.currency, fund: r.fund, received_on: r.month, campaign_id: r.campaign_id, n: r.n })),
    spends: rows.filter((r) => r.kind === 'out').map((r) => ({ amount: Number(r.amount), currency: r.currency, fund: r.fund, zakat_category: r.zakat_category, spent_on: r.month, campaign_id: r.campaign_id, n: r.n })),
  };
}

/* ------------------------------------------------------- one news item */

export async function getUpdate(id: string) {
  return must(await supabase.from('campaign_updates_public').select('*').eq('id', id).maybeSingle()) as Update | null;
}

/* ----------------------------------------------------- replies to news */

export type Reply = { id: string; update_id: string; name: string; body: string; created_at: string; mine: boolean };

export async function getReplies(updateId: string) {
  return must(await supabase.from('update_comments_public').select('*').eq('update_id', updateId).order('created_at', { ascending: true }).limit(300)) as Reply[];
}
export async function postReply(updateId: string, body: string, profileId: string) {
  // name and author are set by the database from the signed-in profile
  const { error } = await supabase.from('update_comments').insert({ update_id: updateId, body, profile_id: profileId, name: '-' });
  if (error) throw new Error(error.message);
}
export async function deleteReply(id: string) {
  const { error } = await supabase.from('update_comments').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

/* ------------------------------------------------ fundraiser owners */

export type FundraiserPost = { id: string; fundraiser_id: string; body: string; created_at: string };
export async function getFundraiserPosts(fundraiserId: string) {
  return must(await supabase.from('fundraiser_updates_public').select('id, fundraiser_id, body, created_at').eq('fundraiser_id', fundraiserId).order('created_at', { ascending: false }).limit(50)) as FundraiserPost[];
}
export type MyFundraiser = { id: string; campaign_slug: string; campaign_title: string; slug: string; title: string; status: 'sugaya' | 'la ansixiyay' | 'la diiday' | 'la xiray'; goal: number | null; raised: number; givers: number; created_at: string };
export async function myFundraisers() {
  const { data, error } = await supabase.rpc('my_fundraisers');
  if (error) throw new Error(error.message);
  return (data || []) as MyFundraiser[];
}
export type MyGift = { display_name: string; amount: number; currency: string; received_on: string; dedication_kind: string | null; dedication_name: string | null };
export async function myFundraiserGifts(id: string) {
  const { data, error } = await supabase.rpc('my_fundraiser_gifts', { p_fundraiser: id });
  if (error) throw new Error(error.message);
  return (data || []) as MyGift[];
}
export async function postFundraiserUpdate(id: string, body: string) {
  const { error } = await supabase.from('fundraiser_updates').insert({ fundraiser_id: id, body });
  if (error) throw new Error(error.message);
}

/* ------------------------------------------------------ the proof map */

export type MapPoint = { id: string; kind: 'proof' | 'news' | 'well'; lat: number; lon: number; title: string; sub: string; slug?: string; at?: string };

/** News and proofs with GPS, and the approved wells register — everything that has a place. */
export async function getMapPoints() {
  const [news, wells] = await Promise.all([
    supabase.from('campaign_updates_public').select('id, kind, title, campaign_title, campaign_slug, latitude, longitude, created_at').not('latitude', 'is', null).limit(500),
    supabase.from('wells').select('id, name, region, district, latitude, longitude, status').not('latitude', 'is', null).limit(1000),
  ]);
  const pts: MapPoint[] = [];
  for (const u of (news.data || []) as { id: string; kind: string; title: string; campaign_title: string; campaign_slug: string; latitude: number; longitude: number; created_at: string }[]) {
    pts.push({ id: `u${u.id}`, kind: u.kind === 'dhammays' ? 'proof' : 'news', lat: u.latitude, lon: u.longitude, title: u.title, sub: u.campaign_title, slug: u.campaign_slug, at: u.created_at });
  }
  for (const w of (wells.data || []) as { id: string; name: string | null; region: string | null; district: string | null; latitude: number; longitude: number }[]) {
    pts.push({ id: `w${w.id}`, kind: 'well', lat: w.latitude, lon: w.longitude, title: w.name || 'Ceel', sub: [w.district, w.region].filter(Boolean).join(', ') });
  }
  return pts;
}
