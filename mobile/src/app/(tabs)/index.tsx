/**
 * Hoyga — the community's home, scrolled like a social feed:
 *   header      the mark and the name
 *   greeting    a soft hello for the time of day ("Subax wanaagsan, Amina")
 *   stories     round photos of the latest news
 *   actions     four small doors: give, ask for help, volunteer, zakat
 *   pulse       eight weeks of gifts as bars, and how much already reached
 *               the projects
 *   feed        news with photos and clips, new projects, milestones, this
 *               week's givers, events, words of support, polls, notices — with ONE gentle
 *               suggestion slotted in after the second post
 */
import { Image } from 'expo-image';
import { type Href, router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CountryPrompt } from '@/components/country';
import { buildFeed, Feed, Pulse, weekly } from '@/components/feed';
import { StoriesRow } from '@/components/stories';
import { MaxWidth, Radius, Space } from '@/constants/theme';
import { getCampaigns, getEvents, getImpact, getNotices, getPolls, getPulse, getRecentGifts, getSupportWords, getUpdates, useLoad } from '@/lib/api';
import { useCountry } from '@/lib/country';
import { tr } from '@/lib/i18n';
import { receipts } from '@/lib/prefs';
import { challenge, givingPlan } from '@/lib/push';
import { qurbaniSoon, seasonNow } from '@/lib/seasons';
import { useCounts } from '@/lib/reactions';
import { useSession } from '@/lib/session';
import { Icon, type IconName } from '@/ui/icon';
import { Notice, Screen, Skeleton, tap, Txt, useTheme } from '@/ui/kit';

// [icon, label (so, en), where]
const ACTIONS: [IconName, [string, string], Href][] = [
  ['heart', ['Bixi deeq', 'Give'], '/ololeyaasha'],
  ['hand', ['Caawimaad', 'Get help'], '/caawimaad'],
  ['people', ['Mutadawac', 'Volunteer'], '/mutadawac'],
  ['calc', ['Zakada', 'Zakat'], '/zakat'],
];
const SHOWN = 14;

