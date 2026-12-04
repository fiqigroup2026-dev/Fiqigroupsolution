/**
 * The Fiqi Group UI kit — clean and native.
 *
 * No boxes: content sits on the white page, separated by space and thin
 * lines. Black buttons, grey-filled inputs and chips, the phone's own font.
 * Pressing anything dims it slightly (no bounces, no edges). Every screen is
 * built from these pieces, so the app reads as one thing.
 */
import * as Haptics from 'expo-haptics';
import { useScrollToTop } from 'expo-router';
import { type ReactNode, useEffect, useRef } from 'react';
import {
  ActivityIndicator, FlatList, type ListRenderItemInfo, Platform, Pressable, RefreshControl, ScrollView, type ScrollViewInstance, StyleSheet, Text, TextInput,
  type TextInputProps, type TextStyle, View, type ViewStyle,
} from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Colors, MaxWidth, Radius, Space, type Palette } from '@/constants/theme';
import { useScheme } from '@/lib/appearance';
import { initials } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { Icon, type IconName } from './icon';

const LIGHT = { ...Colors.light, dark: false };
const DARK = { ...Colors.dark, dark: true };
/** The palette in use: the phone's light/dark setting, unless the person chose one (lib/appearance). */
export function useTheme(): Palette & { dark: boolean } {
  return useScheme() === 'dark' ? DARK : LIGHT;
}

export const tap = (kind: 'light' | 'medium' | 'success' | 'warning' = 'light') => {
  if (Platform.OS === 'web') return;
  if (kind === 'success') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  else if (kind === 'warning') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
  else Haptics.impactAsync(kind === 'medium' ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light).catch(() => {});
};

export const hair = StyleSheet.hairlineWidth;

/* ------------------------------------------------------------ pressable */
/**
 * A pressable block that dims when pressed. (The name and the colour/edge
 * props are kept for older call sites; there are no edges or borders now.)
 */
export function Tactile({ children, onPress, color, radius = Radius.lg, style, inner, disabled, label, role = 'button', haptic = 'light' }: {
  children: ReactNode; onPress?: () => void; color?: string; edge?: string; border?: string; radius?: number; style?: ViewStyle | ViewStyle[];
  inner?: ViewStyle; disabled?: boolean; label?: string; role?: 'button' | 'link' | 'tab' | 'checkbox'; haptic?: 'light' | 'medium' | 'success'; depth?: number;
}) {
  return (
    <Pressable accessibilityRole={role} accessibilityLabel={label} disabled={disabled || !onPress}
      onPress={() => { tap(haptic); onPress?.(); }}
      style={({ pressed }) => [{ opacity: disabled ? 0.45 : pressed ? 0.7 : 1 }, style as ViewStyle]}>
      <View style={[{ backgroundColor: color === '#FFFFFF' || !color ? 'transparent' : color, borderRadius: radius, overflow: 'hidden' }, inner]}>
        {children}
      </View>
    </Pressable>
  );
}

/* ---------------------------------------------------------------- text */
type TxtVariant = 'display' | 'h1' | 'h2' | 'h3' | 'body' | 'bodyStrong' | 'small' | 'label' | 'eyebrow' | 'num' | 'numBig' | 'lede' | 'quote';
export function Txt({ v = 'body', color, style, children, numberOfLines, center }: {
  v?: TxtVariant; color?: string; style?: TextStyle | TextStyle[]; children: ReactNode; numberOfLines?: number; center?: boolean;
}) {
  const t = useTheme();
  const base: Record<TxtVariant, TextStyle> = {
    display: { fontSize: 30, lineHeight: 36, fontWeight: '700', letterSpacing: -0.6, color: t.ink },
    h1: { fontSize: 24, lineHeight: 30, fontWeight: '700', letterSpacing: -0.4, color: t.ink },
    h2: { fontSize: 20, lineHeight: 26, fontWeight: '700', letterSpacing: -0.3, color: t.ink },
    h3: { fontSize: 16, lineHeight: 21, fontWeight: '600', color: t.ink },
    lede: { fontSize: 17, lineHeight: 25, color: t.ink2 },
    quote: { fontSize: 16, lineHeight: 24, fontStyle: 'italic', color: t.ink },
    body: { fontSize: 15.5, lineHeight: 23, color: t.ink2 },
    bodyStrong: { fontSize: 15.5, lineHeight: 22, fontWeight: '600', color: t.ink },
    small: { fontSize: 13.5, lineHeight: 19, color: t.muted },
    label: { fontSize: 14, lineHeight: 19, fontWeight: '500', color: t.ink2 },
    eyebrow: { fontSize: 13, lineHeight: 17, fontWeight: '600', color: t.muted },
    num: { fontSize: 16, fontWeight: '600', color: t.ink, fontVariant: ['tabular-nums'] },
    numBig: { fontSize: 36, lineHeight: 42, fontWeight: '700', letterSpacing: -0.8, color: t.ink, fontVariant: ['tabular-nums'] },
  };
  return (
    <Text numberOfLines={numberOfLines} style={[base[v], color ? { color } : null, center ? { textAlign: 'center' } : null, style as TextStyle]}>
      {children}
    </Text>
  );
}

