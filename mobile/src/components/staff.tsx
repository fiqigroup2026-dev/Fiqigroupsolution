/**
 * Pieces shared by the staff screens, clean and native: a plain page title,
 * counts as plain figures, and tasks and cases as rows with thin dividers.
 */
import { router } from 'expo-router';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MaxWidth, Radius, Space } from '@/constants/theme';
import { ago, soDate } from '@/lib/format';
import { CASE_STATUS, type Case, needName } from '@/lib/staff';
import { Icon, type IconName } from '@/ui/icon';
import { hair, Tag, tap, Txt, useTheme } from '@/ui/kit';

export function StaffHeader({ eyebrow, title, sub, right, children }: { eyebrow?: string; title?: string; sub?: string; right?: React.ReactNode; children?: React.ReactNode }) {
  const ins = useSafeAreaInsets();
  return (
    <View style={{ paddingTop: ins.top + 12, paddingHorizontal: Space.xl }}>
      <View style={{ width: '100%', maxWidth: MaxWidth, alignSelf: 'center', gap: 16 }}>
        {eyebrow || title || sub || right ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ flex: 1, gap: 3 }}>
              {eyebrow ? <Txt v="eyebrow">{eyebrow}</Txt> : null}
              {title ? <Txt v="h1">{title}</Txt> : null}
              {sub ? <Txt v="small" style={{ marginTop: 2 }}>{sub}</Txt> : null}
            </View>
            {right}
          </View>
        ) : null}
        {children}
      </View>
    </View>
  );
}

/** A count: a plain figure over its label. */
export function Stat({ n, l, warn, onPress }: { icon?: IconName; n: string | number; l: string; warn?: boolean; onPress?: () => void; dark?: boolean }) {
  const t = useTheme();
  return (
    <Pressable disabled={!onPress} onPress={() => { tap(); onPress?.(); }} accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={`${l}: ${n}`}
      style={({ pressed }) => ({ flex: 1, gap: 2, opacity: pressed ? 0.6 : 1 })}>
      <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: 22, fontWeight: '700', color: warn ? t.bad : t.ink, letterSpacing: -0.4, fontVariant: ['tabular-nums'] }}>{n}</Text>
      <Text numberOfLines={1} style={{ fontSize: 13, color: t.muted }}>{l}</Text>
    </Pressable>
  );
}

export function CaseRow({ c, first }: { c: Case; first?: boolean }) {
  const t = useTheme();
  const [lbl, tone] = CASE_STATUS[c.status] || [c.status, 'mute'];
  const urgent = c.urgency === 'degdeg';
  return (
    <Pressable onPress={() => { tap(); router.push({ pathname: '/portal/codsi/[id]', params: { id: c.id } }); }} accessibilityRole="button"
      style={({ pressed }) => ({ paddingVertical: 14, gap: 4, borderTopWidth: first ? 0 : hair, borderTopColor: t.line2, opacity: pressed ? 0.6 : 1 })}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <Text style={{ fontSize: 13, fontWeight: '600', color: urgent ? t.bad : t.muted }}>{urgent ? `Degdeg · ${c.category}` : c.category}</Text>
        <Tag text={lbl} tone={tone} />
      </View>
      <Text style={{ fontSize: 16, fontWeight: '600', color: t.ink }}>{needName(c)}</Text>
      <Txt v="small">{[c.for_someone_else ? `codsade: ${c.full_name}` : null, [c.village, c.district].filter(Boolean).join(', ') || null, c.ref_code,
        c.status === 'la caawiyay' && c.follow_up_on ? `dib u eegid ${soDate(c.follow_up_on)}` : ago(c.created_at)].filter(Boolean).join(' · ')}</Txt>
    </Pressable>
  );
}

export function TaskRow({ icon, title, sub, count, onPress, tone, first }: { icon: IconName; title: string; sub: string; count?: number; onPress: () => void; tone?: 'warn' | 'bad'; first?: boolean }) {
  const t = useTheme();
  return (
    <Pressable onPress={() => { tap(); onPress(); }} accessibilityRole="button" accessibilityLabel={count ? `${title}, ${count}` : title}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 16, opacity: pressed ? 0.6 : 1 })}>
      <Icon name={icon} size={22} color={t.ink2} width={1.7} />
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 14, borderTopWidth: first ? 0 : hair, borderTopColor: t.line2 }}>
        <View style={{ flex: 1, gap: 1 }}>
          <Text style={{ fontSize: 16, color: t.ink }}>{title}</Text>
          <Text numberOfLines={1} style={{ fontSize: 13.5, color: t.muted }}>{sub}</Text>
        </View>
        {count ? (
          <View style={{ minWidth: 24, height: 24, borderRadius: Radius.pill, paddingHorizontal: 7, backgroundColor: tone === 'bad' ? t.badBright : t.ink, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: tone === 'bad' ? '#FFFFFF' : t.onPri, fontWeight: '700', fontSize: 12.5 }}>{count}</Text>
          </View>
        ) : null}
        <Icon name="chevron" size={16} color={t.muted} width={1.8} />
      </View>
    </Pressable>
  );
}

/** A staff screen: the header, then content, pull to refresh. */
export function StaffScroll({ header, children, refreshing, onRefresh }: { header: React.ReactNode; children: React.ReactNode; refreshing?: boolean; onRefresh?: () => void }) {
  const t = useTheme();
  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ paddingBottom: Space.huge }}
      refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={t.muted} colors={[t.ink]} /> : undefined}>
      {header}
      <View style={{ width: '100%', maxWidth: MaxWidth, alignSelf: 'center', paddingHorizontal: Space.xl, paddingTop: Space.xl, gap: Space.lg }}>{children}</View>
    </ScrollView>
  );
}
