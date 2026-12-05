/**
 * One conversation — group, private chat or help line — WhatsApp-style, for
 * members and staff.
 *   Header: avatar, name, members / status, video and voice call. Tap a
 *   group's name for its info; a private chat's name to block or unblock.
 *   A running group call shows a green "Ku biir" bar.
 *   Long-press a message to select it; the header becomes WhatsApp's action
 *   bar: copy, reply privately (groups), report, delete (yours, or any as a
 *   group admin). Tap a name in a group to message or block that person.
 */
import * as Clipboard from 'expo-clipboard';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';

import { ChatHeader, ChatView, placeCall, SelectionHeader } from '@/components/chat';
import { WA } from '@/constants/theme';
import { type CallRow, runningGroupCall } from '@/lib/calls';
import {
  chatTitle, deleteMessage, markRead, type Msg, myBlocks, openDM, people, type Person, reportMessage, sendMessage, setBlocked,
  subscribeThread, type Thread, threadMessages,
} from '@/lib/chat';
import { can, useSession } from '@/lib/session';
import { friendly, supabase } from '@/lib/supabase';
import { Icon, type IconName } from '@/ui/icon';
import { Avatar, Notice, Skeleton, tap } from '@/ui/kit';
import { useToast } from '@/ui/toast';
import { tr } from '@/lib/i18n';

