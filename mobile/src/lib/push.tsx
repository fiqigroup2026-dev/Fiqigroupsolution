/**
 * Notifications on the phone.
 *
 * Never asked for on first launch: the app asks when the person does
 * something that needs it — follows a campaign ("La soco"), asks to hear
 * about their help request, sets a zakat reminder, or turns a switch on in
 * Aniga → Ogeysiisyada. Then:
 *   - remote (Expo push): the phone's token is registered with push_register;
 *     the server sends campaign news, new campaigns in the person's country,
 *     help-request status and chat messages (supabase/functions/_shared/push.ts);
 *   - local: the yearly zakat reminder is scheduled on the phone itself.
 * Tapping a notification opens the screen in its data.url.
 *
 * expo-notifications is a native module: builds made before it was added,
 * and Expo Go on Android, simply don't offer notifications. Remote push also
 * needs the EAS project id in app.json (extra.eas.projectId — `eas init`).
 */
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';

import { getPref, setPref } from './prefs';
import { supabase } from './supabase';
import { tr } from '@/lib/i18n';

type N = typeof import('expo-notifications');
let mod: N | null | undefined;
/** The notifications module, or null in builds without it. */
function notif(): N | null {
  if (mod !== undefined) return mod;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- optional native module
    mod = require('expo-notifications') as N;
  } catch { mod = null; }
  return mod;
}

/** xasuusin: reminders about my own dues and pledges (sent only while signed in). */
export type PushPrefs = { war: boolean; olole_cusub: boolean; codsi: boolean; fariin: boolean; xasuusin: boolean };
export const DEFAULT_PREFS: PushPrefs = { war: true, olole_cusub: true, codsi: true, fariin: true, xasuusin: true };
type Saved = { token: string; prefs: PushPrefs; follows: string[]; at: number };

export const pushSaved = () => getPref<Saved | null>('push', null);
const save = (s: Saved) => setPref('push', s);

export class PushError extends Error {
  constructor(public reason: 'unavailable' | 'denied' | 'project' | 'failed') { super(reason); }
}
export const pushMessage = (e: unknown) => {
  const r = e instanceof PushError ? e.reason : 'failed';
  return r === 'denied' ? tr('Ogeysiisyada waa laga xiray app-kan. Ka fur Settings → Fiqi Group → Notifications.', 'Notifications are off for this app. Turn them on in Settings → Fiqi Group → Notifications.')
    : r === 'unavailable' ? tr('Nooca app-kan ogeysiis ma bixiyo. Cusboonaysii app-ka.', 'This version of the app can’t send notifications. Please update the app.')
    : r === 'project' ? tr('Ogeysiisyada weli laguma dejin app-kan.', 'Notifications aren’t set up in this app yet.')
    : tr('Ogeysiisyada lama shidi karin hadda. Isku day mar kale.', 'Couldn’t turn on notifications right now. Please try again.');
};

/** Show notifications while the app is open too, and create the Android channels. Call once at start. */
export function setupNotifications() {
  const N = notif();
  if (!N) return;
  N.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
  });
  if (Platform.OS === 'android') {
    // The server names these channels (channelId); a missing one means no notification.
    N.setNotificationChannelAsync('war', { name: 'Wararka ololeyaasha', importance: N.AndroidImportance.DEFAULT }).catch(() => {});
    N.setNotificationChannelAsync('codsi', { name: 'Codsigayga caawimaadda', importance: N.AndroidImportance.HIGH }).catch(() => {});
    N.setNotificationChannelAsync('fariin', { name: 'Fariimaha', importance: N.AndroidImportance.HIGH }).catch(() => {});
    N.setNotificationChannelAsync('xasuus', { name: 'Xasuusin', importance: N.AndroidImportance.DEFAULT }).catch(() => {});
  }
}

/** Ask permission (once, when needed). */
async function allow(N: N) {
  const now = await N.getPermissionsAsync();
  if (now.granted || now.ios?.status === N.IosAuthorizationStatus.PROVISIONAL) return;
  if (!now.canAskAgain) throw new PushError('denied');
  const asked = await N.requestPermissionsAsync({ ios: { allowAlert: true, allowBadge: false, allowSound: true } });
  if (!asked.granted && asked.ios?.status !== N.IosAuthorizationStatus.PROVISIONAL) throw new PushError('denied');
}

