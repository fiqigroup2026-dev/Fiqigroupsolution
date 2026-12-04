/**
 * Bulshada — the whole community feed (the same posts as Hoyga, all of them):
 * news with photos and clips, new projects, milestones, this week's givers,
 * events, polls, the community's notices (a passing, a wedding, a birth, an
 * achievement) and words of support. "Qor" lets anyone write words of
 * support or share a notice; staff approve both before they appear.
 *
 * A virtualised list: only the posts near the screen are drawn, and older
 * news loads by itself as the person reaches the bottom — smooth however
 * long the feed grows.
 */
import { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';

import { ShareNotice } from '@/components/community';
import { SupportComposer } from '@/components/support';
import { buildFeed, countOf, FeedRow, type Post } from '@/components/feed';
import { Radius } from '@/constants/theme';
import { getCampaigns, getEvents, getNotices, getPolls, getRecentGifts, getSupportWords, getUpdates, type Update, useLoad } from '@/lib/api';
import { useCountry } from '@/lib/country';
import { useCounts } from '@/lib/reactions';
import { tr } from '@/lib/i18n';
import { Icon } from '@/ui/icon';
import { Empty, ListScreen, Notice, Segmented, Skeleton, tap, useTheme } from '@/ui/kit';

const FIRST = 60; // news in the first page
const PAGE = 30;  // and in each older page

type Filter = 'all' | 'media' | 'notices' | 'words';

export default function Community() {
  const t = useTheme();
  const [f, setF] = useState<Filter>('all');
  const { code } = useCountry();
  const [composer, setComposer] = useState<null | 'menu' | 'words'>(null);
  const { data, loading, refreshing, refresh, error } = useLoad(async () => {
    const soft = <T,>(p: Promise<T>, empty: T) => p.catch(() => empty);
    const [updates, camps, gifts, events, words, polls, notices] = await Promise.all([
      getUpdates(FIRST), getCampaigns(), soft(getRecentGifts(60), []), soft(getEvents(), []), soft(getSupportWords(40), []), soft(getPolls(), []), soft(getNotices(60), []),
    ]);
    return { updates, camps, gifts, events, words, polls, notices };
  }, [], 'bulshada-feed-v2', ['updates', 'community', 'campaigns', 'money', 'events']);

  // Older news, fetched page by page as the person scrolls.
  const [older, setOlder] = useState<Update[]>([]);
  const [more, setMore] = useState<'idle' | 'busy' | 'end'>('idle');
  const busy = useRef(false);
  const updates = useMemo(() => {
    if (!data) return [];
    const seen = new Set(data.updates.map((u) => u.id));
    return [...data.updates, ...older.filter((u) => !seen.has(u.id))];
  }, [data, older]);

  const loadOlder = async () => {
    if (busy.current || more === 'end' || !data || f === 'words' || f === 'notices') return;
    if (data.updates.length < FIRST) { setMore('end'); return; } // the first page wasn't full: there is nothing older
    const last = updates[updates.length - 1];
    if (!last) return;
    busy.current = true;
    setMore('busy');
    try {
      const page = await getUpdates(PAGE, last.created_at);
      setOlder((o) => [...o, ...page]);
      setMore(page.length < PAGE ? 'end' : 'idle');
    } catch {
      setMore('idle'); // offline: try again on the next scroll
    } finally {
      busy.current = false;
    }
  };

  const posts = useMemo(() => {
    if (!data) return [];
    const all = buildFeed({ ...data, updates }, code);
    if (f === 'media') return all.filter((p) => p.kind === 'update' && ((p.u.photos?.length || 0) + (p.u.videos?.length || 0)) > 0);
    if (f === 'words') return all.filter((p) => p.kind === 'word');
    if (f === 'notices') return all.filter((p) => p.kind === 'notice' || p.kind === 'poll');
    return all;
  }, [data, updates, f, code]);
  const counts = useCounts(updates.map((u) => u.id));

  const header = (
    <View style={{ gap: 14, paddingBottom: 4 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ flex: 1 }}><Segmented<Filter> options={[['all', tr('Dhammaan', 'All')], ['media', tr('Sawirro', 'Photos')], ['notices', tr('Bulsho', 'Notices')], ['words', tr('Erayo', 'Words')]]} value={f} onChange={setF} /></View>
        <Pressable onPress={() => { tap(); setComposer((v) => (v ? null : 'menu')); }} accessibilityRole="button" accessibilityLabel={composer ? tr('Xir', 'Close') : tr('Qor', 'Write')}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, paddingHorizontal: 13, borderRadius: Radius.pill, backgroundColor: composer ? t.surface2 : t.ink }}>
          <Icon name={composer ? 'close' : 'edit'} size={15} color={composer ? t.ink : '#FFFFFF'} width={2} />
          <Text style={{ fontSize: 14, fontWeight: '600', color: composer ? t.ink : '#FFFFFF' }}>{composer ? tr('Xir', 'Close') : tr('Qor', 'Write')}</Text>
        </Pressable>
      </View>
      {composer === 'menu' ? (
        <View style={{ gap: 8 }}>
          <ShareNotice />
          <Pressable onPress={() => { tap(); setComposer('words'); }} accessibilityRole="button"
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: Radius.xl, borderWidth: 1, borderColor: t.line2, borderStyle: 'dashed', opacity: pressed ? 0.6 : 1 })}>
            <Icon name="edit" size={18} color={t.ink} width={2} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 15, fontWeight: '600', color: t.ink }}>{tr('Qor erayo taageero', 'Write words of support')}</Text>
              <Text style={{ fontSize: 13, color: t.muted }}>{tr('Dhiirrigeli dadka mashruuc ka shaqeeya', 'Encourage the people behind a project')}</Text>
            </View>
          </Pressable>
        </View>
      ) : null}
      {composer === 'words' && data ? <SupportComposer camps={data.camps.filter((c) => c.status === 'furan')} onDone={() => setComposer(null)} /> : null}
      {error ? <Notice tone="warn" text={error} /> : null}
    </View>
  );

  const empty = loading ? (
    <View style={{ gap: 14, paddingTop: 14 }}>{[0, 1, 2].map((i) => <Skeleton key={i} h={260} r={Radius.lg} />)}</View>
  ) : (
    <View style={{ gap: 14 }}>
      <Empty icon="people" title={f === 'all' ? tr('Bulshadu way bilaabanaysaa', 'The community is just getting started') : tr('Weli waxba kuma jiraan', 'Nothing here yet')}
        text={tr('Marka mashruuc la furo, war la daabaco, ama qof ogeysiis ama erayo taageero soo diro, halkan ayay ka muuqanayaan. Noqo qofka ugu horreeya.', 'When a project opens, news is posted, or someone shares a notice or words of support, it appears here. Be the first.')} />
      <ShareNotice />
    </View>
  );

  // the bottom of the list: loading older news, or the end of it
  const end = !posts.length ? null : more === 'busy' ? (
    <View style={{ paddingVertical: 22, alignItems: 'center' }}><ActivityIndicator color={t.muted} accessibilityLabel={tr('Wararka hore ayaa la soo dejinayaa', 'Loading older posts')} /></View>
  ) : more === 'end' || f === 'words' || f === 'notices' ? (
    <Text style={{ paddingVertical: 22, textAlign: 'center', fontSize: 13.5, color: t.muted }}>{tr('Waa intaas — mahadsanid inaad la socoto bulshada.', 'That’s everything — thank you for keeping up with the community.')}</Text>
  ) : null;

  return (
    <ListScreen<Post>
      top
      data={loading ? [] : posts}
      keyOf={(p) => p.id}
      row={(p, i) => <FeedRow p={p} first={i === 0} count={countOf(p, counts)} />}
      header={header}
      empty={empty}
      end={end}
      refreshing={refreshing}
      onRefresh={() => { setOlder([]); setMore('idle'); refresh(); }}
      onEnd={loadOlder}
    />
  );
}
