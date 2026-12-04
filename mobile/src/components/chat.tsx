/**
 * The conversation, WhatsApp-style.
 *   Wallpaper, my messages light green on the right, theirs white on the
 *   left; the first bubble of a run has the little tail. Time and ticks sit
 *   inside the bubble (one grey tick sent, two blue ticks read). Day chips,
 *   coloured names in groups, centred system and call notes. A rounded
 *   composer with a round green send button.
 *   Long-press selects a message (the screen turns its header into an
 *   action bar); tapping again clears it.
 */
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MaxWidth, WA } from '@/constants/theme';
import { callsAvailable, type Media } from '@/lib/calls';
import type { Msg } from '@/lib/chat';
import { soDate } from '@/lib/format';
import { Icon, type IconName } from '@/ui/icon';
import { tap, useTheme } from '@/ui/kit';
import { tr } from '@/lib/i18n';

const time = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
function dayLabel(iso: string) {
  const d = new Date(iso);
  const now = new Date();
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (d.toDateString() === now.toDateString()) return 'Maanta';
  if (d.toDateString() === y.toDateString()) return 'Shalay';
  return soDate(iso);
}

/** WhatsApp-like name colours in groups (one per person). */
const NAME_COLORS = ['#1F7AEC', '#C2410C', '#7C3AED', '#0E7490', '#BE185D', '#15803D', '#B45309', '#4F46E5'];
const nameColor = (id?: string | null) => NAME_COLORS[(id || '').split('').reduce((s, c) => s + c.charCodeAt(0), 0) % NAME_COLORS.length];

/** How many messages a conversation opens with. */
const PAGE = 120;

