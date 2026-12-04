/**
 * 30 maalmood oo khayr ah — a small gift every day for 30 days, each day a
 * different project (LaunchGood's Ramadan Challenge showed how much steady,
 * small, daily giving adds up — and it works any month, not only Ramadan).
 *   not started  what it is, the daily amount, the reminder time, start
 *   running      day n of 30, a ring of days given, the streak, a 30-day
 *                calendar to tick, today's project with "Give $x", and
 *                what it has added up to
 * Everything stays on this phone; the reminders are local notifications.
 */
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, Share, Text, View } from 'react-native';

import { Cover } from '@/components/campaign';
import { Ring } from '@/components/feed';
import { Radius } from '@/constants/theme';
import { getCampaigns, useLoad } from '@/lib/api';
import { SITE } from '@/lib/config';
import { mineFirst, useCountry } from '@/lib/country';
import { money } from '@/lib/format';
import { currentLang, tr } from '@/lib/i18n';
import { type Challenge, challenge, challengeCause, challengeDay, clearChallenge, markGiven, startChallenge, streak, todayYmd } from '@/lib/push';
import { Icon } from '@/ui/icon';
import { Button, Notice, Screen, Skeleton, tap, Txt, useTheme } from '@/ui/kit';
import { useToast } from '@/ui/toast';

const AMOUNTS = [1, 3, 5, 10];
const TIMES = (): [number, number, string][] => [[6, 0, tr('Subaxdii', 'Morning')], [13, 0, tr('Duhurkii', 'Midday')], [19, 0, tr('Maqribka kadib', 'After Maghrib')], [21, 0, tr('Habeenkii', 'Night')]];

export default function ThirtyDays() {
  const [c, setC] = useState<Challenge | null>(() => challenge());
  useFocusEffect(useCallback(() => { setC(challenge()); }, []));
  return c && challengeDay(c) <= 30 ? <Running c={c} onChange={setC} /> : <Start onStart={setC} finished={c} />;
}

