/** Munaasabadaha — community events: what's coming (your country first), then those that just ended. */
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { EventCard } from '@/components/events';
import { eventEnd, getEvents, useLoad } from '@/lib/api';
import { mineFirst, useCountry } from '@/lib/country';
import { useLang } from '@/lib/i18n';
import { Empty, Notice, Screen, Segmented, Skeleton, Txt } from '@/ui/kit';

export default function Events() {
  const { tr } = useLang();
  const { code } = useCountry();
  const { data, loading, refreshing, refresh, error } = useLoad(getEvents, [], 'munaasabado', ['events']);
  const [f, setF] = useState<'soo' | 'hore'>('soo');
  const list = useMemo(() => {
    const now = new Date();
    const all = data || [];
    return f === 'soo' ? mineFirst(all.filter((e) => eventEnd(e) >= now), code) : all.filter((e) => eventEnd(e) < now).reverse();
  }, [data, f, code]);

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <View style={{ gap: 6 }}>
        <Txt v="h1">{tr('Munaasabadaha', 'Events')}</Txt>
        <Txt>{tr('Kulamo, tababarro, xaflado iyo maalmo mutadawac — ku soo biir bulshadaada.', 'Meetings, trainings, celebrations and volunteer days — come and join your community.')}</Txt>
      </View>
      <Segmented options={[['soo', tr('Kuwa soo socda', 'Upcoming')], ['hore', tr('Kuwii dhowaa', 'Recent')]]} value={f} onChange={setF} />
      {error ? <Notice tone="warn" text={error} /> : null}
      {loading ? <Skeleton h={220} r={18} /> : list.length ? (
        <View>{list.map((e, i) => <EventCard key={e.id} e={e} first={i === 0} />)}</View>
      ) : (
        <Empty icon="calendar" title={f === 'soo' ? tr('Munaasabad soo socota weli ma jirto', 'No upcoming events yet') : tr('Weli ma jiraan', 'Nothing yet')}
          text={tr('Shid ogeysiisyada (Aniga → Ogeysiisyada) si laguugu sheego marka munaasabad laga sameeyo dalkaaga.', 'Turn on notifications (Me → Notifications) to hear when an event is planned in your country.')} />
      )}
    </Screen>
  );
}