export default function ConversationScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const toast = useToast();
  const { profile } = useSession();
  const me = profile?.id || '';
  const staff = can.staff(profile);
  const [thread, setThread] = useState<Thread | null>(null);
  const [msgs, setMsgs] = useState<Msg[] | null>(null);
  const [crowd, setCrowd] = useState<Person[]>([]);
  const [blocked, setBlockedSet] = useState<Set<string>>(new Set());
  const [live, setLive] = useState<CallRow | null>(null);
  const [sel, setSel] = useState<Msg | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await threadMessages(String(id));
      if (!r.thread) { setErr(tr("Wada-hadalkan lama helin, ama ma ku jirtid.", "This conversation wasn’t found, or you’re not in it.")); setMsgs([]); return; }
      setThread(r.thread); setMsgs(r.messages); setErr(null);
      markRead(String(id)).catch(() => {});
      if (r.thread.kind === 'bulsho' || r.thread.kind === 'gaar') setCrowd(await people(String(id)));
      if (r.thread.kind === 'bulsho') setLive(await runningGroupCall(String(id)));
    } catch { setErr(tr("Wada-hadalka lama soo dejin karin. Hubi internetka.", "Couldn’t load the conversation. Check your internet.")); }
  }, [id]);

  useEffect(() => {
    const first = setTimeout(load, 0);
    myBlocks().then(setBlockedSet).catch(() => {});
    const off = subscribeThread(String(id), (m) => {
      setMsgs((l) => (l && !l.some((x) => x.id === m.id) ? [...l, m] : l));
      if (m.author !== me) markRead(String(id)).catch(() => {});
      if (m.kind === 'nidaam' || m.kind === 'wac') runningGroupCall(String(id)).then(setLive).catch(() => {});
    }, setThread);
    const ch = supabase.channel(`del-${id}-${Math.random().toString(36).slice(2, 7)}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'chat_messages', filter: `thread_id=eq.${id}` }, (p) => {
        const m = p.new as Msg;
        setMsgs((l) => l?.map((x) => (x.id === m.id ? m : x)) ?? l);
      }).subscribe();
    const poll = setInterval(load, 30_000);
    return () => { clearTimeout(first); off(); void supabase.removeChannel(ch); clearInterval(poll); };
  }, [id, me, load]);
  useFocusEffect(useCallback(() => { if (thread?.kind === 'bulsho') runningGroupCall(String(id)).then(setLive).catch(() => {}); }, [id, thread?.kind]));

  const back = () => (router.canGoBack() ? router.back() : router.replace('/wadahadal'));

  if (!thread) {
    return (
      <View style={{ flex: 1, backgroundColor: WA.wallpaper }}>
        <Stack.Screen options={{ headerShown: false }} />
        <ChatHeader title="Wada-hadal" avatar={<Avatar name="?" size={38} />} onBack={back} />
        {err ? <View style={{ padding: 16 }}><Notice tone="warn" text={err} /></View> : <View style={{ padding: 16, gap: 10 }}><Skeleton h={40} w="60%" /><Skeleton h={40} w="50%" style={{ alignSelf: 'flex-end' }} /></View>}
      </View>
    );
  }

  const group = thread.kind === 'bulsho';
  const dm = thread.kind === 'gaar';
  const other = dm ? crowd.find((x) => x.user_id !== me) : undefined;
  const title = dm ? other?.full_name || 'Qof' : chatTitle({ kind: thread.kind, name: thread.name, other_name: null }, staff);
  const myRole = crowd.find((x) => x.user_id === me)?.role;
  const admin = staff || myRole === 'maamule';
  const blockedOther = !!other && blocked.has(other.user_id);
  const canWrite = !(group && thread.admins_only && !admin) && !blockedOther;
  const names = crowd.filter((x) => x.user_id !== me).slice(0, 4).map((x) => x.full_name.split(' ')[0]);
  const sub = group ? (names.length ? `${names.join(', ')}${crowd.length > 5 ? '…' : ''}, ${tr("adiga", "you")}` : tr("Riix si aad u aragto kooxda", "Tap to see the group"))
    : dm ? (blockedOther ? 'La xannibay' : other?.is_staff ? 'Shaqaalaha Fiqi Group' : 'Xubin')
    : staff ? 'Xubin · khadka caawimaadda' : 'Caawimaad · inta badan saacad gudaheed';

  const dmWith = async (userId: string) => {
    try { const tid = await openDM(userId); router.push({ pathname: '/chat/[id]', params: { id: tid } }); }
    catch (e) { toast(friendly(e as { code?: string; message?: string }, 'Lama furi karin.'), 'bad'); }
  };
  const toggleBlock = (userId: string, name: string) => {
    const isBlocked = blocked.has(userId);
    Alert.alert(isBlocked ? `Ka qaad xannibaadda ${name}?` : `Xannib ${name}?`,
      isBlocked ? tr("Wuxuu mar kale kuu soo diri karaa fariimo gaar ah iyo wicitaan.", "They’ll be able to message and call you again.") : tr("Fariimo gaar ah iyo wicitaan kuuma soo diri karo. Kooxaha wuu ku sii jirayaa.", "They won’t be able to message or call you. They stay in groups."), [
        { text: 'Ka noqo', style: 'cancel' },
        { text: isBlocked ? 'Ka qaad' : 'Xannib', style: isBlocked ? 'default' : 'destructive', onPress: async () => {
          try { await setBlocked(userId, !isBlocked); setBlockedSet(await myBlocks()); } catch (e) { toast(friendly(e as { code?: string; message?: string }), 'bad'); }
        } },
      ]);
  };
  const personMenu = (userId: string, name: string) => {
    if (userId === me) return;
    Alert.alert(name, undefined, [
      { text: 'Fariin gaar ah', onPress: () => { void dmWith(userId); } },
      { text: blocked.has(userId) ? 'Ka qaad xannibaadda' : 'Xannib', style: 'destructive', onPress: () => toggleBlock(userId, name) },
      { text: 'Ka noqo', style: 'cancel' },
    ]);
  };

  // WhatsApp's selection bar.
  const actions: { icon: IconName; label: string; onPress: () => void }[] = [];
  if (sel) {
    const mine = sel.author === me;
    actions.push({ icon: 'copy', label: tr("Koobi", "Copy"), onPress: async () => { await Clipboard.setStringAsync(sel.body); setSel(null); toast(tr("Waa la koobiyeeyay", "Copied")); } });
    if (group && !mine && sel.author) actions.push({ icon: 'chat', label: 'U jawaab si gaar ah', onPress: () => { const a = sel.author!; setSel(null); void dmWith(a); } });
    if (!mine) actions.push({ icon: 'flag', label: 'Warbixi', onPress: () => {
      const m = sel; setSel(null);
      Alert.alert(tr("Warbixi fariintan?", "Report this message?"), tr("Nuqul fariintan ah ayaa loo dirayaa maamulka Fiqi Group si ay u eegaan.", "A copy goes to Fiqi Group’s administrators to review."), [
        { text: 'Ka noqo', style: 'cancel' },
        { text: tr("Warbixi", "Report"), style: 'destructive', onPress: async () => { try { await reportMessage(m.id, ''); toast(tr("Mahadsanid — maamulka ayaa eegaya", "Thank you — the administrators will review it")); } catch (e) { toast(friendly(e as { code?: string; message?: string }), 'bad'); } } },
      ]);
    } });
    if (mine || (group && admin)) actions.push({ icon: 'trash', label: 'Tirtir', onPress: () => {
      const m = sel; setSel(null);
      Alert.alert(tr("Tirtir fariintan?", "Delete this message?"), mine ? tr("Qof walba wuxuu arkayaa “Fariintan waa la tirtiray”.", "Everyone will see “This message was deleted”.") : tr("Maamule ahaan ayaad u tirtiraysaa xubnaha oo dhan.", "As an administrator you delete it for everyone."), [
        { text: 'Ka noqo', style: 'cancel' },
        { text: 'Tirtir', style: 'destructive', onPress: async () => { try { await deleteMessage(m.id); } catch (e) { toast(friendly(e as { code?: string; message?: string }), 'bad'); } } },
      ]);
    } });
  }

  return (
    <View style={{ flex: 1, backgroundColor: WA.wallpaper }}>
      <Stack.Screen options={{ headerShown: false }} />
      {sel ? <SelectionHeader onClose={() => setSel(null)} actions={actions} /> : (
        <ChatHeader
          title={title}
          sub={sub}
          avatar={group ? (
            <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: WA.avatar, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="people" size={20} color={WA.avatarIcon} width={2.2} />
            </View>
          ) : <Avatar name={title} size={38} />}
          onBack={back}
          onTitle={group ? () => router.push({ pathname: '/koox/[id]', params: { id: String(id) } }) : other ? () => personMenu(other.user_id, other.full_name) : undefined}
          onVoice={canWrite ? () => placeCall(String(id), 'cod', title) : undefined}
          onVideo={canWrite ? () => placeCall(String(id), 'muuqaal', title) : undefined}
        />
      )}

      {live ? (
        <Pressable onPress={() => { tap('medium'); router.push({ pathname: '/wac/[id]', params: { id: live.id, title } }); }}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: WA.accent, opacity: pressed ? 0.85 : 1 })}>
          <Icon name={live.media === 'muuqaal' ? 'video' : 'phone'} size={19} color="#FFFFFF" width={2} />
          <Text style={{ flex: 1, color: '#FFFFFF', fontWeight: '600', fontSize: 15 }}>{tr("Wicitaan kooxeed ayaa socda", "A group call is on")}</Text>
          <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 15 }}>Ku biir</Text>
        </Pressable>
      ) : null}
      {err ? <View style={{ padding: 10 }}><Notice tone="warn" text={err} /></View> : null}

      {!msgs ? <View style={{ padding: 16, gap: 10 }}><Skeleton h={40} w="60%" /><Skeleton h={40} w="50%" style={{ alignSelf: 'flex-end' }} /></View> : (
        <ChatView
          messages={msgs}
          mine={(m) => m.author === me && m.kind !== 'nidaam'}
          names={(m) => (group ? m.author_name || 'Qof' : thread.kind === 'xubin' && !staff ? 'Fiqi Group' : null)}
          colorNames={group}
          readAt={dm ? null : thread.kind === 'xubin' ? (staff ? thread.member_read_at : thread.staff_read_at) : null}
          selected={sel?.id ?? null}
          onLongPress={(m) => setSel(m)}
          onPressMsg={sel ? () => setSel(null) : undefined}
          onName={group ? (m) => { if (m.author) personMenu(m.author, m.author_name || 'Qof'); } : undefined}
          disabled={blockedOther ? tr("Waad xannibtay qofkan. Riix magaciisa sare si aad uga qaaddo.", "You blocked this person. Tap their name above to unblock.") : !canWrite ? tr("Maamulayaasha kooxda oo keliya ayaa fariin qori kara.", "Only the group’s admins can write here.") : null}
          header={(
            <View style={{ alignSelf: 'center', maxWidth: 330, backgroundColor: WA.system, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, marginBottom: 6 }}>
              <Text style={{ fontSize: 12.5, lineHeight: 17, color: WA.icon, textAlign: 'center' }}>
                {group ? tr("Fariimaha kooxdan waxaa arka xubnaha kooxda iyo maamulka Fiqi Group. Is-ixtiraam.", "Group members and Fiqi Group’s administrators see these messages. Be respectful.")
                  : dm ? tr("Fariimahan adiga iyo qofkan oo keliya ayaa arka — shaqaaluhu ma arki karaan.", "Only you and this person see these messages — staff can’t.")
                  : tr("Halkan kala hadal kooxda Fiqi Group si gaar ah. Ha u dirin furaha ama PIN-ka lacagta.", "Talk privately with the Fiqi Group team here. Never send a password or money PIN.")}
              </Text>
            </View>
          )}
          onSend={async (body) => {
            try { await sendMessage(String(id), body, me, staff); }
            catch (e) { toast(friendly(e as { code?: string; message?: string }, 'Lama diri karin.'), 'bad'); }
          }}
        />
      )}
    </View>
  );
}
