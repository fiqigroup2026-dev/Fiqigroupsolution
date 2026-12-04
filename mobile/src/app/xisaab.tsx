/**
 * Xisaabta bulshada — where the community's money comes from and where it
 * goes, in charts anyone can read. Diaspora givers' first question is "does
 * it arrive?"; this page answers with the open ledger itself (every gift and
 * every approved expense, without names):
 *   headline    raised · spent · in hand · gifts
 *   by month    money in and out over the last 12 months
 *   funds       general, sadaqah, zakat — where it came from
 *   causes      what it was spent on (by project cause)
 *   zakat       the eight categories of Qur'an 9:60
 *   countries   which countries' projects it went to
 *   projects    the projects that raised most, and how far they are
 * Amounts are in US dollars (gifts in shillings are left out of the sums).
 */
import { router } from 'expo-router';
import { Linking, Text, View } from 'react-native';

import { HBars, Kpi, lastMonths, MonthBars, Split } from '@/components/charts';
import { Ring } from '@/components/feed';
import { Radius } from '@/constants/theme';
import { getCampaigns, getLedger, useLoad } from '@/lib/api';
import { SITE } from '@/lib/config';
import { flag, nameOf, useCountry } from '@/lib/country';
import { moneyShort } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { Icon } from '@/ui/icon';
import { Button, Empty, Notice, Screen, Skeleton, Tactile, Txt, useTheme } from '@/ui/kit';

const FUND = (): Record<string, string> => ({ Guud: tr('Guud', 'General'), Sadaqo: tr('Sadaqo', 'Sadaqah'), Zakada: tr('Zakada', 'Zakat'), Gaar: tr('Gaar', 'Restricted') });
const ZAKAT = (): Record<string, string> => ({
  Fuqaraa: tr('Faqiirrada', 'The poor'), Masaakiin: tr('Masaakiinta', 'The needy'), Caamiliin: tr('Shaqaalaha zakada', 'Zakat workers'),
  'Muallafatu quluubuhum': tr('Kuwa quluubtooda la soo dhawaynayo', 'Hearts to be reconciled'), Riqaab: tr('Xoraynta addoomaha', 'Freeing captives'),
  Gaarimiin: tr('Kuwa deynta lagu leeyahay', 'People in debt'), 'Fii sabiilillaah': tr('Jidka Alle', 'In the cause of God'), 'Ibnu sabiil': tr('Musaafirka go’ay', 'Stranded travellers'),
});

