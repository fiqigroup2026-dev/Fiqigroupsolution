/**
 * New chat — WhatsApp's "select contact": shortcuts (new group for staff,
 * join groups, the help line), then everyone you share a group with,
 * A–Z. Tap a person to open (or reopen) your private chat with them.
 */
import { Image } from 'expo-image';
import { router, Stack } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { WA } from '@/constants/theme';
import { myChats, myThreadId, openDM, people, type Person } from '@/lib/chat';
import { can, useSession } from '@/lib/session';
import { friendly } from '@/lib/supabase';
import { Icon, type IconName } from '@/ui/icon';
import { Avatar, Skeleton, tap, useTheme } from '@/ui/kit';
import { useToast } from '@/ui/toast';
import { tr } from '@/lib/i18n';

export default function NewChat() {
  const t = useTheme();
  const toast = useToast();
  const { profile } = useSession();
  const me = profile?.id || '';
  const staff = can.staff(profile);
  const [list, setList] = useState<Person[] | null>(null);
  const [q, setQ] = useState('');

  useEffect(() => {
    (async () => {
      try {
        const groups = (await myChats()).filter((x) => x.kind === 'bulsho' && x.joined);
        const all = (await Promise.all(groups.map((g) => people(g.id).catch(() => [] as Person[])))).flat();
        const seen = new Map<string, Person>();
        for (const p of all) if (p.user_id !== me && !seen.has(p.user_id)) seen.set(p.user_id, p);
        setList([...seen.values()].sort((a, b) => a.full_name.localeCompare(b.full_name)));
      } catch { setList([]); }
    })();
  }, [me]);

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (list || []).filter((p) => !s || p.full_name.toLowerCase().includes(s));
  }, [list, q]);

  const dm = async (p: Person) => {
    try { const id = await openDM(p.user_id); router.replace({ pathname: '/chat/[id]', params: { id } }); }
    catch (e) { toast(friendly(e as { code?: string; message?: string }, 'Lama furi karin.'), 'bad'); }
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Stack.Screen options={{ title: 'Dooro qof', headerTitleStyle: { fontWeight: '600' } }} />
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, margin: 16, marginBottom: 6, paddingHorizontal: 14, height: 44, borderRadius: 22, backgroundColor: '#F0F2F5' }}>
          <Icon name="search" size={19} color={WA.meta} width={1.9} />
          <TextInput value={q} onChangeText={setQ} placeholder="Raadi magac" placeholderTextColor={WA.meta} accessibilityLabel="Raadi magac" style={{ flex: 1, fontSize: 16.5, color: '#111B21' }} />
        </View>

        {!q ? (
          <>
            {staff ? <Shortcut icon="people" label="Koox cusub" onPress={() => router.push('/koox/cusub')} /> : null}
            <Shortcut icon="plus" label="Ku biir kooxo" onPress={() => router.push('/kooxo')} />
            {!staff ? (
              <Shortcut label="Kooxda Fiqi Group" sub="Caawimaad, su’aalo, lacag — si gaar ah"
                avatar={<View style={{ width: 46, height: 46, borderRadius: 23, borderWidth: 0.5, borderColor: t.line2, alignItems: 'center', justifyContent: 'center' }}>
                  <Image accessibilityLabel="Fiqi Group" source={require('@/assets/images/mark.png')} style={{ width: 32, height: 32 }} contentFit="contain" /></View>}
                onPress={async () => { try { const id = await myThreadId(); router.replace({ pathname: '/chat/[id]', params: { id } }); } catch (e) { toast(friendly(e as { code?: string; message?: string }), 'bad'); } }} />
            ) : null}
          </>
        ) : null}

        <Text style={{ fontSize: 14, color: WA.meta, fontWeight: '500', paddingHorizontal: 16, paddingTop: 16, paddingBottom: 6 }}>Dadka kooxahaaga</Text>
        {!list ? <View style={{ paddingHorizontal: 16, gap: 12 }}>{[0, 1, 2].map((i) => <Skeleton key={i} h={50} />)}</View>
          : shown.length ? shown.map((p) => (
            <Shortcut key={p.user_id} label={p.full_name} sub={p.is_staff ? 'Shaqaalaha Fiqi Group' : undefined} avatar={<Avatar name={p.full_name} size={46} />} onPress={() => dm(p)} />
          )) : (
            <Text style={{ paddingHorizontal: 16, paddingVertical: 12, color: WA.meta, fontSize: 14.5 }}>{q ? tr("Qofna lama helin.", "Nobody found.") : tr('Ku biir koox si aad u aragto dadka — kadib fariin gaar ah ayaad u diri kartaa.', 'Join a group to see people — then you can message them privately.')}</Text>
          )}
      </ScrollView>
    </View>
  );
}

function Shortcut({ icon, label, sub, avatar, onPress }: { icon?: IconName; label: string; sub?: string; avatar?: React.ReactNode; onPress: () => void }) {
  return (
    <Pressable onPress={() => { tap(); onPress(); }} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 9, backgroundColor: pressed ? '#F5F6F6' : 'transparent' })}>
      {avatar || (
        <View style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: WA.accent, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={icon || 'plus'} size={22} color="#FFFFFF" width={2.1} />
        </View>
      )}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ fontSize: 16.5, fontWeight: '500', color: '#111B21' }}>{label}</Text>
        {sub ? <Text numberOfLines={1} style={{ fontSize: 13.5, color: WA.meta }}>{sub}</Text> : null}
      </View>
    </Pressable>
  );
}
