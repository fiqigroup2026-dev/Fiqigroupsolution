/**
 * Xisaabiyaha zakada — add up zakatable wealth, subtract debts due now,
 * compare with the nisab (85 g of gold) and 2.5% is due. Nothing typed here
 * leaves the phone. Then give it to a campaign the committee marked as
 * zakat-eligible, into the separate Zakada fund.
 */
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { Radius } from '@/constants/theme';
import { getOrg, useLoad } from '@/lib/api';
import { money, soDate } from '@/lib/format';
import { clearZakatReminder, pushMessage, setZakatReminder, zakatReminder } from '@/lib/push';
import { supabase } from '@/lib/supabase';
import { tr } from '@/lib/i18n';
import { Icon } from '@/ui/icon';
import { Button, Check, Notice, Screen, tap, Txt, useTheme } from '@/ui/kit';
import { useToast } from '@/ui/toast';

const GOLD = 85;
const RATE = 0.025;
const FIELDS = (): [string, string, string][] => [
  ['cash', tr('Lacag caddaan, bangi iyo mobile', 'Cash, bank and mobile money'), tr('EVC, Zaad, Sahal — wixii aad hadda haysato', 'Everything you hold right now')],
  ['gold', tr('Dahab iyo lacag (qiimaha maanta)', 'Gold and silver (today’s value)'), tr('Aan ahayn dahabka la xirto, haddii madhabkaagu sidaas qabo', 'Not jewellery you wear, if your school of law says so')],
  ['trade', tr('Alaabta ganacsiga', 'Business stock'), tr('Qiimaha iibka ee alaabta loo hayo iib', 'Sale value of goods held for sale')],
  ['owed', tr('Lacag lagu leeyahay oo la filayo', 'Money owed to you'), tr('Deyn aad hubto in lagu soo celin doono', 'Debts you are sure will be repaid')],
  ['invest', tr('Saamiyo iyo maalgashi', 'Shares and investments'), tr('Qiimaha suuqa', 'Market value')],
];
const num = (v: string) => { const n = Number(String(v).replace(/[, ]/g, '')); return Number.isFinite(n) && n > 0 ? n : 0; };

