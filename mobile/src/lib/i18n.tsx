/**
 * Two languages: Somali (the default) and English, for the diaspora and for
 * young people who read English more easily.
 *
 * Strings are written in place as pairs — tr('Bixi deeq', 'Give') — rather
 * than as keys in a dictionary: with two languages the Somali text stays
 * where it is read, and nothing can go missing. The choice is kept on the
 * phone (Aniga → Luqadda). Messages that come from the server (database
 * errors, receipts) stay in Somali.
 *
 * Screens call the plain function tr(so, en). Changing the language rebuilds
 * the screen stack (LangKey in app/_layout.tsx), so every screen renders
 * again in the new language — no hook needed in each component.
 */
import { createContext, Fragment, type ReactNode, useCallback, useContext, useMemo, useState } from 'react';

import { getPref, setPref } from './prefs';

export type Lang = 'so' | 'en';

type Ctx = {
  lang: Lang;
  setLang: (l: Lang) => void;
  /** Somali text, English text → the one for the chosen language. */
  tr: (so: string, en: string) => string;
};

/** Read outside React (helpers, notifications): the saved choice. */
export const currentLang = (): Lang => (getPref<Lang>('lang', 'so') === 'en' ? 'en' : 'so');

let LANG: Lang = currentLang();
/** Somali text, English text → the one for the chosen language. */
export const tr = (so: string, en: string) => (LANG === 'en' ? en : so);

const LangCtx = createContext<Ctx>({ lang: 'so', setLang: () => {}, tr: (so) => so });

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, set] = useState<Lang>(currentLang);
  const setLang = useCallback((l: Lang) => { setPref('lang', l); LANG = l; set(l); }, []);
  const value = useMemo<Ctx>(() => ({ lang, setLang, tr: (so, en) => (lang === 'en' ? en : so) }), [lang, setLang]);
  return <LangCtx.Provider value={value}>{children}</LangCtx.Provider>;
}

export const useLang = () => useContext(LangCtx);

/** Renders its children again from scratch when the language changes (wrap the screen stack). */
export function LangKey({ children }: { children: ReactNode }) {
  const { lang } = useContext(LangCtx);
  return <Fragment key={lang}>{children}</Fragment>;
}
/** The usual hook: const tr = useTr(); tr('Soo gal', 'Sign in'). */
export const useTr = () => useContext(LangCtx).tr;

/* ------------------------------------------------------- dates, times */

const SO_MONTHS = ['Jan', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Lul', 'Ogo', 'Sep', 'Okt', 'Nof', 'Dis'];
const EN_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const SO_DAYS = ['Axad', 'Isniin', 'Talaado', 'Arbaco', 'Khamiis', 'Jimce', 'Sabti'];
const EN_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const asDate = (iso: string) => new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);

export function fmtDate(iso: string | null | undefined, lang: Lang = currentLang()) {
  if (!iso) return '—';
  const d = asDate(iso);
  return `${d.getDate()} ${(lang === 'en' ? EN_MONTHS : SO_MONTHS)[d.getMonth()]} ${d.getFullYear()}`;
}

/** "Sabti 6 Dis · 16:00" / "Sat 6 Dec · 16:00" in the phone's own time zone. */
export function fmtWhen(iso: string, lang: Lang = currentLang()) {
  const d = asDate(iso);
  const day = (lang === 'en' ? EN_DAYS : SO_DAYS)[d.getDay()];
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return `${day} ${d.getDate()} ${(lang === 'en' ? EN_MONTHS : SO_MONTHS)[d.getMonth()]} · ${hm}`;
}

export function fmtAgo(iso: string | null | undefined, lang: Lang = currentLang()) {
  if (!iso) return '';
  const s = (Date.now() - asDate(iso).getTime()) / 1000;
  const en = lang === 'en';
  if (s < 60) return en ? 'Just now' : 'Hadda';
  if (s < 3600) { const m = Math.floor(s / 60); return en ? `${m} min ago` : `${m} daqiiqo ka hor`; }
  if (s < 86400) { const h = Math.floor(s / 3600); return en ? `${h} h ago` : `${h} saac ka hor`; }
  const d = Math.floor(s / 86400);
  if (d === 1) return en ? 'Yesterday' : 'Shalay';
  if (d < 30) return en ? `${d} days ago` : `${d} maalmood ka hor`;
  return fmtDate(iso, lang);
}

/** "in 3 days" / "3 maalmood kadib", for things still to come. */
export function fmtUntil(iso: string, lang: Lang = currentLang()) {
  const s = (asDate(iso).getTime() - Date.now()) / 1000;
  const en = lang === 'en';
  if (s <= 0) return en ? 'Now' : 'Hadda';
  if (s < 3600) { const m = Math.max(1, Math.round(s / 60)); return en ? `in ${m} min` : `${m} daqiiqo kadib`; }
  if (s < 86400) { const h = Math.round(s / 3600); return en ? `in ${h} h` : `${h} saac kadib`; }
  const d = Math.round(s / 86400);
  if (d === 1) return en ? 'Tomorrow' : 'Berri';
  return en ? `in ${d} days` : `${d} maalmood kadib`;
}
