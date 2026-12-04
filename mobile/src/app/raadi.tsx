/**
 * Raadi — one search for the whole app: campaigns, events and news. It
 * searches what the app already loaded (and kept for offline use), so it is
 * instant and works without a connection. Recent searches are kept on the
 * phone. Accents and case don't matter ("Garoowe" = "garowe" is not
 * guessed — but "GAROOWE" = "garoowe").
 */
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { EventCard } from '@/components/events';
import { CampaignCard } from '@/components/campaign';
import { Radius } from '@/constants/theme';
import { getCampaigns, getEvents, getUpdates, useLoad } from '@/lib/api';
import { tr } from '@/lib/i18n';
import { getPref, setPref } from '@/lib/prefs';
import { Icon } from '@/ui/icon';
import { Empty, Screen, tap, Txt, useTheme } from '@/ui/kit';

const norm = (s: string | null | undefined) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const RECENT = 'search-recent';

export default function Search() {
  const t = useTheme();
  const [q, setQ] = useState('');
  const [recent, setRecent] = useState<string[]>(() => getPref<string[]>(RECENT, []));
  const { data } = useLoad(async () => {
    const [camps, events, updates] = await Promise.all([getCampaigns(), getEvents().catch(() => []), getUpdates(60).catch(() => [])]);
    return { camps, events, updates };
  }, [], 'raadi');

  const s = norm(q.trim());
  const hits = useMemo(() => {
    if (s.length < 2 || !data) return null;
    const has = (...xs: (string | null | undefined)[]) => xs.some((x) => norm(x).includes(s));
    return {
      camps: data.camps.filter((c) => has(c.title, c.category, c.location, c.summary, c.organiser)).slice(0, 12),
      events: data.events.filter((e) => has(e.title, e.location, e.description)).slice(0, 8),
      news: data.updates.filter((u) => has(u.title, u.body, u.campaign_title, u.location)).slice(0, 10),
    };
  }, [s, data]);
  const count = hits ? hits.camps.length + hits.events.length + hits.news.length : 0;

  const remember = (term: string) => {
    const v = term.trim();
    if (v.length < 2) return;
    const next = [v, ...recent.filter((x) => x.toLowerCase() !== v.toLowerCase())].slice(0, 8);
    setRecent(next); setPref(RECENT, next);
  };

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, height: 50, paddingHorizontal: 14, borderRadius: Radius.pill, backgroundColor: t.surface2 }}>
        <Icon name="search" size={19} color={t.muted} width={2} />
        <TextInput value={q} onChangeText={setQ} autoFocus placeholder={tr('Raadi olole, munaasabad, war…', 'Search campaigns, events, news…')} placeholderTextColor={t.muted}
          returnKeyType="search" onSubmitEditing={() => remember(q)} accessibilityLabel={tr('Raadi', 'Search')}
          style={{ flex: 1, fontSize: 16, color: t.ink, paddingVertical: 0 }} />
        {q ? <Pressable onPress={() => setQ('')} hitSlop={10} accessibilityLabel={tr('Tirtir', 'Clear')}><Icon name="close" size={18} color={t.muted} /></Pressable> : null}
      </View>

      {!hits ? (
        recent.length ? (
          <View style={{ gap: 8 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Txt v="label">{tr('Raadintii dhowayd', 'Recent searches')}</Txt>
              <Text onPress={() => { setRecent([]); setPref(RECENT, []); }} style={{ color: t.muted, fontSize: 13.5, fontWeight: '600' }}>{tr('Tirtir', 'Clear')}</Text>
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {recent.map((r) => (
                <Pressable key={r} onPress={() => { tap(); setQ(r); }} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, height: 34, borderRadius: Radius.pill, backgroundColor: t.surface2, opacity: pressed ? 0.6 : 1 })}>
                  <Icon name="clock" size={14} color={t.muted} />
                  <Text style={{ fontSize: 14, color: t.ink }}>{r}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : <Txt v="small">{tr('Tusaale: biyo, Garoowe, Nairobi, waxbarasho', 'For example: water, Garoowe, Nairobi, education')}</Txt>
      ) : count === 0 ? (
        <Empty icon="search" title={tr(`Waxba lagama helin “${q.trim()}”`, `Nothing for “${q.trim()}”`)} text={tr('Isku day eray kale ama mid ka gaaban.', 'Try another or a shorter word.')} />
      ) : (
        <View style={{ gap: 22 }} onTouchStart={() => remember(q)}>
          {hits.camps.length ? (
            <View style={{ gap: 14 }}>
              <Txt v="label">{tr(`Ololeyaal · ${hits.camps.length}`, `Campaigns · ${hits.camps.length}`)}</Txt>
              {hits.camps.map((c) => <CampaignCard key={c.campaign_id} c={c} />)}
            </View>
          ) : null}
          {hits.events.length ? (
            <View style={{ gap: 4 }}>
              <Txt v="label">{tr(`Munaasabado · ${hits.events.length}`, `Events · ${hits.events.length}`)}</Txt>
              {hits.events.map((e, i) => <EventCard key={e.id} e={e} first={i === 0} />)}
            </View>
          ) : null}
          {hits.news.length ? (
            <View style={{ gap: 4 }}>
              <Txt v="label">{tr(`Wararka · ${hits.news.length}`, `News · ${hits.news.length}`)}</Txt>
              {hits.news.map((u, i) => (
                <Pressable key={u.id} onPress={() => { tap(); router.push({ pathname: '/olole/[slug]', params: { slug: u.campaign_slug } }); }}
                  style={({ pressed }) => ({ paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: t.line, opacity: pressed ? 0.6 : 1, gap: 2 })}>
                  <Text style={{ fontSize: 12.5, color: t.muted, fontWeight: '600' }}>{u.kind === 'dhammays' ? '✅ ' : ''}{u.campaign_title}</Text>
                  <Text style={{ fontSize: 16, color: t.ink, fontWeight: '600' }}>{u.title}</Text>
                  {u.body ? <Text numberOfLines={2} style={{ fontSize: 14, color: t.ink2 }}>{u.body}</Text> : null}
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>
      )}
    </Screen>
  );
}
