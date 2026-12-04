/**
 * Tabaruc — giving to one campaign.
 *
 * Online (when an administrator has switched WaafiPay on): the donor picks
 * an amount, gets a PIN prompt on their own phone, and the app polls until
 * WaafiPay answers. The app never sees a WaafiPay key or the PIN.
 * Otherwise: the organisation's mobile-money numbers, copyable, and a
 * one-tap WhatsApp or SMS message to send the reference.
 * Both show the project at the top, a sponsor's match when there is one
 * ("your $25 becomes $50"), and count the gift towards a personal
 * fundraiser when it was opened from one (?ururiye=slug).
 * When card payments are on: a switch between mobile money and
 * Card / Apple Pay / Google Pay (Stripe's checkout page), once or every
 * month — card first for people outside Somalia.
 * ?kaar=1 opens on card, ?bil=1 on monthly, ?qurbaan=<names> makes the gift a
 * qurbani for those names (every way to pay carries it). After a one-off
 * card gift, the thank-you invites making it monthly (research: monthly
 * givers stay ~80% vs ~32%).
 */
import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Linking, Pressable, Text, TextInput, View } from 'react-native';
import Animated, { FadeIn, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import { Radius } from '@/constants/theme';
import { Cover } from '@/components/campaign';
import { type Campaign, getCampaign, getMatches, getOrg, type Match, type Org, useLoad } from '@/lib/api';
import { digits, intlPhone, money, moneyShort } from '@/lib/format';
import { contactFor, dialOf, flag, nameOf, useCountry } from '@/lib/country';
import { getPref, receipts, setPref } from '@/lib/prefs';
import { payByCard, rememberMonthly, type Cadence } from '@/lib/card';
import { challenge, scheduleImpactDigest, followCampaign, isFollowing, markGiven, pushMessage } from '@/lib/push';
import { supabase } from '@/lib/supabase';
import { tr, useLang } from '@/lib/i18n';
import { Icon } from '@/ui/icon';
import { Button, Card, Check, Empty, Field, Notice, Screen, Segmented, Skeleton, tap, Txt, useTheme } from '@/ui/kit';
import { useToast } from '@/ui/toast';

const PRESETS = [10, 25, 50, 100];
const FUNDS = (): [string, string, string][] => [['Guud', tr('Guud', 'General'), tr('Halka ugu baahida badan', 'Where it’s needed most')], ['Sadaqo', tr('Sadaqo', 'Sadaqah'), tr('Sadaqo ikhtiyaari ah', 'A voluntary sadaqah')], ['Zakada', tr('Zakada', 'Zakat'), tr('Sanduuq gooni ah', 'Kept in its own fund')]];

function normalizePhone(input: string) {
  let d = digits(input);
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('252')) d = d.slice(3);
  if (d.startsWith('0')) d = d.slice(1);
  return /^[1-9][0-9]{8}$/.test(d) ? d : null;
}
const wallet = (d: string) => ({ '61': 'EVC Plus', '77': 'EVC Plus', '63': 'Zaad', '90': 'Sahal' } as Record<string, string>)[d.slice(0, 2)] || null;

async function call(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke('waafi-bixi', { body });
  if (error) {
    let msg = '';
    try { msg = (await (error as { context?: Response }).context?.json())?.error || ''; } catch { /* not JSON */ }
    const e = new Error(msg || tr('Xiriirka lama helin. Hubi internetkaaga oo isku day mar kale.', 'No connection. Check your internet and try again.')) as Error & { offline?: boolean };
    e.offline = !(error as { context?: unknown }).context;
    throw e;
  }
  return data as { state: 'pending' | 'approved' | 'declined'; reference: string; message?: string; amount?: number; receipt_token?: string };
}

/** Ask WaafiPay every 4 s for up to 3 minutes; null if it never answered. */
async function poll(reference: string, stopped: () => boolean) {
  const until = Date.now() + 180_000;
  while (!stopped() && Date.now() < until) {
    await new Promise((r) => setTimeout(r, 4000));
    try { const r = await call({ action: 'status', reference }); if (r.state !== 'pending') return r; } catch { /* a dropped poll is fine */ }
  }
  return null;
}

export default function Give() {
  const { slug, lacag, ururiye, kaar, bil, qurbaan } = useLocalSearchParams<{ slug: string; lacag?: string; ururiye?: string; kaar?: string; bil?: string; qurbaan?: string }>();
  const { data, loading } = useLoad(async () => {
    const [d, org] = await Promise.all([getCampaign(String(slug)), getOrg()]);
    const match = d ? (await getMatches(d.campaign.campaign_id).catch(() => []))[0] ?? null : null;
    return d ? { c: d.campaign, zakat: d.zakat, org, match } : null;
  }, [slug]);
  if (loading) return <Screen top><Skeleton h={60} /><Skeleton h={200} r={20} /></Screen>;
  if (!data) return <Screen top><Empty icon="flag" title={tr('Ololahan lama helin', 'Campaign not found')} /></Screen>;
  if (data.c.status !== 'furan') return <Screen top><Empty icon="lock" title={tr('Ololahan waa xiran yahay', 'This campaign is closed')} text={tr('Tabaruc cusub ma qaato. Mahadsanid.', 'It no longer takes gifts. Thank you.')} /></Screen>;
  return <Methods d={data} start={Number(lacag) || undefined} fundraiser={ururiye} preferCard={kaar === '1'} monthly={bil === '1'} qurbaan={qurbaan?.trim() || undefined} />;
}

