/** Community events: the card used in lists, and their labels in both languages. */
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { Radius } from '@/constants/theme';
import { type Event, eventEnd } from '@/lib/api';
import { fmtUntil, fmtWhen, useLang } from '@/lib/i18n';
import { rsvps } from '@/lib/push';
import { Icon } from '@/ui/icon';
import { tap, useTheme } from '@/ui/kit';

export const KIND: Record<Event['kind'], [string, string]> = {
  kulan: ['Kulan bulsho', 'Community meeting'], tababar: ['Tababar', 'Training'], xaflad: ['Xaflad', 'Celebration'],
  duco: ['Duco', 'Du’a gathering'], mutadawac: ['Maalin mutadawac', 'Volunteer day'], kale: ['Munaasabad', 'Event'],
};

const SO_M = ['JAN', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'LUL', 'OGO', 'SEP', 'OKT', 'NOF', 'DIS'];
const EN_M = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

export function DateBlock({ iso, size = 56 }: { iso: string; size?: number }) {
  const t = useTheme();
  const { lang } = useLang();
  const d = new Date(iso);
  return (
    <View style={{ width: size, height: size, borderRadius: 16, backgroundColor: t.surface2, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ fontSize: 11.5, fontWeight: '700', color: t.muted, letterSpacing: 0.5 }}>{(lang === 'en' ? EN_M : SO_M)[d.getMonth()]}</Text>
      <Text style={{ fontSize: size * 0.39, fontWeight: '800', color: t.ink, lineHeight: size * 0.46 }}>{d.getDate()}</Text>
    </View>
  );
}

export function EventCard({ e, first }: { e: Event; first?: boolean }) {
  const t = useTheme();
  const { lang, tr } = useLang();
  const ended = eventEnd(e) < new Date();
  const mine = !!rsvps()[e.id];
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={e.title} onPress={() => { tap(); router.push({ pathname: '/munaasabad/[id]', params: { id: e.id } }); }}
      style={({ pressed }) => ({ flexDirection: 'row', gap: 14, alignItems: 'center', paddingVertical: 12, borderTopWidth: first ? 0 : 1, borderTopColor: t.line, opacity: pressed ? 0.6 : 1 })}>
      <DateBlock iso={e.starts_at} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ fontSize: 12.5, fontWeight: '700', color: t.muted }}>
          {KIND[e.kind][lang === 'en' ? 1 : 0]} · {ended ? tr('Waa dhammaatay', 'Ended') : fmtUntil(e.starts_at, lang)}
        </Text>
        <Text numberOfLines={2} style={{ fontSize: 16, fontWeight: '600', color: t.ink }}>{e.title}</Text>
        <Text numberOfLines={1} style={{ fontSize: 13.5, color: t.muted }}>
          {[fmtWhen(e.starts_at, lang).split(' · ')[1], e.location || (e.online_url ? 'Online' : null)].filter(Boolean).join(' · ')}
        </Text>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 4 }}>
        {mine ? <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: Radius.pill, backgroundColor: t.ink }}><Text style={{ color: t.onPri, fontSize: 11.5, fontWeight: '700' }}>{tr('Waan imanayaa', 'Going')}</Text></View> : null}
        {e.going ? <Text style={{ fontSize: 12.5, color: t.muted, fontVariant: ['tabular-nums'] }}><Icon name="people" size={12} color={t.muted} /> {e.going}</Text> : null}
      </View>
    </Pressable>
  );
}