/* -------------------------------------------------------------- button */
type BtnKind = 'primary' | 'secondary' | 'ghost' | 'danger' | 'gold';
/** primary: black · secondary: light grey · ghost: words only · danger: red. ('gold' = primary, kept for old call sites.) */
export function Button({ title, onPress, kind = 'primary', icon, loading, disabled, small, style, full = true, haptic = 'light' }: {
  title: string; onPress?: () => void; kind?: BtnKind; icon?: IconName; loading?: boolean; disabled?: boolean; small?: boolean;
  style?: ViewStyle; full?: boolean; haptic?: 'light' | 'medium' | 'success';
}) {
  const t = useTheme();
  const look = {
    primary: { bg: t.pri, fg: t.onPri },
    gold: { bg: t.pri, fg: t.onPri },
    secondary: { bg: t.surface2, fg: t.ink },
    danger: { bg: t.badSoft, fg: t.bad },
    ghost: { bg: 'transparent', fg: t.ink },
  }[kind];
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} disabled={disabled || loading} onPress={() => { tap(haptic); onPress?.(); }}
      style={({ pressed }) => [full ? { alignSelf: 'stretch' } : { alignSelf: 'flex-start' }, st.btn, small && st.btnSmall,
        { backgroundColor: look.bg, opacity: disabled ? 0.4 : pressed ? 0.75 : 1, paddingHorizontal: kind === 'ghost' ? 4 : small ? 16 : 22 }, style]}>
      {loading ? <ActivityIndicator color={look.fg} /> : icon ? <Icon name={icon} size={small ? 17 : 19} color={look.fg} width={1.9} /> : null}
      <Text style={[st.btnText, small && { fontSize: 15 }, { color: look.fg }]} numberOfLines={1}>{title}</Text>
    </Pressable>
  );
}

/* ---------------------------------------------------------------- card */
/** Not a box any more: a group of content with vertical breathing room. Pressable groups dim. */
export function Card({ children, style, pad = Space.lg, onPress }: { children: ReactNode; style?: ViewStyle | ViewStyle[]; pad?: number; onPress?: () => void; elevated?: boolean }) {
  const box: ViewStyle = { paddingVertical: pad / 2 };
  if (!onPress) return <View style={[box, style as ViewStyle]}>{children}</View>;
  return (
    <Pressable accessibilityRole="button" onPress={() => { tap(); onPress(); }} style={({ pressed }) => [box, style as ViewStyle, { opacity: pressed ? 0.7 : 1 }]}>
      {children}
    </Pressable>
  );
}

/* ----------------------------------------------------------------- tag */
export function Tag({ text, tone = 'mute' }: { text: string; tone?: 'ok' | 'warn' | 'bad' | 'info' | 'mute' | 'gold' }) {
  const t = useTheme();
  const c = { ok: [t.surface2, t.ink], warn: [t.warnSoft, t.warn], bad: [t.badSoft, t.bad], info: [t.surface2, t.ink2], mute: [t.surface2, t.muted], gold: [t.goldSoft, t.gold] }[tone];
  return (
    <View style={{ alignSelf: 'flex-start', paddingHorizontal: 9, paddingVertical: 3, borderRadius: Radius.pill, backgroundColor: c[0] }}>
      <Text style={{ fontSize: 12.5, fontWeight: '600', color: c[1] }}>{text}</Text>
    </View>
  );
}

/* ------------------------------------------------------- progress bar */
export function Progress({ pct, height = 6, tone }: { pct: number; height?: number; tone?: string }) {
  const t = useTheme();
  const target = Math.max(2, Math.min(100, pct));
  const w = useSharedValue(target);
  useEffect(() => { w.set(withTiming(target, { duration: 500, easing: Easing.out(Easing.cubic) })); }, [target, w]);
  const anim = useAnimatedStyle(() => ({ width: `${w.get()}%` }));
  return (
    <View style={{ height, borderRadius: height / 2, backgroundColor: t.surface3, overflow: 'hidden' }}
      accessibilityRole="progressbar" accessibilityLabel={tr(`${Math.round(pct)}% yoolka`, `${Math.round(pct)}% of the goal`)} accessibilityValue={{ min: 0, max: 100, now: Math.round(pct) }}>
      <Animated.View style={[{ height: '100%', borderRadius: height / 2, backgroundColor: tone || t.priBright }, anim]} />
    </View>
  );
}