function Start({ onStart, finished }: { onStart: (c: Challenge) => void; finished: Challenge | null }) {
  const t = useTheme();
  const toast = useToast();
  const { code } = useCountry();
  const { data: camps, loading } = useLoad(async () => (await getCampaigns()).filter((x) => x.status === 'furan'), []);
  const [amount, setAmount] = useState(3);
  const [time, setTime] = useState(2);
  const [tomorrow, setTomorrow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [h, m] = TIMES()[time];

  const begin = async () => {
    if (!camps?.length) return;
    setBusy(true);
    const d = new Date();
    if (tomorrow) d.setDate(d.getDate() + 1);
    const start = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    try {
      const plan = mineFirst(camps, code).map((x) => ({ slug: x.slug, title: x.title }));
      const next = await startChallenge({ start, amount, hour: h, minute: m, plan }, currentLang());
      tap('success');
      toast(next.ids.length ? tr('Waa la bilaabay — xusuusin ayaad heli doontaa maalin kasta', 'Started — you’ll get a reminder every day') : tr('Waa la bilaabay — ogeysiisyada taleefanka waa xiran yihiin, markaa halkan ka eeg maalin kasta', 'Started — notifications are off, so check in here each day'));
      onStart(next);
    } finally { setBusy(false); }
  };

  return (
    <Screen>
      <View style={{ alignItems: 'center', gap: 10, paddingTop: 8 }}>
        <Text style={{ fontSize: 48 }}>🌙</Text>
        <Txt v="h1" center>{tr('30 maalmood oo khayr ah', '30 days of good')}</Txt>
        <Text style={{ fontSize: 15.5, lineHeight: 23, color: t.muted, textAlign: 'center' }}>
          {tr('Wax yar bixi maalin kasta, muddo 30 maalmood ah — maalin kasta mashruuc kale. $3 maalintii waa $90 bishii: ceel, daawo, buug.', 'Give a little every day for 30 days — a different project each day. $3 a day is $90 a month: a well, medicine, books.')}
        </Text>
      </View>
      {finished ? <Notice tone="ok" text={tr(`Waad dhammaysay ${finished.given.length} maalmood oo khayr ah — Alle ha ka aqbalo. Mid kale ma bilaabaysaa?`, `You completed ${finished.given.length} days of good — may God accept it. Start another?`)} /> : null}

      <View style={{ gap: 10 }}>
        <Txt v="label">{tr('Inta maalintii', 'How much a day')}</Txt>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {AMOUNTS.map((a) => (
            <Pressable key={a} onPress={() => { tap(); setAmount(a); }} accessibilityRole="radio" aria-checked={amount === a}
              style={{ flex: 1, height: 64, borderRadius: Radius.lg, alignItems: 'center', justifyContent: 'center', gap: 1, backgroundColor: amount === a ? t.ink : t.surface2 }}>
              <Text style={{ fontSize: 18, fontWeight: '700', color: amount === a ? '#FFFFFF' : t.ink }}>${a}</Text>
              <Text style={{ fontSize: 11.5, color: amount === a ? 'rgba(255,255,255,0.7)' : t.muted }}>${a * 30} / 30</Text>
            </Pressable>
          ))}
        </View>
      </View>

      <View style={{ gap: 10 }}>
        <Txt v="label">{tr('Goorma lagu xusuusiyo', 'When to remind you')}</Txt>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {TIMES().map(([hh, mm, label], i) => (
            <Pressable key={label} onPress={() => { tap(); setTime(i); }} accessibilityRole="radio" aria-checked={time === i}
              style={{ paddingHorizontal: 14, height: 40, borderRadius: Radius.pill, justifyContent: 'center', backgroundColor: time === i ? t.ink : t.surface2 }}>
              <Text style={{ fontSize: 14, fontWeight: '600', color: time === i ? '#FFFFFF' : t.ink }}>{label} · {String(hh).padStart(2, '0')}:{String(mm).padStart(2, '0')}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      <View style={{ flexDirection: 'row', gap: 8 }}>
        {[[false, tr('Maanta bilow', 'Start today')], [true, tr('Berri bilow', 'Start tomorrow')]].map(([v, label]) => (
          <Pressable key={String(v)} onPress={() => { tap(); setTomorrow(v as boolean); }} accessibilityRole="radio" aria-checked={tomorrow === v}
            style={{ flex: 1, height: 44, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: tomorrow === v ? t.ink : t.surface2 }}>
            <Text style={{ fontSize: 14.5, fontWeight: '600', color: tomorrow === v ? '#FFFFFF' : t.ink }}>{label as string}</Text>
          </Pressable>
        ))}
      </View>

      {loading ? <Skeleton h={50} /> : camps?.length ? (
        <Button title={tr(`Bilow — $${amount} maalintii`, `Start — $${amount} a day`)} icon="sparkle" loading={busy} onPress={begin} haptic="medium" />
      ) : <Notice text={tr('Hadda mashruuc furan ma jiro — marka mid la furo ayaad bilaabi kartaa.', 'No project is open right now — you can start once one opens.')} />}
      <Txt v="small" center>{tr('Wax lacag ah si toos ah lagaama jarayo — maalin kasta adiga ayaa bixinaya, xusuusintuna waa caawimaad keliya. Taleefankan keliya ayaa la kaydiyaa.', 'Nothing is taken automatically — you give each day yourself; the reminder only helps. Kept on this phone only.')}</Txt>
    </Screen>
  );
}

function Running({ c, onChange }: { c: Challenge; onChange: (c: Challenge | null) => void }) {
  const t = useTheme();
  const today = challengeDay(c);
  const cause = challengeCause(c, Math.max(1, today));
  const givenToday = c.given.includes(todayYmd());
  const { data: camps } = useLoad(getCampaigns, [], 'ololeyaasha');
  const camp = camps?.find((x) => x.slug === cause?.slug);
  const days = Array.from({ length: 30 }, (_, i) => {
    const d = new Date(`${c.start}T00:00:00`);
    d.setDate(d.getDate() + i);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
  const s = streak(c);
  const toggle = (date: string) => { const next = markGiven(date, !c.given.includes(date)); tap(); if (next) onChange(next); };

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 18 }}>
        <Ring pct={(c.given.length / 30) * 100} size={92} stroke={8} label={`${c.given.length}/30`} />
        <View style={{ flex: 1, gap: 4 }}>
          <Txt v="h1">{today ? tr(`Maalinta ${today}aad`, `Day ${today}`) : tr('Berri ayuu bilaabmayaa', 'Starts tomorrow')}</Txt>
          <Text style={{ fontSize: 14.5, color: t.muted }}>{tr(`${s} maalmood oo isku xiga 🔥 · ${money(c.given.length * c.amount)} la bixiyay`, `${s}-day streak 🔥 · ${money(c.given.length * c.amount)} given`)}</Text>
        </View>
      </View>

      {cause && today >= 1 ? (
        <View style={{ gap: 12, padding: 16, borderRadius: Radius.xl, backgroundColor: t.surface2 }}>
          <Text style={{ fontSize: 13, fontWeight: '600', color: t.muted }}>{tr('MASHRUUCA MAANTA', 'TODAY’S PROJECT')}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            {camp ? <View style={{ width: 56, height: 56, borderRadius: 14, overflow: 'hidden' }}><Cover c={camp} iconSize={22} /></View> : null}
            <Text style={{ flex: 1, fontSize: 17, lineHeight: 23, fontWeight: '600', color: t.ink }}>{cause.title}</Text>
          </View>
          {givenToday ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Icon name="checkCircle" size={20} color={t.ink} width={2} />
              <Text style={{ flex: 1, fontSize: 15, color: t.ink }}>{tr('Maanta waad bixisay — Alle ha ka aqbalo.', 'You gave today — may God accept it.')}</Text>
            </View>
          ) : (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button title={tr(`Bixi $${c.amount}`, `Give $${c.amount}`)} icon="heart" full={false} style={{ flex: 1 }} haptic="medium"
                onPress={() => router.push({ pathname: '/bixi/[slug]', params: { slug: cause.slug, lacag: String(c.amount) } })} />
              <Button title={tr('Waan bixiyay', 'I’ve given')} kind="secondary" icon="check" full={false} style={{ flex: 1 }} onPress={() => toggle(todayYmd())} />
            </View>
          )}
        </View>
      ) : null}

      <View style={{ gap: 10 }}>
        <Txt v="h2">{tr('30-ka maalmood', 'The 30 days')}</Txt>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {days.map((d, i) => {
            const on = c.given.includes(d);
            const isToday = d === todayYmd();
            const future = i + 1 > today;
            return (
              <Pressable key={d} disabled={future} onPress={() => toggle(d)} accessibilityRole="checkbox" aria-checked={on} aria-disabled={future}
                accessibilityLabel={tr(`Maalinta ${i + 1}`, `Day ${i + 1}`)}
                style={{ width: '15%', aspectRatio: 1, borderRadius: 12, alignItems: 'center', justifyContent: 'center',
                  backgroundColor: on ? t.ink : future ? t.surface2 : t.bg, borderWidth: isToday ? 2 : on || future ? 0 : 1, borderColor: isToday ? t.ink : t.line2 }}>
                {on ? <Icon name="check" size={16} color="#FFFFFF" width={2.6} /> : <Text style={{ fontSize: 14, fontWeight: '600', color: future ? t.muted : t.ink }}>{i + 1}</Text>}
              </Pressable>
            );
          })}
        </View>
        <Txt v="small">{tr('Riix maalin si aad u calaamadiso inaad bixisay (ama uga saarto).', 'Tap a day to mark it given (or unmark it).')}</Txt>
      </View>

      <Button title={tr('Ku casuum saaxiib', 'Invite a friend')} kind="secondary" icon="share"
        onPress={() => Share.share({ message: tr(`Waxaan ku jiraa “30 maalmood oo khayr ah” — $${c.amount} maalintii mashruuc kale. Ii raac: ${SITE}`, `I’m doing “30 days of good” — $${c.amount} a day to a different project. Join me: ${SITE}`) })} />
      <Button title={tr('Jooji 30-ka maalmood', 'Stop the 30 days')} kind="ghost" onPress={async () => { await clearChallenge(); onChange(null); }} />
    </Screen>
  );
}