export default function Ledger() {
  const t = useTheme();
  const { countries } = useCountry();
  const { data, loading, refreshing, refresh, error } = useLoad(async () => {
    const [l, camps] = await Promise.all([getLedger(), getCampaigns()]);
    return { ...l, camps };
  }, [], 'xisaab', ['money', 'campaigns']);

  if (loading) return <Screen><Skeleton h={120} r={Radius.xl} /><Skeleton h={220} r={Radius.xl} /><Skeleton h={160} r={Radius.xl} /></Screen>;
  if (!data) return <Screen><Empty icon="chart" title={tr('Xogta lama soo dejin karin', 'Couldn’t load the figures')} text={error || undefined} /></Screen>;

  const usd = <T extends { currency: string }>(rows: T[]) => rows.filter((r) => r.currency !== 'SOS');
  const gifts = usd(data.gifts);
  const spends = usd(data.spends);
  const byId = new Map(data.camps.map((c) => [c.campaign_id, c]));
  const sum = (rows: { amount: number }[]) => rows.reduce((s, r) => s + Number(r.amount || 0), 0);
  const raised = sum(gifts);
  const spent = sum(spends);
  const months = lastMonths(12);
  const inM = months.map((m) => sum(gifts.filter((g) => g.received_on?.startsWith(m))));
  const outM = months.map((m) => sum(spends.filter((s) => s.spent_on?.startsWith(m))));
  const group = <T extends { amount: number }>(rows: T[], key: (r: T) => string | null | undefined) => {
    const out = new Map<string, number>();
    for (const r of rows) { const k = key(r); if (k) out.set(k, (out.get(k) || 0) + Number(r.amount || 0)); }
    return [...out.entries()].sort((a, b) => b[1] - a[1]);
  };
  const funds = group(gifts, (g) => g.fund);
  const causes = group(spends, (s) => byId.get(s.campaign_id)?.category || tr('Kale', 'Other'));
  const zakat = group(spends.filter((s) => s.fund === 'Zakada'), (s) => s.zakat_category);
  const lands = group(gifts, (g) => byId.get(g.campaign_id)?.country || 'HQ');
  const top = [...data.camps].sort((a, b) => Number(b.total_raised) - Number(a.total_raised)).slice(0, 5);
  const used = raised ? Math.min(100, Math.round((spent / raised) * 100)) : 0;
  const inHand = raised - spent;

  if (!raised && !spent) {
    return (
      <Screen>
        <Txt v="h1">{tr('Xisaabta bulshada', 'The community’s accounts')}</Txt>
        <Empty icon="chart" title={tr('Tabarucii ugu horreeyay ayaa sugaya', 'Waiting for the first gift')}
          text={tr('Marka tabaruc la helo ama kharash la ansixiyo, halkan ayaa jaantusyadu ka muuqanayaan — bil kasta, sanduuq kasta, dal kasta.', 'Once gifts arrive or spending is approved, the charts appear here — by month, by fund, by country.')} />
      </Screen>
    );
  }

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <View style={{ gap: 6 }}>
        <Txt v="h1">{tr('Xisaabta bulshada', 'The community’s accounts')}</Txt>
        <Text style={{ fontSize: 15, lineHeight: 22, color: t.muted }}>{tr('Tabaruc kasta iyo kharash kasta oo la ansixiyay — magacyo la’aan. Lacagtu waa doolar (USD).', 'Every gift and every approved expense — without names. Amounts in US dollars.')}</Text>
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        <Kpi n={moneyShort(raised)} l={tr('La helay', 'Raised')} sub={`${gifts.reduce((s, g) => s + (g.n ?? 1), 0)} ${tr('tabaruc', 'gifts')}`} />
        <Kpi n={moneyShort(spent)} l={tr('La bixiyay', 'Spent')} sub={`${spends.reduce((s, x) => s + (x.n ?? 1), 0)} ${tr('kharash', 'expenses')}`} />
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16, padding: 16, borderRadius: Radius.xl, backgroundColor: t.surface2 }}>
        <Ring pct={used} size={72} stroke={7} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ fontSize: 16, fontWeight: '600', color: t.ink }}>{tr(`${used}% waxaa la geeyay mashaariicda`, `${used}% has reached the projects`)}</Text>
          <Text style={{ fontSize: 13.5, lineHeight: 19, color: t.muted }}>{inHand > 0 ? tr(`${moneyShort(inHand)} ayaa gacanta ku jira — waxay sugaysaa shaqada xigta ee mashaariicda.`, `${moneyShort(inHand)} is in hand — waiting for the projects’ next stage of work.`) : tr('Lacagta la helay oo dhan waa la isticmaalay — waxaa ku jira kharashyo hore iyo lacag ka timid sanduuqyo kale.', 'All the money received has been used — including earlier spending and money from other funds.')}</Text>
        </View>
      </View>

      <Section title={tr('Bil kasta', 'Month by month')} sub={tr('12-kii bilood ee u dambeeyay', 'The last 12 months')}>
        <MonthBars months={months} a={inM} b={outM} aLabel={tr('La helay', 'Raised')} bLabel={tr('La bixiyay', 'Spent')} />
      </Section>

      {funds.length ? (
        <Section title={tr('Halka lacagtu ka timid', 'Where the money came from')} sub={tr('Zakada waxay ku jirtaa sanduuq gooni ah', 'Zakat is kept in its own fund')}>
          <Split parts={funds.map(([k, v]) => ({ label: FUND()[k] || k, value: v }))} />
        </Section>
      ) : null}

      {causes.length ? (
        <Section title={tr('Waxa lagu bixiyay', 'What it was spent on')} sub={tr('Kharashyada la ansixiyay, nooca mashruuca', 'Approved spending, by kind of project')}>
          <HBars rows={causes.slice(0, 8).map(([k, v]) => ({ label: k, value: v }))} />
        </Section>
      ) : null}

      {zakat.length ? (
        <Section title={tr('Zakada — siddeedda qaybood', 'Zakat — the eight categories')} sub={tr('Suuradda At-Tawba, aayadda 60', 'Surah At-Tawbah 9:60')}>
          <HBars rows={zakat.map(([k, v]) => ({ label: ZAKAT()[k] || k, value: v }))} />
        </Section>
      ) : null}

      {lands.length > 1 ? (
        <Section title={tr('Dalalka', 'Countries')} sub={tr('Tabarucyada, dalka mashruuca', 'Gifts, by the project’s country')}>
          <HBars rows={lands.map(([k, v]) => ({ label: k === 'HQ' ? tr('Guud (dhammaan)', 'General (all)') : `${flag(k)} ${nameOf(k, countries)}`, value: v }))} />
        </Section>
      ) : null}

      {top.length ? (
        <Section title={tr('Mashaariicda ugu badan', 'Top projects')} sub={tr('Inta la ururiyay iyo inta yoolka laga gaaray', 'What they raised and how far they are')}>
          <View style={{ gap: 4 }}>
            {top.map((c, i) => {
              const pct = c.goal_amount ? Math.min(100, (Number(c.total_raised) / Number(c.goal_amount)) * 100) : null;
              return (
                <Tactile key={c.campaign_id} onPress={() => router.push({ pathname: '/olole/[slug]', params: { slug: c.slug } })} label={c.title}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: t.line }}>
                    <Text style={{ width: 20, fontSize: 15, fontWeight: '700', color: t.muted }}>{i + 1}</Text>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text numberOfLines={1} style={{ fontSize: 15, fontWeight: '600', color: t.ink }}>{c.title}</Text>
                      <Text style={{ fontSize: 13, color: t.muted }}>{moneyShort(c.total_raised, c.currency)}{pct != null ? ` · ${Math.round(pct)}%` : ''} · {c.contributor_count} {tr('tabaruc', 'gifts')}</Text>
                    </View>
                    <Icon name="chevron" size={15} color={t.muted} width={1.8} />
                  </View>
                </Tactile>
              );
            })}
          </View>
        </Section>
      ) : null}

      <Button title={tr('Khariidadda caddaynta — meel kasta oo shaqo laga qabtay', 'The proof map — every place work was done')} kind="secondary" icon="pin" onPress={() => router.push('/khariidad')} />
      <Notice icon="shield" text={tr('Kharash kasta waxaa ansixiya xubin guddi oo aan ahayn qofka diiwaan geliyay, zakaduna waxay ku jirtaa sanduuq gooni ah oo keliya loogu talagalay siddeedda qaybood.', 'Every expense is approved by a committee member other than the person who recorded it, and zakat is kept in its own fund for the eight categories only.')} />
      <Button title={tr('Warbixinta buuxda ee website-ka', 'The full report on the website')} kind="secondary" icon="ext" onPress={() => Linking.openURL(`${SITE}/xisaabtanka.html`)} />
    </Screen>
  );
}

function Section({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ gap: 14 }}>
      <View style={{ gap: 2 }}>
        <Txt v="h2">{title}</Txt>
        {sub ? <Text style={{ fontSize: 13.5, color: t.muted }}>{sub}</Text> : null}
      </View>
      {children}
    </View>
  );
}
