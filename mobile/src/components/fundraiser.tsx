/**
 * Personal fundraisers — someone rallying their own circle for a campaign
 * ("Amina is raising $500 for the well, for her birthday"). The card shows
 * who, what for, and how far; tapping opens their page.
 */
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { Radius } from '@/constants/theme';
import { type Fundraiser } from '@/lib/api';
import { SITE } from '@/lib/config';
import { moneyShort } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { Icon } from '@/ui/icon';
import { Avatar, tap, useTheme } from '@/ui/kit';

/** The page's short link: a preview with the person's own title when shared (api/share.js). */
export const fundraiserLink = (campaign: string, slug: string) => `${SITE}/o/${encodeURIComponent(campaign)}?f=${encodeURIComponent(slug)}`;

export const openFundraiser = (f: Pick<Fundraiser, 'campaign_slug' | 'slug'>) =>
  router.push({ pathname: '/ururiye/[slug]', params: { slug: f.slug, c: f.campaign_slug } });

export function FundraiserCard({ f, campaign, wide }: { f: Fundraiser; campaign?: string; wide?: boolean }) {
  const t = useTheme();
  const goal = Number(f.goal || 0);
  const raised = Number(f.raised || 0);
  const pct = goal ? Math.min(100, (raised / goal) * 100) : 0;
  return (
    <Pressable onPress={() => { tap(); openFundraiser(f); }} accessibilityRole="button" accessibilityLabel={`${f.display_name}: ${f.title}`}
      style={({ pressed }) => ({ width: wide ? 250 : undefined, gap: 10, padding: 16, borderRadius: Radius.xl, backgroundColor: t.surface2, opacity: pressed ? 0.8 : 1 })}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Avatar name={f.display_name} size={36} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={{ fontSize: 14.5, fontWeight: '600', color: t.ink }}>{f.display_name}</Text>
          {campaign ? <Text numberOfLines={1} style={{ fontSize: 12.5, color: t.muted }}>{tr(`u ururinaya ${campaign}`, `raising for ${campaign}`)}</Text> : null}
        </View>
      </View>
      <Text numberOfLines={2} style={{ fontSize: 15.5, lineHeight: 21, fontWeight: '600', color: t.ink, minHeight: wide ? 42 : undefined }}>{f.title}</Text>
      {goal ? (
        <View style={{ height: 5, borderRadius: 3, backgroundColor: '#DCDCE0', overflow: 'hidden' }}>
          <View style={{ width: `${Math.max(3, pct)}%`, height: '100%', backgroundColor: t.ink }} />
        </View>
      ) : null}
      <Text style={{ fontSize: 13.5, color: t.muted, fontVariant: ['tabular-nums'] }}>
        <Text style={{ fontWeight: '700', color: t.ink }}>{moneyShort(raised)}</Text>
        {goal ? ` ${tr('ee', 'of')} ${moneyShort(goal)}` : ''} · {f.givers} {tr('qof', f.givers === 1 ? 'person' : 'people')}
      </Text>
    </Pressable>
  );
}

/** "Raise money for this with your friends" — the invitation to start a page. */
export function StartFundraiser({ slug, title }: { slug?: string; title?: string }) {
  const t = useTheme();
  return (
    <Pressable onPress={() => { tap(); router.push({ pathname: '/ururi', params: slug ? { slug } : {} }); }} accessibilityRole="button"
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: Radius.xl, borderWidth: 1, borderColor: t.line2, opacity: pressed ? 0.7 : 1 })}>
      <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: t.ink, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="people" size={21} color="#FFFFFF" width={1.9} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ fontSize: 15.5, fontWeight: '600', color: t.ink }}>{tr('U ururi saaxiibbadaa', 'Raise with your friends')}</Text>
        <Text style={{ fontSize: 13.5, lineHeight: 19, color: t.muted }}>
          {title ? tr(`Samee bog adiga kuu gaar ah oo loogu deeqo “${title}” — dhalasho, Ramadaan ama xus.`, `Make your own page for “${title}” — a birthday, Ramadan or in memory.`)
            : tr('Samee bog adiga kuu gaar ah — dhalasho, Ramadaan ama xus qof.', 'Make your own page — for a birthday, Ramadan or in someone’s memory.')}
        </Text>
      </View>
      <Icon name="chevron" size={16} color={t.muted} width={1.8} />
    </Pressable>
  );
}
