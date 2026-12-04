/**
 * Horumarka — what the community has done, what is under way and what is
 * coming, in one place. The app's twin of fiqigroup.org/horumarka.html, read
 * from the same source (public_impact and the same phase rule), so the
 * website and the app never disagree — and whatever staff change in the
 * portal shows in both at once:
 *   figures     raised · reached the projects · done · under way · people · wells
 *   phases      Socda / La dhammeeyay / Soo socda — the projects in each
 *   months      money in and out, the last 12 months
 *   causes      what the money was spent on
 *   timeline    what is about to start, then what started, finished, was proven
 *   onward      the proof map, the full accounts, the website
 */
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { Cover } from '@/components/campaign';
import { HBars, Kpi, MonthBars } from '@/components/charts';
import { Radius } from '@/constants/theme';
import { type Campaign, getCampaigns, getImpact, getUpdates, mogadishuToday, phaseOf, publicFile, type Update, useLoad } from '@/lib/api';
import { SITE } from '@/lib/config';
import { ago, money, moneyShort, soDate } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { Icon } from '@/ui/icon';
import { Button, Empty, Notice, Progress, Screen, Segmented, Skeleton, tap, Txt, useTheme } from '@/ui/kit';

type Tab = 'ongoing' | 'completed' | 'upcoming';
const SHOW = 6;