export function ChatView({ messages, mine, onSend, header, note, names, bottomInset = 0, disabled, readAt, colorNames, onLongPress, onName, selected, onPressMsg }: {
  messages: Msg[]; mine: (m: Msg) => boolean; onSend: (body: string) => Promise<void>; header?: React.ReactNode; note?: string;
  names?: (m: Msg) => string | null | undefined; bottomInset?: number; disabled?: string | null;
  /** When the other side last read the conversation — my messages up to then show blue ticks. */
  readAt?: string | null;
  colorNames?: boolean;
  onLongPress?: (m: Msg) => void;
  onName?: (m: Msg) => void;
  /** The selected message (long-press), highlighted like WhatsApp. */
  selected?: number | null;
  onPressMsg?: (m: Msg) => void;
}) {
  const t = useTheme();
  const ins = useSafeAreaInsets();
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  // A long group chat opens on its latest messages; earlier ones load on request
  // (drawing hundreds of bubbles at once is what makes a chat slow to open).
  const [shown, setShown] = useState(PAGE);
  const start = Math.max(0, messages.length - shown);
  const list = start ? messages.slice(start) : messages;
  useEffect(() => { const id = setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 60); return () => clearTimeout(id); }, [messages.length]);

  const send = async () => {
    const body = text.trim();
    if (!body || busy) return;
    tap(); setBusy(true);
    try { await onSend(body); setText(''); } finally { setBusy(false); }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: WA.wallpaper }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}>
      <ScrollView ref={scroll} contentContainerStyle={{ paddingHorizontal: 10, paddingVertical: 10, maxWidth: MaxWidth, width: '100%', alignSelf: 'center' }} keyboardDismissMode="interactive"
        maintainVisibleContentPosition={start || shown > PAGE ? { minIndexForVisible: 2 } : undefined}>
        {header}
        {start ? (
          <Pressable onPress={() => { tap(); setShown((n) => n + PAGE); }} accessibilityRole="button" hitSlop={6}
            style={({ pressed }) => ({ alignSelf: 'center', marginVertical: 6, paddingHorizontal: 14, paddingVertical: 7, borderRadius: 16, backgroundColor: '#FFFFFF', opacity: pressed ? 0.7 : 1 })}>
            <Text style={{ fontSize: 13, fontWeight: '600', color: WA.accentText }}>{tr(`Fariimaha hore · ${start}`, `Earlier messages · ${start}`)}</Text>
          </Pressable>
        ) : <View />}
        {list.map((m, k) => {
          const i = start + k;
          const me = mine(m);
          const day = dayLabel(m.created_at);
          const showDay = i === 0 || dayLabel(messages[i - 1].created_at) !== day;
          const prev = messages[i - 1];
          const startsRun = !prev || showDay || prev.author !== m.author || prev.kind !== 'qoraal' || prev.sender !== m.sender;
          const who = !me && startsRun ? names?.(m) : null;
          const read = me && !!readAt && m.created_at <= readAt;
          const isSel = selected === m.id;
          return (
            <View key={m.id}>
              {showDay ? (
                <View style={{ alignSelf: 'center', marginVertical: 8, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, backgroundColor: '#FFFFFF',
                  shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 1, shadowOffset: { width: 0, height: 1 }, elevation: 1 }}>
                  <Text style={{ fontSize: 12.5, color: WA.meta, fontWeight: '500' }}>{day}</Text>
                </View>
              ) : null}
              {m.kind === 'nidaam' || m.kind === 'wac' ? (
                <View style={{ alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6, marginVertical: 5, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8,
                  backgroundColor: m.kind === 'nidaam' ? WA.system : '#FFFFFF', maxWidth: '86%' }}>
                  {m.kind === 'wac' ? (
                    <Icon name={/aan laga|diiday/.test(m.body) ? 'phoneOff' : m.body.includes('muuqaal') ? 'video' : 'phone'} size={14} color={/aan laga|diiday/.test(m.body) ? t.bad : WA.meta} width={2} />
                  ) : null}
                  <Text style={{ fontSize: 12.5, color: '#54656F', textAlign: 'center' }}>{m.body} · {time(m.created_at)}</Text>
                </View>
              ) : (
                <Pressable onLongPress={onLongPress && !m.deleted_at ? () => { tap('medium'); onLongPress(m); } : undefined} delayLongPress={300}
                  onPress={onPressMsg ? () => onPressMsg(m) : undefined}
                  style={{ marginTop: startsRun ? 6 : 2, marginHorizontal: -10, paddingHorizontal: 10, backgroundColor: isSel ? 'rgba(29,171,97,0.18)' : 'transparent', alignItems: me ? 'flex-end' : 'flex-start' }}>
                  <View style={{ maxWidth: '82%', marginLeft: me ? 0 : 8, marginRight: me ? 8 : 0 }}>
                    {startsRun ? (
                      <View style={{ position: 'absolute', top: 0, width: 0, height: 0, borderTopWidth: 12, borderTopColor: me ? WA.outgoing : WA.incoming,
                        ...(me ? { right: -7, borderRightWidth: 8, borderRightColor: 'transparent' } : { left: -7, borderLeftWidth: 8, borderLeftColor: 'transparent' }) }} />
                    ) : null}
                    <View style={{ paddingLeft: 9, paddingRight: 9, paddingTop: 6, paddingBottom: 6, borderRadius: 8,
                      borderTopRightRadius: me && startsRun ? 0 : 8, borderTopLeftRadius: !me && startsRun ? 0 : 8,
                      backgroundColor: me ? WA.outgoing : WA.incoming, shadowColor: '#000', shadowOpacity: 0.07, shadowRadius: 0.5, shadowOffset: { width: 0, height: 1 }, elevation: 1 }}>
                      {who ? (
                        <Text onPress={onName ? () => onName(m) : undefined} numberOfLines={1}
                          style={{ fontSize: 13.5, fontWeight: '600', color: colorNames ? nameColor(m.author) : WA.accentText, marginBottom: 1 }}>{who}</Text>
                      ) : null}
                      <Text style={m.deleted_at ? { fontSize: 15, lineHeight: 21, color: WA.meta, fontStyle: 'italic' } : { fontSize: 15.5, lineHeight: 21, color: '#111B21' }}>
                        {m.deleted_at ? (me ? tr("Waad tirtirtay fariintan", "You deleted this message") : tr("Fariintan waa la tirtiray", "This message was deleted")) : m.body}
                      </Text>
                      <View style={{ alignSelf: 'flex-end', flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 1 }}>
                        <Text style={{ fontSize: 11, color: WA.meta }}>{time(m.created_at)}</Text>
                        {me && !m.deleted_at ? <Icon name={read ? 'ticks' : 'check'} size={15} color={read ? WA.ticks : WA.meta} width={2} /> : null}
                      </View>
                    </View>
                  </View>
                </Pressable>
              )}
            </View>
          );
        })}
        {note ? (
          <View style={{ alignSelf: 'center', marginTop: 12, maxWidth: 320, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, backgroundColor: WA.system }}>
            <Text style={{ textAlign: 'center', fontSize: 12.5, color: '#54656F', lineHeight: 17 }}>{note}</Text>
          </View>
        ) : null}
      </ScrollView>
      <View style={{ paddingHorizontal: 6, paddingTop: 6, paddingBottom: (bottomInset || ins.bottom) + 6 }}>
        {disabled ? (
          <View style={{ alignSelf: 'center', paddingHorizontal: 14, paddingVertical: 10, borderRadius: 8, backgroundColor: '#FFFFFF', marginBottom: 4 }}>
            <Text style={{ textAlign: 'center', color: WA.meta, fontSize: 13.5 }}>{disabled}</Text>
          </View>
        ) : (
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 6, maxWidth: MaxWidth, width: '100%', alignSelf: 'center' }}>
            <View style={{ flex: 1, minHeight: 48, borderRadius: 24, backgroundColor: '#FFFFFF', paddingHorizontal: 18, justifyContent: 'center',
              shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 1, shadowOffset: { width: 0, height: 1 }, elevation: 1 }}>
              <TextInput value={text} onChangeText={setText} placeholder="Fariin" placeholderTextColor={WA.meta} multiline maxLength={2000} accessibilityLabel="Fariin"
                style={{ maxHeight: 130, color: '#111B21', fontSize: 16.5, paddingTop: 12, paddingBottom: 12 }} />
            </View>
            <Pressable onPress={send} disabled={!text.trim() || busy} accessibilityRole="button" accessibilityLabel="Dir"
              style={({ pressed }) => ({ width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center',
                backgroundColor: WA.accent, opacity: pressed ? 0.8 : 1 })}>
              <Icon name="send" size={21} color="#FFFFFF" width={2} />
            </Pressable>
          </View>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

