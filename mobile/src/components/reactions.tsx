/** The reaction row under a piece of news: tap to add, tap again to take back. */
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Radius } from '@/constants/theme';
import { type Counts, KINDS, type Kind, myReactions, react, ZERO } from '@/lib/reactions';
import { tr } from '@/lib/i18n';
import { tap, useTheme } from '@/ui/kit';
import { useToast } from '@/ui/toast';

function Pill({ emoji, label, n, on, onPress, dark }: { emoji: string; label: string; n: number; on: boolean; onPress: () => void; dark?: boolean }) {
  const t = useTheme();
  const bg = dark ? (on ? 'rgba(255,255,255,0.28)' : 'rgba(255,255,255,0.12)') : on ? t.ink : t.surface2;
  const fg = dark ? '#FFFFFF' : on ? t.onPri : t.ink;
  return (
    <Pressable accessibilityRole="button" aria-pressed={on} accessibilityLabel={`${label}${n ? `, ${n}` : ''}`} hitSlop={4} onPress={onPress}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, height: 34, paddingHorizontal: 12, borderRadius: Radius.pill, backgroundColor: bg,
        transform: [{ scale: pressed ? 0.9 : 1 }] })}>
      <Text style={{ fontSize: 15 }}>{emoji}</Text>
      <Text style={{ fontSize: 13.5, fontWeight: '600', color: fg, fontVariant: ['tabular-nums'] }}>{n ? String(n) : label}</Text>
    </Pressable>
  );
}

export function Reactions({ id, counts, dark }: { id: string; counts?: Counts; dark?: boolean }) {
  const toast = useToast();
  // What this phone just did wins over the totals loaded with the list.
  const [local, setLocal] = useState<{ id: string; c: Counts; mine: Kind[] } | null>(null);
  const c = local?.id === id ? local.c : counts || ZERO;
  const mine = local?.id === id ? local.mine : myReactions(id);

  const toggle = async (k: Kind) => {
    const on = !mine.includes(k);
    tap(on ? 'medium' : 'light');
    const before = local;
    setLocal({ id, mine: on ? [...mine, k] : mine.filter((x) => x !== k), c: { ...c, [k]: Math.max(0, c[k] + (on ? 1 : -1)) } });
    try {
      const fresh = await react(id, k, on);
      setLocal({ id, c: fresh, mine: myReactions(id) });
    } catch {
      setLocal(before);
      toast(tr('Lama diri karin — isku day mar kale', 'Couldn’t send — please try again'), 'bad');
    }
  };

  return (
    <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
      {KINDS().map(([k, emoji, label]) => <Pill key={k} emoji={emoji} label={label} n={c[k]} on={mine.includes(k)} onPress={() => toggle(k)} dark={dark} />)}
    </View>
  );
}