/* -------------------------------------------------------------- skeleton */
export function Skeleton({ h = 16, w = '100%', r = Radius.md, style }: { h?: number; w?: number | `${number}%`; r?: number; style?: ViewStyle }) {
  const t = useTheme();
  const o = useSharedValue(0.6);
  useEffect(() => { o.set(withRepeat(withSequence(withTiming(1, { duration: 700 }), withTiming(0.6, { duration: 700 })), -1)); }, [o]);
  const anim = useAnimatedStyle(() => ({ opacity: o.get() }));
  return <Animated.View style={[{ height: h, width: w, borderRadius: r, backgroundColor: t.surface2 }, anim, style]} />;
}

/* ---------------------------------------------------------------- field */
export function Field({ label, hint, optional, error, multiline, style, ...rest }: TextInputProps & { label: string; hint?: string; optional?: boolean; error?: string | null }) {
  const t = useTheme();
  return (
    <View style={{ gap: 7 }}>
      <Text style={{ fontSize: 14, fontWeight: '600', color: t.ink }}>
        {label}{optional ? <Text style={{ fontWeight: '400', color: t.muted }}>  ({tr('ikhtiyaari', 'optional')})</Text> : null}
      </Text>
      <TextInput placeholderTextColor={t.muted} multiline={multiline} accessibilityLabel={optional ? `${label} (${tr('ikhtiyaari', 'optional')})` : label} accessibilityHint={hint || undefined}
        style={[{ minHeight: multiline ? 116 : 50, borderRadius: Radius.md, borderWidth: error ? 1.5 : 0, borderColor: t.bad,
          backgroundColor: t.surface2, color: t.ink, fontSize: 16.5, paddingHorizontal: 15, paddingVertical: multiline ? 12 : 0,
          textAlignVertical: multiline ? 'top' : 'center' }, style as TextStyle]}
        {...rest} />
      {error ? <Text style={{ fontSize: 13, color: t.bad }}>{error}</Text> : hint ? <Text style={{ fontSize: 13, lineHeight: 18, color: t.muted }}>{hint}</Text> : null}
    </View>
  );
}

/* --------------------------------------------------------------- choices */
/** Filter chips: grey pills, the chosen one black. */
export function Segmented<T extends string>({ options, value, onChange }: { options: [T, string][]; value: T; onChange: (v: T) => void }) {
  const t = useTheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} accessibilityRole="tablist">
      {options.map(([v, l]) => {
        const on = v === value;
        return (
          <Pressable key={v} accessibilityRole="tab" aria-selected={on} onPress={() => { tap(); onChange(v); }}
            style={({ pressed }) => ({ height: 36, paddingHorizontal: 15, borderRadius: Radius.pill, alignItems: 'center', justifyContent: 'center',
              backgroundColor: on ? t.ink : t.surface2, opacity: pressed ? 0.75 : 1 })}>
            <Text numberOfLines={1} style={{ fontSize: 14, fontWeight: on ? '600' : '500', color: on ? t.onPri : t.ink2 }}>{l}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function Chip({ label, on, onPress, icon }: { label: string; on: boolean; onPress: () => void; icon?: IconName }) {
  const t = useTheme();
  return (
    <Pressable accessibilityRole="checkbox" aria-checked={on} onPress={() => { tap(); onPress(); }}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 7, height: 38, paddingHorizontal: 15, borderRadius: Radius.pill,
        backgroundColor: on ? t.ink : t.surface2, opacity: pressed ? 0.75 : 1 })}>
      {icon ? <Icon name={on ? 'check' : icon} size={15} color={on ? t.onPri : t.ink2} width={2} /> : null}
      <Text style={{ fontSize: 14.5, fontWeight: '500', color: on ? t.onPri : t.ink2 }}>{label}</Text>
    </Pressable>
  );
}

export function Check({ label, value, onChange }: { label: ReactNode; value: boolean; onChange: (v: boolean) => void }) {
  const t = useTheme();
  return (
    <Pressable accessibilityRole="checkbox" aria-checked={value} onPress={() => { tap(); onChange(!value); }}
      style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start', paddingVertical: 4 }}>
      <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: value ? 0 : 1.5, borderColor: t.line2, backgroundColor: value ? t.ink : t.surface,
        alignItems: 'center', justifyContent: 'center', marginTop: 1 }}>
        {value ? <Icon name="check" size={14} color={t.onPri} width={2.6} /> : null}
      </View>
      <Text style={{ flex: 1, fontSize: 15.5, lineHeight: 22, color: t.ink2 }}>{label}</Text>
    </Pressable>
  );
}

