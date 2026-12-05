/**
 * Fiqi Group — design tokens: clean and native.
 *
 * After review: no boxes, no green across the app. What the best-designed
 * apps share (Airbnb, Instagram, WhatsApp): a white page, near-black text,
 * the phone's own font, content separated by space and thin lines rather
 * than cards, and photographs supplying the colour. Buttons are black.
 * The Fiqi green appears only in the logo; the chat uses WhatsApp's own
 * accents (WA below) so it reads like WhatsApp.
 *
 * Text colours meet WCAG AA on white.
 *
 * Dark mode (follows the phone, or Akoonkayga → Luqadda iyo muuqaalka) keeps the same idea
 * inverted: a near-black page, near-white text, and white buttons with black text. Anything
 * drawn on a button or a selected chip uses `onPri`, so it flips with it.
 */
import { Platform } from 'react-native';

import { currentScheme } from '@/lib/appearance';

const light = {
  bg: '#FFFFFF',
  surface: '#FFFFFF',
  surface2: '#F4F4F5',   // inputs, chips, soft fills
  surface3: '#E8E8EB',   // progress track, skeletons
  line: '#EEEEF0',       // thin dividers
  line2: '#DEDEE2',
  ink: '#0A0A0B',
  ink2: '#3F3F46',
  muted: '#63636B',     // 5.4:1 on surface2, 5.9:1 on white (WCAG AA)
  pri: '#0A0A0B',        // primary action: black
  pri2: '#0A0A0B',       // emphasis text
  priBright: '#0A0A0B',  // progress fill
  priDeep: '#000000',
  priSoft: '#F4F4F5',
  priTint: '#F4F4F5',
  gold: '#8A5A00',
  goldBright: '#F5B700',
  goldDeep: '#C99400',
  goldSoft: '#FFF6DB',
  bad: '#C8261C',
  badBright: '#E5484D',
  badSoft: '#FDECEC',
  warn: '#8A5A00',
  warnSoft: '#FFF6DB',
  ok: '#3F3F46',
  onPri: '#FFFFFF',
  onPri2: 'rgba(255,255,255,0.75)', // secondary text on a button or selected chip
  faint: '#A1A1AA',      // tracks, inactive bars
  unpaid: '#F2B8BC',     // a month not paid (members)
  series: ['#0A0A0B', '#52525B', '#A1A1AA', '#D4D4D8', '#E4E4E7'] as readonly string[], // chart parts, strongest first
  scrim: 'rgba(0,0,0,0.4)',
  shadow: '#000000',
};

const dark: typeof light = {
  bg: '#0A0A0B',
  surface: '#141416',
  surface2: '#1E1E21',
  surface3: '#2B2B2F',
  line: '#1F1F23',
  line2: '#303035',
  ink: '#F4F4F5',
  ink2: '#D4D4D8',
  muted: '#A1A1AA',     // 7.9:1 on bg, 6.4:1 on surface2
  pri: '#F4F4F5',        // primary action: white
  pri2: '#F4F4F5',
  priBright: '#F4F4F5',
  priDeep: '#FFFFFF',
  priSoft: '#1E1E21',
  priTint: '#1E1E21',
  gold: '#F2C14E',
  goldBright: '#F5B700',
  goldDeep: '#C99400',
  goldSoft: '#2B2310',
  bad: '#F87171',
  badBright: '#E5484D',
  badSoft: '#2A1415',
  warn: '#F2C14E',
  warnSoft: '#2B2310',
  ok: '#D4D4D8',
  onPri: '#0A0A0B',
  onPri2: 'rgba(10,10,11,0.7)',
  faint: '#52525B',
  unpaid: '#5C2326',
  series: ['#F4F4F5', '#A1A1AA', '#71717A', '#52525B', '#3F3F46'],
  scrim: 'rgba(0,0,0,0.6)',
  shadow: '#000000',
};

export const Colors = { light, dark };
export type Palette = typeof light;

/** The brand mark's green — the logo only. */
export const Brand = { green: '#0B6B3A' };

/** WhatsApp's chat conventions, used inside Wada-hadal only — light and dark, as WhatsApp has them. */
const WA_LIGHT = {
  accent: '#1DAB61',      // send button, new-chat button, unread badge
  accentText: '#15603E',  // active filter chip text
  chipOn: '#D8FDD2',      // active filter chip
  outgoing: '#D9FDD3',    // my bubbles
  incoming: '#FFFFFF',
  wallpaper: '#EFEAE2',
  ticks: '#53BDEB',       // read
  meta: '#667781',        // times, secondary text
  system: '#FFEECD',      // system notes
  header: '#FFFFFF',
  text: '#111B21',        // names, messages
  icon: '#54656F',        // icons, system-note text
  chip: '#F0F2F5',        // search box, filter chips
  pressed: '#F5F6F6',
  avatar: '#DFE5E7',      // an avatar with no photo
  avatarIcon: '#FFFFFF',
  surface: '#FFFFFF',     // lists, sheets
  line: '#DEDEE2',
};
const WA_DARK: typeof WA_LIGHT = {
  accent: '#00A884', accentText: '#00A884', chipOn: '#0A332C', outgoing: '#005C4B', incoming: '#202C33',
  wallpaper: '#0B141A', ticks: '#53BDEB', meta: '#8696A0', system: '#182229', header: '#111B21',
  text: '#E9EDEF', icon: '#AEBAC1', chip: '#202C33', pressed: '#202C33', avatar: '#6A7175', avatarIcon: '#CFD4D6',
  surface: '#111B21', line: '#222D34',
};
/** Read at render time, so it follows light/dark (the screens are drawn again when it changes). */
export const WA: typeof WA_LIGHT = new Proxy(WA_LIGHT, {
  get: (_, k: string) => (currentScheme() === 'dark' ? WA_DARK : WA_LIGHT)[k as keyof typeof WA_LIGHT],
});

/** Kept for older call sites: all neutral. */
export const Gradients = {
  emerald: ['#0A0A0B', '#0A0A0B'] as const,
  forest: ['#0A0A0B', '#0A0A0B'] as const,
  saffron: ['#0A0A0B', '#0A0A0B'] as const,
  coral: ['#0A0A0B', '#0A0A0B'] as const,
  violet: ['#0A0A0B', '#0A0A0B'] as const,
  sky: ['#0A0A0B', '#0A0A0B'] as const,
  night: ['#0A0A0B', '#0A0A0B'] as const,
};

/** Categories are words with an icon, not colours. */
const NEUTRAL = { c: '#0A0A0B', edge: '#0A0A0B', soft: '#F4F4F5', g: ['#0A0A0B', '#0A0A0B'] as const };
export const CategoryColor: Record<string, { c: string; edge: string; soft: string; g: readonly [string, string] }> = { Kale: NEUTRAL };
export const catColor = (_cat?: string | null) => NEUTRAL;

/** The phone's own font everywhere (San Francisco / Roboto); weights do the work. */
const SYS = Platform.select({ ios: 'System', android: 'sans-serif', default: 'system-ui' }) as string;
export const Fonts = {
  black: SYS, heavy: SYS, bold: SYS, semi: SYS,
  serif: SYS, serifMed: SYS, serifBook: SYS, serifItalic: SYS,
  sans: SYS,
  mono: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'ui-monospace' }) as string,
};

export const Space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 32, huge: 48 } as const;
export const Radius = { sm: 8, md: 12, lg: 16, xl: 20, pill: 999 } as const;
/** No pressable edges any more. */
export const Edge = 0;
export const MaxWidth = 640;
export const Motion = { fast: 120, base: 200, slow: 400 } as const;
