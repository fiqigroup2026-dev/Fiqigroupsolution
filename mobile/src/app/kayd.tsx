/**
 * Receipts and saved — everything a person keeps, on one page:
 *   my gifts     for a signed-in member, every gift linked to the account
 *   receipts     receipts opened on this phone
 *   saved        campaigns bookmarked on this phone
 */
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { useLoad } from '@/lib/api';
import { money, soDate } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { loadMember } from '@/lib/member';
import { receipts, saved } from '@/lib/prefs';
import { useSession } from '@/lib/session';
import { Empty, ListRow, Screen, Skeleton, Txt } from '@/ui/kit';

export default function Kept() {
  const { session, profile } = useSession();
  const member = !!session && profile?.role === 'xubin';
  const [local, setLocal] = useState({ saved: saved.list(), receipts: receipts.list() });
  useFocusEffect(useCallback(() => { setLocal({ saved: saved.list(), receipts: receipts.list() }); }, []));
  const { data, loading } = useLoad(async () => (member ? loadMember(profile!.id) : null), [member, profile?.id]);
  const gifts = data?.gifts || [];
  const nothing = !gifts.length && !local.receipts.length && !local.saved.length;

  return (
    <Screen>
      <Txt v="h1">{tr('Rasiidyada iyo kaydka', 'Receipts and saved')}</Txt>

      {member ? (
        <Section title={tr('Tabarucyadayda', 'My gifts')}>
          {loading ? <Skeleton h={120} /> : gifts.length ? gifts.slice(0, 30).map((g, i) => (
            <ListRow key={g.id} first={i === 0} icon={g.status === 'la helay' ? 'receipt' : 'clock'} title={`${money(g.amount, g.currency)} · ${data!.title[g.campaign_id] || tr('Olole', 'Campaign')}`}
              sub={`${soDate(g.received_on)} · ${g.status === 'la helay' ? (g.period ? tr('Xubinnimo', 'Membership') : g.fund) : tr('Ballanqaad', 'Pledge')}`}
              onPress={g.receipt_token && g.status === 'la helay' ? () => router.push({ pathname: '/rasiid/[token]', params: { token: g.receipt_token! } }) : undefined} />
          )) : <Txt v="small">{tr('Weli tabaruc kuguma xirna akoonkaaga. Marka xisaabiyuhu diiwaan geliyo, halkan ayuu ka muuqanayaa.', 'No gifts are linked to your account yet. When the treasurer records one, it shows here.')}</Txt>}
        </Section>
      ) : null}

      {local.receipts.length ? (
        <Section title={tr('Rasiidyada taleefankan', 'Receipts on this phone')}>
          {local.receipts.map((r, i) => (
            <ListRow key={r.token} first={i === 0} icon="receipt" title={`${money(r.amount)} · ${r.title}`} sub={soDate(r.at)}
              onPress={() => router.push({ pathname: '/rasiid/[token]', params: { token: r.token } })} />
          ))}
        </Section>
      ) : null}

      {local.saved.length ? (
        <Section title={tr('Ololeyaasha aan kaydiyay', 'Saved campaigns')}>
          {local.saved.map((s, i) => (
            <ListRow key={s.slug} first={i === 0} icon="bookmark" title={s.title} sub={tr(`La kaydiyay ${soDate(s.at)}`, `Saved ${soDate(s.at)}`)}
              onPress={() => router.push({ pathname: '/olole/[slug]', params: { slug: s.slug } })} />
          ))}
        </Section>
      ) : null}

      {nothing && !loading ? (
        <Empty icon="bookmark" title={tr('Weli waxba lama kaydin', 'Nothing kept yet')}
          text={tr('Rasiidyada deeqahaaga iyo ololeyaasha aad kaydiso (calaamadda kaydinta ee bogga ololaha) halkan ayay ku jiraan.', 'Receipts for your gifts and campaigns you save (the bookmark on a campaign page) are kept here.')} />
      ) : null}
    </Screen>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 2 }}>
      <Txt v="eyebrow">{title}</Txt>
      <View>{children}</View>
    </View>
  );
}
