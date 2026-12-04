/**
 * Ololeyaal — find a project to back, the way people browse GoFundMe or
 * LaunchGood: search and causes at the top; then, when nothing is picked,
 * a guided page —
 *   matched      a sponsor is doubling gifts (the strongest reason to give now)
 *   featured     the open project with the most still to raise
 *   near goal    60 %+ — your gift could finish it
 *   your country projects where you are
 *   ending soon  14 days or fewer
 *   coming up    open, but starting later (the same rule as the website's Horumarka)
 *   friends      personal fundraisers by people in the community
 *   all open     every open project
 *   completed    finished, with proof
 * Picking a cause, a filter or typing turns it into one plain list.
 */
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { CampaignCard, Cover } from '@/components/campaign';
import { ProgressStrip } from '@/components/feed';
import { FundraiserCard, StartFundraiser } from '@/components/fundraiser';
import { Radius, Space } from '@/constants/theme';
import { type Campaign, getCampaigns, getFundraisers, getMatches, mogadishuToday, phaseOf, useLoad } from '@/lib/api';
import { flag, mineFirst, nameOf, useCountry } from '@/lib/country';
import { moneyShort } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { Icon, type IconName } from '@/ui/icon';
import { Empty, Notice, Screen, SectionHead, Segmented, Skeleton, tap, Txt, useTheme } from '@/ui/kit';

type Sort = 'furan' | 'dhow' | 'xiran';
// [category as stored, label (so, en), icon] — "Aas" and "Mag / Diya" are the community's qaaraan.
const CAUSES: [string, [string, string], IconName][] = [
  ['Zakada', ['Zakada', 'Zakat'], 'calc'],
  ['Qurbaan', ['Qurbaan', 'Qurbani'], 'sparkle'],
  ['Biyo', ['Biyo', 'Water'], 'water'], ['Caafimaad', ['Caafimaad', 'Health'], 'heart'], ['Cunto', ['Cunto', 'Food'], 'inbox'],
  ['Abaar', ['Abaar', 'Drought'], 'inbox'], ['Waxbarasho', ['Waxbarasho', 'Education'], 'report'], ['Agoon iyo Carmal', ['Agoonta', 'Orphans'], 'people'],
  ['Hoy', ['Hoy', 'Shelter'], 'home'], ['Aas', ['Qaaraan', 'Qaaraan'], 'hand'], ['Nabad', ['Nabad', 'Peace'], 'shield'],
];
const open = (c: Campaign) => c.status === 'furan';
const pctOf = (c: Campaign) => (c.goal_amount ? Number(c.total_raised) / Number(c.goal_amount) : 0);
const gapOf = (c: Campaign) => Math.max(0, Number(c.goal_amount || 0) - Number(c.total_raised || 0));