export default function Home() {
  const t = useTheme();
  const ins = useSafeAreaInsets();
  const { profile } = useSession();
  const { code, settled } = useCountry();
  const { data, loading, refreshing, refresh, error } = useLoad(async () => {
    const soft = <T,>(p: Promise<T>, empty: T) => p.catch(() => empty);
    const [camps, gifts, updates, events, words, pulse, polls, notices, impact] = await Promise.all([
      getCampaigns(), soft(getRecentGifts(40), []), soft(getUpdates(40), []), soft(getEvents(), []), soft(getSupportWords(20), []), soft(getPulse(8), []),
      soft(getPolls(), []), soft(getNotices(20), []), soft(getImpact(), null),
    ]);
    return { camps, gifts, updates, events, words, pulse, polls, notices, impact };
  }, [], 'hoyga-feed-v2', ['campaigns', 'money', 'updates', 'events', 'community']);

  const camps = data?.camps || [];
  // The website's own figures when we have them (public_impact, US dollars); otherwise the projects' sums.
  const impact = data?.impact || null;
  const raised = impact ? Number(impact.raised) : camps.reduce((s, c) => s + Number(c.total_raised || 0), 0);
  const spent = impact ? Number(impact.spent) : camps.reduce((s, c) => s + Number(c.total_spent || 0), 0);
  const posts = data ? buildFeed(data, code) : [];
  const counts = useCounts((data?.updates || []).map((u) => u.id));

  const first = profile?.full_name.split(' ')[0];
  const hour = new Date().getHours();
  const hello = hour < 12 ? tr('Subax wanaagsan', 'Good morning') : hour < 17 ? tr('Galab wanaagsan', 'Good afternoon') : hour < 21 ? tr('Fiid wanaagsan', 'Good evening') : tr('Habeen wanaagsan', 'Good evening');
  const hasGiven = receipts.list().length > 0;
  const openCamps = camps.filter((c) => c.status === 'furan').length;
  const season = seasonNow();
  const suggestion = !settled ? <CountryPrompt />
    : season ? <Suggestion icon="sparkle" title={season.title} text={tr('Deeq habeen kasta oo aadan illoobin — si toos ah ama xusuusin.', 'A gift every night you won’t forget — automatic or with a reminder.')} to={{ pathname: '/tobanka', params: { xilli: season.key } }} />
    : qurbaniSoon() ? <Suggestion icon="heart" title={tr('Qurbaanka sannadkan', 'This year’s qurbani')} text={tr('Dooro xoolaha iyo magacyada — sawir caddayn ah ayaad helaysaa.', 'Choose the animal and the names — you get photo proof.')} to="/qurbaan" />
    : !challenge() && openCamps ? <Suggestion icon="flag" title={tr('30 maalmood oo khayr ah', '30 days of good')} text={tr('$1–$10 maalintii, maalin kasta mashruuc kale — xusuusin ayaa lagu siinayaa.', '$1–$10 a day, a different project each day — with a daily reminder.')} to="/khayr30" />
    : hasGiven && !givingPlan() ? <Suggestion icon="calendar" title={tr('Ka dhig deeqdaada mid joogto ah', 'Make your giving regular')} text={tr('Bil walba, Jimce walba ama habeennada Ramadaan — waan ku xusuusinaynaa.', 'Monthly, on Fridays or in Ramadan — we’ll remind you.')} to="/qorshe" />
      : hasGiven ? <Suggestion icon="sparkle" title={tr('Eeg saamaynta deeqdaada', 'See your impact')} text={tr('Ololeyaasha aad taageertay iyo waxa lacagtaadu qabatay.', 'The projects you backed and what your money did.')} to="/saamayn" />
        : null;

  return (
    <Screen refreshing={refreshing} onRefresh={refresh} pad={false}>
      <View style={{ width: '100%', maxWidth: MaxWidth, alignSelf: 'center', paddingTop: ins.top + 10, paddingHorizontal: Space.xl, gap: 24 }}>
        {/* header */}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, height: 40 }}>
          <Image accessibilityLabel="Fiqi Group" source={require('@/assets/images/mark.png')} style={{ width: 30, height: 30 }} contentFit="contain" />
          <Text style={{ fontSize: 19, fontWeight: '700', color: t.ink, letterSpacing: -0.3 }}>Fiqi Group</Text>
        </View>

        {/* a soft hello */}
        <View style={{ gap: 4 }}>
          <Text style={{ fontSize: 26, lineHeight: 32, fontWeight: '700', letterSpacing: -0.5, color: t.ink }}>{first ? `${hello}, ${first}` : hello}</Text>
          <Text style={{ fontSize: 15.5, lineHeight: 22, color: t.muted }}>{tr('Waa kuwan wararka bulshadaada — iyo meelaha aad gacan ka geysan karto.', 'Here’s what’s happening in your community — and where you can help.')}</Text>
        </View>

        {data?.updates.length ? <StoriesRow updates={data.updates} country={code} /> : null}

        {/* four small doors */}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          {ACTIONS.map(([icon, [so, en], to], i) => (
            <Pressable key={so} onPress={() => { tap(i === 0 ? 'medium' : 'light'); router.push(to); }} accessibilityRole="button" accessibilityLabel={tr(so, en)}
              style={({ pressed }) => ({ flex: 1, alignItems: 'center', gap: 8, opacity: pressed ? 0.6 : 1 })}>
              <View style={{ width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: i === 0 ? t.ink : t.surface2 }}>
                <Icon name={icon} size={23} color={i === 0 ? '#FFFFFF' : t.ink} width={1.8} />
              </View>
              <Text numberOfLines={1} style={{ fontSize: 13, fontWeight: '500', color: t.ink }}>{tr(so, en)}</Text>
            </Pressable>
          ))}
        </View>

        {error ? <Notice tone="warn" text={error} /> : null}

        {/* the community at a glance (once there is any money to show) */}
        {loading ? <Skeleton h={190} r={Radius.xl} /> : data && (raised || data.pulse.length) ? (
          <Pulse weeks={weekly(data.pulse, 8)} raised={raised} spent={spent} gifts={data.pulse.reduce((s: number, r: { n?: number }) => s + (r.n ?? 1), 0)} onMore={() => router.push('/xisaab')}
            phases={impact?.projects} onProgress={() => router.push('/horumarka')}
            projects={camps.filter((c) => c.status === 'furan').length} done={data.updates.filter((u) => u.kind === 'dhammays').length} />
        ) : null}

        {/* the feed */}
        <View>
          <Txt v="h2">{tr('Bulshada', 'Community')}</Txt>
          {loading ? (
            <View style={{ gap: 18, paddingTop: 18 }}>{[0, 1].map((i) => <Skeleton key={i} h={320} r={Radius.lg} />)}</View>
          ) : posts.length ? (
            <Feed posts={posts.slice(0, SHOWN)} counts={counts} insert={suggestion} />
          ) : (
            <View style={{ paddingVertical: 20, gap: 16 }}>
              <Text style={{ fontSize: 15, lineHeight: 22, color: t.muted }}>
                {tr('Wararka mashaariicda — sawirro, muuqaallo iyo horumarka — halkan ayay ka soo muuqan doonaan.', 'News from the projects — photos, clips and progress — will appear here.')}
              </Text>
              {suggestion}
            </View>
          )}
          {posts.length > SHOWN ? (
            <Pressable onPress={() => { tap(); router.push('/bulshada'); }} accessibilityRole="link"
              style={({ pressed }) => ({ height: 48, borderRadius: Radius.pill, backgroundColor: t.surface2, alignItems: 'center', justifyContent: 'center', marginTop: 4, opacity: pressed ? 0.7 : 1 })}>
              <Text style={{ fontSize: 15, fontWeight: '600', color: t.ink }}>{tr('Eeg wax badan', 'See more')}</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    </Screen>
  );
}

/** The one suggestion slotted into the feed. */
function Suggestion({ icon, title, text, to }: { icon: IconName; title: string; text: string; to: Href }) {
  const t = useTheme();
  return (
    <Pressable onPress={() => { tap(); router.push(to); }} accessibilityRole="button" accessibilityLabel={title}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: Radius.xl, backgroundColor: t.surface2, opacity: pressed ? 0.7 : 1 })}>
      <Icon name={icon} size={22} color={t.ink} width={1.8} />
      <View style={{ flex: 1, gap: 2 }}>
        <Txt v="h3">{title}</Txt>
        <Text style={{ fontSize: 14, lineHeight: 19, color: t.muted }}>{text}</Text>
      </View>
      <Icon name="chevron" size={16} color={t.muted} width={1.8} />
    </Pressable>
  );
}
