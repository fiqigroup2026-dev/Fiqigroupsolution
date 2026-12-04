/**
 * Card, Apple Pay and Google Pay — once or every month — through Stripe's
 * own checkout page (kaar-bixi). The app never sees card details: it asks for
 * a checkout link, opens it in the in-app browser, and when the person comes
 * back asks for the state of the reference until the signed webhook has
 * recorded the gift. Monthly gifts are remembered on this phone (by their
 * reference) so they can be stopped from Aniga → Qorshaha deeqda.
 */
import * as WebBrowser from 'expo-web-browser';

import { getPref, setPref } from './prefs';
import { supabase } from './supabase';
import { tr } from './i18n';

export type Cadence = 'once' | 'monthly' | 'daily';
export type CardStart = {
  campaign_id: string; amount: number; fund: string; donor_name: string; is_anonymous: boolean;
  email?: string | null; cadence: Cadence; occurrences?: number | null; starts_on?: string | null;
  fundraiser?: string | null; dedication_kind?: string | null; dedication_name?: string | null;
};
export type CardState = {
  state: 'pending' | 'paid' | 'active' | 'cancelled' | 'expired' | 'failed'; reference: string; amount: number; monthly: boolean;
  cadence?: Cadence; occurrences?: number | null; paid?: number; receipt_token: string | null;
};
export type Monthly = { reference: string; amount: number; title: string; slug: string; at: string; cadence?: Cadence; occurrences?: number | null; starts_on?: string | null };

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('kaar-bixi', { body });
  if (error) {
    let msg = '';
    try { msg = (await (error as { context?: Response }).context?.json())?.error || ''; } catch { /* not JSON */ }
    throw new Error(msg || tr('Xiriirka lama helin. Hubi internetkaaga oo isku day mar kale.', 'No connection. Check your internet and try again.'));
  }
  return data as T;
}

export const cardStatus = (reference: string) => call<CardState>({ action: 'status', reference });

/** Open Stripe's checkout; resolves with the state once the person is back (or after ~1 minute of checking). */
export async function payByCard(p: CardStart, onWaiting?: () => void): Promise<CardState> {
  const { url, reference } = await call<{ url: string; reference: string }>({ action: 'start', ...p });
  await WebBrowser.openBrowserAsync(url, { presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET, dismissButtonStyle: 'close' });
  onWaiting?.();
  let last: CardState = { state: 'pending', reference, amount: p.amount, monthly: p.cadence !== 'once', cadence: p.cadence, receipt_token: null };
  for (let i = 0; i < 20; i++) {
    try { last = await cardStatus(reference); } catch { /* a dropped check is fine */ }
    // a daily plan that starts later is 'active' with nothing charged yet: that is the answer
    if (last.state !== 'pending' && (last.receipt_token || last.state !== 'paid')) break;
    await new Promise((r) => setTimeout(r, 3000));
  }
  return last;
}

export const monthlyGifts = () => getPref<Monthly[]>('monthly-card', []);
export function rememberMonthly(m: Monthly) {
  setPref('monthly-card', [m, ...monthlyGifts().filter((x) => x.reference !== m.reference)].slice(0, 20));
}
export async function stopMonthly(reference: string) {
  await call<{ state: string }>({ action: 'cancel', reference });
  setPref('monthly-card', monthlyGifts().filter((x) => x.reference !== reference));
}