export default function Horumarka() {
  const t = useTheme();
  const { data, loading, refreshing, refresh, error } = useLoad(async () => {
    const soft = <T,>(p: Promise<T>, empty: T) => p.catch(() => empty);
    const [impact, camps, updates] = await Promise.all([getImpact(), getCampaigns(), soft(getUpdates(60), [] as Update[])]);
    return { impact, camps, updates };
  }, [], 'horumarka-v1', ['campaigns', 'money', 'updates', 'wells', 'events']);
  const today = mogadishuToday();

  const by = useMemo(() => {
    const m: Record<Tab, Campaign[]> = { ongoing: [], completed: [], upcoming: [] };
    for (const c of data?.camps || []) { const p = phaseOf(c, today); if (p !== 'draft') m[p].push(c); }
    m.ongoing.sort((a, b) => Number(b.percent_funded || 0) - Number(a.percent_funded || 0));
    m.completed.sort((a, b) => String(b.closed_at || '').localeCompare(String(a.closed_at || '')));
    m.upcoming.sort((a, b) => String(a.starts_on).localeCompare(String(b.starts_on)));
    return m;
  }, [data, today]);
  const proofs = useMemo(() => {
    const m = new Map<string, Update>();
    for (const u of data?.updates || []) if (u.kind === 'dhammays' && !m.has(u.campaign_id)) m.set(u.campaign_id, u);
    return m;
  }, [data]);
  const [picked, setTab] = useState<Tab | null>(null);
  const tab: Tab = picked || (by.ongoing.length ? 'ongoing' : by.completed.length ? 'completed' : 'upcoming');
  const [all, setAll] = useState(false);

  const i = data?.impact;
  const camps = data?.camps || [];
  // Without the summary (offline, nothing saved yet): the projects' own sums.
  const raised = i ? Number(i.raised) : camps.reduce((s, c) => s + Number(c.total_raised || 0), 0);
  const spent = i ? Number(i.spent) : camps.reduce((s, c) => s + Number(c.total_spent || 0), 0);
  const used = raised ? Math.min(100, Math.round((spent / raised) * 100)) : 0;
  const list = by[tab];

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <View style={{ gap: 6 }}>
        <Txt v="h1">{tr('Horumarka', 'Progress')}</Txt>
        <Text style={{ fontSize: 15.5, lineHeight: 22, color: t.muted }}>
          {tr('Waxa la qabtay, waxa hadda socda iyo waxa soo socda — isla tirooyinka website-ka, si toos ah.', 'What’s been done, what’s under way and what’s coming — the same figures as the website, live.')}
        </Text>
      </View>

      {error ? <Notice tone="warn" text={error} /> : null}

      {loading ? (
        <View style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', gap: 10 }}><Skeleton h={92} r={16} style={{ flex: 1 }} /><Skeleton h={92} r={16} style={{ flex: 1 }} /></View>
          <View style={{ flexDirection: 'row', gap: 10 }}><Skeleton h={92} r={16} style={{ flex: 1 }} /><Skeleton h={92} r={16} style={{ flex: 1 }} /></View>
          <Skeleton h={260} r={Radius.xl} />
        </View>
      ) : !camps.length && !i ? (
        <Empty icon="flag" title={tr('Horumarku halkan ayuu ka muuqan doonaa', 'Progress will show here')}
          text={tr('Marka mashruuca ugu horreeya la furo, waxaad halkan ka arki doontaa waxa la qabtay, waxa socda iyo waxa soo socda.', 'When the first project opens, you’ll see here what’s done, under way and coming.')} />
      ) : (
        <Animated.View entering={FadeIn.duration(220)} style={{ gap: 34 }}>
          {/* the figures */}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            <Kpi l={tr('La ururiyay', 'Raised')} n={moneyShort(raised)} sub={i ? tr(`${Number(i.gifts).toLocaleString('en-US')} tabaruc`, `${Number(i.gifts).toLocaleString('en-US')} gifts`) : undefined} />
            <Kpi l={tr('La geeyay mashaariicda', 'Reached the projects')} n={`${used}%`} sub={tr(`${moneyShort(spent)} kharash la ansixiyay`, `${moneyShort(spent)} in approved spending`)} />
            <Kpi l={tr('Mashaariic la dhammeeyay', 'Projects completed')} n={String(i?.projects.completed ?? by.completed.length)} sub={i ? tr(`${i.proofs} caddayn sawir leh`, `${i.proofs} with photo proof`) : undefined} />
            <Kpi l={tr('Socda hadda', 'Under way now')} n={String(i?.projects.ongoing ?? by.ongoing.length)} sub={tr(`${i?.projects.upcoming ?? by.upcoming.length} soo socda`, `${i?.projects.upcoming ?? by.upcoming.length} coming up`)} />
            {i ? (i.people
              ? <Kpi l={tr('Dad la gaaray', 'People reached')} n={Number(i.people).toLocaleString('en-US')} sub={tr(`${i.households} qoys`, `${i.households} households`)} />
              : <Kpi l={tr('Codsiyo la caawiyay', 'Requests helped')} n={String(i.helped)} sub={tr('codsiyada caawimaadda', 'help requests')} />) : null}
            {i ? <Kpi l={tr('Ceelal la diiwaan geliyay', 'Wells on record')} n={String(i.wells)} sub={tr(`${i.countries} dal`, `${i.countries} ${i.countries === 1 ? 'country' : 'countries'}`)} /> : null}
          </View>

          {/* done, under way, coming */}
          <View style={{ gap: 14 }}>
            <Txt v="h2">{tr('Mashaariicda', 'The projects')}</Txt>
            <Segmented<Tab>
              options={[
                ['ongoing', `${tr('Socda', 'Under way')} · ${by.ongoing.length}`],
                ['completed', `${tr('La dhammeeyay', 'Completed')} · ${by.completed.length}`],
                ['upcoming', `${tr('Soo socda', 'Coming up')} · ${by.upcoming.length}`],
              ]}
              value={tab} onChange={(v) => { setTab(v); setAll(false); }} />
            {list.length ? (
              <Animated.View key={tab} entering={FadeIn.duration(180)} style={{ gap: 4 }}>
                {(all ? list : list.slice(0, SHOW)).map((c, k) => <PhaseRow key={c.campaign_id} c={c} tab={tab} proof={proofs.get(c.campaign_id)} first={!k} />)}
                {list.length > SHOW && !all ? <Button title={tr(`Eeg dhammaan (${list.length})`, `See all (${list.length})`)} kind="secondary" small onPress={() => setAll(true)} /> : null}
              </Animated.View>
            ) : (
              <Text style={{ fontSize: 15, lineHeight: 22, color: t.muted }}>
                {tab === 'upcoming' ? tr('Hadda mashruuc soo socda ma jiro. Marka mid la qorsheeyo, halkan ayuu ka muuqanayaa ka hor inta uusan bilaabmin.', 'Nothing is scheduled yet. When a project is planned, it shows here before it starts.')
                  : tab === 'completed' ? tr('Weli mashruuc lama xirin. Marka shaqo la dhammeeyo, caddaynteeda ayaa halkan imanaysa.', 'No project has closed yet. When work is finished, its proof comes here.')
                    : tr('Hadda mashruuc socda ma jiro.', 'No project is under way right now.')}
              </Text>
            )}
          </View>

          {/* money, month by month */}
          {i && i.months?.length ? (
            <View style={{ gap: 14 }}>
              <View style={{ gap: 2 }}>
                <Txt v="h2">{tr('12-kii bilood ee la soo dhaafay', 'The last 12 months')}</Txt>
                <Text style={{ fontSize: 14, color: t.muted }}>{tr('Lacagta la helay iyo kharashka la ansixiyay, bil kasta (USD)', 'Money received and approved spending, each month (USD)')}</Text>
              </View>
              <MonthBars months={i.months.map((m) => m.month)} a={i.months.map((m) => Number(m.raised))} b={i.months.map((m) => Number(m.spent))}
                aLabel={tr('La helay', 'Raised')} bLabel={tr('La bixiyay', 'Spent')} />
            </View>
          ) : null}

          {/* where it went */}
          {i && i.causes?.length ? (
            <View style={{ gap: 14 }}>
              <Txt v="h2">{tr('Waxa lacagtu qabatay', 'What the money did')}</Txt>
              <HBars rows={i.causes.slice(0, 7).map((c) => ({ label: c.category, value: Number(c.spent) }))} />
            </View>
          ) : null}

          <Timeline camps={[...by.ongoing, ...by.completed, ...by.upcoming]} updates={data?.updates || []} today={today} />

          {/* onward */}
          <View style={{ gap: 10 }}>
            <Button title={tr('Khariidadda caddaynta', 'The proof map')} icon="pin" kind="secondary" onPress={() => router.push('/khariidad')} />
            <Button title={tr('Xisaabta oo dhan', 'All the accounts')} icon="chart" kind="secondary" onPress={() => router.push('/xisaab')} />
            <Pressable onPress={() => { tap(); Linking.openURL(`${SITE}/horumarka.html`); }} accessibilityRole="link" hitSlop={8}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, opacity: pressed ? 0.6 : 1 })}>
              <Icon name="globe" size={15} color={t.muted} width={1.8} />
              <Text style={{ fontSize: 14, color: t.muted }}>{tr('Isla boggan website-ka', 'This same page on the website')}</Text>
            </Pressable>
            <Text style={{ fontSize: 12.5, lineHeight: 18, color: t.muted, textAlign: 'center' }}>
              {i ? tr(`Diiwaanka furan ayay ka yimaadeen — magacyo lagama muujiyo. La cusboonaysiiyay ${ago(i.updated_at)}.`, `From the open ledger — no names shown. Updated ${ago(i.updated_at)}.`)
                : tr('Diiwaanka furan ayay ka yimaadeen — magacyo lagama muujiyo.', 'From the open ledger — no names shown.')}
            </Text>
          </View>
        </Animated.View>
      )}
    </Screen>
  );
}

