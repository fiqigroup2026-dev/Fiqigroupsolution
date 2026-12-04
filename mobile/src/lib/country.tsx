/**
 * The person's country — the app tailors three things to it, as the website does:
 *   - the ways to give and the numbers to send to (Tabaruc → "lambarrada"),
 *   - the contact person / phone / WhatsApp (Aniga → Nala soo xiriir),
 *   - which campaigns and news come first (Hoyga, Ololeyaasha, Bulshada).
 * Head office's details (org_settings) fill anything a country leaves empty.
 *
 * How it is found: the phone's location — approximate only, and only after
 * the person taps "Isticmaal goobtayda" (or straight away if they already
 * allowed it). The position is matched to a country on the phone (geo.ts)
 * and never leaves it; only the two-letter result is remembered. The person
 * can always choose the country instead (the "Dalkaaga" screen).
 */
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import type { Org } from './api';
import { countryAt, type Shapes } from './geo';
import { getPref, setPref } from './prefs';
import { supabase } from './supabase';
import { currentLang, tr } from '@/lib/i18n';

export type PayMethod = { kind?: 'mobile' | 'bank' | 'hawala' | 'online' | 'other'; name: string; details: string; note?: string | null };
export type Country = {
  code: string; name: string; name_en: string; dial_code: string; sort: number; is_active: boolean;
  contact_name: string | null; phone: string | null; whatsapp: string | null; email: string | null; address: string | null;
  payment_methods: PayMethod[] | null; payment_note: string | null;
};

/** Names and dialling codes for when the list hasn't loaded yet. Same as public.countries. */
export const FALLBACK: Record<string, [string, string]> = {
  SO: ['Soomaaliya', '252'], DJ: ['Jabuuti', '253'], ET: ['Itoobiya', '251'], KE: ['Kenya', '254'], UG: ['Uganda', '256'],
  AE: ['Imaaraadka Carabta', '971'], SA: ['Sacuudi Carabiya', '966'], QA: ['Qadar', '974'], TR: ['Turkiga', '90'],
  GB: ['Ingiriiska', '44'], SE: ['Iswiidhan', '46'], NO: ['Noorweey', '47'], DK: ['Denmark', '45'], FI: ['Finland', '358'],
  NL: ['Holland', '31'], DE: ['Jarmalka', '49'], US: ['Maraykanka', '1'], CA: ['Kanada', '1'], AU: ['Awstaraaliya', '61'],
};

/** The flag emoji for a country code (phones draw these well). */
export const flag = (code?: string | null) =>
  code && /^[A-Z]{2}$/.test(code) ? String.fromCodePoint(...[...code].map((ch) => 0x1f1e6 + ch.charCodeAt(0) - 65)) : '🌍';

type Saved = { code: string | null; how: 'gps' | 'manual'; at: number };
const REFRESH_MS = 7 * 24 * 3600e3;

/* ------------------------------------------------------------ location */

/** expo-location is only in builds that include it; older builds simply offer the list. */
function locationModule() {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- optional native module
    return require('expo-location') as typeof import('expo-location');
  } catch { return null; }
}

export class LocationError extends Error {
  constructor(public reason: 'unavailable' | 'denied' | 'blocked' | 'failed') { super(reason); }
}

export const locationMessage = (e: unknown) => {
  const r = e instanceof LocationError ? e.reason : 'failed';
  return r === 'denied' ? tr('Goobta lama oggolaan. Dooro dalkaaga liiska.', 'Location wasn’t allowed. Choose your country from the list.')
    : r === 'blocked' ? tr('Goobta waa laga xiray app-kan. Ka fur Settings, ama dooro dalkaaga liiska.', 'Location is turned off for this app. Turn it on in Settings, or choose your country from the list.')
    : r === 'unavailable' ? tr('Nooca app-kan goob ma bixiyo. Dooro dalkaaga liiska.', 'This version of the app can’t use location. Choose your country from the list.')
    : tr('Goobta lama helin hadda. Dooro dalkaaga liiska.', 'Couldn’t find your location right now. Choose your country from the list.');
};

let shapes: Shapes | null = null;

/** Where is the phone? Approximate location → a country code (null = a country we don't list). */
export async function locateCountry(ask: boolean): Promise<string | null> {
  const L = locationModule();
  if (!L) throw new LocationError('unavailable');
  let perm = await L.getForegroundPermissionsAsync();
  if (!perm.granted && ask && perm.canAskAgain) perm = await L.requestForegroundPermissionsAsync();
  if (!perm.granted) throw new LocationError(perm.canAskAgain ? 'denied' : 'blocked');
  const timeout = new Promise<never>((_, no) => setTimeout(() => no(new LocationError('failed')), 15000));
  const pos = (await L.getLastKnownPositionAsync({ maxAge: 6 * 3600e3 }).catch(() => null))
    || await Promise.race([L.getCurrentPositionAsync({ accuracy: L.Accuracy.Low }), timeout]);
  shapes ||= require('@/assets/geo/countries.json') as Shapes;   // ~300 KB: read only when needed
  return countryAt(shapes, pos.coords.latitude, pos.coords.longitude);
}

/* ------------------------------------------------------------- context */

