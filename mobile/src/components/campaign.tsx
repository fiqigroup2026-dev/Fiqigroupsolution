/**
 * Campaigns, gifts and figures — Airbnb-style: a large rounded photograph
 * with the words underneath, no frame around it. A campaign without its
 * own photo gets a quiet grey plate with its category icon (never a stock
 * photo pretending to be this campaign).
 */
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Radius } from '@/constants/theme';
import { type Campaign, type Gift, phaseOf, publicFile } from '@/lib/api';
import { ago, money, moneyShort, soDate } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { Icon, type IconName } from '@/ui/icon';
import { Avatar, hair, Progress, Tag, tap, useTheme } from '@/ui/kit';

export const CAT_ICON: Record<string, IconName> = {
  Biyo: 'water', Caafimaad: 'heart', Cunto: 'inbox', Abaar: 'inbox', Hoy: 'home', Waxbarasho: 'report',
  'Agoon iyo Carmal': 'people', Aas: 'flag', Qurbaan: 'sparkle', Nabad: 'shield', 'Mag / Diya': 'shield', Khilaaf: 'shield', Kale: 'hand',
};
export const catIcon = (c?: string | null) => CAT_ICON[c || ''] || 'hand';

export const coverFor = (c: Pick<Campaign, 'cover_url' | 'category'>) =>
  publicFile(c.cover_url) ? { uri: publicFile(c.cover_url)! } : null;

export function Cover({ c, iconSize = 40 }: { c: Pick<Campaign, 'cover_url' | 'category'> & { title?: string }; iconSize?: number }) {
  const t = useTheme();
  const [failed, setFailed] = useState(false);
  const src = coverFor(c);
  if (!src || failed) {
    return (
      <View style={{ flex: 1, width: '100%', height: '100%', backgroundColor: t.surface2, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={catIcon(c.category)} size={iconSize} color={t.muted} width={1.5} />
      </View>
    );
  }
  return <Image accessibilityLabel={c.title ? tr(`Sawirka ${c.title}`, `Photo: ${c.title}`) : tr('Sawirka mashruuca', 'Project photo')} source={src} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={200} onError={() => setFailed(true)} />;
}

/** Photo credit under an image. */
export function Caption({ children }: { children: string }) {
  const t = useTheme();
  return <Text style={{ fontSize: 12.5, lineHeight: 17, color: t.muted, marginTop: 6 }}>{children}</Text>;
}

const open = (c: Campaign) => router.push({ pathname: '/olole/[slug]', params: { slug: c.slug } });

/** wide — fixed width for a horizontal row; otherwise full width. */
export function CampaignCard({ c, wide }: { c: Campaign; wide?: boolean; lead?: boolean; first?: boolean }) {
  const t = useTheme();
  const goal = Number(c.goal_amount || 0);
  const raised = Number(c.total_raised || 0);
  const pct = goal ? Math.min(100, (raised / goal) * 100) : 0;
  const closed = c.status !== 'furan';
  const upcoming = phaseOf(c) === 'upcoming';
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={upcoming ? `${c.title}. ${tr(`Wuxuu bilaabanayaa ${soDate(c.starts_on)}`, `Starts ${soDate(c.starts_on)}`)}` : c.title} onPress={() => { tap(); open(c); }}
      style={({ pressed }) => ({ width: wide ? 280 : undefined, gap: 10, opacity: pressed ? 0.8 : 1 })}>
      <View style={{ aspectRatio: wide ? 4 / 3 : 3 / 2, borderRadius: Radius.lg, overflow: 'hidden', backgroundColor: t.surface2 }}>
        <Cover c={c} />
        {closed ? <View style={{ position: 'absolute', top: 10, left: 10 }}><Tag text={tr('La xiray', 'Closed')} tone="mute" /></View>
          : upcoming ? <View style={{ position: 'absolute', top: 10, left: 10, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, backgroundColor: 'rgba(10,10,11,0.78)' }}><Text style={{ fontSize: 12, fontWeight: '700', color: '#FFFFFF' }}>{tr(`Soo socda · ${soDate(c.starts_on)}`, `Coming up · ${soDate(c.starts_on)}`)}</Text></View>
          : c.zakat_eligible ? <View style={{ position: 'absolute', top: 10, left: 10, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.92)' }}><Text style={{ fontSize: 12, fontWeight: '700', color: '#0A0A0B' }}>{tr('Zakada waa la qaataa', 'Zakat eligible')}</Text></View> : null}
      </View>
      <View style={{ gap: 3 }}>
        <Text numberOfLines={2} style={{ fontSize: 16, lineHeight: 21, fontWeight: '600', color: t.ink }}>{c.title}</Text>
        <Text numberOfLines={1} style={{ fontSize: 14, color: t.muted }}>{[c.category, c.location].filter(Boolean).join(' · ')}</Text>
      </View>
      {goal ? <Progress pct={pct} height={4} /> : null}
      <Text style={{ fontSize: 14.5, color: t.ink2, fontVariant: ['tabular-nums'] }}>
        <Text style={{ fontWeight: '700', color: t.ink }}>{moneyShort(raised, c.currency)}</Text>
        {goal ? ` ${tr('ee', 'of')} ${moneyShort(goal, c.currency)} · ${Math.round(pct)}%` : ` · ${c.contributor_count} ${tr('tabaruc', 'gifts')}`}
        {!closed && c.days_left != null ? ` · ${c.days_left} ${tr('maalmood', 'days')}` : ''}
      </Text>
    </Pressable>
  );
}

export const dedLine = (g: Pick<Gift, 'dedication_kind' | 'dedication_name'>) =>
  g.dedication_name ? `${({ xus: 'xuska', sharaf: 'sharafta', qurbaan: 'qurbaanka' } as Record<string, string>)[g.dedication_kind || ''] || 'sharafta'} ${g.dedication_name}` : null;

export function GiftRow({ g, sub, first }: { g: Gift; sub?: string; first?: boolean }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <Avatar name={g.display_name} anon={g.is_anonymous} />
      <View style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, borderTopWidth: first ? 0 : hair, borderTopColor: t.line2 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={{ fontSize: 15.5, fontWeight: '500', color: t.ink }}>{g.display_name}</Text>
          <Text numberOfLines={1} style={{ fontSize: 13, color: t.muted }}>{[sub, dedLine(g), ago(g.created_at)].filter(Boolean).join(' · ')}</Text>
        </View>
        <Text style={{ fontSize: 15.5, fontWeight: '600', color: t.ink, fontVariant: ['tabular-nums'] }}>{money(g.amount, g.currency)}</Text>
      </View>
    </View>
  );
}

/** A figure that counts up from zero once, quickly. */
export function CountUp({ value, currency = 'USD', style }: { value: number; currency?: string; style?: object }) {
  const [v, setV] = useState(0);
  useEffect(() => {
    let raf = 0;
    const t0 = Date.now();
    const step = () => {
      const k = Math.min(1, (Date.now() - t0) / 700);
      setV(value * (1 - Math.pow(1 - k, 3)));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    const done = setTimeout(() => setV(value), 900);
    return () => { cancelAnimationFrame(raf); clearTimeout(done); };
  }, [value]);
  return <Text style={style}>{moneyShort(v, currency)}</Text>;
}

export function LiveDot() {
  const t = useTheme();
  return <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: t.ink }} />;
}

export function StatusTag({ c }: { c: Campaign }) {
  return c.status === 'furan' ? <Tag text={tr('Furan', 'Open')} tone="ok" /> : <Tag text={tr('La xiray', 'Closed')} tone="mute" />;
}
