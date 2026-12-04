/**
 * Live updates — the app's half of js/live.js.
 *
 * When something changes (a gift recorded in the portal, a project edited,
 * news posted), the database moves a counter for that area in
 * live_versions. Screens that show that area refresh themselves quietly a
 * moment later: no spinner, no jump, what's on screen just becomes current.
 *
 * One Realtime connection for the whole app, and only while the app is in
 * front; when it comes back, it catches up on whatever changed meanwhile.
 * A screen that isn't in front waits, and refreshes when it is shown again.
 * Nothing personal travels on it: only area names and numbers.
 */
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import type { RealtimeChannel } from '@supabase/supabase-js';

import { supabase } from './supabase';

export type Area = 'campaigns' | 'money' | 'updates' | 'events' | 'community' | 'wells' | 'settings' | 'staff';
type Listener = (changed: ReadonlySet<string>) => void;

const SETTLE = 1200; // a burst of changes becomes one refresh
const MIN_GAP = 5000; // and a screen refreshes at most every 5 seconds

const known = new Map<string, number>();
const listeners = new Set<Listener>();
let channel: RealtimeChannel | null = null;
let watching = false;

function note(rows: readonly { area: string; version: number | string }[]) {
  const changed = new Set<string>();
  for (const r of rows) {
    const v = Number(r.version);
    const was = known.get(r.area);
    known.set(r.area, v);
    if (was != null && was !== v) changed.add(r.area);
  }
  if (changed.size) listeners.forEach((f) => f(changed));
}

async function catchUp() {
  const { data, error } = await supabase.from('live_versions').select('area, version');
  // offline, or an app newer than its database: stay quiet, try again when the app comes back
  if (error || !data) return;
  note(data as { area: string; version: number }[]);
  if (AppState.currentState === 'active') connect(); // only once the database has live updates
}

function connect() {
  if (channel) return;
  channel = supabase.channel(`live-${Math.random().toString(36).slice(2, 8)}`)
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'live_versions' }, (m) => {
      const r = m.new as { area?: string; version?: number };
      if (r?.area) note([{ area: r.area, version: r.version ?? 0 }]);
    })
    .subscribe((status) => { if (status === 'SUBSCRIBED') catchUp().catch(() => {}); }); // also after a reconnect
}

function disconnect() {
  if (!channel) return;
  supabase.removeChannel(channel).catch(() => {});
  channel = null;
}

function watch() {
  if (watching) return;
  watching = true;
  catchUp().catch(() => {});
  AppState.addEventListener('change', (s) => {
    if (s === 'active') catchUp().catch(() => {}); // what changed while the app was away, then reconnect
    else disconnect(); // no connection kept open in the background
  });
}

/** Call f(changedAreas) on every change; returns a function that stops listening. */
export function listenLive(f: Listener) {
  listeners.add(f);
  watch();
  return () => { listeners.delete(f); };
}

/**
 * A number that goes up when any of `areas` changes — after a short pause,
 * so a burst is one refresh, and only while this screen is in front (a
 * change seen while away refreshes it when it comes back). Put it in a
 * load's dependencies; useLoad does this for you with its `live` argument.
 */
export function useLive(areas?: readonly Area[]): number {
  const [tick, setTick] = useState(0);
  const front = useRef(true);
  const missed = useRef(false);
  const key = areas?.join(',') ?? '';

  useEffect(() => {
    if (!key) return;
    const mine = new Set(key.split(','));
    let timer: ReturnType<typeof setTimeout> | undefined;
    let last = 0;
    const off = listenLive((changed) => {
      if (![...changed].some((a) => mine.has(a))) return;
      if (!front.current) { missed.current = true; return; }
      clearTimeout(timer);
      timer = setTimeout(() => { last = Date.now(); setTick((n) => n + 1); }, Math.max(SETTLE, MIN_GAP - (Date.now() - last)));
    });
    return () => { off(); clearTimeout(timer); };
  }, [key]);

  useFocusEffect(useCallback(() => {
    front.current = true;
    if (missed.current) { missed.current = false; setTick((n) => n + 1); }
    return () => { front.current = false; };
  }, []));

  return tick;
}
