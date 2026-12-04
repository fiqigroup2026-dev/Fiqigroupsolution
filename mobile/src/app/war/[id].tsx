/**
 * One piece of news, with its replies — the conversation GoFundMe has under
 * "words of support", for every update here: the post (photos and clips, the
 * project's progress, where it happened when staff posted it with GPS), the
 * reactions, then what people wrote back. Signed-in people reply in their own
 * name; they can delete their own reply; staff can hide one.
 */
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Linking, Pressable, Text, TextInput, View } from 'react-native';

import { ProgressStrip } from '@/components/feed';
import { MediaCarousel, mediaOf } from '@/components/media';
import { Reactions } from '@/components/reactions';
import { Radius } from '@/constants/theme';
import { deleteReply, getCampaigns, getReplies, getUpdate, postReply, useLoad } from '@/lib/api';
import { ago, soDate } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { useCounts } from '@/lib/reactions';
import { useSession } from '@/lib/session';
import { Icon } from '@/ui/icon';
import { Avatar, Button, Empty, Screen, Skeleton, tap, Txt, useTheme } from '@/ui/kit';
import { useToast } from '@/ui/toast';

export default function NewsItem() {
  const t = useTheme();
  const toast = useToast();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useSession();
  const { data, loading, refresh, refreshing } = useLoad(async () => {
    const [u, replies, camps] = await Promise.all([getUpdate(String(id)), getReplies(String(id)).catch(() => []), getCampaigns().catch(() => [])]);
    return u ? { u, replies, camp: camps.find((c) => c.campaign_id === u.campaign_id) } : null;
  }, [id], undefined, ['updates']);
  const counts = useCounts(data ? [data.u.id] : []);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  if (loading) return <Screen><Skeleton h={280} r={Radius.lg} /><Skeleton h={120} /></Screen>;
  if (!data) return <Screen><Empty icon="report" title={tr('Warkan lama helin', 'News not found')} text={tr('Waxaa laga yaabaa in laga qariyay.', 'It may have been taken down.')} /></Screen>;
  const { u, replies, camp } = data;
  const done = u.kind === 'dhammays';
  const gps = u.latitude != null && u.longitude != null;

  const send = async () => {
    if (!session) return router.push('/soo-gal');
    const body = text.trim();
    if (body.length < 1) return;
    setBusy(true);
    try { await postReply(u.id, body.slice(0, 500), session.user.id); setText(''); tap('success'); await refresh(); }
    catch (e) { toast((e as Error).message, 'bad'); }
    finally { setBusy(false); }
  };
  const remove = (rid: string) => Alert.alert(tr('Tirtir jawaabtaada?', 'Delete your reply?'), undefined, [
    { text: tr('Maya', 'No'), style: 'cancel' },
    { text: tr('Tirtir', 'Delete'), style: 'destructive', onPress: async () => { try { await deleteReply(rid); await refresh(); } catch (e) { toast((e as Error).message, 'bad'); } } },
  ]);

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <Pressable onPress={() => router.push({ pathname: '/olole/[slug]', params: { slug: u.campaign_slug } })} accessibilityRole="link">
        <Text style={{ fontSize: 14, fontWeight: '600', color: t.muted }}>{u.campaign_title} ›</Text>
      </Pressable>
      <View style={{ gap: 6 }}>
        {done ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Icon name="checkCircle" size={16} color={t.ink} width={2} />
            <Text style={{ fontSize: 13.5, fontWeight: '600', color: t.ink }}>{tr('Shaqo la dhammeeyay', 'Work completed')}{u.confirmed_by_name ? tr(` · waxaa xaqiijiyay ${u.confirmed_by_name}`, ` · checked by ${u.confirmed_by_name}`) : ''}</Text>
          </View>
        ) : null}
        <Txt v="h1">{u.title}</Txt>
        <Text style={{ fontSize: 13.5, color: t.muted }}>{[soDate(u.happened_on || u.created_at), u.location, u.author_name ? tr(`waxaa qoray ${u.author_name}`, `by ${u.author_name}`) : null].filter(Boolean).join(' · ')}</Text>
      </View>
      {u.body ? <Txt>{u.body}</Txt> : null}
      {mediaOf(u).length ? <MediaCarousel items={mediaOf(u)} ratio={4 / 3} /> : null}
      {gps ? (
        <Pressable onPress={() => Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${u.latitude},${u.longitude}`)} accessibilityRole="link"
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: Radius.md, backgroundColor: t.surface2, opacity: pressed ? 0.7 : 1 })}>
          <Icon name="pin" size={18} color={t.ink} width={1.9} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 14.5, fontWeight: '600', color: t.ink }}>{tr('Goobta (GPS)', 'Where (GPS)')}</Text>
            <Text style={{ fontSize: 13, color: t.muted, fontVariant: ['tabular-nums'] }}>{u.latitude!.toFixed(5)}, {u.longitude!.toFixed(5)} · {tr('Fur khariidadda', 'Open the map')}</Text>
          </View>
          <Icon name="ext" size={15} color={t.muted} width={1.8} />
        </Pressable>
      ) : null}
      {camp ? <ProgressStrip c={camp} /> : null}
      <Reactions id={u.id} counts={counts[u.id]} />

      <View style={{ gap: 12, paddingTop: 6, borderTopWidth: 1, borderTopColor: t.line }}>
        <Txt v="h2">{tr('Jawaabaha', 'Replies')}{replies.length ? ` · ${replies.length}` : ''}</Txt>
        {replies.length ? replies.map((r) => (
          <View key={r.id} style={{ flexDirection: 'row', gap: 10 }}>
            <Avatar name={r.name} size={34} />
            <View style={{ flex: 1, gap: 3, padding: 12, borderRadius: Radius.lg, borderTopLeftRadius: 4, backgroundColor: t.surface2 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                <Text style={{ fontSize: 14, fontWeight: '600', color: t.ink }}>{r.name}</Text>
                <Text style={{ fontSize: 12.5, color: t.muted }}>{ago(r.created_at)}</Text>
              </View>
              <Text style={{ fontSize: 15, lineHeight: 21, color: t.ink }}>{r.body}</Text>
              {r.mine ? <Text onPress={() => remove(r.id)} accessibilityRole="button" style={{ alignSelf: 'flex-end', fontSize: 13, color: t.muted }}>{tr('Tirtir', 'Delete')}</Text> : null}
            </View>
          </View>
        )) : <Text style={{ fontSize: 14.5, color: t.muted }}>{tr('Noqo qofka ugu horreeya ee ka jawaaba.', 'Be the first to reply.')}</Text>}

        {session ? (
          <View style={{ gap: 8 }}>
            <TextInput value={text} onChangeText={setText} multiline maxLength={500} placeholder={tr('Qor jawaab — duco, hambalyo ama su’aal', 'Write a reply — a prayer, congratulations or a question')}
              placeholderTextColor={t.muted} accessibilityLabel={tr('Jawaabtaada', 'Your reply')}
              style={{ minHeight: 84, borderRadius: Radius.md, backgroundColor: t.surface2, padding: 14, fontSize: 16, color: t.ink, textAlignVertical: 'top' }} />
            <Button title={tr('Dir jawaabta', 'Send reply')} icon="send" small loading={busy} disabled={!text.trim()} onPress={send} />
            <Txt v="small">{tr('Magacaaga ayaa la muujinayaa. Shaqaaluhu way qarin karaan jawaab aan habboonayn.', 'Your name is shown. Staff can hide a reply that isn’t appropriate.')}</Txt>
          </View>
        ) : (
          <Button title={tr('Soo gal si aad uga jawaabto', 'Sign in to reply')} kind="secondary" icon="user" onPress={() => router.push('/soo-gal')} />
        )}
      </View>
    </Screen>
  );
}