export default function Zakat() {
  const t = useTheme();
  const { data } = useLoad(async () => {
    const [org, camps] = await Promise.all([
      getOrg(),
      supabase.from('campaigns').select('slug, title, summary').eq('zakat_eligible', true).eq('is_published', true).eq('status', 'furan').limit(6),
    ]);
    const s = await supabase.from('org_settings').select('nisab_updated_on').eq('id', 1).maybeSingle();
    return { org, camps: (camps.data || []) as { slug: string; title: string; summary: string | null }[], updated: (s.data as { nisab_updated_on?: string } | null)?.nisab_updated_on };
  });
  const [v, setV] = useState<Record<string, string>>({});
  const [debt, setDebt] = useState('');
  const [gold, setGold] = useState('');
  const [hawl, setHawl] = useState(true);

  const r = useMemo(() => {
    const assets = FIELDS().reduce((s, [k]) => s + num(v[k] || ''), 0);
    const net = Math.max(0, assets - num(debt));
    const nisab = data?.org?.nisab_usd ? Number(data.org.nisab_usd) : num(gold) * GOLD;
    let due: number | null = null; let note = tr('Geli hantidaada si aad u aragto zakada.', 'Enter your wealth to see your zakat.');
    if (assets && !nisab) note = tr('Geli qiimaha dahabka si loo ogaado nisaabka.', 'Enter the gold price to find the nisab.');
    else if (assets && net < nisab) { due = 0; note = tr(`Hantidaadu kama gaarin nisaabka (${money(nisab)}) — zakadu kuguma waajibin hadda. Sadaqo waa la qaataa mar walba.`, `Your wealth is below the nisab (${money(nisab)}) — zakat isn’t due now. Sadaqah is always welcome.`); }
    else if (assets && !hawl) { due = 0; note = tr('Zakadu waxay waajibtaa marka hantidu kaa haysay sannad hijri ah oo buuxa (xawl).', 'Zakat is due once you have held the wealth for a full lunar year (hawl).'); }
    else if (assets) { due = Math.round(net * RATE * 100) / 100; note = '2.5% hantida zakada leh.'; }
    return { net, nisab, due, note };
  }, [v, debt, gold, hawl, data]);

  const input = (label: string, hint: string, value: string, on: (s: string) => void, minus?: boolean) => (
    <View key={label} style={{ gap: 6 }}>
      <Txt v="label">{label}</Txt>
      <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 50, borderRadius: Radius.md, borderWidth: 1, borderColor: t.line2, backgroundColor: t.surface, paddingHorizontal: 14 }}>
        <Text style={{ color: minus ? t.bad : t.muted, fontWeight: '700', marginRight: 6 }}>{minus ? '−$' : '$'}</Text>
        <TextInput value={value} onChangeText={on} keyboardType="decimal-pad" placeholder="0" placeholderTextColor={t.muted} style={{ flex: 1, fontSize: 17, color: t.ink }} accessibilityLabel={label} />
      </View>
      <Txt v="small">{hint}</Txt>
    </View>
  );

  return (
    <Screen top>
      <Txt>{tr('Xisaabi zakadaada. Waxba lagama diro taleefankaaga — xisaabtu halkan ayay ku dhacdaa.', 'Work out your zakat. Nothing leaves your phone — the sum is done right here.')}</Txt>
      {FIELDS().map(([k, l, h]) => input(l, h, v[k] || '', (s) => setV((x) => ({ ...x, [k]: s }))))}
      {input(tr('Ka jar: deymaha hadda lagaa rabo', 'Subtract: debts due now'), tr('Kirada, biilasha iyo deynta waqtigeedu yimid', 'Rent, bills and debts that are due'), debt, setDebt, true)}
      {data?.org?.nisab_usd
        ? <Notice text={`Nisaabka: ${money(data.org.nisab_usd)} (${GOLD}g dahab${data.updated ? `, ${soDate(data.updated)}` : ''})`} />
        : input(tr('Qiimaha dahabka garaamkii maanta (USD)', 'Today’s gold price per gram (USD)'), tr(`Nisaabku waa ${GOLD} garaam oo dahab ah.`, `The nisab is ${GOLD} grams of gold.`), gold, setGold)}
      <Check label={tr('Hantidani waxay i haysay sannad hijri ah oo buuxa (xawl)', 'I have held this wealth for a full lunar year (hawl)')} value={hawl} onChange={setHawl} />

      <View style={{ borderTopWidth: 2, borderTopColor: t.ink, paddingTop: 14 }}>
        <Txt v="eyebrow">{tr('Zakadaada', 'Your zakat')}</Txt>
        <Animated.Text key={String(r.due)} entering={FadeIn.duration(200)} style={{ color: t.ink, fontWeight: '800', fontSize: 46, letterSpacing: -1, marginTop: 4, fontVariant: ['tabular-nums', 'lining-nums'] }}>
          {r.due == null ? '—' : money(r.due)}
        </Animated.Text>
        <View style={{ flexDirection: 'row', gap: 16, marginTop: 6 }}>
          <Text style={{ color: t.muted, fontSize: 13.5 }}>{tr('Hantida:', 'Wealth:')} <Text style={{ color: t.ink, fontWeight: '600' }}>{money(r.net)}</Text></Text>
          <Text style={{ color: t.muted, fontSize: 13.5 }}>Nisaab: <Text style={{ color: t.ink, fontWeight: '600' }}>{r.nisab ? money(r.nisab) : '—'}</Text></Text>
        </View>
        <Text style={{ color: t.ink2, fontSize: 15, lineHeight: 22, marginTop: 10 }}>{r.note}</Text>
      </View>

      {r.due ? (
        <View style={{ gap: 10 }}>
          <Txt v="eyebrow">{tr('Ololeyaasha zakada qaata', 'Campaigns that accept zakat')}</Txt>
          {data?.camps.length ? data.camps.map((c) => (
            <Pressable key={c.slug} onPress={() => { tap(); router.push({ pathname: '/bixi/[slug]', params: { slug: c.slug, lacag: String(Math.min(2000, Math.ceil(r.due!))) } }); }}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: Radius.md, borderWidth: 1, borderColor: pressed ? t.pri : t.line, backgroundColor: t.surface })}>
              <View style={{ flex: 1 }}>
                <Txt v="h3">{c.title}</Txt>
                {c.summary ? <Txt v="small" numberOfLines={2}>{c.summary}</Txt> : null}
              </View>
              <Icon name="chevron" size={16} color={t.muted} />
            </Pressable>
          )) : <Notice text={tr('Weli olole zakada qaata lama daabicin. Zakadaada waxaad ku diri kartaa lambarrada lacag-bixinta — sheeg "zakada" si sanduuqa saxda ah loo geliyo.', 'No zakat campaign is published yet. You can send your zakat to the payment numbers — say "zakat" so it goes into the right fund.')} />}
        </View>
      ) : null}

      <Reminder />
    </Screen>
  );
}

const MONTHS = ['Janaayo', 'Febraayo', 'Maarso', 'Abriil', 'Maajo', 'Juun', 'Luulyo', 'Agoosto', 'Sebtembar', 'Oktoobar', 'Nofembar', 'Disembar'];

/** A yearly reminder on the day the person's zakat falls due (scheduled on the phone only). */
function Reminder() {
  const t = useTheme();
  const toast = useToast();
  const [r, setR] = useState(() => zakatReminder());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const set = async () => {
    setBusy(true); setErr(null);
    try { await setZakatReminder(new Date()); setR(zakatReminder()); toast(tr('Waa lagu xusuusin doonaa sannadka dambe, isla maalintan', 'We’ll remind you on this day next year')); }
    catch (e) { setErr(pushMessage(e)); } finally { setBusy(false); }
  };
  return (
    <View style={{ gap: 10, padding: 16, borderRadius: Radius.lg, backgroundColor: t.surface2 }}>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        <Icon name="bell" size={22} color={t.ink} width={1.8} />
        <View style={{ flex: 1 }}>
          <Txt v="h3">{r ? `Xasuusin: ${r.day} ${MONTHS[r.month]} sannad walba` : tr('I xusuusi sannadka dambe', 'Remind me next year')}</Txt>
          <Txt v="small">{r ? tr('Taleefankaaga ayaa ku xusuusin doona maalinta zakadaadu dhacdo.', 'Your phone will remind you on the day your zakat falls due.') : tr('Zakadu waa sannad walba. Maanta ka dhig maalintaada — waanu ku xusuusin doonnaa.', 'Zakat is yearly. Make today your day — we’ll remind you.')}</Txt>
        </View>
      </View>
      {err ? <Txt v="small" color={t.bad}>{err}</Txt> : null}
      {r ? <Button title={tr('Ka saar xasuusinta', 'Remove reminder')} kind="ghost" small onPress={async () => { await clearZakatReminder(); setR(null); }} />
        : <Button title={tr('Deji xasuusinta', 'Set a reminder')} icon="bell" small loading={busy} onPress={set} />}
    </View>
  );
}