/** Mobile money (WaafiPay or the numbers), and — when it is on — card / Apple Pay / Google Pay. */
function Methods({ d, start, fundraiser, preferCard, monthly, qurbaan }: { d: { c: Campaign; zakat: boolean; org: Org | null; match: Match | null }; start?: number; fundraiser?: string; preferCard?: boolean; monthly?: boolean; qurbaan?: string }) {
  const t = useTheme();
  const { code } = useCountry();
  const card = !!d.org?.card_payments_enabled;
  const [via, setVia] = useState<'mobile' | 'kaar'>(card && (preferCard || (code && code !== 'SO')) ? 'kaar' : 'mobile');
  const top = card ? <Segmented<'mobile' | 'kaar'> options={[['mobile', tr('Lacag mobile', 'Mobile money')], ['kaar', tr('Kaar · Apple/Google Pay', 'Card · Apple/Google Pay')]]} value={via} onChange={setVia} /> : null;
  if (card && via === 'kaar') return <CardPay c={d.c} zakat={d.zakat} org={d.org!} start={start} match={d.match} fundraiser={fundraiser} top={top} monthly={monthly} qurbaan={qurbaan} />;
  return d.org?.online_payments_enabled
    ? <Online c={d.c} zakat={d.zakat} org={d.org} start={start} match={d.match} fundraiser={fundraiser} top={top} qurbaan={qurbaan} />
    : <Manual c={d.c} org={d.org} t={t} match={d.match} fundraiser={fundraiser} start={start} top={top} qurbaan={qurbaan} />;
}

