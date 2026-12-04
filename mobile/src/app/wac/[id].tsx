/**
 * The call screen, full screen like WhatsApp's.
 *   /wac/cusub?thread=…&media=cod|muuqaal&title=…   start (or join a running group call)
 *   /wac/<id>?incoming=1                              a one-to-one call ringing for me
 *   /wac/<id>                                         join a group call in progress
 * One-to-one calls ring for 45 seconds, then count as unanswered. Leaving a
 * one-to-one call ends it; leaving a group call ends it only for the last
 * person in it.
 */
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StatusBar, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';


import { answerCall, type CallRow, callsAvailable, callToken, endCall, getCall, isOver, type Media, RING_MS, sideOf, startCall, watchCall } from '@/lib/calls';
import { initials } from '@/lib/format';
import { can, useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { Icon, type IconName } from '@/ui/icon';
import { tap } from '@/ui/kit';
import { tr } from '@/lib/i18n';

const BG = '#0B2A1E';

export default function CallScreen() {
  const p = useLocalSearchParams<{ id: string; thread?: string; media?: Media; incoming?: string; title?: string }>();
  const ins = useSafeAreaInsets();
  const { profile } = useSession();
  const staff = can.staff(profile);
  const me = profile?.id || '';
  const available = callsAvailable();
  const [call, setCall] = useState<CallRow | null>(null);
  const [pass, setPass] = useState<{ url: string; token: string } | null>(null);
  const [ringing, setRinging] = useState(!!p.incoming);
  const [title, setTitle] = useState(p.title || '');
  const [others, setOthers] = useState(0);
  const [since, setSince] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [note, setNote] = useState<string | null>(null);
  const begun = useRef(false);
  const closing = useRef(false);

  const close = useCallback((msg?: string) => {
    if (closing.current) return;
    closing.current = true;
    if (msg) setNote(msg);
    setPass(null);
    setTimeout(() => { if (router.canGoBack()) router.back(); else router.replace('/'); }, msg ? 1400 : 200);
  }, []);

  const join = useCallback(async (c: CallRow) => {
    try { const t = await callToken(c.id); setPass({ url: t.url, token: t.token }); }
    catch (e) { close((e as Error).message); }
  }, [close]);

  // Start, join or load the call — once.
  useEffect(() => {
    if (!available || !me || begun.current) return;
    begun.current = true;
    (async () => {
      try {
        if (p.id === 'cusub' && p.thread) {
          const c = await startCall(p.thread, p.media === 'muuqaal' ? 'muuqaal' : 'cod', sideOf(staff), me);
          setCall(c);
          await join(c);
        } else {
          const c = await getCall(p.id);
          if (!c || isOver(c.status)) { close('Wicitaankan wuu dhammaaday.'); return; }
          setCall(c);
          if (!p.incoming) await join(c);
        }
      } catch (e) { close((e as Error).message || tr("Wicitaanka lama bilaabi karin.", "The call couldn’t start.")); }
    })();
  }, [available, me, p.id, p.thread, p.media, p.incoming, staff, join, close]);

  // Who it is.
  useEffect(() => {
    if (!call || p.title) return;
    (async () => {
      if (call.is_group) {
        const { data } = await supabase.from('chat_threads').select('name').eq('id', call.thread_id).maybeSingle();
        setTitle(data?.name || 'Koox');
      } else if (call.thread_kind === 'xubin' && !staff) setTitle('Kooxda Fiqi Group');
      else {
        const { data } = await supabase.rpc('chat_people', { p_thread: call.thread_id });
        const other = ((data || []) as { user_id: string; full_name: string }[]).find((x) => x.user_id !== me);
        if (other) setTitle(other.full_name);
        else if (call.thread_kind === 'xubin') {
          const { data: th } = await supabase.from('chat_threads').select('name').eq('id', call.thread_id).maybeSingle();
          setTitle(th?.name || 'Xubin');
        }
      }
    })();
  }, [call, p.title, staff, me]);

  // Follow the call: the other side answers, declines or hangs up.
  useEffect(() => {
    if (!call) return;
    return watchCall(call.id, (row) => {
      setCall(row);
      if (isOver(row.status) && !row.is_group) close(row.status === 'la diiday' ? tr("Wicitaanka waa la diiday", "Call declined") : row.status === 'laga waayay' ? tr("Lagama jawaabin", "No answer") : tr("Wicitaanku wuu dhammaaday", "Call ended"));
      if (ringing && row.status === 'socda' && row.answered_by && row.answered_by !== me) close(tr("Qof kale ayaa qaatay.", "Someone else answered."));
    });
  }, [call?.id, ringing, me, close]); // eslint-disable-line react-hooks/exhaustive-deps

  // A one-to-one call nobody answers ends after 45 seconds.
  useEffect(() => {
    if (!call || call.is_group || call.started_by !== me || call.status !== 'garaacaya') return;
    const left = RING_MS - (Date.now() - new Date(call.created_at).getTime());
    const id = setTimeout(() => { void endCall(call, me, { timedOut: true }); close('Lagama jawaabin'); }, Math.max(0, left));
    return () => clearTimeout(id);
  }, [call, me, close]);

  // The timer starts when someone else is there.
  const onPeople = useCallback((n: number) => {
    setOthers(n);
    if (n > 0) setSince((s) => s ?? Date.now());
  }, []);
  useEffect(() => { if (!since) return; const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, [since]);

  const accept = async () => {
    if (!call) return;
    tap('medium');
    const row = await answerCall(call.id);
    if (!row) { close(tr("Qof kale ayaa qaatay, ama wicitaanku wuu dhammaaday.", "Someone else answered, or the call ended.")); return; }
    setCall(row); setRinging(false);
    await join(row);
  };
  const decline = async () => {
    tap();
    // A member's call to the team rings every staff member: one of them saying "not now" mustn't end it for the rest.
    if (call && !(staff && call.thread_kind === 'xubin')) await endCall(call, me, { declined: true });
    close();
  };
  const onLeave = (alone: boolean) => {
    if (call && (!call.is_group || alone)) void endCall(call, me);
    close();
  };

  const clock = since ? (() => { const s = Math.floor((now - since) / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; })() : null;
  const status = note || (!call ? 'Diyaarinaya…'
    : call.is_group ? (clock ? `${others + 1} qof · ${clock}` : 'Ku biiraya…')
    : ringing ? (call.media === 'muuqaal' ? 'Wicitaan muuqaal ah…' : 'Wicitaan cod ah…')
    : others === 0 ? (call.started_by === me && call.status === 'garaacaya' ? 'Garaacaya…' : 'Xiriirinaya…')
    : clock || 'Xiriirsan');

  // eslint-disable-next-line @typescript-eslint/no-require-imports -- LiveKit only exists in app builds
  const CallRoom = available && pass ? (require('@/components/call-room') as typeof import('@/components/call-room')).default : null;

  if (CallRoom && pass && call) {
    return (
      <>
        <StatusBar barStyle="light-content" />
        <CallRoom url={pass.url} token={pass.token} video={call.media === 'muuqaal'} title={title} status={status} onLeave={onLeave} onPeople={onPeople} />
      </>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: BG }}>
      <StatusBar barStyle="light-content" />
      <View style={{ flex: 1, paddingTop: ins.top + 60, alignItems: 'center', gap: 14, paddingHorizontal: 30 }}>
        <View style={{ width: 120, height: 120, borderRadius: 60, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontWeight: '700', fontSize: 42, color: '#06713F' }}>{initials(title || 'Fiqi Group')}</Text>
        </View>
        <Text style={{ fontWeight: '700', fontSize: 26, color: '#FFFFFF', textAlign: 'center' }}>{title || ' '}</Text>
        <Text style={{ fontWeight: '600', fontSize: 16, color: 'rgba(255,255,255,0.85)', textAlign: 'center' }}>
          {available ? status : tr("Wicitaannadu waxay u baahan yihiin nooca cusub ee app-ka Fiqi Group (Expo Go iyo website-ka kuma jiraan). Inta ka horreysa, qor fariin.", "Calls need the latest Fiqi Group app (not Expo Go or the website). Until then, send a message.")}
        </Text>
      </View>
      <View style={{ paddingBottom: ins.bottom + 36, paddingHorizontal: 30 }}>
        {available && ringing && call && call.status === 'garaacaya' ? (
          <View style={{ flexDirection: 'row', justifyContent: 'space-around' }}>
            <Round icon="phoneOff" label={staff && call.thread_kind === 'xubin' ? 'Hadda maya' : 'Diid'} bg="#E0434B" onPress={decline} />
            <Round icon={call.media === 'muuqaal' ? 'video' : 'phone'} label="Ka jawaab" bg="#13A85F" onPress={accept} />
          </View>
        ) : (
          <View style={{ alignItems: 'center' }}>
            <Round icon="close" label="Xir" bg="rgba(255,255,255,0.18)" onPress={() => { if (call && !ringing && !call.is_group && call.started_by === me) void endCall(call, me); close(); }} />
          </View>
        )}
      </View>
    </View>
  );
}

function Round({ icon, label, bg, onPress }: { icon: IconName; label: string; bg: string; onPress: () => void }) {
  return (
    <View style={{ alignItems: 'center', gap: 8, width: 84 }}>
      <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label}
        style={({ pressed }) => ({ width: 66, height: 66, borderRadius: 33, backgroundColor: bg, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.75 : 1 })}>
        <Icon name={icon} size={28} color="#FFFFFF" width={2} />
      </Pressable>
      <Text style={{ fontWeight: '600', fontSize: 12.5, color: 'rgba(255,255,255,0.85)' }}>{label}</Text>
    </View>
  );
}
