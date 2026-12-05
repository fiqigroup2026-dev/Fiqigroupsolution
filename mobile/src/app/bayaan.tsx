/**
 * Bayaanka deeqaha · Giving statement — your gifts for one year on one page: every gift with
 * its receipt number, totals per currency (dollars and shillings never added together), the
 * split by fund and how much was Zakat. From the gifts recorded to your account and the
 * receipts this phone kept. "Share as PDF" makes the same document as the website's
 * bayaan.html (expo-print), in Somali with English underneath.
 */
import * as Print from 'expo-print';
import { useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useState } from 'react';
import { Platform, ScrollView, Text, View } from 'react-native';

import { Space } from '@/constants/theme';
import { useLoad } from '@/lib/api';
import { soDate } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { amount, DEDICATION, FUND_NAMES, loadStatement, statementHtml } from '@/lib/statement';
import { Icon } from '@/ui/icon';
import { Button, Card, Chip, Empty, Notice, Screen, SectionHead, Skeleton, Tag, Txt, useTheme } from '@/ui/kit';

const fundName = (f: string) => {
  const n = FUND_NAMES[f];
  return n ? tr(n[0], n[1]) : f;
};

export default function GivingStatement() {
  const t = useTheme();
  const { sannad } = useLocalSearchParams<{ sannad?: string }>();
  const now = new Date().getFullYear();
  const [year, setYear] = useState(() => { const y = Number(sannad); return y >= 2000 && y <= 2100 ? y : now; });
  const { session } = useSession();
  const uid = session?.user.id ?? null;
  const { data, loading, refreshing, refresh, error } = useLoad(() => loadStatement(year), [year, uid]);
  const [busy, setBusy] = useState(false);
  const [shareError, setShareError] = useState<string | null>(null);

  async function sharePdf() {
    if (!data) return;
    setBusy(true);
    setShareError(null);
    try {
      const html = statementHtml(data);
      if (Platform.OS === 'web') { await Print.printAsync({ html }); return; }
      const { uri } = await Print.printToFileAsync({ html });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: tr('Bayaanka deeqaha', 'Giving statement') });
      } else {
        await Print.printAsync({ uri });
      }
    } catch {
      setShareError(tr('PDF-ka lama samayn karin. Isku day mar kale.', 'Couldn’t make the PDF. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  const years = [...new Set([now, year, ...(data?.years || [])])].sort((a, b) => b - a);
  const picker = (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingRight: Space.xl }} style={{ marginRight: -Space.xl }}>
      {years.map((y) => <Chip key={y} label={String(y)} on={y === year} onPress={() => setYear(y)} />)}
    </ScrollView>
  );
  const head = (
    <View style={{ gap: 6 }}>
      <Txt v="eyebrow">{tr('Bayaanka deeqaha', 'Giving statement')}</Txt>
      <Txt v="display">{String(year)}</Txt>
      <Txt>{tr('Tabarucyadaada sannadkan oo dhan, hal warqad — rasiid kasta lambarkiisa, wadarta iyo qaybta Zakada.', 'All your gifts this year on one page — each receipt number, the totals and the Zakat part.')}</Txt>
    </View>
  );

  if (loading) return <Screen top>{head}{picker}<Skeleton h={120} r={20} /><Skeleton h={260} r={20} /></Screen>;

  const gifts = data?.gifts || [];
  if (!data || !gifts.length) {
    return (
      <Screen top refreshing={refreshing} onRefresh={refresh}>
        {head}
        {picker}
        <Empty icon="report" title={tr(`Sannadka ${year} wax tabaruc ah lama hayo`, `No gifts in ${year}`)}
          text={tr('Bayaanku wuxuu ka samaysmaa tabarucyada akoonkaaga iyo rasiidyada taleefankan. Haddii aad ku bixisay EVC Plus ama Zaad adigoon app-ka isticmaalin, xisaabiyaha ururka ayaa kuu soo saari kara bayaankaaga.',
            'The statement comes from the gifts on your account and the receipts kept on this phone. If you gave by EVC Plus or Zaad outside the app, the treasurer can make your statement for you.')} />
        {error ? <Notice tone="warn" text={error} /> : null}
      </Screen>
    );
  }

  const perLine = !data.donor.name && data.donor.names_differ;
  const who = data.donor.name || (perLine ? tr('Magacyo kala duwan', 'Different names') : tr('Bixiye qarsoodi ah', 'Anonymous donor'));
  const main = data.totals.find((x) => x.currency === 'USD') || data.totals[0];
  const others = data.totals.filter((x) => x !== main);
  const zakat = data.totals.filter((x) => Number(x.zakat) > 0).map((x) => amount(x.zakat, x.currency)).join(' + ');

  return (
    <Screen top refreshing={refreshing} onRefresh={refresh}>
      {head}
      {picker}

      <Card style={{ gap: 14 }}>
        <View style={{ gap: 2 }}>
          <Text style={{ fontSize: 13, color: t.muted }}>{tr('Bixiyaha', 'Donor')}</Text>
          <Text style={{ fontSize: 18, fontWeight: '700', color: t.ink }}>{who}</Text>
          {perLine ? <Text style={{ fontSize: 13, color: t.muted }}>{tr('Magaca tabaruc kasta hoos ayuu ku qoran yahay', 'Each gift shows its own name below')}</Text> : null}
        </View>
        <View style={{ flexDirection: 'row', gap: 16 }}>
          <View style={{ flex: 1.4, gap: 2 }}>
            <Text style={{ fontSize: 13, color: t.muted }}>{tr('Wadarta', 'Total given')}</Text>
            <Text style={{ fontSize: 26, fontWeight: '800', color: t.ink, letterSpacing: -0.5, fontVariant: ['tabular-nums'] }}>{amount(main.amount, main.currency)}</Text>
            {others.length ? <Text style={{ fontSize: 13, color: t.muted }}>+ {others.map((x) => amount(x.amount, x.currency)).join(' + ')}</Text> : null}
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ fontSize: 13, color: t.muted }}>{tr('Tabarucyo', 'Gifts')}</Text>
            <Text style={{ fontSize: 26, fontWeight: '800', color: t.ink, fontVariant: ['tabular-nums'] }}>{gifts.length}</Text>
          </View>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 12, borderTopWidth: 1, borderTopColor: t.line2 }}>
          <Icon name="calc" size={20} color={t.ink} width={1.8} />
          <Text style={{ flex: 1, fontSize: 14.5, color: t.ink }}>
            {tr('Zakada', 'Zakat')}: <Text style={{ fontWeight: '700' }}>{zakat || amount(0, main.currency)}</Text>
          </Text>
        </View>
      </Card>

      <View style={{ gap: 10 }}>
        <SectionHead title={tr('Sanduuq kasta', 'By fund')} />
        {data.funds.map((f) => (
          <View key={`${f.currency}-${f.fund}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Tag text={fundName(f.fund)} tone={f.fund === 'Zakada' ? 'ok' : 'mute'} />
            <Text style={{ flex: 1, fontSize: 13.5, color: t.muted }}>{f.n} {tr('tabaruc', f.n === 1 ? 'gift' : 'gifts')}</Text>
            <Text style={{ fontSize: 15, fontWeight: '600', color: t.ink, fontVariant: ['tabular-nums'] }}>{amount(f.amount, f.currency)}</Text>
          </View>
        ))}
      </View>

      <View style={{ gap: 4 }}>
        <SectionHead title={tr('Tabaruc kasta', 'Every gift')} />
        {gifts.map((g, i) => {
          const ded = g.dedication_name && DEDICATION[g.dedication_kind || ''];
          return (
            <View key={`${g.receipt_no}-${i}`} style={{ flexDirection: 'row', gap: 12, paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: t.line2 }}>
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={{ fontSize: 15, color: t.ink, fontWeight: '500' }} numberOfLines={2}>{g.campaign}</Text>
                {perLine ? <Text style={{ fontSize: 13, color: t.muted }}>{g.name || tr('Qarsoodi', 'Anonymous')}</Text> : null}
                {ded ? <Text style={{ fontSize: 13, color: t.muted }}>{tr(ded[0], ded[1])}: {g.dedication_name}</Text> : null}
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <Text style={{ fontSize: 12.5, color: t.muted, fontVariant: ['tabular-nums'] }}>{soDate(g.date)} · {g.receipt_no}</Text>
                  <Tag text={fundName(g.fund)} tone={g.fund === 'Zakada' ? 'ok' : 'mute'} />
                </View>
              </View>
              <Text style={{ fontSize: 15, fontWeight: '700', color: t.ink, fontVariant: ['tabular-nums'] }}>{amount(g.amount, g.currency)}</Text>
            </View>
          );
        })}
        {data.totals.map((x) => (
          <View key={x.currency} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingTop: 10, borderTopWidth: 1.5, borderTopColor: t.ink }}>
            <Text style={{ fontSize: 14.5, fontWeight: '700', color: t.ink }}>{tr('Wadarta', 'Total')} ({x.currency})</Text>
            <Text style={{ fontSize: 15, fontWeight: '800', color: t.ink, fontVariant: ['tabular-nums'] }}>{amount(x.amount, x.currency)}</Text>
          </View>
        ))}
      </View>

      <Button title={tr('Wadaag PDF', 'Share as PDF')} icon="share" loading={busy} onPress={sharePdf} />
      {shareError ? <Notice tone="bad" text={shareError} /> : null}
      <Txt v="small" center>{tr('Tabarucyada la helay oo keliya ayaa ku jira. Doollarka iyo shilinka gooni ayaa loo xisaabiyaa. PDF-ku wuxuu ku qoran yahay Soomaali iyo Ingiriisi.', 'Only gifts received are included. Dollars and shillings are totalled separately. The PDF is in Somali and English.')}</Txt>
    </Screen>
  );
}