/* ================================================================== card */
function CardPay({ c, zakat, org, start, match, fundraiser, top, monthly: startMonthly, qurbaan }: { c: Campaign; zakat: boolean; org: Org; start?: number; match: Match | null; fundraiser?: string; top: ReactNode; monthly?: boolean; qurbaan?: string }) {
  const { lang } = useLang();
  const t = useTheme();
  const last = getPref<{ name: string; anon: boolean; email?: string } | null>('donor', null);
  const [amount, setAmount] = useState<number>(start && start >= 1 ? start : 25);
  const [custom, setCustom] = useState(start && !PRESETS.includes(start) ? String(start) : '');
  const [fund, setFund] = useState('Guud');
  const [name, setName] = useState(last?.name || '');
  const [anon, setAnon] = useState(last?.anon || false);
  const [email, setEmail] = useState(last?.email || '');
  const [cadence, setCadence] = useState<Cadence>(startMonthly && !qurbaan ? 'monthly' : 'once');
  const monthly = cadence === 'monthly';
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [result, setResult] = useState<Awaited<ReturnType<typeof payByCard>> | null>(null);
  const ok = amount >= 1 && amount <= 10000;

  const pay = async () => {
    setErr(null);
    if (!ok) return setErr(tr('Lacagtu waa inay u dhexeyso $1 iyo $10,000.', 'The amount must be between $1 and $10,000.'));
    if (name.trim().length < 2 && !anon) return setErr(tr('Geli magacaaga, ama dooro in aan magacaaga la muujin.', 'Enter your name, or choose not to show it.'));
    if (email.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) return setErr(tr('Iimaylku sax ma aha.', 'The email isn’t valid.'));
    setBusy(true);
    try {
      const r = await payByCard({ campaign_id: c.campaign_id, amount, fund, donor_name: name.trim(), is_anonymous: anon, email: email.trim() || null, cadence, fundraiser: fundraiser || null,
        ...(qurbaan ? { dedication_kind: 'qurbaan', dedication_name: qurbaan } : {}) });
      setPref('donor', { ...(getPref<Record<string, unknown>>('donor', {}) || {}), name: name.trim(), anon, email: email.trim(), amount });
      if (r.state === 'paid' || r.state === 'active') {
        tap('success');
        if (r.receipt_token) receipts.add({ token: r.receipt_token, title: c.title, amount, at: new Date().toISOString() });
        if (r.state === 'active') { rememberMonthly({ reference: r.reference, amount, title: c.title, slug: c.slug, at: new Date().toISOString(), cadence }); scheduleImpactDigest(lang).catch(() => {}); }
        if (challenge()) markGiven();
      }
      setResult(r);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };

  if (result && (result.state === 'paid' || result.state === 'active')) {
    return (
      <Screen top>
        <Animated.View entering={FadeIn.duration(260)} style={{ alignItems: 'center', gap: 14, paddingTop: 30 }}>
          <View style={{ width: 84, height: 84, borderRadius: 42, backgroundColor: t.ink, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="check" size={40} color="#FFFFFF" width={2.6} />
          </View>
          <Txt v="display" center>{tr('Mahadsanid', 'Thank you')}</Txt>
          <Txt center>{result.state === 'active' ? tr(`${money(amount)} bil walba ayaa hadda u socda “${c.title}”. Waad joojin kartaa goor walba (Aniga → Qorshaha deeqda).`, `${money(amount)} a month now goes to “${c.title}”. You can stop it any time (Me → Giving plan).`)
            : tr(`${money(amount)} ayaa la helay oo lagu daray “${c.title}”.`, `${money(amount)} was received for “${c.title}”.`)}</Txt>
        </Animated.View>
        {result.receipt_token ? <Button title={tr('Fur rasiidkaaga', 'Open your receipt')} icon="receipt" onPress={() => router.replace({ pathname: '/rasiid/[token]', params: { token: result.receipt_token! } })} />
          : <Notice text={tr('Rasiidku wuxuu soo muuqanayaa daqiiqad gudaheed — Stripe sidoo kale iimayl ayuu kuu soo diray.', 'Your receipt will appear within a minute — Stripe has also emailed you.')} />}
        {result.state === 'paid' && !qurbaan ? (
          <View style={{ gap: 10, padding: 16, borderRadius: Radius.xl, backgroundColor: t.surface2 }}>
            <Txt v="h3">{tr(`Ka dhig ${money(amount)} bil walba?`, `Make it ${money(amount)} every month?`)}</Txt>
            <Txt v="small">{tr(`Deeq joogto ah ayaa mashaariicda u ogolaata inay qorsheeyaan — ${money(amount * 12)} sannadkii. Waad joojin kartaa goor walba.`, `A regular gift lets projects plan ahead — ${money(amount * 12)} a year. Stop any time.`)}</Txt>
            <Button title={tr('Haa, bil walba', 'Yes, every month')} icon="calendar" small onPress={() => { setCadence('monthly'); setResult(null); }} />
          </View>
        ) : null}
        <FollowAfterGift slug={c.slug} />
        <Button title={tr('Ku wadaag saaxiibbada', 'Share with friends')} kind="secondary" icon="share" onPress={() => router.push({ pathname: '/wadaag/[slug]', params: { slug: c.slug, deeq: '1' } })} />
      </Screen>
    );
  }

  return (
    <Screen top>
      {top}
      <Head c={c} label={fundraiser ? tr('Waxaad ku deeqaysaa bog shakhsi ah', 'Giving through a personal page') : tr('Waxaad ku deeqaysaa', 'You’re giving to')} />
      {match ? <MatchNote m={match} amount={ok ? amount : 0} /> : null}
      {result ? <Notice tone={result.state === 'pending' ? 'warn' : 'bad'} text={result.state === 'pending'
        ? tr('Weli lama xaqiijin. Haddii lacag lagaa jaray, waa la diiwaan gelin doonaa marka Stripe xaqiijiyo — ha bixin mar kale.', 'Not confirmed yet. If you were charged it will be recorded when Stripe confirms — don’t pay again.')
        : tr('Lacag lama bixin — waxba lagaama jarin.', 'No payment was made — you weren’t charged.')} /> : null}

      <View style={{ gap: 12 }}>
        <Step n={1} title={tr('Qiimaha', 'Amount')} />
        <Text style={{ fontSize: 44, fontWeight: '700', letterSpacing: -1, color: ok ? t.ink : t.muted, textAlign: 'center', fontVariant: ['tabular-nums'] }}>{money(ok ? amount : 0)}{monthly ? <Text style={{ fontSize: 18, color: t.muted }}>{tr(' /bil', ' /mo')}</Text> : null}</Text>
        {/* a qurbani's price is the animals chosen — no other amounts */}
        {qurbaan ? null : (
          <>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {PRESETS.map((v) => {
                const on = amount === v && !custom;
                return (
                  <Pressable key={v} onPress={() => { tap(); setAmount(v); setCustom(''); }} accessibilityRole="radio" aria-checked={on}
                    style={{ flex: 1, minHeight: 50, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? t.ink : t.surface2 }}>
                    <Text style={{ fontSize: 17, fontWeight: '700', color: on ? '#FFFFFF' : t.ink }}>${v}</Text>
                  </Pressable>
                );
              })}
            </View>
            <TextInput value={custom} onChangeText={(v) => { setCustom(v); setAmount(Number(v) || 0); }} keyboardType="decimal-pad" placeholder={tr('Qiime kale', 'Other amount')}
              placeholderTextColor={t.muted} accessibilityLabel={tr('Qiime kale', 'Other amount')}
              style={{ minHeight: 50, borderRadius: Radius.md, paddingHorizontal: 14, fontSize: 16, color: t.ink, backgroundColor: t.surface2 }} />
          </>
        )}
        {qurbaan ? <Notice text={tr(`Qurbaanka: ${qurbaan}`, `Qurbani for: ${qurbaan}`)} /> : (
          <View style={{ gap: 6 }}>
            <Segmented<Cadence> options={[['once', tr('Hal mar', 'Once')], ['monthly', tr('Bil walba', 'Every month')]]} value={cadence} onChange={setCadence} />
            <Txt v="small">{monthly ? tr(`${money(amount)} bil walba = ${money(amount * 12)} sannadkii · waad joojin kartaa goor walba (Aniga → Qorshaha deeqda)`, `${money(amount)} a month = ${money(amount * 12)} a year · stop any time (Me → Giving plan)`)
              : tr('Deeq bil walba ah ayaa mashaariicda u ogolaata inay hore u qorsheeyaan.', 'A monthly gift lets projects plan ahead.')}</Txt>
          </View>
        )}
      </View>

      <View style={{ gap: 10 }}>
        <Step n={2} title={tr('Sanduuqa iyo magacaaga', 'Fund and your name')} />
        <Segmented options={FUNDS().filter(([k]) => k !== 'Zakada' || zakat).map(([k, l]) => [k, l] as [string, string])} value={fund} onChange={setFund} />
        <Field label={tr('Magacaaga', 'Your name')} value={name} onChangeText={setName} autoComplete="name" />
        <Field label={tr('Iimaylkaaga (rasiidka Stripe)', 'Your email (Stripe’s receipt)')} optional value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
        <Check label={tr('Ha muujin magacayga bogga dadweynaha', 'Don’t show my name publicly')} value={anon} onChange={setAnon} />
      </View>

      <Step n={3} title={tr('Bixi', 'Pay')} />
      {err ? <Notice tone="bad" text={err} /> : null}
      <Button title={ok ? (monthly ? tr(`Bixi ${money(amount)} bil walba`, `Give ${money(amount)} a month`) : tr(`Bixi ${money(amount)}`, `Give ${money(amount)}`)) : tr('Dooro qiime', 'Choose an amount')}
        disabled={!ok} loading={busy} icon="lock" haptic="medium" onPress={pay} />
      <Txt v="small" center>{tr('Bogga lacag-bixinta waa Stripe — kaarkaaga Fiqi Group ma arko. Apple Pay iyo Google Pay way ka muuqdaan haddii taleefankaagu leeyahay.', 'The payment page is Stripe’s — Fiqi Group never sees your card. Apple Pay and Google Pay show if your phone has them.')}{org.card_payment_note ? ` ${org.card_payment_note}` : ''}</Txt>
    </Screen>
  );
}

/** The project being given to: its picture, name and progress. */
function Head({ c, label }: { c: Campaign; label: string }) {
  const t = useTheme();
  const goal = Number(c.goal_amount || 0);
  const pct = goal ? Math.min(100, (Number(c.total_raised) / goal) * 100) : 0;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
      <View style={{ width: 64, height: 64, borderRadius: 16, overflow: 'hidden', backgroundColor: t.surface2 }}><Cover c={c} iconSize={26} /></View>
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={{ fontSize: 13, color: t.muted }}>{label}</Text>
        <Text numberOfLines={2} style={{ fontSize: 17, lineHeight: 22, fontWeight: '700', color: t.ink }}>{c.title}</Text>
        {goal ? (
          <View style={{ height: 4, borderRadius: 2, backgroundColor: t.surface3, overflow: 'hidden' }}>
            <View style={{ width: `${Math.max(2, pct)}%`, height: '100%', backgroundColor: t.ink }} />
          </View>
        ) : null}
      </View>
    </View>
  );
}

/** A sponsor matching gifts: how much this gift becomes. */
function MatchNote({ m, amount }: { m: Match; amount: number }) {
  const t = useTheme();
  const extra = Math.min(amount, Number(m.remaining));
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: Radius.lg, backgroundColor: t.ink }}>
      <Text style={{ fontSize: 22, color: '#FFFFFF', fontWeight: '700' }}>×2</Text>
      <Text style={{ flex: 1, fontSize: 14, lineHeight: 20, color: '#FFFFFF' }}>
        {amount > 0
          ? tr(`${m.sponsor} ayaa ku daraya ${money(extra, m.currency)} — deeqdaadu waxay noqonaysaa ${money(amount + extra, m.currency)}.`, `${m.sponsor} adds ${money(extra, m.currency)} — your gift becomes ${money(amount + extra, m.currency)}.`)
          : tr(`${m.sponsor} ayaa labanlaabaya deeq kasta (${moneyShort(m.remaining, m.currency)} ayaa haray).`, `${m.sponsor} doubles every gift (${moneyShort(m.remaining, m.currency)} left).`)}
      </Text>
    </View>
  );
}