export default function Campaigns() {
  const t = useTheme();
  const { qayb } = useLocalSearchParams<{ qayb?: string }>();
  const { code, countries } = useCountry();
  const { data, loading, refreshing, refresh, error } = useLoad(async () => {
    const soft = <T,>(p: Promise<T>, empty: T) => p.catch(() => empty);
    const [camps, frs, matches] = await Promise.all([getCampaigns(), soft(getFundraisers(), []), soft(getMatches(), [])]);
    return { camps, frs, matches };
  }, [], 'ololeyaasha-v2', ['campaigns', 'money', 'community']);
  const [sort, setSort] = useState<Sort>('furan');
  const [q, setQ] = useState('');
  const camps = useMemo(() => data?.camps || [], [data]);
  const byId = useMemo(() => new Map(camps.map((c) => [c.campaign_id, c])), [camps]);
  const s = q.trim().toLowerCase();
  const browsing = !s && !qayb;

  const list = useMemo(() => mineFirst(camps
    .filter((c) => (sort === 'xiran' ? !open(c) : open(c)))
    .filter((c) => sort !== 'dhow' || (pctOf(c) >= 0.6 && pctOf(c) < 1))
    .filter((c) => !qayb || (qayb === 'Zakada' ? !!c.zakat_eligible : c.category === qayb) || (qayb === 'Nabad' && ['Nabad', 'Khilaaf'].includes(c.category)) || (qayb === 'Aas' && ['Aas', 'Mag / Diya'].includes(c.category)))
    .filter((c) => !s || [c.title, c.category, c.location, c.summary].some((x) => String(x || '').toLowerCase().includes(s)))
    .sort((a, b) => (sort === 'dhow' ? pctOf(b) - pctOf(a) : new Date(b.created_at).getTime() - new Date(a.created_at).getTime())), code), [camps, sort, qayb, s, code]);

  // Under way now; the ones that start later get their own row (and stay out of "most needed now").
  const day = mogadishuToday();
  const live = camps.filter((c) => phaseOf(c, day) === 'ongoing');
  const next = camps.filter((c) => phaseOf(c, day) === 'upcoming').sort((a, b) => String(a.starts_on).localeCompare(String(b.starts_on)));
  const featured = [...live].filter((c) => c.goal_amount).sort((a, b) => gapOf(b) - gapOf(a))[0] || live[0];
  const near = live.filter((c) => pctOf(c) >= 0.6 && pctOf(c) < 1 && c !== featured).sort((a, b) => pctOf(b) - pctOf(a));
  const mine = code ? live.filter((c) => c.country === code && c !== featured) : [];
  const soon = live.filter((c) => c.days_left != null && c.days_left <= 14 && c !== featured).sort((a, b) => Number(a.days_left) - Number(b.days_left));
  const done = camps.filter((c) => !open(c)).slice(0, 8);
  const match = (data?.matches || [])[0];
  const matched = match ? byId.get(match.campaign_id) : undefined;

  return (
    <Screen top refreshing={refreshing} onRefresh={refresh}>
      <View style={{ gap: 4 }}>
        <Txt v="h1">{tr('Mashaariicda', 'Projects')}</Txt>
        <Text style={{ fontSize: 15, color: t.muted }}>{tr('Dooro meel aad gacan ka geysato — tabaruc kasta waa la diiwaan geliyaa.', 'Choose where to help — every gift is recorded in the open.')}</Text>
      </View>

      <View style={{ gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: t.surface2, borderRadius: Radius.pill, paddingHorizontal: 15, height: 46 }}>
          <Icon name="search" size={19} color={t.muted} width={1.9} />
          <TextInput value={q} onChangeText={setQ} placeholder={tr('Raadi mashruuc, goob ama nooc', 'Search projects, places, causes')} placeholderTextColor={t.muted}
            style={{ flex: 1, fontSize: 16, color: t.ink }} returnKeyType="search" accessibilityLabel={tr('Raadi', 'Search')} />
          {q ? <Pressable onPress={() => setQ('')} hitSlop={10} accessibilityLabel={tr('Tirtir', 'Clear')}><Icon name="close" size={17} color={t.muted} width={2} /></Pressable> : null}
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14, paddingRight: 20 }} style={{ marginRight: -20 }}>
          {CAUSES.map(([cat, [so, en], icon]) => {
            const on = qayb === cat;
            return (
              <Pressable key={cat} onPress={() => { tap(); router.setParams({ qayb: on ? '' : cat }); }} accessibilityRole="checkbox" aria-checked={on} accessibilityLabel={tr(so, en)}
                style={({ pressed }) => ({ alignItems: 'center', gap: 6, width: 64, opacity: pressed ? 0.6 : 1 })}>
                <View style={{ width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? t.ink : t.surface2 }}>
                  <Icon name={icon} size={22} color={on ? t.onPri : t.ink} width={1.8} />
                </View>
                <Text numberOfLines={1} style={{ fontSize: 12, fontWeight: on ? '700' : '500', color: t.ink }}>{tr(so, en)}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {error ? <Notice tone="warn" text={error} /> : null}

      {loading ? <View style={{ gap: 16 }}>{[0, 1].map((i) => <Skeleton key={i} h={300} r={Radius.xl} />)}</View> : !browsing ? (
        <View style={{ gap: 16 }}>
          <Segmented<Sort> options={[['furan', tr('Furan', 'Open')], ['dhow', tr('Ku dhow yoolka', 'Near goal')], ['xiran', tr('La dhammeeyay', 'Completed')]]} value={sort} onChange={setSort} />
          {list.length ? (
            <Animated.View key={sort + (qayb || '')} entering={FadeInDown.duration(240)} style={{ gap: 22 }}>
              {list.map((c) => <CampaignCard key={c.campaign_id} c={c} />)}
            </Animated.View>
          ) : <Empty icon="search" title={tr('Waxba lama helin', 'Nothing found')} text={s ? tr('Isku day eray kale.', 'Try another word.') : tr('Qaybtan weli mashruuc kuma jiro.', 'No projects in this cause yet.')} />}
        </View>
      ) : !camps.length ? (
        <View style={{ gap: 16 }}>
          <Empty icon="flag" title={tr('Mashaariic ayaa dhawaan imanaya', 'Projects are coming soon')} text={tr('Marka mashruuc la furo — ceel, caafimaad, waxbarasho — halkan ayuu ka muuqanayaa. Ogeysiis ayaad heli kartaa.', 'When a project opens — a well, health, education — it appears here. You can be notified.')} />
        </View>
      ) : (
        <Animated.View entering={FadeInDown.duration(240)} style={{ gap: 30 }}>
          {match && matched && open(matched) ? (
            <Pressable onPress={() => { tap('medium'); router.push({ pathname: '/olole/[slug]', params: { slug: matched.slug } }); }} accessibilityRole="button"
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: Radius.xl, backgroundColor: t.ink, opacity: pressed ? 0.85 : 1 })}>
              <Text style={{ fontSize: 24, fontWeight: '700', color: t.onPri }}>×2</Text>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ color: t.onPri, fontSize: 16, fontWeight: '700' }}>{tr('Deeqdaada waa la labanlaabayaa', 'Your gift is doubled')}</Text>
                <Text style={{ color: t.onPri2, fontSize: 13.5, lineHeight: 19 }}>
                  {tr(`${match.sponsor} ayaa ku daraya inta la mid ah — ${moneyShort(match.remaining, match.currency)} ayaa weli haray · ${matched.title}`, `${match.sponsor} matches every gift — ${moneyShort(match.remaining, match.currency)} left · ${matched.title}`)}
                </Text>
              </View>
              <Icon name="chevron" size={16} color={t.onPri} width={2} />
            </Pressable>
          ) : null}

          {featured ? <Featured c={featured} /> : null}

          {near.length ? <Row title={tr('Ku dhow yoolka', 'Almost there')} sub={tr('Deeqdaadu way dhammaystiri kartaa', 'Your gift could finish it')} items={near} /> : null}
          {mine.length ? <Row title={`${flag(code)} ${nameOf(code, countries)}`} sub={tr('Mashaariicda dalkaaga', 'Projects in your country')} items={mine} /> : null}
          {soon.length ? <Row title={tr('Dhawaan dhammaanaya', 'Ending soon')} sub={tr('14 maalmood ama ka yar', '14 days or fewer')} items={soon} /> : null}
          {next.length ? <Row title={tr('Soo socda', 'Coming up')} sub={tr('Way bilaabanayaan dhawaan — hore u taageer', 'Starting soon — back them early')} items={next} /> : null}

          <View style={{ gap: 14 }}>
            <SectionHead title={tr('Ururiyayaasha bulshada', 'Community fundraisers')} />
            {data?.frs.length ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingRight: Space.xl }} style={{ marginRight: -Space.xl }}>
                {data.frs.slice(0, 10).map((f) => <FundraiserCard key={f.id} f={f} campaign={byId.get(f.campaign_id)?.title} wide />)}
              </ScrollView>
            ) : null}
            <StartFundraiser />
          </View>

          <View style={{ gap: 16 }}>
            <SectionHead title={tr('Mashaariicda socda', 'Under way now')} action={tr('Horumarka', 'Progress')} onAction={() => router.push('/horumarka')} />
            {live.length ? mineFirst(live, code).map((c) => <CampaignCard key={c.campaign_id} c={c} />) : (
              <Text style={{ fontSize: 15, color: t.muted }}>{next.length ? tr('Hadda mashruuc socda ma jiro — eeg kuwa soo socda kor.', 'Nothing under way right now — see what’s coming up above.') : tr('Hadda mashruuc furan ma jiro. Eeg kuwii la dhammeeyay hoos.', 'No open projects right now. See the completed ones below.')}</Text>
            )}
          </View>

          {done.length ? <Row title={tr('Kuwii la dhammeeyay', 'Completed')} sub={tr('Caddaynta shaqada ayaa bogga ku jirta', 'Proof of the work is on each page')} items={done} /> : null}
        </Animated.View>
      )}
    </Screen>
  );
}