/** One project in its phase: a picture (the proof photo once finished), what it is, and where it stands. */
function PhaseRow({ c, tab, proof, first }: { c: Campaign; tab: Tab; proof?: Update; first?: boolean }) {
  const t = useTheme();
  const goal = Number(c.goal_amount || 0);
  const raised = Number(c.total_raised || 0);
  const pct = goal ? Math.min(100, (raised / goal) * 100) : 0;
  const photo = tab === 'completed' && proof?.photos?.[0] ? publicFile(proof.photos[0]) : null;
  const tag = tab === 'completed' ? (proof ? tr('✓ Caddayn la xaqiijiyay', '✓ Proof confirmed') : tr('La dhammeeyay', 'Completed'))
    : tab === 'upcoming' ? tr(`Wuxuu bilaabanayaa ${soDate(c.starts_on)}`, `Starts ${soDate(c.starts_on)}`)
      : c.days_left != null ? tr(`${c.days_left} maalmood ayaa haray`, `${c.days_left} days left`) : tr('Socda', 'Under way');
  const line = tab === 'upcoming'
    ? (goal ? tr(`Yoolka ${money(goal, c.currency)}`, `Goal ${money(goal, c.currency)}`) : tr('Diyaarin ayaa socota', 'Being prepared'))
    : `${moneyShort(raised, c.currency)}${goal ? ` ${tr('ee', 'of')} ${moneyShort(goal, c.currency)} · ${Math.round(pct)}%` : ''} · ${c.contributor_count} ${tr('tabaruc', 'gifts')}`;
  return (
    <Pressable onPress={() => { tap(); router.push({ pathname: '/olole/[slug]', params: { slug: c.slug } }); }} accessibilityRole="button" accessibilityLabel={`${c.title}. ${tag}. ${line}`}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, borderTopWidth: first ? 0 : 1, borderTopColor: t.line, opacity: pressed ? 0.7 : 1 })}>
      <View style={{ width: 76, height: 76, borderRadius: Radius.md, overflow: 'hidden', backgroundColor: t.surface2 }}>
        {photo ? <Image source={{ uri: photo }} accessibilityLabel={tr(`Caddaynta ${c.title}`, `Proof: ${c.title}`)} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={150} recyclingKey={photo} />
          : <Cover c={c} iconSize={24} />}
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
        <Text style={{ fontSize: 12.5, fontWeight: '600', color: tab === 'upcoming' ? t.ink : t.muted }}>{tag}</Text>
        <Text numberOfLines={2} style={{ fontSize: 15.5, lineHeight: 20, fontWeight: '600', color: t.ink }}>{c.title}</Text>
        {tab !== 'upcoming' && goal ? <Progress pct={pct} height={4} /> : null}
        <Text numberOfLines={1} style={{ fontSize: 13, color: t.muted, fontVariant: ['tabular-nums'] }}>{line}</Text>
      </View>
    </Pressable>
  );
}

