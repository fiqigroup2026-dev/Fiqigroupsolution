/**
 * Errors people hit in the app go to our own error log (public.client_errors), the same
 * one the website uses — no outside crash service. Head office sees them in the portal
 * (Dejinta → Nidaamka). Each distinct message is sent once per run, at most ten per run;
 * the screen is the route pattern (rasiid/[token]), never the values in it, and the
 * database strips emails, numbers and tokens from what arrives.
 */
import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { supabase } from './supabase';

let screen = '';
const sent = new Set<string>();
const version = `${Platform.OS} ${Constants.expoConfig?.version || ''}`.trim();

/** The current route pattern, kept up to date by the root layout. */
export const setScreen = (s: string) => { screen = s; };

export function reportError(err: unknown) {
  const e = err as { message?: string; stack?: string } | null;
  const msg = String(e?.message || err || '').slice(0, 300);
  if (!msg || sent.has(msg) || sent.size >= 10) return;
  // a poor connection is not a bug
  if (/Network request failed|Failed to fetch|AbortError|timed out/i.test(msg)) return;
  sent.add(msg);
  supabase.rpc('log_client_error', {
    p_source: 'app', p_message: msg, p_where: screen || null,
    p_detail: String(e?.stack || '').split('\n').slice(0, 6).join('\n') || null, p_version: version,
  }).then(() => {}, () => {});
}

let installed = false;
/** Hook the global handlers once. In development the red screen already shows everything. */
export function installErrorReporting() {
  if (installed || __DEV__) return;
  installed = true;
  if (Platform.OS === 'web') {
    window.addEventListener('error', (ev) => reportError(ev.error || ev.message));
    window.addEventListener('unhandledrejection', (ev) => reportError(ev.reason));
    return;
  }
  const EU = (globalThis as { ErrorUtils?: { getGlobalHandler: () => (e: Error, fatal?: boolean) => void; setGlobalHandler: (h: (e: Error, fatal?: boolean) => void) => void } }).ErrorUtils;
  const previous = EU?.getGlobalHandler();
  EU?.setGlobalHandler((error, fatal) => { reportError(error); previous?.(error, fatal); });
  const hermes = (globalThis as { HermesInternal?: { enablePromiseRejectionTracker?: (o: object) => void } }).HermesInternal;
  hermes?.enablePromiseRejectionTracker?.({ allRejections: true, onUnhandled: (_id: number, reason: unknown) => reportError(reason) });
}
