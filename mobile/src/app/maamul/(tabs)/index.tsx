/**
 * Guudmar — the staff dashboard. Money at a glance (in / out / balance and
 * six months of gifts), then "what needs you", in the order that matters for
 * this person's role, then recent activity from the audit log.
 */
import { router } from 'expo-router';
import { Text, View } from 'react-native';
import Animated, { FadeIn, FadeInUp } from 'react-native-reanimated';

import { Stat, StaffHeader, StaffScroll, TaskRow } from '@/components/staff';
import { Radius } from '@/constants/theme';
import { useDesk } from '@/lib/desk';
import { ago, moneyCompact, moneyShort } from '@/lib/format';
import { MONTHS_SO } from '@/lib/member';
import { useSession } from '@/lib/session';
import { Button, Card, Empty, Skeleton, Txt, useTheme } from '@/ui/kit';

export default function Dashboard() {
  const t = useTheme();
  const { profile } = useSession();
  const { desk, loading, refreshing, refresh, counts } = useDesk();
  const role = profile!.role;
  const approver = role === 'maamule' || role === 'guddi';
  const raised = (desk?.campaigns || []).reduce((s, c) => s + Number(c.total_raised || 0), 0);
  const spent = (desk?.campaigns || []).reduce((s, c) => s + Number(c.total_spent || 0), 0);
  const hour = new Date().getHours();
  const reviewing = desk?.cases.filter((c) => c.status === 'la eegayaa').length || 0;
  const refused = desk?.mine.filter((e) => e.status === 'la diiday').length || 0;
  const newVols = desk?.volunteers.filter((v) => v.status === 'cusub').length || 0;
  const maxMonth = Math.max(1, ...(desk?.months || []).map((m) => m.amount));

  return (
    <StaffScroll refreshing={refreshing} onRefresh={refresh} header={
      <StaffHeader title={`${hour < 12 ? 'Subax wanaagsan' : hour < 17 ? 'Galab wanaagsan' : 'Fiid wanaagsan'}, ${profile!.full_name.split(' ')[0]}`}
        sub={counts.approve + counts.cases + counts.chat ? `${counts.approve + counts.cases + counts.chat} shay ayaa ku sugaya maanta.` : 'Wax kuu sugaya ma jiro — mahadsanid.'}>
        {loading ? <Skeleton h={80} r={18} /> : (
          <Animated.View entering={FadeInUp.duration(400)} style={{ flexDirection: 'row', gap: 8 }}>
            <Stat dark icon="heart" n={moneyCompact(raised)} l="La helay" />
            <Stat dark icon="receipt" n={moneyCompact(spent)} l="La bixiyay" />
            <Stat dark icon="wallet" n={moneyCompact(raised - spent)} l="Haraaga" warn={raised - spent < 0} />
          </Animated.View>
        )}
      </StaffHeader>
    }>
      {role === 'maamule' || role === 'xisaabiye' ? (
        <Button title="Qor war — sawirro ama muuqaal" icon="image" kind="secondary" onPress={() => router.push('/portal/war')} />
      ) : null}

      <View style={{ gap: 10 }}>
        <Txt v="eyebrow">Waxa kuu sugaya</Txt>
        {approver && desk?.expenses.filter((e) => e.recorded_by !== profile!.id).length
          ? <TaskRow icon="receipt" title="Kharash sugaya ansixintaada" sub="Hubi rasiidka iyo haraaga ka hor" count={desk.expenses.filter((e) => e.recorded_by !== profile!.id).length} tone="warn" onPress={() => router.push('/maamul/sugaya')} /> : null}
        {approver && reviewing ? <TaskRow icon="shield" title="Codsiyo sugaya go’aanka guddiga" sub="Sababta waa qasab" count={reviewing} onPress={() => router.push('/maamul/codsiyada')} /> : null}
        {counts.cases ? <TaskRow icon="hand" title="Codsiyo caawimaad oo cusub" sub="Qof ha bilaabo eegidda" count={counts.cases} tone="bad" onPress={() => router.push('/maamul/codsiyada')} /> : null}
        {counts.chat ? <TaskRow icon="chat" title="Fariimo aan la akhrin" sub="Dadweynaha iyo kooxda" count={counts.chat} onPress={() => router.push('/maamul/wadahadal')} /> : null}
        {counts.follow ? <TaskRow icon="calendar" title="Dib u eegid maanta" sub="Qoysas la caawiyay — wac oo hubi" count={counts.follow} onPress={() => router.push('/maamul/sugaya')} /> : null}
        {desk?.moderation.length ? <TaskRow icon="edit" title="Erayo iyo bogag sugaya ansixin" sub="Lama muujiyo ilaa la ansixiyo" count={desk.moderation.length} onPress={() => router.push('/maamul/sugaya')} /> : null}
        {refused ? <TaskRow icon="alert" title="Kharashyadaada la diiday" sub="Akhri sababta oo sax" count={refused} tone="bad" onPress={() => router.push('/maamul/sugaya')} /> : null}
        {newVols ? <TaskRow icon="people" title="Mutadawiciin cusub" sub="U wac toddobaadkan" count={newVols} onPress={() => router.push('/maamul/aniga')} /> : null}
        {!loading && !(counts.approve + counts.cases + counts.chat + counts.follow + refused + newVols) && !(approver && reviewing)
          ? <Card><Empty icon="checkCircle" title="Wax walba waa la qabtay" text="Marka kharash, codsi ama fariin timaado, halkan ayay ka muuqanayaan." /></Card> : null}
      </View>

      <Card>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <Txt v="h3">Tabarucyada · 6 bilood</Txt>
          <Txt v="small">{moneyShort((desk?.months || []).reduce((s, m) => s + m.amount, 0))}</Txt>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10, height: 130, marginTop: 16 }} accessibilityLabel="Tabarucyada lixdii bilood ee la soo dhaafay">
          {(desk?.months || []).map((m, i) => (
            <View key={m.month} style={{ flex: 1, alignItems: 'center', gap: 6 }}>
              <Text numberOfLines={1} style={{ fontSize: 10, color: t.muted }}>{m.amount ? moneyShort(m.amount) : ''}</Text>
              <Animated.View entering={FadeIn.delay(i * 40).duration(260)} style={{ width: '100%', height: Math.max(4, (m.amount / maxMonth) * 92), borderTopLeftRadius: 8, borderTopRightRadius: 8, borderBottomLeftRadius: 3, borderBottomRightRadius: 3,
                backgroundColor: i === 5 ? t.pri : t.priSoft }} />
              <Text style={{ fontSize: 11, fontWeight: i === 5 ? '800' : '600', color: i === 5 ? t.ink : t.muted }}>{MONTHS_SO[Number(m.month.slice(5, 7)) - 1]}</Text>
            </View>
          ))}
        </View>
      </Card>

      {desk?.campaigns.filter((c) => c.status === 'furan').length ? (
        <View style={{ gap: 10 }}>
          <Txt v="eyebrow">Ololeyaasha furan</Txt>
          {desk.campaigns.filter((c) => c.status === 'furan').slice(0, 4).map((c) => {
            const pct = c.goal_amount ? Math.min(100, (Number(c.total_raised) / Number(c.goal_amount)) * 100) : 0;
            return (
              <Card key={c.campaign_id} onPress={() => router.push({ pathname: '/olole/[slug]', params: { slug: c.slug } })} pad={14}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
                  <Txt v="h3" numberOfLines={1} style={{ flex: 1 }}>{c.title}</Txt>
                  <Txt v="num">{moneyShort(c.balance)}</Txt>
                </View>
                <View style={{ height: 6, borderRadius: 3, backgroundColor: t.surface3, marginTop: 10, overflow: 'hidden' }}>
                  <View style={{ width: `${Math.max(2, pct)}%`, height: '100%', backgroundColor: t.pri, borderRadius: 3 }} />
                </View>
                <Txt v="small" style={{ marginTop: 6 }}>{moneyShort(c.total_raised)} la helay · {moneyShort(c.total_spent)} la bixiyay · haraaga</Txt>
              </Card>
            );
          })}
        </View>
      ) : null}

      {desk?.activity.length ? (
        <View style={{ gap: 8 }}>
          <Txt v="eyebrow">Dhaqdhaqaaqii ugu dambeeyay</Txt>
          <View style={{ borderRadius: Radius.lg, borderWidth: 1, borderColor: t.line, backgroundColor: t.surface }}>
            {desk.activity.map((a, i) => (
              <View key={`${a.id}-${i}`} style={{ flexDirection: 'row', gap: 12, padding: 13, borderTopWidth: i ? 1 : 0, borderTopColor: t.line }}>
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: t.pri, marginTop: 6 }} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 14, color: t.ink }}><Text style={{ fontWeight: '700' }}>{a.actor_name || 'Nidaamka'}</Text> {a.action}</Text>
                  <Text numberOfLines={1} style={{ fontSize: 12.5, color: t.muted }}>{[a.summary, ago(a.at)].filter(Boolean).join(' · ')}</Text>
                </View>
              </View>
            ))}
          </View>
        </View>
      ) : null}
    </StaffScroll>
  );
}
