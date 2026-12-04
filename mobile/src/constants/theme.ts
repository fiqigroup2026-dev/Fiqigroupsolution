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
 */
import { Platform } from 'react-native';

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
  scrim: 'rgba(0,0,0,0.4)',
  shadow: '#000000',
};

export const Colors = { light, dark: light };
export type Palette = typeof light;

/** The brand mark's green — the logo only. */
export const Brand = { green: '#0B6B3A' };

/** WhatsApp's chat conventions, used inside Wada-hadal only. */
export const WA = {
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
};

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