/** Local notifications only need permission. */
export async function allowLocal() {
  const N = notif();
  if (!N) throw new PushError('unavailable');
  await allow(N);
  return N;
}

/**
 * Turn remote notifications on: permission, the Expo token, push_register.
 * Safe to call again (it refreshes the registration and the account link).
 */
export async function enablePush(country?: string | null): Promise<Saved> {
  const N = notif();
  if (!N || Platform.OS === 'web') throw new PushError('unavailable');
  await allow(N);
  const projectId = Constants?.expoConfig?.extra?.eas?.projectId ?? Constants?.easConfig?.projectId;
  if (!projectId) throw new PushError('project');
  let token: string;
  try { token = (await N.getExpoPushTokenAsync({ projectId })).data; } catch { throw new PushError('failed'); }
  const { data, error } = await supabase.rpc('push_register', { p_token: token, p_platform: Platform.OS, p_country: country || null });
  if (error) throw new PushError('failed');
  const r = data as { prefs: PushPrefs; follows: string[] };
  const s: Saved = { token, prefs: { ...DEFAULT_PREFS, ...r.prefs }, follows: r.follows || [], at: Date.now() };
  save(s);
  return s;
}

/** Already registered: re-register quietly (no permission prompt), e.g. after signing in or out. */
export async function refreshPush(country?: string | null) {
  const s = pushSaved();
  const N = notif();
  if (!s || !N) return null;
  const p = await N.getPermissionsAsync();
  if (!p.granted) return null;
  const { data, error } = await supabase.rpc('push_register', { p_token: s.token, p_platform: Platform.OS, p_country: country || null });
  if (error) return null;
  const r = data as { prefs: PushPrefs; follows: string[] };
  const next: Saved = { ...s, prefs: { ...DEFAULT_PREFS, ...r.prefs }, follows: r.follows || [], at: Date.now() };
  save(next);
  return next;
}

export const isFollowing = (slug: string) => !!pushSaved()?.follows.includes(slug);

/** Follow a campaign by notification (turning notifications on if needed). Returns the new state. */
export async function followCampaign(slug: string, on: boolean, country?: string | null) {
  const s = pushSaved() || await enablePush(country);
  const { data, error } = await supabase.rpc('push_follow', { p_token: s.token, p_campaign_slug: slug, p_on: on });
  if (error) {
    // The server no longer knows this phone: register again once.
    if (error.code === 'P0002' && /diiwaan/.test(error.message)) { setPref('push', null); return followCampaign(slug, on, country); }
    throw new PushError('failed');
  }
  const followed = Boolean(data);
  const follows = followed ? [slug, ...s.follows.filter((x) => x !== slug)] : s.follows.filter((x) => x !== slug);
  save({ ...s, follows });
  return followed;
}

export async function setPushPrefs(prefs: PushPrefs, country?: string | null) {
  const s = pushSaved() || await enablePush(country);
  const { data, error } = await supabase.rpc('push_prefs', { p_token: s.token, p_prefs: prefs, p_country: country || null });
  if (error) throw new PushError('failed');
  const next = { ...s, prefs: { ...DEFAULT_PREFS, ...(data as PushPrefs) } };
  save(next);
  return next.prefs;
}

/** Hear about one help request (proved with its reference and the phone's last four digits). */
export async function watchRequest(ref: string, last4: string, country?: string | null) {
  const s = pushSaved() || await enablePush(country);
  const { data, error } = await supabase.rpc('push_watch_request', { p_token: s.token, p_ref: ref, p_phone_last4: last4 });
  if (error) throw new PushError('failed');
  return Boolean(data);
}

/* ------------------------------------------------------ zakat reminder */

export const zakatReminder = () => getPref<{ id: string; month: number; day: number } | null>('zakat-reminder', null);

/** A reminder on the same day every year (local — nothing leaves the phone). */
export async function setZakatReminder(date: Date) {
  const N = await allowLocal();
  const old = zakatReminder();
  if (old) await N.cancelScheduledNotificationAsync(old.id).catch(() => {});
  const id = await N.scheduleNotificationAsync({
    content: { title: tr("Xasuusin: zakada", "Reminder: zakat"), body: tr("Sannad ayaa ka soo wareegay zakadaadii — xisaabi oo bixi.", "A year has passed since your last zakat — work it out and give."), data: { url: '/zakat' } },
    trigger: { type: N.SchedulableTriggerInputTypes.YEARLY, month: date.getMonth(), day: date.getDate(), hour: 9, minute: 0, channelId: 'xasuus' },
  });
  setPref('zakat-reminder', { id, month: date.getMonth(), day: date.getDate() });
}

