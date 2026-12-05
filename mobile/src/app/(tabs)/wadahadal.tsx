/**
 * Wada-hadal — WhatsApp-style chats.
 *   Signed in   the chat list (help line pinned, groups, private chats),
 *               a calls icon, a groups icon and the round "new chat" button.
 *   Signed out  a short welcome with "create account" and "sign in" — chats
 *               and calls need an account, like WhatsApp needs a number.
 */
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ChatList } from '@/components/chat-list';
import { WA } from '@/constants/theme';
import { can, useSession } from '@/lib/session';
import { Icon, type IconName } from '@/ui/icon';
import { Button, tap, useTheme } from '@/ui/kit';
import { tr } from '@/lib/i18n';

export default function Chats() {
  const { session, profile } = useSession();
  if (!session || !profile) return <Welcome />;
  return <ChatsHome staff={can.staff(profile)} />;
}

function ChatsHome({ staff }: { staff: boolean }) {
  const t = useTheme();
  const ins = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView contentContainerStyle={{ paddingTop: ins.top + 10, paddingBottom: 110 }} keyboardShouldPersistTaps="handled">
        <ChatList staff={staff} actions={<>
          <TopIcon icon="phone" label="Wicitaannada" onPress={() => router.push('/wicitaannada')} />
          <TopIcon icon="people" label="Kooxaha" onPress={() => router.push('/kooxo')} />
        </>} />
      </ScrollView>
      <Pressable onPress={() => { tap('medium'); router.push('/fariin-cusub'); }} accessibilityRole="button" accessibilityLabel="Fariin cusub"
        style={({ pressed }) => ({ position: 'absolute', right: 16, bottom: 18, width: 56, height: 56, borderRadius: 16, backgroundColor: WA.accent,
          alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.85 : 1,
          shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 6, shadowOffset: { width: 0, height: 3 }, elevation: 5 })}>
        <Icon name="chatPlus" size={25} color="#FFFFFF" width={2} />
      </Pressable>
    </View>
  );
}

function TopIcon({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={() => { tap(); onPress(); }} accessibilityRole="button" accessibilityLabel={label} hitSlop={4}
      style={({ pressed }) => ({ padding: 10, opacity: pressed ? 0.5 : 1 })}>
      <Icon name={icon} size={23} color={WA.text} width={1.9} />
    </Pressable>
  );
}

function Welcome() {
  const t = useTheme();
  const ins = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: t.bg, paddingTop: ins.top + 40, paddingHorizontal: 28, paddingBottom: 30, justifyContent: 'space-between' }}>
      <View style={{ alignItems: 'center', gap: 16, marginTop: 30 }}>
        <View style={{ width: 96, height: 96, borderRadius: 48, backgroundColor: t.surface2, alignItems: 'center', justifyContent: 'center' }}>
          <Image accessibilityLabel="Fiqi Group" source={require('@/assets/images/mark.png')} style={{ width: 62, height: 62 }} contentFit="contain" />
        </View>
        <Text style={{ fontSize: 26, fontWeight: '700', color: t.ink, textAlign: 'center', letterSpacing: -0.4 }}>Wada-hadalka Fiqi Group</Text>
        <Text style={{ fontSize: 16, lineHeight: 23, color: t.ink2, textAlign: 'center', maxWidth: 340 }}>
          {tr('Kooxaha bulshada, fariimo gaar ah iyo wicitaan cod ama muuqaal — iyo khad toos ah oo aad kula hadasho kooxda Fiqi Group.', 'Community groups, private messages and voice or video calls — and a direct line to the Fiqi Group team.')}
        </Text>
        <View style={{ gap: 10, marginTop: 10, alignSelf: 'stretch', maxWidth: 420, width: '100%', alignItems: 'stretch' }}>
          {([['people', tr("Kooxo — warar iyo is-caawin bulsho", "Groups — news and helping each other")], ['chat', tr("Fariimo gaar ah oo dad aad taqaan", "Private messages with people you know")], ['phone', tr("Wicitaan cod iyo muuqaal, bilaash", "Free voice and video calls")]] as const).map(([ic, l]) => (
            <View key={l} style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
              <Icon name={ic} size={21} color={t.ink2} width={1.8} />
              <Text style={{ fontSize: 15.5, color: t.ink2 }}>{l}</Text>
            </View>
          ))}
        </View>
      </View>
      <View style={{ gap: 10, width: '100%', maxWidth: 420, alignSelf: 'center' }}>
        <Button title="Samee akoon" onPress={() => router.push({ pathname: '/soo-gal', params: { mode: 'signup' } })} />
        <Button title="Horay akoon u leeyahay? Soo gal" kind="secondary" onPress={() => router.push('/soo-gal')} />
      </View>
    </View>
  );
}
