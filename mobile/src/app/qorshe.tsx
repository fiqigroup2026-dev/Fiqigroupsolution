/**
 * Qorshaha deeqda — a giving plan. Most regular giving in the world is
 * automatic; mobile money (EVC, Zaad, Sahal) can't be charged that way, so
 * the plan is a promise to yourself plus a reminder: monthly, every Friday,
 * or every night of Ramadan (or the last ten), at the time you choose. The
 * reminder opens the donate screen with the amount and campaign filled in.
 * Nothing is sent anywhere — the plan and its reminders live on the phone.
 */
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { Radius } from '@/constants/theme';
import { getCampaigns, useLoad } from '@/lib/api';
import { fmtDate, useLang } from '@/lib/i18n';
import { monthlyGifts, stopMonthly } from '@/lib/card';
import { receipts } from '@/lib/prefs';
import { clearGivingPlan, type GivingPlan, givingPlan, pushMessage, setGivingPlan } from '@/lib/push';
import { Icon } from '@/ui/icon';
import { Button, Card, Chip, Notice, Screen, Segmented, tap, Txt, useTheme } from '@/ui/kit';
import { useToast } from '@/ui/toast';

const AMOUNTS = [5, 10, 25, 50, 100];
const TIMES: [number, number][] = [[8, 0], [13, 0], [19, 0], [21, 30]];
const DAYS = [1, 5, 10, 15, 20, 25, 28];
const hm = (h: number, m: number) => `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
/** Next Ramadan's first night — an estimate (1 Ramadan 1448 ≈ 8 Feb 2027); the person can move it. */
const NEXT_RAMADAN = '2027-02-08';

export default function GivingPlanScreen() {
  const t = useTheme();
  const toast = useToast();
  const { lang, tr } = useLang();
  const params = useLocalSearchParams<{ slug?: string; lacag?: string }>();
  const { data: camps } = useLoad(getCampaigns, [], 'ololeyaasha');
  const open = useMemo(() => (camps || []).filter((c) => c.status === 'furan').slice(0, 8), [camps]);
  const [plan, setPlan] = useState<GivingPlan | null>(() => givingPlan());
  const [cadence, setCadence] = useState<GivingPlan['cadence']>(plan?.cadence || 'bil');
  const [day, setDay] = useState(plan?.day || 1);
  const [time, setTime] = useState<[number, number]>(plan ? [plan.hour, plan.minute] : [19, 0]);
  const [amount, setAmount] = useState(plan?.amount || Number(params.lacag) || 10);
  const [slug, setSlug] = useState<string | null>(plan?.slug ?? params.slug ?? null);
  const [start, setStart] = useState(plan?.ramadanStart || NEXT_RAMADAN);
  const [nights, setNights] = useState<30 | 10>(plan?.nights || 30);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const moveStart = (d: number) => { const x = new Date(`${start}T00:00:00`); x.setDate(x.getDate() + d); setStart(x.toISOString().slice(0, 10)); };
  const title = slug ? (open.find((c) => c.slug === slug)?.title || plan?.title || null) : null;
  const yearly = cadence === 'bil' ? amount * 12 : cadence === 'jimce' ? amount * 52 : amount * nights;
  const month = new Date().toISOString().slice(0, 7);
  const thisMonth = receipts.list().filter((r) => r.at.startsWith(month));

  const save = async () => {
    setBusy(true); setErr(null);
    try {
      const p = await setGivingPlan({ cadence, day, hour: time[0], minute: time[1], amount, slug, title, ramadanStart: start, nights }, lang);
      setPlan(p);
      toast(tr('Qorshahaaga waa la dejiyay — waan ku xusuusin doonnaa', 'Your plan is set — we’ll remind you'));
    } catch (e) { setErr(pushMessage(e)); } finally { setBusy(false); }
  };

  const summary = plan ? (plan.cadence === 'bil'
    ? tr(`$${plan.amount} bil walba, maalinta ${plan.day} · ${hm(plan.hour, plan.minute)}`, `$${plan.amount} every month, on day ${plan.day} · ${hm(plan.hour, plan.minute)}`)
    : plan.cadence === 'jimce'
      ? tr(`$${plan.amount} Jimce walba · ${hm(plan.hour, plan.minute)}`, `$${plan.amount} every Friday · ${hm(plan.hour, plan.minute)}`)
      : tr(`$${plan.amount} habeen kasta oo Ramadaan (${plan.nights === 10 ? '10-ka dambe' : '30'}) · ${hm(plan.hour, plan.minute)}`, `$${plan.amount} each night of Ramadan (${plan.nights === 10 ? 'last 10' : 'all 30'}) · ${hm(plan.hour, plan.minute)}`)) : '';

  return (
    <Screen>
      <View style={{ gap: 6 }}>
        <Txt v="eyebrow">{tr('Qorshaha deeqda', 'Giving plan')}</Txt>
        <Txt v="h1">{tr('Deeq joogto ah — xitaa mid yar', 'Give regularly — even a little')}</Txt>
        <Txt>{tr('“Camalka Alle ugu jecel yahay waa kan joogtada ah, xitaa haddii uu yar yahay.” Dooro inta, goorta iyo meesha — taleefankaaga ayaa ku xusuusinaya, deeqdaduna laba riix ayay ku jirtaa.', '“The deeds most loved by God are those done regularly, even if small.” Choose how much, when and where — your phone reminds you, and giving is two taps away.')}</Txt>
      </View>

      {plan ? (
        <Card style={{ gap: 10, padding: 16, borderRadius: Radius.lg, backgroundColor: t.surface2 }}>
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
            <Icon name="check" size={22} color={t.ink} width={2} />
            <View style={{ flex: 1 }}>
              <Txt v="h3">{summary}</Txt>
              <Txt v="small">{plan.title || tr('Halka ugu baahida badan', 'Where it’s needed most')} · {tr(`${plan.ids.length} xasuusin`, `${plan.ids.length} reminder${plan.ids.length === 1 ? '' : 's'}`)}</Txt>
            </View>
          </View>
          <Txt v="small">{tr(`Bishan: ${thisMonth.length} deeq laga bixiyay taleefankan.`, `This month: ${thisMonth.length} gift${thisMonth.length === 1 ? '' : 's'} from this phone.`)}</Txt>
          <Button title={tr('Jooji qorshaha', 'Stop the plan')} kind="ghost" small onPress={async () => { await clearGivingPlan(); setPlan(null); toast(tr('Qorshaha waa la joojiyay', 'Plan stopped')); }} />
        </Card>
      ) : null}

      <Segmented options={[['bil', tr('Bil walba', 'Monthly')], ['jimce', tr('Jimce walba', 'Fridays')], ['ramadan', tr('Ramadaan', 'Ramadan')]]} value={cadence} onChange={(v) => { tap(); setCadence(v); }} />

      {cadence === 'bil' ? (
        <Group label={tr('Maalinta bisha', 'Day of the month')}>
          {DAYS.map((d) => <Chip key={d} label={String(d)} on={day === d} onPress={() => setDay(d)} />)}
        </Group>
      ) : cadence === 'ramadan' ? (
        <View style={{ gap: 12 }}>
          <Group label={tr('Habeenka koowaad (qiyaas — hubi masjidkaaga)', 'First night (estimate — check with your mosque)')}>
            <Step onPress={() => moveStart(-1)} icon="back" label="−1" />
            <Text style={{ fontSize: 16, fontWeight: '700', color: t.ink, minWidth: 120, textAlign: 'center' }}>{fmtDate(start, lang)}</Text>
            <Step onPress={() => moveStart(1)} icon="chevron" label="+1" />
          </Group>
          <Group label={tr('Habeennada', 'Nights')}>
            <Chip label={tr('Dhammaan 30-ka', 'All 30')} on={nights === 30} onPress={() => setNights(30)} />
            <Chip label={tr('10-ka habeen ee dambe', 'The last 10 nights')} on={nights === 10} onPress={() => setNights(10)} />
          </Group>
        </View>
      ) : null}

      <Group label={tr('Goorta', 'Time')}>
        {TIMES.map(([h, m]) => <Chip key={hm(h, m)} label={hm(h, m)} on={time[0] === h && time[1] === m} onPress={() => setTime([h, m])} />)}
      </Group>
      <Group label={tr('Inta (USD)', 'Amount (USD)')}>
        {AMOUNTS.map((a) => <Chip key={a} label={`$${a}`} on={amount === a} onPress={() => setAmount(a)} />)}
      </Group>
      <View style={{ gap: 8 }}>
        <Txt v="label">{tr('Meesha', 'Where')}</Txt>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingRight: 8 }}>
          <Chip label={tr('Halka ugu baahida badan', 'Where it’s needed most')} on={!slug} onPress={() => setSlug(null)} />
          {open.map((c) => <Chip key={c.slug} label={c.title.length > 28 ? `${c.title.slice(0, 27)}…` : c.title} on={slug === c.slug} onPress={() => setSlug(c.slug)} />)}
        </ScrollView>
      </View>

      <Notice text={tr(`Sannad gudihiis: $${yearly} — taas oo ah ${Math.round(yearly / 25)} toddobaad oo cunto qoys ah (qiyaas $25 toddobaadkii).`, `Over a year: $${yearly} — about ${Math.round(yearly / 25)} weeks of food for a family (at roughly $25 a week).`)} />
      {err ? <Txt v="small" color={t.bad}>{err}</Txt> : null}
      <Button title={plan ? tr('Cusboonaysii qorshaha', 'Update the plan') : tr('Deji qorshaha', 'Set the plan')} icon="bell" loading={busy} haptic="medium" onPress={save} />
      <Txt v="small" center>{tr('Lacag si toos ah lagaama jarayo — adiga ayaa bixinaya mar kasta. Qorshaha iyo xasuusinta waxay ku jiraan taleefankaaga oo keliya.', 'Nothing is charged automatically — you give each time yourself. The plan and reminders live only on this phone.')}</Txt>
      <Button title={tr('Hadda bixi', 'Give now')} kind="secondary" onPress={() => router.push(slug ? { pathname: '/bixi/[slug]', params: { slug, lacag: String(amount) } } : '/ololeyaasha')} />
      <MonthlyCards />
    </Screen>
  );
}

/** Monthly gifts by card (Stripe): they really are automatic — each can be stopped here. */
function MonthlyCards() {
  const t = useTheme();
  const toast = useToast();
  const { tr } = useLang();
  const [list, setList] = useState(() => monthlyGifts());
  const [busy, setBusy] = useState<string | null>(null);
  if (!list.length) return null;
  return (
    <View style={{ gap: 8 }}>
      <Txt v="label">{tr('Deeqaha bishii ee kaarka (si toos ah)', 'Monthly card gifts (automatic)')}</Txt>
      {list.map((m) => (
        <View key={m.reference} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: Radius.lg, backgroundColor: t.surface2 }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ fontSize: 15.5, fontWeight: '600', color: t.ink }}>${m.amount}{tr('/bil', '/mo')} · {m.title}</Text>
            <Text style={{ fontSize: 13, color: t.muted }}>{tr('Laga bilaabay', 'Since')} {fmtDate(m.at)}</Text>
          </View>
          <Button title={tr('Jooji', 'Stop')} kind="secondary" small full={false} loading={busy === m.reference} onPress={async () => {
            setBusy(m.reference);
            try { await stopMonthly(m.reference); setList(monthlyGifts()); toast(tr('Deeqda bishii waa la joojiyay', 'The monthly gift was stopped')); }
            catch (e) { toast((e as Error).message, 'bad'); } finally { setBusy(null); }
          }} />
        </View>
      ))}
    </View>
  );
}

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      <Txt v="label">{label}</Txt>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>{children}</View>
    </View>
  );
}

function Step({ onPress, icon, label }: { onPress: () => void; icon: 'back' | 'chevron'; label: string }) {
  const t = useTheme();
  return (
    <Pressable onPress={() => { tap(); onPress(); }} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed }) => ({ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: t.surface2, opacity: pressed ? 0.6 : 1 })}>
      <Icon name={icon} size={18} color={t.ink} width={2} />
    </Pressable>
  );
}