export async function clearZakatReminder() {
  const N = notif();
  const old = zakatReminder();
  if (N && old) await N.cancelScheduledNotificationAsync(old.id).catch(() => {});
  setPref('zakat-reminder', null);
}

/* ----------------------------------------------------- event reminders */

type Rsvp = { name: string | null; reminder: string | null; at: number };
export const rsvps = () => getPref<Record<string, Rsvp>>('rsvp', {});

/** Remember "I'm coming" on this phone, with a reminder two hours before (if notifications are allowed). */
export async function rememberRsvp(e: { id: string; title: string; starts_at: string; location: string | null }, name: string | null, lang: 'so' | 'en') {
  const all = rsvps();
  let reminder: string | null = null;
  const at = new Date(e.starts_at).getTime() - 2 * 3600e3;
  const N = notif();
  if (N && at > Date.now() + 60e3) {
    try {
      await allow(N);
      reminder = await N.scheduleNotificationAsync({
        content: {
          title: lang === 'en' ? 'In 2 hours' : '2 saac kadib',
          body: [e.title, e.location].filter(Boolean).join(' · '),
          data: { url: `/munaasabad/${e.id}` },
        },
        trigger: { type: N.SchedulableTriggerInputTypes.DATE, date: at, channelId: 'xasuus' },
      });
    } catch { /* no permission: the RSVP still counts, just no reminder */ }
  }
  all[e.id] = { name, reminder, at: Date.now() };
  setPref('rsvp', all);
  return !!reminder;
}

export async function forgetRsvp(id: string) {
  const all = rsvps();
  const r = all[id];
  const N = notif();
  if (r?.reminder && N) await N.cancelScheduledNotificationAsync(r.reminder).catch(() => {});
  delete all[id];
  setPref('rsvp', all);
}

/* ------------------------------------------------- giving plan (reminders) */

/**
 * A giving plan: mobile money can't be charged automatically, so the phone
 * reminds the person at the time they chose and opens the donate screen
 * already filled in — two taps to give. Monthly, every Friday, or each night
 * of Ramadan (all 30, or the last ten). Kept on the phone only.
 */
export type GivingPlan = {
  cadence: 'bil' | 'jimce' | 'ramadan';
  day: number;               // monthly: day of the month (1–28)
  hour: number; minute: number;
  amount: number;
  slug: string | null;       // a campaign, or null = where it's needed most
  title: string | null;
  ramadanStart?: string;     // YYYY-MM-DD, first night
  nights?: 30 | 10;
  ids: string[];             // scheduled notification ids
  at: number;
};

export const givingPlan = () => getPref<GivingPlan | null>('giving-plan', null);

export async function clearGivingPlan() {
  const N = notif();
  const p = givingPlan();
  if (N && p) for (const id of p.ids) await N.cancelScheduledNotificationAsync(id).catch(() => {});
  setPref('giving-plan', null);
}

export async function setGivingPlan(plan: Omit<GivingPlan, 'ids' | 'at'>, lang: 'so' | 'en') {
  const N = await allowLocal();
  await clearGivingPlan();
  const url = plan.slug ? `/bixi/${plan.slug}?lacag=${plan.amount}` : '/ololeyaasha';
  const what = plan.title || (lang === 'en' ? 'where it’s needed most' : 'halka ugu baahida badan');
  const content = (title: string) => ({
    title,
    body: lang === 'en' ? `Your $${plan.amount} for ${what} — tap to give.` : `$${plan.amount} aad u qorsheysay ${what} — riix si aad u bixiso.`,
    data: { url },
  });
  const ids: string[] = [];
  if (plan.cadence === 'bil') {
    ids.push(await N.scheduleNotificationAsync({
      content: content(lang === 'en' ? 'Your monthly gift' : 'Deeqdaada bishan'),
      trigger: { type: N.SchedulableTriggerInputTypes.MONTHLY, day: plan.day, hour: plan.hour, minute: plan.minute, channelId: 'xasuus' },
    }));
  } else if (plan.cadence === 'jimce') {
    ids.push(await N.scheduleNotificationAsync({
      content: content(lang === 'en' ? 'Friday giving' : 'Sadaqada Jimcaha'),
      trigger: { type: N.SchedulableTriggerInputTypes.WEEKLY, weekday: 6, hour: plan.hour, minute: plan.minute, channelId: 'xasuus' },   // 1 = Sunday … 6 = Friday
    }));
  } else {
    const first = new Date(`${plan.ramadanStart}T00:00:00`);
    const from = plan.nights === 10 ? 20 : 0;
    for (let n = from; n < 30; n++) {
      const d = new Date(first);
      d.setDate(first.getDate() + n);
      d.setHours(plan.hour, plan.minute, 0, 0);
      if (d.getTime() <= Date.now() + 60e3) continue;
      ids.push(await N.scheduleNotificationAsync({
        content: content(lang === 'en' ? `Ramadan night ${n + 1}` : `Habeenka ${n + 1}aad ee Ramadaan`),
        trigger: { type: N.SchedulableTriggerInputTypes.DATE, date: d, channelId: 'xasuus' },
      }));
    }
  }
  const saved: GivingPlan = { ...plan, ids, at: Date.now() };
  setPref('giving-plan', saved);
  return saved;
}

