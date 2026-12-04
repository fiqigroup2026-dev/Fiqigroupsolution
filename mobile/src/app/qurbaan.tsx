/**
 * Qurbaanka — the Eid al-Adha sacrifice, given through the community:
 * choose where (a "Qurbaan" project: the country and its price list), the
 * animal and how many, and the names it is offered for (one per share);
 * then pay the usual way (card, WaafiPay or the numbers) — the names travel
 * with the gift and are printed on the receipt. After Eid, staff post the
 * proof (photos, place, GPS) to the project and everyone who gave is told.
 */
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Cover } from '@/components/campaign';
import { Radius } from '@/constants/theme';
import { getCampaigns, useLoad } from '@/lib/api';
import { mineFirst, useCountry } from '@/lib/country';
import { money } from '@/lib/format';
import { fmtDate, tr, useLang } from '@/lib/i18n';
import { getPref, setPref } from '@/lib/prefs';
import { allowLocal, pushMessage } from '@/lib/push';
import { daysUntil, EID_ADHA } from '@/lib/seasons';
import { Icon } from '@/ui/icon';
import { Button, Empty, Field, Notice, Screen, Skeleton, tap, Txt, useTheme } from '@/ui/kit';
import { useToast } from '@/ui/toast';

export default function Qurbani() {
  const t = useTheme();
  const toast = useToast();
  const { lang } = useLang();
  const { code } = useCountry();
  const { data, loading } = useLoad(async () => mineFirst((await getCampaigns()).filter((c) => c.category === 'Qurbaan' && c.status === 'furan'), code), [code]);
  const [slug, setSlug] = useState<string | null>(null);
  const [pick, setPick] = useState(0);
  const [qty, setQty] = useState(1);
  const [names, setNames] = useState('');
  const [custom, setCustom] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [reminded, setReminded] = useState(() => !!getPref<string | null>('qurbaan-remind', null));
  const days = daysUntil(EID_ADHA);

  if (loading) return <Screen><Skeleton h={300} r={Radius.xl} /></Screen>;
  const camps = data || [];
  const camp = camps.find((c) => c.slug === slug) || camps[0];

  const remind = async () => {
    try {
      const N = await allowLocal();
      const at = new Date(`${EID_ADHA}T09:00:00`);
      at.setDate(at.getDate() - 30);
      if (at.getTime() < Date.now()) at.setTime(Date.now() + 86400e3);
      const id = await N.scheduleNotificationAsync({
        content: { title: lang === 'en' ? 'Qurbani' : 'Qurbaanka', body: lang === 'en' ? 'Eid al-Adha is a month away — offer your qurbani through the community.' : 'Ciidul Adxa waa bil ka hor — qurbaankaaga ku bixi bulshada.', data: { url: '/qurbaan' } },
        trigger: { type: N.SchedulableTriggerInputTypes.DATE, date: at, channelId: 'xasuus' },
      });
      setPref('qurbaan-remind', id); setReminded(true); tap('success');
      toast(tr(`Waa lagu xusuusin doonaa ${fmtDate(at.toISOString())}`, `You’ll be reminded on ${fmtDate(at.toISOString())}`));
    } catch (e) { toast(pushMessage(e), 'bad'); }
  };

  const header = (
    <View style={{ alignItems: 'center', gap: 8, paddingTop: 4 }}>
      <Text style={{ fontSize: 44 }}>🐑</Text>
      <Txt v="h1" center>{tr('Qurbaanka', 'Qurbani')}</Txt>
      <Text style={{ fontSize: 15.5, lineHeight: 23, color: t.muted, textAlign: 'center' }}>
        {days > 0 ? tr(`Ciidul Adxa waa qiyaastii ${days} maalmood (${fmtDate(EID_ADHA)} — hubi masjidkaaga).`, `Eid al-Adha is about ${days} days away (${fmtDate(EID_ADHA)} — check with your mosque).`)
          : tr('Ciidul Adxa — Alle ha ka aqbalo.', 'Eid al-Adha — may God accept it.')}
      </Text>
    </View>
  );

  if (!camp) {
    return (
      <Screen>
        {header}
        <Empty icon="sparkle" title={tr('Qurbaanka sannadkan weli lama furin', 'This year’s qurbani isn’t open yet')}
          text={tr('Marka la furo, halkan ayaad ka dooran kartaa xoolaha iyo magacyada — kadibna sawir caddayn ah ayaad helaysaa marka la gawraco.', 'When it opens you choose the animal and the names here — then you get photo proof once it is offered.')} />
        {reminded ? <Notice tone="ok" text={tr('Waa lagu xusuusin doonaa bil ka hor Ciidda.', 'You’ll be reminded a month before Eid.')} />
          : <Button title={tr('I xusuusi bil ka hor Ciidda', 'Remind me a month before Eid')} icon="bell" onPress={remind} />}
      </Screen>
    );
  }

  const options = (camp.impact || []).filter((x) => Number(x.amount) > 0 && x.label);
  const price = options.length ? Number(options[Math.min(pick, options.length - 1)].amount) : Number(custom) || 0;
  const total = price * qty;
  const list = names.split(/[\n,]+/).map((n) => n.trim()).filter(Boolean);

  const go = () => {
    setErr(null);
    if (!(total >= 1)) return setErr(tr('Dooro xoolaha ama geli qiimaha.', 'Choose the animal or enter the amount.'));
    if (!list.length) return setErr(tr('Geli ugu yaraan hal magac — kan qurbaanka loo gawracayo.', 'Enter at least one name — whom the qurbani is for.'));
    const label = options.length ? options[Math.min(pick, options.length - 1)].label : '';
    const text = `${list.join(', ')}${label ? ` (${qty > 1 ? `${qty} × ` : ''}${label})` : ''}`.slice(0, 400);
    tap('medium');
    router.push({ pathname: '/bixi/[slug]', params: { slug: camp.slug, lacag: String(total), qurbaan: text } });
  };

  return (
    <Screen>
      {header}

      {camps.length > 1 ? (
        <View style={{ gap: 8 }}>
          <Txt v="label">{tr('Meesha la qalayo', 'Where it is offered')}</Txt>
          {camps.map((c) => {
            const on = c.slug === camp.slug;
            return (
              <Pressable key={c.slug} onPress={() => { tap(); setSlug(c.slug); setPick(0); }} accessibilityRole="radio" aria-checked={on}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, borderRadius: Radius.lg, borderWidth: on ? 2 : 1, borderColor: on ? t.ink : t.line2 }}>
                <View style={{ width: 52, height: 52, borderRadius: 12, overflow: 'hidden' }}><Cover c={c} iconSize={20} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 15.5, fontWeight: '600', color: t.ink }}>{c.title}</Text>
                  {c.location ? <Text style={{ fontSize: 13, color: t.muted }}>{c.location}</Text> : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ width: 56, height: 56, borderRadius: 14, overflow: 'hidden' }}><Cover c={camp} iconSize={22} /></View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 16, fontWeight: '600', color: t.ink }}>{camp.title}</Text>
            {camp.location ? <Text style={{ fontSize: 13.5, color: t.muted }}>{camp.location}</Text> : null}
          </View>
        </View>
      )}

      {options.length ? (
        <View style={{ gap: 8 }}>
          <Txt v="label">{tr('Xoolaha', 'The animal')}</Txt>
          {options.map((o, i) => {
            const on = i === pick;
            return (
              <Pressable key={o.label + i} onPress={() => { tap(); setPick(i); }} accessibilityRole="radio" aria-checked={on}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingHorizontal: 14, borderRadius: Radius.lg, backgroundColor: on ? t.ink : t.surface2 }}>
                <Text style={{ flex: 1, fontSize: 15.5, fontWeight: '600', color: on ? '#FFFFFF' : t.ink }}>{o.label}</Text>
                <Text style={{ fontSize: 16, fontWeight: '700', color: on ? '#FFFFFF' : t.ink, fontVariant: ['tabular-nums'] }}>{money(o.amount, camp.currency)}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : <Field label={tr('Qiimaha (USD)', 'Amount (USD)')} value={custom} onChangeText={setCustom} keyboardType="decimal-pad" />}

      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Txt v="label">{tr('Imisa', 'How many')}</Txt>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <Pressable onPress={() => { tap(); setQty((q) => Math.max(1, q - 1)); }} accessibilityRole="button" accessibilityLabel={tr('Ka yaree', 'Fewer')}
            style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: t.surface2, alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontSize: 22, color: t.ink }}>−</Text></Pressable>
          <Text style={{ fontSize: 20, fontWeight: '700', color: t.ink, minWidth: 24, textAlign: 'center' }}>{qty}</Text>
          <Pressable onPress={() => { tap(); setQty((q) => Math.min(10, q + 1)); }} accessibilityRole="button" accessibilityLabel={tr('Ku dar', 'More')}
            style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: t.surface2, alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontSize: 22, color: t.ink }}>+</Text></Pressable>
        </View>
      </View>

      <Field label={tr('Magacyada qurbaanka loo gawracayo', 'Names the qurbani is offered for')} multiline value={names} onChangeText={setNames} maxLength={380}
        placeholder={tr('Mid kasta sadar gooni ah — tusaale:\nCali Maxamed\nFaadumo Xasan', 'One per line — e.g.\nAli Mohamed\nFadumo Hassan')}
        hint={tr(`${list.length} magac · waxay ku qornaanayaan rasiidka`, `${list.length} names · printed on the receipt`)} />

      <View style={{ padding: 16, borderRadius: Radius.xl, backgroundColor: t.surface2, gap: 4 }}>
        <Text style={{ fontSize: 14, color: t.muted }}>{tr('Wadarta', 'Total')}</Text>
        <Text style={{ fontSize: 30, fontWeight: '700', color: t.ink, fontVariant: ['tabular-nums'] }}>{money(total, camp.currency)}</Text>
      </View>
      {err ? <Notice tone="bad" text={err} /> : null}
      <Button title={tr(`Bixi qurbaanka — ${money(total, camp.currency)}`, `Give the qurbani — ${money(total, camp.currency)}`)} icon="heart" onPress={go} haptic="medium" />
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
        <Icon name="checkCircle" size={18} color={t.ink} width={1.9} />
        <Txt v="small" style={{ flex: 1 }}>{tr('Ciidda kadib, shaqaaluhu waxay soo dhigayaan sawirrada iyo goobta qalitaanka — ogeysiis ayaad helaysaa haddii aad la socoto mashruuca.', 'After Eid, staff post the photos and the place of the sacrifice — you’re notified if you follow the project.')}</Txt>
      </View>
    </Screen>
  );
}