/** The one project that most needs people now — big, with its progress and a way to give. */
function Featured({ c }: { c: Campaign }) {
  const t = useTheme();
  return (
    <View style={{ gap: 12 }}>
      <Text style={{ fontSize: 13, fontWeight: '600', color: t.muted, letterSpacing: 0.3 }}>{tr('UGU BAAHIDA BADAN', 'MOST NEEDED NOW')}</Text>
      <Pressable onPress={() => { tap(); router.push({ pathname: '/olole/[slug]', params: { slug: c.slug } }); }} accessibilityRole="button" accessibilityLabel={c.title}
        style={({ pressed }) => ({ gap: 12, opacity: pressed ? 0.85 : 1 })}>
        <View style={{ aspectRatio: 4 / 3, borderRadius: Radius.xl, overflow: 'hidden', backgroundColor: t.surface2 }}>
          <Cover c={c} iconSize={56} />
          {c.days_left != null ? (
            <View style={{ position: 'absolute', top: 12, left: 12, paddingHorizontal: 10, paddingVertical: 5, borderRadius: Radius.pill, backgroundColor: 'rgba(0,0,0,0.6)' }}>
              <Text style={{ color: '#FFFFFF', fontSize: 12.5, fontWeight: '600' }}>{tr(`${c.days_left} maalmood ayaa haray`, `${c.days_left} days left`)}</Text>
            </View>
          ) : null}
        </View>
        <View style={{ gap: 4 }}>
          <Text style={{ fontSize: 21, lineHeight: 27, fontWeight: '700', letterSpacing: -0.3, color: t.ink }}>{c.title}</Text>
          {c.summary ? <Text numberOfLines={2} style={{ fontSize: 15, lineHeight: 21, color: t.ink2 }}>{c.summary}</Text> : null}
        </View>
      </Pressable>
      <ProgressStrip c={c} />
    </View>
  );
}

function Row({ title, sub, items }: { title: string; sub: string; items: Campaign[] }) {
  const t = useTheme();
  return (
    <View style={{ gap: 14 }}>
      <SectionHead title={title} />
      <Text style={{ marginTop: -10, fontSize: 14, color: t.muted }}>{sub}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} snapToInterval={292} decelerationRate="fast" contentContainerStyle={{ gap: 12, paddingRight: Space.xl }} style={{ marginRight: -Space.xl }}>
        {items.slice(0, 10).map((c) => <CampaignCard key={c.campaign_id} c={c} wide />)}
      </ScrollView>
    </View>
  );
}