type Ctx = {
  /** The chosen country's code, or null (not chosen yet, or a country we don't list). */
  code: string | null;
  /** Chosen (by location or by hand), even as "another country". */
  settled: boolean;
  how: 'gps' | 'manual' | null;
  countries: Country[];
  info: Country | null;
  setCountry: (code: string | null, how?: 'gps' | 'manual') => void;
  /** Ask the phone where it is; resolves to the code (or null), rejects with a LocationError. */
  detect: () => Promise<string | null>;
};

const CountryCtx = createContext<Ctx | null>(null);

export function CountryProvider({ children }: { children: ReactNode }) {
  const [saved, setSaved] = useState<Saved | null>(() => getPref<Saved | null>('country', null));
  const [countries, setCountries] = useState<Country[]>([]);

  useEffect(() => {
    let alive = true;
    supabase.from('countries').select('*').eq('is_active', true).order('sort').then(({ data }) => {
      if (alive && data?.length) setCountries(data as Country[]);
    });
    return () => { alive = false; };
  }, []);

  const setCountry = useCallback((code: string | null, how: 'gps' | 'manual' = 'manual') => {
    const s: Saved = { code: code && (FALLBACK[code] || countries.some((c) => c.code === code)) ? code : null, how, at: Date.now() };
    setPref('country', s);
    setSaved(s);
  }, [countries]);

  const detect = useCallback(async () => {
    const code = await locateCountry(true);
    setCountry(code, 'gps');
    return code;
  }, [setCountry]);

  // Quietly: if location is already allowed, use it (first time, or weekly for people who travel).
  useEffect(() => {
    const stale = !saved || (saved.how === 'gps' && Date.now() - saved.at > REFRESH_MS);
    if (!stale) return;
    locateCountry(false).then((c) => setCountry(c, 'gps')).catch(() => { /* ask on the home screen instead */ });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- once per launch

  const value = useMemo<Ctx>(() => ({
    code: saved?.code ?? null,
    settled: !!saved,
    how: saved?.how ?? null,
    countries,
    info: countries.find((c) => c.code === saved?.code) ?? null,
    setCountry,
    detect,
  }), [saved, countries, setCountry, detect]);

  return <CountryCtx.Provider value={value}>{children}</CountryCtx.Provider>;
}

export function useCountry() {
  const c = useContext(CountryCtx);
  if (!c) throw new Error('useCountry outside CountryProvider');
  return c;
}

/* ------------------------------------------------------------- helpers */

export const nameOf = (code: string | null | undefined, list: Country[] = []) => {
  if (!code) return tr('Dal kale', 'Another country');
  const c = list.find((x) => x.code === code);
  return (currentLang() === 'en' ? c?.name_en : c?.name) || FALLBACK[code]?.[0] || code;
};

export const dialOf = (code: string | null | undefined, list: Country[] = []) =>
  (code ? list.find((c) => c.code === code)?.dial_code || FALLBACK[code]?.[1] : null) || '252';

/** Rows of my country first, then rows for everyone (no country), then the rest — order kept within each. */
export function mineFirst<T extends { country?: string | null }>(rows: T[], code: string | null): T[] {
  if (!code) return rows;
  const rank = (r: T) => (r.country === code ? 0 : r.country == null ? 1 : 2);
  return rows.map((r, i) => [r, i] as const).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(([r]) => r);
}

export const phoneHint = (code: string | null, list: Country[] = []) => {
  const d = dialOf(code, list);
  return ({ 252: '61 xxx xxxx', 254: '+254 7xx xxx xxx', 44: '+44 7xxx xxxxxx', 1: '+1 xxx xxx xxxx', 46: '+46 7x xxx xx xx' } as Record<string, string>)[d] || `+${d} …`;
};

export type Contact = {
  phone: string | null; whatsapp: string | null; email: string | null; address: string | null; contact_name: string | null;
  methods: PayMethod[]; payment_note: string | null;
  /** True when the country has its own ways to give (not head office's). */
  local: boolean;
};

/** Head office's details with the country's on top; a country's empty fields fall back. */
export function contactFor(org: Org | null, c: Country | null): Contact {
  const hq: PayMethod[] = org ? ([
    ['mobile', 'EVC Plus', org.evc_number], ['mobile', 'Zaad', org.zaad_number], ['mobile', 'Sahal', org.sahal_number],
    ['mobile', 'eDahab', org.edahab_number], ['hawala', 'Xawaalad', org.hawala_details], ['bank', 'Bangi', org.bank_details],
  ] as const).filter(([, , v]) => v && String(v).trim()).map(([kind, name, details]) => ({ kind, name, details: String(details) })) : [];
  const own = (c?.payment_methods || []).filter((m) => m?.name && m?.details);
  return {
    phone: c?.phone || c?.whatsapp || org?.phone || null,
    whatsapp: c?.whatsapp || c?.phone || org?.whatsapp || null,
    email: c?.email || org?.email || null,
    address: c?.address || org?.address || null,
    contact_name: c?.contact_name || null,
    methods: own.length ? own : hq,
    payment_note: own.length ? c?.payment_note || null : org?.payment_note || null,
    local: own.length > 0,
  };
}