/* --------------------------------------------------------------- avatar */
/** Initials on soft, distinct tints (like a contact list), never brand colours. */
const AVATAR = [['#E8EEF9', '#2B4C7E'], ['#F6E9E4', '#7A3B26'], ['#E9F3EC', '#2F5E3F'], ['#F3EAF6', '#5E3470'], ['#F6F0DF', '#6B5317'], ['#E6F2F4', '#245860']];
export function Avatar({ name, anon, size = 40 }: { name?: string | null; anon?: boolean; size?: number }) {
  const t = useTheme();
  const [bg, fg] = AVATAR[(name || '?').split('').reduce((s, ch) => s + ch.charCodeAt(0), 0) % AVATAR.length];
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: anon ? t.surface2 : bg, alignItems: 'center', justifyContent: 'center' }}>
      {anon ? <Icon name="user" size={size * 0.46} color={t.muted} /> : <Text style={{ fontWeight: '600', fontSize: size * 0.38, color: fg }}>{initials(name)}</Text>}
    </View>
  );
}

/** An icon in a soft grey circle (used sparingly). */
export function IconTile({ icon, size = 44, color, edge }: { icon: IconName; cat?: string; size?: number; color?: string; edge?: string }) {
  const t = useTheme();
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color || t.surface2, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={icon} size={size * 0.46} color={edge || t.ink} width={1.8} />
    </View>
  );
}

/* --------------------------------------------------------------- layout */
export function Screen({ children, refreshing, onRefresh, pad = true, top = false, footer }: {
  children: ReactNode; refreshing?: boolean; onRefresh?: () => void; pad?: boolean; top?: boolean; footer?: ReactNode;
}) {
  const t = useTheme();
  const ins = useSafeAreaInsets();
  const ref = useRef<ScrollViewInstance>(null);
  useScrollToTop(ref); // tapping the tab you are on brings you back to the top
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView
        ref={ref}
        contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
        refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={t.muted} colors={[t.ink]} /> : undefined}
        contentContainerStyle={{ paddingTop: top ? ins.top + Space.md : 0, paddingBottom: Space.huge + (footer ? 80 : 0) }}>
        <View style={{ width: '100%', maxWidth: MaxWidth, alignSelf: 'center', paddingHorizontal: pad ? Space.xl : 0, gap: Space.xl }}>
          {children}
        </View>
      </ScrollView>
      {footer}
    </View>
  );
}

/**
 * Screen, for long lists (a feed): only the rows on or near the screen are
 * drawn, so it keeps scrolling smoothly on modest phones however much is
 * loaded. Same margins, width and pull-to-refresh as Screen. `onEnd` asks
 * for older rows as the person nears the bottom.
 * (Settings per reactnative.dev/docs/optimizing-flatlist-configuration:
 * tall rows, so few per batch and a smaller window.)
 */
export function ListScreen<T>({ data, keyOf, row, header, empty, end, refreshing, onRefresh, onEnd, top = false }: {
  data: readonly T[]; keyOf: (item: T) => string; row: (item: T, index: number) => ReactNode;
  header?: ReactNode; empty?: ReactNode; end?: ReactNode; refreshing?: boolean; onRefresh?: () => void; onEnd?: () => void; top?: boolean;
}) {
  const t = useTheme();
  const ins = useSafeAreaInsets();
  const wrap = { width: '100%', maxWidth: MaxWidth, alignSelf: 'center', paddingHorizontal: Space.xl } as const;
  const ref = useRef<FlatList<T>>(null);
  useScrollToTop(ref);
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <FlatList
        ref={ref}
        data={data}
        keyExtractor={keyOf}
        renderItem={({ item, index }: ListRenderItemInfo<T>) => <View style={wrap}>{row(item, index)}</View>}
        ListHeaderComponent={header ? <View style={wrap}>{header}</View> : undefined}
        ListEmptyComponent={empty ? <View style={wrap}>{empty}</View> : undefined}
        ListFooterComponent={end ? <View style={wrap}>{end}</View> : undefined}
        initialNumToRender={4} maxToRenderPerBatch={3} updateCellsBatchingPeriod={40} windowSize={9}
        onEndReached={onEnd} onEndReachedThreshold={0.8}
        contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
        refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={t.muted} colors={[t.ink]} /> : undefined}
        contentContainerStyle={{ paddingTop: top ? ins.top + Space.md : 0, paddingBottom: Space.huge }}
      />
    </View>
  );
}