/* ------------------------------------------- your money at work */

/**
 * Monthly givers get, once a month, a nudge to see what their giving did
 * (the impact screen shows the real proofs of the projects they back).
 * Research: monthly donors stay far longer when they see results.
 */
export async function scheduleImpactDigest(lang: 'so' | 'en') {
  const N = await allowLocal().catch(() => null);
  if (!N || getPref<string | null>('impact-digest', null)) return;
  const id = await N.scheduleNotificationAsync({
    content: {
      title: lang === 'en' ? 'Your money at work' : 'Lacagtaada oo shaqaynaysa',
      body: lang === 'en' ? 'See what your monthly gift did this month — photos and proof.' : 'Eeg waxa deeqdaada bishan qabatay — sawirro iyo caddaymo.',
      data: { url: '/saamayn' },
    },
    trigger: { type: N.SchedulableTriggerInputTypes.MONTHLY, day: 28, hour: 18, minute: 0, channelId: 'xasuus' },
  });
  setPref('impact-digest', id);
}

/** Reminders for the ten nights / ten days when they are not paid automatically (no card). */
export async function setSeasonReminders(p: { key: string; start: string; nights: number; amount: number; slug: string; title: string; hour: number }, lang: 'so' | 'en') {
  const N = await allowLocal();
  const old = getPref<string[]>(`season-${p.key}`, []);
  for (const id of old) await N.cancelScheduledNotificationAsync(id).catch(() => {});
  const ids: string[] = [];
  const first = new Date(`${p.start}T00:00:00`);
  for (let n = 0; n < p.nights; n++) {
    const d = new Date(first);
    d.setDate(first.getDate() + n);
    d.setHours(p.hour, 0, 0, 0);
    if (d.getTime() <= Date.now() + 60e3) continue;
    ids.push(await N.scheduleNotificationAsync({
      content: {
        title: lang === 'en' ? `Night ${n + 1} of ${p.nights}` : `Habeenka ${n + 1}aad ee ${p.nights}-ka`,
        body: lang === 'en' ? `Your ${p.amount} for ${p.title} — tap to give.` : `${p.amount}-ka ${p.title} — riix si aad u bixiso.`,
        data: { url: `/bixi/${p.slug}?lacag=${p.amount}` },
      },
      trigger: { type: N.SchedulableTriggerInputTypes.DATE, date: d, channelId: 'xasuus' },
    }));
  }
  setPref(`season-${p.key}`, ids);
  return ids.length;
}

/* ------------------------------------------------ 30 days of good */

/**
 * "30 maalmood oo khayr ah" — the LaunchGood-style giving challenge, kept on
 * the phone: a small amount every day for 30 days, a different open project
 * each day, a reminder at the chosen hour, and a tick for each day given.
 */
export type Challenge = {
  start: string;              // YYYY-MM-DD, day 1
  amount: number;
  hour: number; minute: number;
  plan: { slug: string; title: string }[];   // day n → plan[n % plan.length]
  given: string[];            // YYYY-MM-DD days ticked
  ids: string[];
  at: number;
};
export const challenge = () => getPref<Challenge | null>('khayr30', null);
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const todayYmd = () => ymd(new Date());
/** Day number (1–30) for a date, or 0 before the start / 31 after the end. */
export function challengeDay(c: Challenge, date = new Date()) {
  const start = new Date(`${c.start}T00:00:00`);
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const n = Math.round((d.getTime() - start.getTime()) / 864e5) + 1;
  return Math.max(0, Math.min(31, n));
}
export const challengeCause = (c: Challenge, day: number) => c.plan.length ? c.plan[(day - 1) % c.plan.length] : null;

