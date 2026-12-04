/**
 * The chat list, WhatsApp-style: a search pill, filter chips (All, Unread,
 * Groups), then conversations newest first — avatar, name, last message,
 * time (green when unread) and a green unread count. Members' help line to
 * the team is pinned at the top. Updates live.
 */
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { WA } from '@/constants/theme';
import { type ChatItem, chatTitle, myChats, myThreadId, subscribeMyChats } from '@/lib/chat';
import { friendly } from '@/lib/supabase';
import { Icon } from '@/ui/icon';
import { Avatar, Empty, hair, Skeleton, tap, useTheme } from '@/ui/kit';
import { useToast } from '@/ui/toast';
import { tr } from '@/lib/i18n';

const when = (iso: string) => {
  const d = new Date(iso);
  const today = new Date();
  if (d.toDateString() === today.toDateString()) return d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const days = Math.floor((today.getTime() - d.getTime()) / 864e5);
  if (days < 1) return 'Shalay';
  if (days < 7) return ['Axad', 'Isniin', 'Talaado', 'Arbaco', 'Khamiis', 'Jimco', 'Sabti'][d.getDay()];
  return `${d.getDate()}/${d.getMonth() + 1}/${String(d.getFullYear()).slice(2)}`;
};

type Filter = 'all' | 'unread' | 'groups';

export function ChatList({ staff, onCount, actions }: { staff: boolean; onCount?: (unread: number) => void; actions?: React.ReactNode }) {
  const t = useTheme();
  const toast = useToast();
  const [items, setItems] = useState<ChatItem[] | null>(null);
  const [q, setQ] = useState('');
  const [f, setF] = useState<Filter>('all');

  const load = useCallback(async () => {
    try {
      const l = await myChats();
      setItems(l);
      onCount?.(l.reduce((s, x) => s + (x.unread || 0), 0));
    } catch { setItems((x) => x ?? []); }
  }, [onCount]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const off = subscribeMyChats(() => { clearTimeout(timer); timer = setTimeout(load, 400); });
    return () => { off(); clearTimeout(timer); };
  }, [load]);

  const openHelp = async () => {
    try { const id = await myThreadId(); router.push({ pathname: '/chat/[id]', params: { id } }); }
    catch (e) { toast(friendly(e as { code?: string; message?: string }, 'Lama furi karin.'), 'bad'); }
  };

  const s = q.trim().toLowerCase();
  const help = items?.find((x) => x.kind === 'xubin');
  const rest = (items || []).filter((x) => x.kind !== 'xubin')
    .filter((x) => f === 'all' || (f === 'unread' ? x.unread > 0 : x.kind === 'bulsho'))
    .filter((x) => !s || chatTitle(x, staff).toLowerCase().includes(s) || (x.last_preview || '').toLowerCase().includes(s));
  const unreadCount = (items || []).filter((x) => x.unread > 0).length;

  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 16, paddingRight: actions ? 6 : 16, gap: 2 }}>
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, height: 44, borderRadius: 22, backgroundColor: '#F0F2F5' }}>
          <Icon name="search" size={19} color={WA.meta} width={1.9} />
          <TextInput value={q} onChangeText={setQ} placeholder="Raadi" placeholderTextColor={WA.meta} accessibilityLabel="Raadi wada-hadal"
            style={{ flex: 1, fontSize: 16.5, color: '#111B21' }} />
        </View>
        {actions}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingVertical: 10 }}>
        {([['all', tr("Dhammaan", "All")], ['unread', unreadCount ? tr(`Aan la akhrin ${unreadCount}`, `Unread ${unreadCount}`) : tr("Aan la akhrin", "Unread")], ['groups', tr("Kooxo", "Groups")]] as [Filter, string][]).map(([k, l]) => {
          const on = f === k;
          return (
            <Pressable key={k} onPress={() => { tap(); setF(k); }} accessibilityRole="tab" aria-selected={on}
              style={({ pressed }) => ({ height: 34, paddingHorizontal: 14, borderRadius: 17, justifyContent: 'center', backgroundColor: on ? WA.chipOn : '#F0F2F5', opacity: pressed ? 0.75 : 1 })}>
              <Text style={{ fontSize: 14.5, fontWeight: '500', color: on ? WA.accentText : '#54656F' }}>{l}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {!items ? <View style={{ padding: 16, gap: 14 }}>{[0, 1, 2, 3].map((i) => <Skeleton key={i} h={56} />)}</View> : (
        <>
          {!staff && !s && f === 'all' ? (
            <Row title="Kooxda Fiqi Group" sub={help?.last_preview || 'Caawimaad, su’aalo, lacag — si gaar ah'} time={help ? when(help.last_message_at) : ''} unread={help?.unread || 0}
              pinned avatar={<View style={{ width: 50, height: 50, borderRadius: 25, borderWidth: hair, borderColor: t.line2, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' }}>
                <Image accessibilityLabel="Fiqi Group" source={require('@/assets/images/mark.png')} style={{ width: 34, height: 34 }} contentFit="contain" /></View>}
              onPress={openHelp} />
          ) : null}
          {rest.length ? rest.map((x) => (
            <Row key={x.id} title={chatTitle(x, staff)}
              sub={x.last_preview || (x.kind === 'bulsho' ? `${x.members} xubin` : '')}
              time={when(x.last_message_at)} unread={x.unread} muted={x.kind === 'bulsho' && !x.joined}
              avatar={x.kind === 'bulsho' ? (
                <View style={{ width: 50, height: 50, borderRadius: 25, backgroundColor: '#DFE5E7', alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="people" size={25} color="#FFFFFF" width={2.2} />
                </View>
              ) : <Avatar name={chatTitle(x, staff)} size={50} />}
              onPress={() => router.push({ pathname: '/chat/[id]', params: { id: x.id } })} />
          )) : s || f !== 'all' ? <Empty icon="search" title={f === 'unread' ? tr("Wax aan la akhrin ma jiraan", "Nothing unread") : tr("Waxba lama helin", "Nothing found")} /> : null}
        </>
      )}
    </View>
  );
}

function Row({ title, sub, time, unread, avatar, onPress, pinned, muted }: {
  title: string; sub: string; time: string; unread: number; avatar: React.ReactNode; onPress: () => void; pinned?: boolean; muted?: boolean;
}) {
  return (
    <Pressable onPress={() => { tap(); onPress(); }} accessibilityRole="button" accessibilityLabel={unread ? `${title}, ${unread} cusub` : title}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 11, backgroundColor: pressed ? '#F5F6F6' : 'transparent' })}>
      {avatar}
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text numberOfLines={1} style={{ flex: 1, fontSize: 17, fontWeight: '600', color: muted ? WA.meta : '#111B21' }}>{title}</Text>
          <Text style={{ fontSize: 12.5, color: unread ? WA.accent : WA.meta, fontWeight: unread ? '600' : '400' }}>{time}</Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Text numberOfLines={1} style={{ flex: 1, fontSize: 14.5, color: WA.meta }}>{sub}</Text>
          {pinned ? <Icon name="pin" size={15} color={WA.meta} width={1.9} /> : null}
          {unread ? (
            <View style={{ minWidth: 21, height: 21, borderRadius: 11, paddingHorizontal: 6, backgroundColor: WA.accent, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '700' }}>{unread > 99 ? '99+' : unread}</Text>
            </View>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}