function Step({ n, title }: { n: number; title: string }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: t.ink, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: '#FFFFFF', fontSize: 13, fontWeight: '700' }}>{n}</Text>
      </View>
      <Text style={{ fontSize: 16, fontWeight: '600', color: t.ink }}>{title}</Text>
    </View>
  );
}

/* ================================================================ online */
function Online({ c, zakat, org, start, match, fundraiser, top, qurbaan }: { c: Campaign; zakat: boolean; org: Org; start?: number; match: Match | null; fundraiser?: string; top?: ReactNode; qurbaan?: string }) {
  const t = useTheme();
  const toast = useToast();
  const impact = (c.impact || []).filter((x) => x.amount >= 1 && x.amount <= 2000 && x.label).sort((a, b) => a.amount - b.amount).slice(0, 4);
  const presets = impact.length ? impact.map((x) => Number(x.amount)) : PRESETS;
  // A returning giver: name, phone and last amount come back filled in (kept on this phone only).
  const last = getPref<{ name: string; phone: string; anon: boolean; amount: number } | null>('donor', null);
  const [amount, setAmount] = useState<number>(start && start >= 1 && start <= 2000 ? start : last?.amount && presets.includes(last.amount) ? last.amount : (presets[1] ?? presets[0]));
  const [custom, setCustom] = useState(start && !presets.includes(start) ? String(start) : '');
  const [fund, setFund] = useState('Guud');
  const [name, setName] = useState(last?.name || '');
  const [anon, setAnon] = useState(last?.anon || false);
  const [phone, setPhone] = useState(last?.phone || '');
  const [ded, setDed] = useState(!!qurbaan);
  const [dedKind, setDedKind] = useState<'xus' | 'sharaf' | 'qurbaan'>(qurbaan ? 'qurbaan' : 'xus');
  const [dedName, setDedName] = useState(qurbaan || '');
  const [err, setErr] = useState<string | null>(null);
  const [stage, setStage] = useState<'form' | 'wait' | 'done' | 'declined' | 'unsure'>('form');
  const [result, setResult] = useState<{ reference?: string; message?: string; receipt_token?: string; amount?: number }>({});
  const stop = useRef(false);
  useEffect(() => () => { stop.current = true; }, []);

  const d = normalizePhone(phone);
  const ok = amount >= 1 && amount <= 2000;
  const what = impact.find((x) => Number(x.amount) === amount)?.label;

  const pay = async () => {
    setErr(null);
    if (!ok) return setErr(tr('Lacagtu waa inay u dhexeyso $1 iyo $2,000.', 'The amount must be between $1 and $2,000.'));
    if (!d) return setErr(tr("Lambarka telefoonku sax ma aha. Tusaale: 61 512 3456", "The phone number isn’t valid. Example: 61 512 3456"));
    if (name.trim().length < 2 && !anon) return setErr(tr('Geli magacaaga, ama dooro in aan magacaaga la muujin.', 'Enter your name, or choose not to show it.'));
    if (ded && dedName.trim().length < 2) return setErr(tr('Geli magaca qofka aad u bixinayso.', 'Enter the name of the person you’re giving for.'));
    tap('medium');
    setStage('wait');
    let reference = '';
    try {
      const r = await call({ action: 'start', campaign_id: c.campaign_id, amount, fund, donor_name: name.trim(), is_anonymous: anon, phone: d,
        dedication_kind: ded ? dedKind : null, dedication_name: ded ? dedName.trim() : null, fundraiser: fundraiser || null });
      reference = r.reference;
      if (r.state !== 'pending') return finish(r);
    } catch (e) {
      const x = e as Error & { offline?: boolean };
      if (x.offline) { setResult({ reference: '—' }); setStage('unsure'); } else { setErr(x.message); setStage('form'); }
      return;
    }
    const r = await poll(reference, () => stop.current);
    if (r) return finish(r);
    if (!stop.current) { setResult({ reference }); setStage('unsure'); }
  };
  const finish = (r: Awaited<ReturnType<typeof call>>) => {
    setResult(r);
    if (r.state === 'approved') {
      tap('success'); setStage('done'); toast(tr('Mahadsanid — tabaruca waa la helay', 'Thank you — your gift was received'));
      if (r.receipt_token) receipts.add({ token: r.receipt_token, title: c.title, amount: Number(r.amount ?? amount), at: new Date().toISOString() });
      setPref('donor', { name: name.trim(), phone: phone.trim(), anon, amount });
      if (challenge()) markGiven();
    }
    else { tap('warning'); setStage('declined'); }
  };

  if (stage === 'wait') return <Waiting phone={d!} amount={amount} />;
  if (stage === 'done') {
    return (
      <Screen top>
        <Animated.View entering={FadeIn.duration(260)} style={{ alignItems: 'center', gap: 14, paddingTop: 30 }}>
          <View style={{ width: 84, height: 84, borderRadius: 42, backgroundColor: t.pri, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="check" size={40} color={t.onPri} width={2.6} />
          </View>
          <Txt v="display" center>{tr('Mahadsanid', 'Thank you')}</Txt>
          <Txt center>{tr(`${money(result.amount ?? amount)} ayaa la helay oo lagu daray “${c.title}”.`, `${money(result.amount ?? amount)} was received for “${c.title}”.`)}</Txt>
          {ded && dedName.trim() ? <Txt v="small" center>{dedKind === 'xus' ? tr(`Xuska ${dedName.trim()} — Alle ha ka aqbalo, hana u noqoto sadaqo jaariya.`, `In memory of ${dedName.trim()} — may God accept it as a lasting charity.`) : tr(`Sharafta ${dedName.trim()}.`, `In honour of ${dedName.trim()}.`)}</Txt> : null}
        </Animated.View>
        {result.receipt_token ? <Button title={tr('Fur rasiidkaaga', 'Open your receipt')} icon="receipt" onPress={() => router.replace({ pathname: '/rasiid/[token]', params: { token: result.receipt_token! } })} /> : null}
        <FollowAfterGift slug={c.slug} />
        {org.card_payments_enabled ? <Button title={tr('Ka dhig bil walba (kaar, si toos ah)', 'Make it monthly (card, automatic)')} kind="secondary" icon="calendar" onPress={() => router.replace({ pathname: '/bixi/[slug]', params: { slug: c.slug, lacag: String(result.amount ?? amount), kaar: '1', bil: '1' } })} />
          : <Button title={tr('Ka dhig deeq joogto ah', 'Make it a regular gift')} kind="secondary" icon="calendar" onPress={() => router.push({ pathname: '/qorshe', params: { slug: c.slug, lacag: String(result.amount ?? amount) } })} />}
        <Button title={tr('Eeg saamaynta deeqdaada', 'See your impact')} kind="secondary" icon="sparkle" onPress={() => router.replace('/saamayn')} />
        <Button title={tr('Ku wadaag saaxiibbada', 'Share with friends')} kind="secondary" icon="share" onPress={() => router.push({ pathname: '/wadaag/[slug]', params: { slug: c.slug, deeq: '1' } })} />
        <Card style={{ gap: 6 }}>
          <Txt v="h3">{tr('Waqti ma haysaa?', 'Have some time?')}</Txt>
          <Txt v="small">{tr('Mutadawiciinta ayaa mashaariicdan fuliya — caafimaad, gaadiid, qaybinta gargaarka.', 'Volunteers carry out these projects — health, transport, aid distribution.')}</Txt>
          <Button title={tr('Noqo mutadawac', 'Volunteer')} kind="ghost" small icon="hand" full={false} onPress={() => router.replace('/mutadawac')} />
        </Card>
        <Txt v="small" center>Tixraac: {result.reference}</Txt>
      </Screen>
    );
  }
  if (stage === 'declined' || stage === 'unsure') {
    return (
      <Screen top>
        <Empty icon={stage === 'declined' ? 'alert' : 'clock'} title={stage === 'declined' ? tr('Lacag lama bixin', 'No payment was made') : tr('Weli lama xaqiijin', 'Not confirmed yet')}
          text={stage === 'declined' ? `${result.message || tr('Lacag-bixintu ma dhicin.', 'The payment didn’t go through.')} Wax lacag ah lagama jarin xisaabtaada.`
            : tr('Haddii aad PIN-ka gelisay oo lacag lagaa jaray, si toos ah ayaa loo diiwaan gelin doonaa marka WaafiPay xaqiijiyo — looma baahna inaad mar kale bixiso.', 'If you entered your PIN and were charged, it will be recorded automatically once WaafiPay confirms — there’s no need to pay again.')} />
        {result.reference ? <Txt v="small" center>Tixraacaaga: {result.reference}</Txt> : null}
        <Button title={tr('Isku day mar kale', 'Try again')} onPress={() => setStage('form')} />
      </Screen>
    );
  }

  return (
    <Screen top>
      {top}
      <Head c={c} label={fundraiser ? tr('Waxaad ku deeqaysaa bog shakhsi ah', 'Giving through a personal page') : tr('Waxaad ku deeqaysaa', 'You’re giving to')} />
      {match ? <MatchNote m={match} amount={ok ? amount : 0} /> : null}

      <View style={{ gap: 12 }}>
        <Step n={1} title={tr('Qiimaha', 'Amount')} />
        <Text style={{ fontSize: 44, fontWeight: '700', letterSpacing: -1, color: ok ? t.ink : t.muted, textAlign: 'center', fontVariant: ['tabular-nums'] }}>{money(ok ? amount : 0)}</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {presets.map((v) => {
            const on = amount === v && !custom;
            return (
              <Pressable key={v} onPress={() => { tap(); setAmount(v); setCustom(''); }} accessibilityRole="radio" aria-checked={on}
                style={{ flex: 1, minHeight: 54, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center',
                  backgroundColor: on ? t.pri : t.surface, borderWidth: 1, borderColor: on ? t.pri : t.line2 }}>
                <Text style={{ fontSize: 17, fontWeight: '800', color: on ? t.onPri : t.ink }}>${v}</Text>
              </Pressable>
            );
          })}
        </View>
        <TextInput value={custom} onChangeText={(v) => { setCustom(v); setAmount(Number(v) || 0); }} keyboardType="decimal-pad" placeholder={tr('Qiime kale', 'Other amount')}
          placeholderTextColor={t.muted} accessibilityLabel={tr('Qiime kale', 'Other amount')}
          style={{ minHeight: 50, borderRadius: Radius.md, borderWidth: 1, borderColor: custom ? t.pri : t.line2, paddingHorizontal: 14, fontSize: 16, color: t.ink, backgroundColor: t.surface }} />
        {what ? (
          <Animated.View entering={FadeIn} style={{ flexDirection: 'row', gap: 8, padding: 12, borderRadius: Radius.md, backgroundColor: t.priSoft }}>
            <Icon name="sparkle" size={18} color={t.pri} />
            <Text style={{ flex: 1, color: t.pri, fontSize: 14, fontWeight: '600' }}>{money(amount)} — {what}</Text>
          </Animated.View>
        ) : null}
      </View>

      <View style={{ gap: 10 }}>
        <Step n={2} title={tr('Sanduuqa iyo magacaaga', 'Fund and your name')} />
        <Segmented options={FUNDS().filter(([k]) => k !== 'Zakada' || zakat).map(([k, l]) => [k, l] as [string, string])} value={fund} onChange={setFund} />
        <Txt v="small">{FUNDS().find(([k]) => k === fund)?.[2]}</Txt>
      </View>

      <Field label={tr('Magacaaga', 'Your name')} value={name} onChangeText={setName} autoComplete="name" placeholder={tr('Magacaaga', 'Your name')} />
      <Field label={tr('Lambarka telefoonka', 'Phone number')} value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" placeholder="61 512 3456"
        hint={d ? `${wallet(d) || 'Lambar'} · +252 ${d.slice(0, 2)} ${d.slice(2, 5)} ${d.slice(5)}` : tr("Lambarka xisaabta lacagta ee aad ka bixinayso", "The mobile-money number you’re paying from")} />
      <Check label={tr('Ha muujin magacayga bogga dadweynaha', 'Don’t show my name publicly')} value={anon} onChange={setAnon} />
      {qurbaan ? <Notice text={tr(`Qurbaanka: ${qurbaan}`, `Qurbani for: ${qurbaan}`)} /> : <Check label={tr('U bixi magaca qof kale (xus ama sharaf)', 'Give in someone’s name (memory or honour)')} value={ded} onChange={setDed} />}
      {ded && !qurbaan ? (
        <Animated.View entering={FadeIn} style={{ gap: 12, padding: 14, borderRadius: Radius.md, borderWidth: 1, borderStyle: 'dashed', borderColor: t.pri, backgroundColor: t.priTint }}>
          <Segmented<'xus' | 'sharaf' | 'qurbaan'> options={[['xus', tr('Xus — qof dhintay', 'In memory — someone who passed away')], ['sharaf', tr('Sharaf — qof nool', 'In honour — someone living')]]} value={dedKind} onChange={setDedKind} />
          <Field label={tr('Magaca qofka', 'Their name')} value={dedName} onChangeText={setDedName} placeholder={tr('Magaca', 'Name')} hint={tr('Wuxuu ka muuqanayaa rasiidka iyo liiska bixiyayaasha.', 'It appears on the receipt and in the list of donors.')} />
        </Animated.View>
      ) : null}

      <Step n={3} title={tr('Bixi', 'Pay')} />
      {err ? <Notice tone="bad" text={err} /> : null}
      <Button title={ok ? tr(`Bixi ${money(amount)}`, `Give ${money(amount)}`) : tr('Dooro qiime', 'Choose an amount')} disabled={!ok} icon="lock" haptic="medium" onPress={pay} />
      <Txt v="small" center>{tr("Telefoonkaaga ayaa lagu weydiin doonaa PIN-ka. Lacagta waxaa qaada WaafiPay — Fiqi Group ma arko PIN-kaaga.", "Your phone will ask for your PIN. WaafiPay takes the payment — Fiqi Group never sees your PIN.")}{org.online_payment_note ? ` ${org.online_payment_note}` : ''}</Txt>
    </Screen>
  );
}

function Waiting({ phone, amount }: { phone: string; amount: number }) {
  const t = useTheme();
  const s = useSharedValue(0);
  useEffect(() => { s.value = withRepeat(withTiming(1, { duration: 1400 }), -1, false); }, [s]);
  const ring = useAnimatedStyle(() => ({ transform: [{ scale: 1 + s.value * 0.9 }], opacity: 0.45 * (1 - s.value) }));
  return (
    <Screen top>
      <View style={{ alignItems: 'center', gap: 18, paddingTop: 50 }}>
        <View style={{ width: 120, height: 120, alignItems: 'center', justifyContent: 'center' }}>
          <Animated.View style={[{ position: 'absolute', width: 120, height: 120, borderRadius: 60, backgroundColor: t.pri }, ring]} />
          <View style={{ width: 84, height: 84, borderRadius: 42, backgroundColor: t.priSoft, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="mobile" size={38} color={t.pri} />
          </View>
        </View>
        <Txt v="h1" center>{tr('Eeg telefoonkaaga', 'Check your phone')}</Txt>
        <Txt center>{tr(`Codsi ayaa loo diray +252 ${phone.slice(0, 2)} ••• ${phone.slice(-4)}. Geli PIN-kaaga si aad u xaqiijiso ${money(amount)}.`, `A request was sent to +252 ${phone.slice(0, 2)} ••• ${phone.slice(-4)}. Enter your PIN to confirm ${money(amount)}.`)}</Txt>
        <Txt v="small" center>{tr('Ha xirin shaashaddan. Inta badan waxay qaadataa hal daqiiqo.', 'Don’t close this screen. It usually takes a minute.')}</Txt>
      </View>
    </Screen>
  );
}

/* ================================================================ manual */
function Manual({ c, org, match, fundraiser, start, top, qurbaan }: { c: Campaign; org: Org | null; t: ReturnType<typeof useTheme>; match: Match | null; fundraiser?: string; start?: number; top?: ReactNode; qurbaan?: string }) {
  const t = useTheme();
  const toast = useToast();
  // The person's country's ways to give; head office's when the country has none of its own.
  const { code, settled, countries, info } = useCountry();
  const k = contactFor(org, info);
  const has = k.methods.filter((m) => m.kind === 'mobile' || (!m.kind && m.details.length <= 40));
  const other = k.methods.filter((m) => !has.includes(m));
  const wa = k.whatsapp || k.phone;
  const [amount, setAmount] = useState<number | null>(start && start > 0 ? start : null);
  const dial = dialOf(info?.whatsapp || info?.phone ? code : 'SO', countries);
  const sent = amount ? money(amount) + ' ' : '';
  const message = tr(
    `Asc, waxaan ${sent || 'lacag '}u diray mashruuca "${c.title}"${fundraiser ? ` (bogga ${fundraiser})` : ''}${qurbaan ? `. Qurbaanka: ${qurbaan}` : ''}. Tixraaca SMS-ka: `,
    `Hello, I sent ${sent || 'money '}to the project "${c.title}"${fundraiser ? ` (page ${fundraiser})` : ''}${qurbaan ? `. Qurbani for: ${qurbaan}` : ''}. The SMS reference: `);
  return (
    <Screen top>
      {top}
      <Head c={c} label={fundraiser ? tr('Waxaad ku deeqaysaa bog shakhsi ah', 'Giving through a personal page') : tr('Waxaad ku deeqaysaa', 'You’re giving to')} />
      {match ? <MatchNote m={match} amount={amount || 0} /> : null}
      <View style={{ gap: 10 }}>
        <Step n={1} title={tr('Inta aad bixinayso', 'How much')} />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {PRESETS.map((v) => {
            const on = amount === v;
            return (
              <Pressable key={v} onPress={() => { tap(); setAmount(on ? null : v); }} accessibilityRole="radio" aria-checked={on}
                style={{ flex: 1, height: 48, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? t.ink : t.surface2 }}>
                <Text style={{ fontSize: 16, fontWeight: '700', color: on ? '#FFFFFF' : t.ink }}>${v}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
      <Step n={2} title={tr('U dir lacagta mid ka mid ah', 'Send it to one of these')} />
      <Pressable onPress={() => router.push('/dalka')} accessibilityRole="button" style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 8, opacity: pressed ? 0.6 : 1 })}>
        <Text style={{ fontSize: 18 }}>{flag(settled ? code : null)}</Text>
        <Txt v="small" style={{ flex: 1 }}>{settled && code
          ? (k.local ? tr(`Hababka lagu bixiyo ${nameOf(code, countries)}`, `Ways to give in ${nameOf(code, countries)}`) : tr(`${nameOf(code, countries)}: weli lambarro gaar ah lama gelin — kuwan xafiiska dhexe ayaa shaqeeya`, `${nameOf(code, countries)} has no numbers of its own yet — head office’s work`))
          : tr('Hababka xafiiska dhexe — dooro dalkaaga si aad u aragto kuwa meeshaada', 'Head office’s ways to give — choose your country to see yours')}</Txt>
        <Text style={{ fontSize: 13.5, fontWeight: '600', color: t.ink }}>{tr('Beddel', 'Change')}</Text>
      </Pressable>
      {has.length ? (
        <Card pad={6}>
          {has.map(({ name: k, details: v, note }, i) => (
            <Pressable key={k + i} onPress={async () => { await Clipboard.setStringAsync(String(v)); toast(tr(`${k}: lambarka waa la koobiyeeyay`, `${k}: number copied`)); }}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14, borderTopWidth: i ? 1 : 0, borderTopColor: t.line }}>
              <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: t.priSoft, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="mobile" size={20} color={t.pri} />
              </View>
              <View style={{ flex: 1 }}>
                <Txt v="small">{k}</Txt>
                <Txt v="num" style={{ fontSize: 18 }}>{v}</Txt>
                {note ? <Txt v="small">{note}</Txt> : null}
              </View>
              <Icon name="copy" size={18} color={t.muted} />
            </Pressable>
          ))}
        </Card>
      ) : !other.length ? <Notice tone="warn" text={tr('Lambarrada lacag-bixinta weli lama gelin. Nala soo xiriir.', 'Payment numbers haven’t been added yet. Please contact us.')} /> : null}
      {other.map((m, i) => (
        <Card key={m.name + i}>
          <Txt v="label">{m.name}</Txt>
          <Pressable onLongPress={async () => { await Clipboard.setStringAsync(m.details); toast(tr(`${m.name}: waa la koobiyeeyay`, `${m.name}: copied`)); }}>
            <Txt style={{ marginTop: 4 }}>{m.details}</Txt>
          </Pressable>
          {m.note ? <Txt v="small" style={{ marginTop: 2 }}>{m.note}</Txt> : null}
        </Card>
      ))}
      {k.payment_note ? <Notice text={k.payment_note} /> : null}
      <Step n={3} title={tr('Noo soo dir tixraaca', 'Send us the reference')} />
      <Txt v="small">{tr('Tixraaca SMS-ka ee aad heshay ayaa tabarucaaga lagu diiwaan geliyaa — kadib rasiid ayaad helaysaa, magacaaguna (ama “qarsoodi”) bogga ayuu ka muuqanayaa.', 'The SMS reference you received is how your gift is recorded — then you get a receipt, and your name (or “anonymous”) appears on the page.')}</Txt>
      {wa ? (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button title="WhatsApp" icon="wa" full={false} style={{ flex: 1 }} onPress={() => Linking.openURL(`https://wa.me/${intlPhone(wa, dial)}?text=${encodeURIComponent(message)}`)} />
          <Button title="SMS" icon="chat" kind="secondary" full={false} style={{ flex: 1 }} onPress={() => Linking.openURL(`sms:+${intlPhone(wa, dial)}?body=${encodeURIComponent(message)}`)} />
        </View>
      ) : null}
      <Txt v="small" center>{tr(`Mashruucan wuxuu hadda haystaa ${moneyShort(c.total_raised, c.currency)}. Tabaruc kasta waa la diiwaan geliyaa, wuxuuna ka muuqanayaa bogga mashruuca.`, `This project has ${moneyShort(c.total_raised, c.currency)} so far. Every gift is recorded and shown on the project page.`)}</Txt>
    </Screen>
  );
}

/** Right after giving: see what the gift does, by notification. */
function FollowAfterGift({ slug }: { slug: string }) {
  const t = useTheme();
  const { code } = useCountry();
  const [on, setOn] = useState(() => isFollowing(slug));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (on) return <Notice tone="ok" text={tr('Waad la socotaa ololahan — ogeysiis ayaad heli doontaa marka lacagtu shaqo qabato.', 'You follow this campaign — you’ll be notified when the money is put to work.')} />;
  return (
    <Card style={{ gap: 8 }}>
      <Txt v="h3">{tr('Arag waxa deeqdaadu qabato', 'See what your gift does')}</Txt>
      <Txt v="small">{tr('Ogeysiis marka ceelka la qodo, gargaarka la gaarsiiyo ama sawir caddayn ah la soo dhigo.', 'A notification when the well is dug, aid is delivered or a photo proof is posted.')}</Txt>
      {err ? <Txt v="small" color={t.bad}>{err}</Txt> : null}
      <Button title={tr('La soco ololahan', 'Follow this campaign')} icon="bell" small loading={busy}
        onPress={async () => { setBusy(true); setErr(null); try { setOn(await followCampaign(slug, true, code)); } catch (e) { setErr(pushMessage(e)); } finally { setBusy(false); } }} />
    </Card>
  );
}