/** WhatsApp's conversation header: back, avatar, name and status, call buttons. */
export function ChatHeader({ title, sub, avatar, onBack, onVoice, onVideo, right, onTitle }: {
  title: string; sub?: string | null; avatar: React.ReactNode; onBack?: () => void; onVoice?: () => void; onVideo?: () => void; right?: React.ReactNode; onTitle?: () => void;
}) {
  const t = useTheme();
  const ins = useSafeAreaInsets();
  return (
    <View style={{ paddingTop: ins.top + 4, paddingBottom: 6, paddingRight: 6, backgroundColor: WA.header, borderBottomWidth: 0.5, borderBottomColor: t.line2, flexDirection: 'row', alignItems: 'center' }}>
      {onBack ? (
        <Pressable onPress={() => { tap(); onBack(); }} hitSlop={8} accessibilityRole="button" accessibilityLabel="Dib u noqo" style={{ paddingLeft: 8, paddingRight: 2, paddingVertical: 8 }}>
          <Icon name="back" size={23} color="#111B21" width={2.1} />
        </Pressable>
      ) : <View style={{ width: 12 }} />}
      <Pressable disabled={!onTitle} onPress={onTitle} style={({ pressed }) => ({ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 2, opacity: pressed ? 0.7 : 1 })}>
        {avatar}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={{ fontSize: 17, fontWeight: '600', color: '#111B21' }}>{title}</Text>
          {sub ? <Text numberOfLines={1} style={{ fontSize: 13, color: WA.meta }}>{sub}</Text> : null}
        </View>
      </Pressable>
      {onVideo ? <HeaderIcon icon="video" label="Wicitaan muuqaal" onPress={onVideo} /> : null}
      {onVoice ? <HeaderIcon icon="phone" label="Wicitaan cod" onPress={onVoice} /> : null}
      {right}
    </View>
  );
}

/** WhatsApp's selection bar: close, count, actions. */
export function SelectionHeader({ onClose, actions }: { onClose: () => void; actions: { icon: IconName; label: string; onPress: () => void }[] }) {
  const ins = useSafeAreaInsets();
  return (
    <View style={{ paddingTop: ins.top + 4, paddingBottom: 6, paddingRight: 6, backgroundColor: WA.header, borderBottomWidth: 0.5, borderBottomColor: '#DEDEE2', flexDirection: 'row', alignItems: 'center' }}>
      <Pressable onPress={() => { tap(); onClose(); }} hitSlop={8} accessibilityRole="button" accessibilityLabel="Ka noqo" style={{ paddingHorizontal: 12, paddingVertical: 10 }}>
        <Icon name="close" size={22} color="#111B21" width={2.1} />
      </Pressable>
      <Text style={{ flex: 1, fontSize: 18, fontWeight: '600', color: '#111B21' }}>1</Text>
      {actions.map((a) => <HeaderIcon key={a.label} icon={a.icon} label={a.label} onPress={a.onPress} />)}
    </View>
  );
}

function HeaderIcon({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={() => { tap(); onPress(); }} hitSlop={4} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => ({ padding: 10, opacity: pressed ? 0.5 : 1 })}>
      <Icon name={icon} size={22} color="#111B21" width={1.9} />
    </Pressable>
  );
}

/** Start a call from a conversation: opens the call screen, or explains why this app can't call yet. */
export function placeCall(threadId: string, media: Media, title?: string) {
  if (!callsAvailable()) {
    Alert.alert('Wicitaan', Platform.OS === 'web'
      ? tr("Wicitaannada waxaa laga sameeyaa app-ka taleefanka.", "Calls are made from the phone app.")
      : tr("Wicitaannadu waxay u baahan yihiin nooca cusub ee app-ka Fiqi Group (Expo Go kuma jiraan). Inta ka horreysa, qor fariin.", "Calls need the latest Fiqi Group app (not Expo Go). Until then, send a message."));
    return;
  }
  router.push({ pathname: '/wac/[id]', params: { id: 'cusub', thread: threadId, media, ...(title ? { title } : {}) } });
}