export async function clearChallenge() {
  const N = notif();
  const c = challenge();
  if (N && c) for (const id of c.ids) await N.cancelScheduledNotificationAsync(id).catch(() => {});
  setPref('khayr30', null);
}

export async function startChallenge(p: { start: string; amount: number; hour: number; minute: number; plan: { slug: string; title: string }[] }, lang: 'so' | 'en') {
  await clearChallenge();
  const ids: string[] = [];
  // Reminders are a help, not a condition: without notifications the challenge still works.
  const N = await allowLocal().catch(() => null);
  if (N) {
    const first = new Date(`${p.start}T00:00:00`);
    for (let n = 0; n < 30; n++) {
      const d = new Date(first);
      d.setDate(first.getDate() + n);
      d.setHours(p.hour, p.minute, 0, 0);
      if (d.getTime() <= Date.now() + 60e3) continue;
      const cause = p.plan.length ? p.plan[n % p.plan.length] : null;
      ids.push(await N.scheduleNotificationAsync({
        content: {
          title: lang === 'en' ? `Day ${n + 1} of 30` : `Maalinta ${n + 1}aad ee 30-ka`,
          body: cause
            ? (lang === 'en' ? `Today’s cause: ${cause.title} — ${p.amount}. Tap to give.` : `Mashruuca maanta: ${cause.title} — ${p.amount}. Riix si aad u bixiso.`)
            : (lang === 'en' ? `Your ${p.amount} for today — tap to give.` : `${p.amount}-ka maanta — riix si aad u bixiso.`),
          data: { url: cause ? `/bixi/${cause.slug}?lacag=${p.amount}` : '/khayr30' },
        },
        trigger: { type: N.SchedulableTriggerInputTypes.DATE, date: d, channelId: 'xasuus' },
      }));
    }
  }
  const saved: Challenge = { ...p, given: [], ids, at: Date.now() };
  setPref('khayr30', saved);
  return saved;
}

/** Tick (or untick) a day as given. Returns the updated challenge. */
export function markGiven(date = todayYmd(), on = true) {
  const c = challenge();
  if (!c) return null;
  const given = new Set(c.given);
  if (on) given.add(date); else given.delete(date);
  const next = { ...c, given: [...given].sort() };
  setPref('khayr30', next);
  return next;
}

/** Days in a row up to today (or yesterday, if today isn't ticked yet). */
export function streak(c: Challenge) {
  const set = new Set(c.given);
  const d = new Date();
  if (!set.has(ymd(d))) d.setDate(d.getDate() - 1);
  let n = 0;
  while (set.has(ymd(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

/* ------------------------------------------------------------- taps */

const go = (url: unknown) => {
  if (typeof url === 'string' && url.startsWith('/')) router.push(url as never);
};

/** Opens the screen a tapped notification points to (also when the tap launched the app). */
export function NotificationRouter() {
  const handled = useRef<string | null>(null);
  useEffect(() => {
    const N = notif();
    if (!N) return;
    const open = (r: import('expo-notifications').NotificationResponse | null) => {
      if (!r || r.actionIdentifier !== N.DEFAULT_ACTION_IDENTIFIER) return;
      const id = r.notification.request.identifier;
      if (handled.current === id) return;
      handled.current = id;
      go(r.notification.request.content.data?.url);
    };
    N.getLastNotificationResponseAsync().then((r) => { open(r); N.clearLastNotificationResponseAsync().catch(() => {}); }).catch(() => {});
    const sub = N.addNotificationResponseReceivedListener(open);
    return () => sub.remove();
  }, []);
  return null;
}

/** Keep the registration linked to whoever is signed in on this phone. */
export function PushAccountSync({ userId, country }: { userId: string | null; country: string | null }) {
  const last = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (last.current === undefined) { last.current = userId; refreshPush(country).catch(() => {}); return; }
    if (last.current === userId) return;
    last.current = userId;
    refreshPush(country).catch(() => {});
  }, [userId, country]);
  return null;
}
