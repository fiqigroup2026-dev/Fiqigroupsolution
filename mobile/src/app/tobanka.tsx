/**
 * Tobanka — the ten nights of Ramadan and the ten days of Dhul Hijjah, given
 * every night without having to remember (Islamic Relief's "My Ten Nights"
 * is the model). Choose the season, an amount a night, the project and the
 * first night (an estimate — check with your mosque).
 *   card on      the gift is charged by itself every night (Stripe), each
 *                night its own receipt, and it stops after the last one
 *   card off     a reminder every night at the chosen hour, with a link to give
 */
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Radius } from '@/constants/theme';
import { getCampaigns, getOrg, useLoad } from '@/lib/api';
import { payByCard, rememberMonthly } from '@/lib/card';
import { mineFirst, useCountry } from '@/lib/country';
import { money } from '@/lib/format';
import { fmtDate, tr, useLang } from '@/lib/i18n';
import { getPref, receipts, setPref } from '@/lib/prefs';
import { pushMessage, setSeasonReminders } from '@/lib/push';
import { daysUntil, type SeasonKey, SEASONS } from '@/lib/seasons';
import { Button, Field, Notice, Screen, Segmented, Skeleton, tap, Txt, useTheme } from '@/ui/kit';

const AMOUNTS = [5, 10, 25, 50];