export function SectionHead({ eyebrow, title, action, onAction }: { eyebrow?: string; title: string; action?: string; onAction?: () => void }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12 }}>
      <View style={{ flex: 1, gap: 2 }}>
        {eyebrow ? <Txt v="eyebrow">{eyebrow}</Txt> : null}
        <Txt v="h2">{title}</Txt>
      </View>
      {action ? (
        <Pressable onPress={() => { tap(); onAction?.(); }} hitSlop={10} accessibilityRole="link" style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 2, opacity: pressed ? 0.5 : 1 })}>
          <Text style={{ fontWeight: '600', color: t.ink, fontSize: 14.5 }}>{action}</Text>
          <Icon name="chevron" size={15} color={t.ink} width={2} />
        </Pressable>
      ) : null}
    </View>
  );
}

export function Empty({ icon = 'flag', title, text, children }: { icon?: IconName; title: string; text?: string; children?: ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ alignItems: 'center', paddingVertical: 36, paddingHorizontal: 16, gap: 8 }}>
      <Icon name={icon} size={30} color={t.muted} width={1.6} />
      <Txt v="h3" center>{title}</Txt>
      {text ? <Txt v="small" center style={{ maxWidth: 320 }}>{text}</Txt> : null}
      {children}
    </View>
  );
}

export function Notice({ text, tone = 'info', icon }: { text: string; tone?: 'info' | 'warn' | 'bad' | 'ok'; icon?: IconName }) {
  const t = useTheme();
  const c = { info: [t.surface2, t.ink2], warn: [t.warnSoft, t.warn], bad: [t.badSoft, t.bad], ok: [t.surface2, t.ink] }[tone];
  return (
    <View style={{ flexDirection: 'row', gap: 10, padding: 14, borderRadius: Radius.md, backgroundColor: c[0] }}>
      <Icon name={icon || (tone === 'bad' || tone === 'warn' ? 'alert' : tone === 'ok' ? 'checkCircle' : 'help')} size={19} color={c[1]} />
      <Text style={{ flex: 1, color: c[1], fontSize: 14.5, lineHeight: 21 }}>{text}</Text>
    </View>
  );
}

export function Row({ children, gap = Space.md, style }: { children: ReactNode; gap?: number; style?: ViewStyle }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>;
}

export function Divider() {
  const t = useTheme();
  return <View style={{ height: hair, backgroundColor: t.line2 }} />;
}

export function KV({ k, v }: { k: string; v?: string | null }) {
  const t = useTheme();
  if (!v) return null;
  return (
    <View style={{ flexDirection: 'row', gap: 12, paddingVertical: 12, borderTopWidth: hair, borderTopColor: t.line2 }}>
      <Text style={{ width: 120, color: t.muted, fontSize: 14.5 }}>{k}</Text>
      <Text style={{ flex: 1, color: t.ink, fontSize: 15, fontWeight: '500' }}>{v}</Text>
    </View>
  );
}

/** A plain list row: icon, title, detail, chevron, a thin line under the text. */
export function ListRow({ title, sub, right, onPress, icon, first }: { title: string; sub?: string | null; right?: ReactNode; onPress?: () => void; icon?: IconName; first?: boolean; tint?: string }) {
  const t = useTheme();
  const body = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: 56 }}>
      {icon ? <Icon name={icon} size={22} color={t.ink2} width={1.7} /> : null}
      <View style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 13,
        borderTopWidth: first ? 0 : hair, borderTopColor: t.line2 }}>
        <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
          <Text numberOfLines={1} style={{ fontSize: 16, color: t.ink }}>{title}</Text>
          {sub ? <Text numberOfLines={2} style={{ fontSize: 13.5, lineHeight: 19, color: t.muted }}>{sub}</Text> : null}
        </View>
        {right}
        {onPress ? <Icon name="chevron" size={16} color={t.muted} width={1.8} /> : null}
      </View>
    </View>
  );
  if (!onPress) return body;
  return <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={() => { tap(); onPress(); }} style={({ pressed }) => ({ opacity: pressed ? 0.55 : 1 })}>{body}</Pressable>;
}

const st = StyleSheet.create({
  btn: { minHeight: 50, borderRadius: Radius.md, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9 },
  btnSmall: { minHeight: 40 },
  btnText: { fontSize: 16, fontWeight: '600' },
});
