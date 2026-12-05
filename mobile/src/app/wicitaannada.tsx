/**
 * Calls — WhatsApp's call log: who, incoming or outgoing (red when missed),
 * when, and a button to call back. Group calls show the group's name.
 */
import { router, Stack, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { placeCall } from '@/components/chat';
import { WA } from '@/constants/theme';
import type { CallRow } from '@/lib/calls';
import { type ChatItem, chatTitle, myChats } from '@/lib/chat';
import { can, useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { Icon } from '@/ui/icon';
import { Avatar, Empty, Skeleton, tap, useTheme } from '@/ui/kit';

const when = (iso: string) => {
  const d = new Date(iso);
  const today = new Date();
  const hm = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === today.toDateString()) return `Maanta, ${hm}`;
  const y = new Date(today); y.setDate(today.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return `Shalay, ${hm}`;
  return `${d.getDate()}/${d.getMonth() + 1}, ${hm}`;
};

export default function Calls() {
  const t = useTheme();
  const { profile } = useSession();
  const me = profile?.id || '';
  const staff = can.staff(profile);
  const [rows, setRows] = useState<{ call: CallRow; chat: ChatItem | undefined }[] | null>(null);

  const load = useCallback(async () => {
    const [chats, { data }] = await Promise.all([
      myChats().catch(() => [] as ChatItem[]),
      supabase.from('chat_calls').select('*').order('created_at', { ascending: false }).limit(60),
    ]);
    const byId = new Map(chats.map((c) => [c.id, c]));
    setRows(((data || []) as CallRow[]).map((call) => ({ call, chat: byId.get(call.thread_id) })));
  }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Stack.Screen options={{ title: 'Wicitaannada', headerTitleStyle: { fontWeight: '600' } }} />
      <ScrollView contentContainerStyle={{ paddingVertical: 8, paddingBottom: 40 }}>
        {!rows ? <View style={{ padding: 16, gap: 12 }}>{[0, 1, 2].map((i) => <Skeleton key={i} h={52} />)}</View>
          : rows.length ? rows.map(({ call, chat }) => {
            const out = call.started_by === me;
            const missed = ['laga waayay', 'la diiday', 'la joojiyay'].includes(call.status) && !call.answered_at;
            const title = chat ? chatTitle(chat, staff) : call.is_group ? 'Koox' : 'Wada-hadal';
            return (
              <Pressable key={call.id} onPress={() => { tap(); router.push({ pathname: '/chat/[id]', params: { id: call.thread_id } }); }}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: pressed ? WA.pressed : 'transparent' })}>
                {call.is_group ? (
                  <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: WA.avatar, alignItems: 'center', justifyContent: 'center' }}>
                    <Icon name="people" size={24} color={WA.avatarIcon} width={2.2} />
                  </View>
                ) : <Avatar name={title} size={48} />}
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text numberOfLines={1} style={{ fontSize: 16.5, fontWeight: '500', color: missed && !out ? t.bad : WA.text }}>{title}</Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                    <Icon name={out ? 'arrowOut' : 'arrowIn'} size={15} color={missed ? t.bad : WA.accent} width={2.2} />
                    <Text style={{ fontSize: 13.5, color: WA.meta }}>{when(call.created_at)}</Text>
                  </View>
                </View>
                <Pressable hitSlop={8} accessibilityRole="button" accessibilityLabel="Wac mar kale" onPress={() => placeCall(call.thread_id, call.media, title)} style={{ padding: 8 }}>
                  <Icon name={call.media === 'muuqaal' ? 'video' : 'phone'} size={22} color={WA.text} width={1.9} />
                </Pressable>
              </Pressable>
            );
          }) : <Empty icon="phone" title="Weli wicitaan ma jiro" text="Fur wada-hadal, kadib riix astaanta taleefanka ama muuqaalka ee sare." />}
      </ScrollView>
    </View>
  );
}