type Item = { at: string; kind: 'next' | 'start' | 'done'; what: string; sub: string; slug: string };

/** The website's timeline, item for item: what is about to start first, then the latest that happened. */
function Timeline({ camps, updates, today }: { camps: Campaign[]; updates: Update[]; today: string }) {
  const t = useTheme();
  const items: Item[] = [];
  for (const c of camps) {
    const p = phaseOf(c, today);
    if (p === 'upcoming' && c.starts_on) items.push({ at: c.starts_on, kind: 'next', what: tr(`Wuxuu bilaabanayaa: ${c.title}`, `Starting: ${c.title}`), sub: c.location || c.category, slug: c.slug });
    else if (c.starts_on && c.starts_on <= today) items.push({ at: c.starts_on, kind: 'start', what: tr(`Waa la bilaabay: ${c.title}`, `Started: ${c.title}`), sub: c.location || c.category, slug: c.slug });
    if (p === 'completed' && c.closed_at) items.push({ at: c.closed_at.slice(0, 10), kind: 'done', what: tr(`Waa la dhammeeyay: ${c.title}`, `Completed: ${c.title}`), sub: c.closed_note || '', slug: c.slug });
  }
  for (const u of updates.filter((x) => x.kind === 'dhammays').slice(0, 12)) {
    items.push({ at: (u.happened_on || u.created_at).slice(0, 10), kind: 'done', what: tr(`Caddayn: ${u.title}`, `Proof: ${u.title}`), sub: u.campaign_title, slug: u.campaign_slug });
  }
  const next = items.filter((x) => x.at > today).sort((a, b) => a.at.localeCompare(b.at)).slice(0, 4);
  const past = items.filter((x) => x.at <= today).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 10);
  const list = [...next, ...past];
  return (
    <View style={{ gap: 14 }}>
      <View style={{ gap: 2 }}>
        <Txt v="h2">{tr('Jadwalka', 'Timeline')}</Txt>
        <Text style={{ fontSize: 14, color: t.muted }}>{tr('Waxa soo socda marka hore, kadibna waxa ugu dambeeyay ee dhacay', 'What’s coming first, then the latest that happened')}</Text>
      </View>
      {list.length ? (
        <View>
          {list.map((x, k) => {
            const ahead = x.kind === 'next';
            return (
              <Pressable key={`${x.kind}${x.slug}${x.at}${k}`} onPress={() => { tap(); router.push({ pathname: '/olole/[slug]', params: { slug: x.slug } }); }}
                accessibilityRole="link" accessibilityLabel={`${ahead ? tr('Soo socda', 'Coming up') : ''} ${soDate(x.at)}. ${x.what}. ${x.sub}`}
                style={({ pressed }) => ({ flexDirection: 'row', gap: 14, opacity: pressed ? 0.6 : 1 })}>
                <View style={{ width: 14, alignItems: 'center' }}>
                  <View style={{ width: 12, height: 12, borderRadius: 6, marginTop: 4, backgroundColor: x.kind === 'done' ? t.ink : t.bg, borderWidth: 2, borderColor: x.kind === 'done' ? t.ink : ahead ? t.ink : '#A1A1AA', borderStyle: ahead ? 'dashed' : 'solid' }} />
                  {k < list.length - 1 ? <View style={{ flex: 1, width: 2, marginTop: 4, backgroundColor: t.line }} /> : null}
                </View>
                <View style={{ flex: 1, minWidth: 0, gap: 2, paddingBottom: 18 }}>
                  <Text style={{ fontSize: 12.5, fontWeight: ahead ? '700' : '500', color: ahead ? t.ink : t.muted }}>{ahead ? `${tr('Soo socda', 'Coming up')} · ` : ''}{soDate(x.at)}</Text>
                  <Text style={{ fontSize: 15, lineHeight: 21, fontWeight: '600', color: t.ink }}>{x.what}</Text>
                  {x.sub ? <Text numberOfLines={2} style={{ fontSize: 13.5, lineHeight: 19, color: t.muted }}>{x.sub}</Text> : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      ) : (
        <Text style={{ fontSize: 15, color: t.muted }}>{tr('Jadwalku wuxuu bilaabanayaa marka mashruuca ugu horreeya la furo.', 'The timeline starts when the first project opens.')}</Text>
      )}
    </View>
  );
}
