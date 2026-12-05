/**
 * Light or dark. By default the app follows the phone; Luqadda iyo muuqaalka lets a person
 * fix it to light or dark (kept on the phone, like the language).
 *
 * useTheme() (ui/kit) reads the scheme from here, so a change from the phone (dark at sunset)
 * simply redraws what is on screen — nothing is closed. When the person changes it by hand,
 * AppearanceKey also draws the screens again from scratch (as LangKey does for the language),
 * so colours read outside React (WA in constants/theme) are fresh everywhere.
 */
import { createContext, Fragment, type ReactNode, useCallback, useContext, useMemo, useState } from 'react';
import { Appearance as RNAppearance, useColorScheme } from 'react-native';

import { getPref, setPref } from './prefs';

export type Appearance = 'system' | 'light' | 'dark';
export type Scheme = 'light' | 'dark';

/** The person's choice, read once from the phone and then kept here (only setAppearance changes it). */
let CHOICE: Appearance | null = null;
const choice = (): Appearance => {
  if (CHOICE === null) {
    const a = getPref<Appearance>('appearance', 'system');
    CHOICE = a === 'light' || a === 'dark' ? a : 'system';
  }
  return CHOICE;
};
/** The scheme in use right now, for code outside React (cheap: no storage read after the first). */
export const currentScheme = (): Scheme => {
  const a = choice();
  return a === 'system' ? (RNAppearance.getColorScheme() === 'dark' ? 'dark' : 'light') : a;
};

type Ctx = { appearance: Appearance; scheme: Scheme; setAppearance: (a: Appearance) => void; epoch: number };
const AppearanceCtx = createContext<Ctx>({ appearance: 'system', scheme: 'light', setAppearance: () => {}, epoch: 0 });

export function AppearanceProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const [appearance, set] = useState<Appearance>(choice);
  const [epoch, setEpoch] = useState(0);
  const scheme: Scheme = appearance === 'system' ? (system === 'dark' ? 'dark' : 'light') : appearance;
  const setAppearance = useCallback((a: Appearance) => { CHOICE = a; setPref('appearance', a); set(a); setEpoch((e) => e + 1); }, []);
  const value = useMemo(() => ({ appearance, scheme, setAppearance, epoch }), [appearance, scheme, setAppearance, epoch]);
  return <AppearanceCtx.Provider value={value}>{children}</AppearanceCtx.Provider>;
}

export const useAppearance = () => useContext(AppearanceCtx);
export const useScheme = () => useContext(AppearanceCtx).scheme;

/** Draws its children again from scratch when the person changes light/dark by hand (wrap the screen stack). */
export function AppearanceKey({ children }: { children: ReactNode }) {
  const { epoch } = useContext(AppearanceCtx);
  return <Fragment key={epoch}>{children}</Fragment>;
}