export default function TenNights() {
  const t = useTheme();
  const { lang } = useLang();
  const { code } = useCountry();
  const { xilli } = useLocalSearchParams<{ xilli?: SeasonKey }>();
  const { data, loading } = useLoad(async () => {
    const [camps, org] = await Promise.all([getCampaigns(), getOrg()]);
    return { camps: mineFirst(camps.filter((c) => c.status === 'furan' && c.category !== 'Qurbaan'), code), org };
  }, [code]);
  const [key, setKey] = useState<SeasonKey>(xilli === 'dhulhijja' ? 'dhulhijja' : 'ramadan10');
  const season = SEASONS().find((s) => s.key === key)!;
  const [start, setStart] = useState(season.start);
  const [amount, setAmount] = useState(10);
  const [slug, setSlug] = useState<string | null>(null);
  const donor = getPref<{ name?: string; anon?: boolean; email?: string } | null>('donor', null);
  const [name, setName] = useState(donor?.name || '');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);

  if (loading) return <Screen><Skeleton h={300} r={Radius.xl} /></Screen>;
  const camps = data?.camps || [];
  const camp = camps.find((c) => c.slug === slug) || camps[0];
  const card = !!data?.org?.card_payments_enabled;
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(start) && daysUntil(start) > -season.nights;
  const total = amount * season.nights;

  const choose = (k: SeasonKey) => { tap(); setKey(k); setStart(SEASONS().find((s) => s.key === k)!.start); setMsg(null); };

  const startCard = async () => {
    if (!camp) return;
    if (name.trim().length < 2) return setMsg({ text: tr('Geli magacaaga.', 'Enter your name.'), ok: false });
    setBusy(true); setMsg(null);
    try {
      const firstDay = daysUntil(start) > 0 ? start : null;
      const r = await payByCard({ campaign_id: camp.campaign_id, amount, fund: 'Sadaqo', donor_name: name.trim(), is_anonymous: !!donor?.anon, email: donor?.email || null,
        cadence: 'daily', occurrences: season.nights, starts_on: firstDay });
      setPref('donor', { ...(donor || {}), name: name.trim() });
      if (r.state === 'active' || r.state === 'paid') {
        tap('success');
        rememberMonthly({ reference: r.reference, amount, title: `${season.title} · ${camp.title}`, slug: camp.slug, at: new Date().toISOString(), cadence: 'daily', occurrences: season.nights, starts_on: start });
        if (r.receipt_token) receipts.add({ token: r.receipt_token, title: camp.title, amount, at: new Date().toISOString() });
        setMsg({ text: tr(`Waa diyaar — ${money(amount)} habeen kasta, ${season.nights} habeen, laga bilaabo ${fmtDate(start)}. Rasiid ayaad habeen kasta helaysaa. Alle ha ka aqbalo.`, `All set — ${money(amount)} a night for ${season.nights} nights from ${fmtDate(start)}. A receipt every night. May God accept it.`), ok: true });
      } else setMsg({ text: tr('Lama dhammaystirin — waxba lagaama jarin.', 'Not completed — you weren’t charged.'), ok: false });
    } catch (e) { setMsg({ text: (e as Error).message, ok: false }); } finally { setBusy(false); }
  };

  const startReminders = async () => {
    if (!camp) return;
    setBusy(true); setMsg(null);
    try {
      const n = await setSeasonReminders({ key, start, nights: season.nights, amount, slug: camp.slug, title: camp.title, hour: 20 }, lang);
      tap('success');
      setMsg({ text: tr(`${n} xusuusin ayaa la dejiyay — habeen kasta 20:00, riix si aad u bixiso.`, `${n} reminders set — every night at 20:00, tap to give.`), ok: true });
    } catch (e) { setMsg({ text: pushMessage(e), ok: false }); } finally { setBusy(false); }
  };

  return (
    <Screen>
      <View style={{ alignItems: 'center', gap: 8, paddingTop: 4 }}>
        <Text style={{ fontSize: 44 }}>{season.emoji}</Text>
        <Txt v="h1" center>{season.title}</Txt>
        <Text style={{ fontSize: 15.5, lineHeight: 23, color: t.muted, textAlign: 'center' }}>{season.sub}</Text>
      </View>

      <Segmented<SeasonKey> options={[['ramadan10', tr('Ramadaan', 'Ramadan')], ['dhulhijja', tr('Dul Xijja', 'Dhul Hijjah')]]} value={key} onChange={choose} />

      <View style={{ gap: 10 }}>
        <Txt v="label">{tr('Inta habeen kasta', 'How much each night')}</Txt>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {AMOUNTS.map((a) => (
            <Pressable key={a} onPress={() => { tap(); setAmount(a); }} accessibilityRole="radio" aria-checked={amount === a}
              style={{ flex: 1, height: 64, borderRadius: Radius.lg, alignItems: 'center', justifyContent: 'center', gap: 1, backgroundColor: amount === a ? t.ink : t.surface2 }}>
              <Text style={{ fontSize: 18, fontWeight: '700', color: amount === a ? '#FFFFFF' : t.ink }}>${a}</Text>
              <Text style={{ fontSize: 11.5, color: amount === a ? 'rgba(255,255,255,0.75)' : t.muted }}>${a * season.nights}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      <View style={{ gap: 8 }}>
        <Txt v="label">{tr('Mashruuca', 'Project')}</Txt>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {camps.slice(0, 10).map((c) => {
            const on = c.slug === camp?.slug;
            return (
              <Pressable key={c.slug} onPress={() => { tap(); setSlug(c.slug); }} accessibilityRole="radio" aria-checked={on}
                style={{ paddingHorizontal: 13, paddingVertical: 9, borderRadius: Radius.pill, backgroundColor: on ? t.ink : t.surface2 }}>
                <Text numberOfLines={1} style={{ fontSize: 14, fontWeight: '600', color: on ? '#FFFFFF' : t.ink, maxWidth: 240 }}>{c.title}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <Field label={tr('Habeenka koowaad (qiyaas — hubi masjidkaaga)', 'The first night (estimate — check with your mosque)')} value={start} onChangeText={setStart} placeholder="2027-02-27" autoCapitalize="none" />
      {card ? <Field label={tr('Magacaaga', 'Your name')} value={name} onChangeText={setName} autoComplete="name" /> : null}

      <View style={{ padding: 16, borderRadius: Radius.xl, backgroundColor: t.surface2, gap: 4 }}>
        <Text style={{ fontSize: 14, color: t.muted }}>{tr('Wadarta', 'In total')}</Text>
        <Text style={{ fontSize: 28, fontWeight: '700', color: t.ink, fontVariant: ['tabular-nums'] }}>{money(total)}</Text>
        <Text style={{ fontSize: 13.5, color: t.muted }}>{tr(`${money(amount)} × ${season.nights} habeen · ${camp?.title || ''}`, `${money(amount)} × ${season.nights} nights · ${camp?.title || ''}`)}</Text>
      </View>

      {msg ? <Notice tone={msg.ok ? 'ok' : 'bad'} text={msg.text} /> : null}
      {!camps.length ? <Notice text={tr('Hadda mashruuc furan ma jiro.', 'No project is open right now.')} /> : card ? (
        <>
          <Button title={tr(`Si toos ah · ${money(amount)} habeenkii`, `Automatic · ${money(amount)} a night`)} icon="lock" loading={busy} disabled={!valid} onPress={startCard} haptic="medium" />
          <Txt v="small" center>{tr('Kaar, Apple Pay ama Google Pay (Stripe). Habeen kasta ayaa la jarayaa, rasiid ayaad helaysaa, wuuna joogsanayaa habeenka ugu dambeeya. Waad joojin kartaa goor walba.', 'Card, Apple Pay or Google Pay (Stripe). Charged each night with a receipt, and it stops after the last night. Stop any time.')}</Txt>
          <Button title={tr('Ama: xusuusin habeen kasta (anigu bixinayaa)', 'Or: a reminder each night (I’ll give myself)')} kind="ghost" onPress={startReminders} />
        </>
      ) : (
        <>
          <Button title={tr('Xusuusi habeen kasta', 'Remind me every night')} icon="bell" loading={busy} disabled={!valid} onPress={startReminders} haptic="medium" />
          <Txt v="small" center>{tr('Habeen kasta 20:00 ayaa lagu xusuusinayaa oo riix keliya ayaad ku bixinaysaa (lacag mobile ama lambarrada). Wax si toos ah lagaama jarayo.', 'Each night at 20:00 you get a reminder and give with one tap (mobile money or the numbers). Nothing is charged automatically.')}</Txt>
        </>
      )}
      <Button title={tr('Qurbaanka', 'Qurbani')} kind="secondary" icon="sparkle" onPress={() => router.push('/qurbaan')} />
    </Screen>
  );
}
