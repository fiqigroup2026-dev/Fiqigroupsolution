/**
 * The community's voice in the feed:
 *   PollCard    a question with choices; tap one to vote, tap it again to
 *               take the vote back. Before voting you see only the choices
 *               (so the counts don't sway you); after, the bars and %.
 *   NoticeCard  a death, a wedding, a birth, an achievement — with one tap
 *               to answer: "Alle ha u naxariisto" or "Hambalyo".
 */
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Radius } from '@/constants/theme';
import { type Notice, type NoticeKind, type Poll } from '@/lib/api';
import { myNoticeTaps, myVotes, tapNotice, vote } from '@/lib/community';
import { flag } from '@/lib/country';
import { ago } from '@/lib/format';
import { fmtDate, tr } from '@/lib/i18n';
import { Icon, type IconName } from '@/ui/icon';
import { tap, useTheme } from '@/ui/kit';
import { useToast } from '@/ui/toast';

export function PollCard({ p }: { p: Poll }) {
  const t = useTheme();
  const toast = useToast();
  const [mine, setMine] = useState<number | null>(() => myVotes()[p.id] ?? null);
  const [counts, setCounts] = useState(p.counts);
  const [busy, setBusy] = useState(false);
  const total = counts.reduce((s, n) => s + n, 0);
  const show = mine !== null || p.closed;
  const top = Math.max(...counts);

  const pick = async (i: number) => {
    if (busy || p.closed) return;
    const next = mine === i ? null : i;
    tap(next === null ? 'light' : 'medium');
    const before = { mine, counts };
    // show the result straight away; the server's answer replaces it
    const guess = [...counts];
    if (mine !== null) guess[mine] = Math.max(0, guess[mine] - 1);
    if (next !== null) guess[next] += 1;
    setMine(next); setCounts(guess); setBusy(true);
    try { setCounts(await vote(p.id, next)); }
    catch { setMine(before.mine); setCounts(before.counts); toast(tr('Codka lama diri karin — isku day mar kale', 'Couldn’t send your vote — try again'), 'bad'); }
    finally { setBusy(false); }
  };

  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 11 }}>
        <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: t.ink, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="chart" size={19} color="#FFFFFF" width={1.9} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 15, fontWeight: '600', color: t.ink }}>{tr('Codbixinta bulshada', 'Community poll')}</Text>
          <Text style={{ fontSize: 13, color: t.muted }}>
            {p.country ? `${flag(p.country)} ` : ''}{p.closed ? tr('Waa la xiray', 'Closed') : p.closes_at ? tr(`Waxay xirmaysaa ${fmtDate(p.closes_at)}`, `Closes ${fmtDate(p.closes_at)}`) : ago(p.created_at)}
          </Text>
        </View>
      </View>
      <Text style={{ fontSize: 17, lineHeight: 23, fontWeight: '600', color: t.ink }}>{p.question}</Text>
      {p.note ? <Text style={{ fontSize: 14.5, lineHeight: 21, color: t.ink2 }}>{p.note}</Text> : null}
      <View style={{ gap: 8 }}>
        {p.options.map((o, i) => {
          const n = counts[i] || 0;
          const pct = total ? Math.round((n / total) * 100) : 0;
          const chosen = mine === i;
          return (
            <Pressable key={i} onPress={() => pick(i)} disabled={p.closed} accessibilityRole="radio" aria-checked={chosen} aria-disabled={p.closed}
              accessibilityLabel={show ? `${o}, ${pct}%` : o}
              style={({ pressed }) => ({ minHeight: 48, borderRadius: Radius.md, overflow: 'hidden', justifyContent: 'center', borderWidth: chosen ? 2 : 1,
                borderColor: chosen ? t.ink : t.line2, backgroundColor: t.bg, opacity: pressed ? 0.75 : 1 })}>
              {show ? <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${pct}%`, backgroundColor: n === top && n ? '#E4E4E7' : t.surface2 }} /> : null}
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10 }}>
                {chosen ? <Icon name="checkCircle" size={18} color={t.ink} width={2} /> : null}
                <Text style={{ flex: 1, fontSize: 15.5, fontWeight: chosen ? '600' : '500', color: t.ink }}>{o}</Text>
                {show ? <Text style={{ fontSize: 14.5, fontWeight: '600', color: t.ink, fontVariant: ['tabular-nums'] }}>{pct}%</Text> : null}
              </View>
            </Pressable>
          );
        })}
      </View>
      <Text style={{ fontSize: 13, color: t.muted }}>
        {total} {tr('cod', total === 1 ? 'vote' : 'votes')} · {p.closed ? tr('Natiijada kama dambaysta ah', 'Final result') : mine !== null ? tr('Riix doorashadaada mar kale si aad u beddesho', 'Tap your choice again to change it') : tr('Codkaagu waa qarsoodi', 'Your vote is anonymous')}
      </Text>
    </View>
  );
}

export const NOTICE: () => Record<NoticeKind, { label: string; icon: IconName; emoji: string; answer: string }> = () => ({
  geeri: { label: tr('Geeri', 'Passing'), icon: 'heart', emoji: '🤲', answer: tr('Alle ha u naxariisto', 'May God have mercy on them') },
  aroos: { label: tr('Aroos', 'Wedding'), icon: 'sparkle', emoji: '🎉', answer: tr('Hambalyo', 'Congratulations') },
  dhalasho: { label: tr('Dhalasho', 'Birth'), icon: 'sparkle', emoji: '👶', answer: tr('Hambalyo', 'Congratulations') },
  guul: { label: tr('Guul', 'Achievement'), icon: 'flag', emoji: '🎓', answer: tr('Hambalyo', 'Congratulations') },
  ogeysiis: { label: tr('Ogeysiis', 'Notice'), icon: 'bell', emoji: '🤝', answer: tr('Waan arkay', 'Seen') },
});

export function NoticeCard({ n }: { n: Notice }) {
  const t = useTheme();
  const toast = useToast();
  const k = NOTICE()[n.kind] || NOTICE().ogeysiis;
  const [on, setOn] = useState(() => myNoticeTaps().has(n.id));
  const [count, setCount] = useState(n.reactions);
  const loss = n.kind === 'geeri';
  const press = async () => {
    const next = !on;
    tap(next ? 'medium' : 'light');
    setOn(next); setCount((c) => Math.max(0, c + (next ? 1 : -1)));
    try { setCount(await tapNotice(n.id, next)); }
    catch { setOn(!next); setCount(n.reactions); toast(tr('Lama diri karin — isku day mar kale', 'Couldn’t send — try again'), 'bad'); }
  };
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 11 }}>
        <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: t.surface2, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontSize: 19 }}>{k.emoji}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 15, fontWeight: '600', color: t.ink }}>{k.label}</Text>
          <Text numberOfLines={1} style={{ fontSize: 13, color: t.muted }}>{n.country ? `${flag(n.country)} ` : ''}{tr(`Waxaa soo diray ${n.name}`, `Shared by ${n.name}`)} · {ago(n.created_at)}</Text>
        </View>
      </View>
      <View style={{ gap: 4, paddingVertical: 14, paddingHorizontal: 16, borderRadius: Radius.xl, backgroundColor: loss ? '#F4F4F5' : '#FAFAFA', borderWidth: 1, borderColor: t.line }}>
        {loss ? <Text style={{ fontSize: 13.5, color: t.muted, fontStyle: 'italic' }}>Innaa lillaahi wa innaa ilayhi raajicuun</Text> : null}
        <Text style={{ fontSize: 17, lineHeight: 23, fontWeight: '600', color: t.ink }}>{n.title}</Text>
        {n.body ? <Text style={{ fontSize: 15, lineHeight: 22, color: t.ink2 }}>{n.body}</Text> : null}
      </View>
      <Pressable onPress={press} accessibilityRole="button" aria-pressed={on} accessibilityLabel={`${k.answer}${count ? `, ${count}` : ''}`}
        style={({ pressed }) => ({ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8, height: 38, paddingHorizontal: 14, borderRadius: Radius.pill,
          backgroundColor: on ? t.ink : t.surface2, transform: [{ scale: pressed ? 0.95 : 1 }] })}>
        <Text style={{ fontSize: 15 }}>{k.emoji}</Text>
        <Text style={{ fontSize: 14, fontWeight: '600', color: on ? '#FFFFFF' : t.ink }}>{k.answer}</Text>
        {count ? <Text style={{ fontSize: 14, color: on ? '#FFFFFF' : t.muted, fontVariant: ['tabular-nums'] }}>· {count}</Text> : null}
      </Pressable>
    </View>
  );
}

/** "Share a notice with the community" — a quiet row that opens the form. */
export function ShareNotice() {
  const t = useTheme();
  return (
    <Pressable onPress={() => { tap(); router.push('/ogeysiis-cusub'); }} accessibilityRole="button"
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: Radius.xl, borderWidth: 1, borderColor: t.line2, borderStyle: 'dashed', opacity: pressed ? 0.6 : 1 })}>
      <Icon name="plus" size={18} color={t.ink} width={2} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 15, fontWeight: '600', color: t.ink }}>{tr('La wadaag bulshada ogeysiis', 'Share news with the community')}</Text>
        <Text style={{ fontSize: 13, color: t.muted }}>{tr('Geeri, aroos, dhalasho ama guul', 'A passing, a wedding, a birth or an achievement')}</Text>
      </View>
    </Pressable>
  );
}
