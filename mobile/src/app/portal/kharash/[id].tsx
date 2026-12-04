/**
 * Approve or refuse a submitted expense. The database refuses an approval
 * by the person who recorded it, or one the fund cannot cover; this screen
 * says so up front. A decision only saves if the expense is still the one
 * on screen: if someone changed it meanwhile, the new figures load first.
 */
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, View } from 'react-native';

import { useLoad } from '@/lib/api';
import { money, soDate } from '@/lib/format';
import { can, useSession } from '@/lib/session';
import { type Expense, receiptLink } from '@/lib/staff';
import { friendly, supabase } from '@/lib/supabase';
import { Button, Card, Empty, Field, KV, Notice, Screen, Skeleton, Txt } from '@/ui/kit';
import { useToast } from '@/ui/toast';

export default function Decide() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useSession();
  const toast = useToast();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const { data, loading, refresh } = useLoad(async () => {
    const { data: e } = await supabase.from('expenses').select('*').eq('id', id).maybeSingle();
    if (!e) return null;
    const ex = e as Expense;
    const [camp, by] = await Promise.all([
      supabase.from('campaigns').select('title').eq('id', ex.campaign_id).maybeSingle(),
      ex.recorded_by ? supabase.from('profiles').select('full_name').eq('id', ex.recorded_by).maybeSingle() : Promise.resolve({ data: null }),
    ]);
    return { e: ex, camp: (camp.data as { title?: string } | null)?.title, by: (by.data as { full_name?: string } | null)?.full_name };
  }, [id], undefined, ['money']);

  if (loading) return <Screen top><Skeleton h={300} r={20} /></Screen>;
  if (!data) return <Screen top><Empty icon="receipt" title="Kharashkan lama helin" /></Screen>;
  const { e } = data;
  const mine = e.recorded_by === profile?.id;
  const allowed = can.approve(profile) && !mine && e.status === 'la gudbiyay';

  const decide = async (status: 'la ansixiyay' | 'la diiday') => {
    if (status === 'la diiday' && note.trim().length < 3) return setErr('Qor sababta diidmada si qofka diiwaan geliyay u saxo.');
    setBusy(status); setErr(null);
    const { data: saved, error } = await supabase.from('expenses').update({ status, decision_note: note.trim() || null })
      .eq('id', e.id).eq('updated_at', e.updated_at).select('id');
    setBusy(null);
    if (error) return setErr(friendly(error, error.message));
    if (!saved?.length) {
      // never approve figures you didn't see
      refresh();
      return setErr('Kharashkan waa la beddelay intaad eegaysay. Xogta cusub ayaa hadda muuqata — fiiri, kadibna go’aanso.');
    }
    toast(status === 'la ansixiyay' ? 'Kharashka waa la ansixiyay' : 'Kharashka waa la diiday');
    router.back();
  };

  return (
    <Screen top>
      <View style={{ gap: 4 }}>
        <Txt v="eyebrow">Kharash sugaya ansixin</Txt>
        <Txt v="h1">{e.title}</Txt>
        <Txt v="numBig">{money(e.amount, e.currency)}</Txt>
      </View>
      <Card>
        <KV k="Ololaha" v={data.camp} />
        <KV k="Sanduuqa" v={e.fund === 'Zakada' ? `Zakada${e.zakat_category ? ` (${e.zakat_category})` : ''}` : e.fund} />
        <KV k="Loo bixiyay" v={e.payee} />
        <KV k="Taariikhda" v={soDate(e.spent_on)} />
        <KV k="Diiwaan geliyay" v={data.by} />
        <KV k="Sharaxaad" v={e.description} />
      </Card>
      {e.receipt_url
        ? <Button title="Fur rasiidka" kind="secondary" icon="receipt" onPress={async () => { const u = await receiptLink(e.receipt_url!); if (u) Linking.openURL(u); }} />
        : <Notice tone="warn" text="Rasiid lama lifaaqin — waydii xisaabiyaha ka hor intaadan ansixin." />}
      {mine ? <Notice text="Adigaa diiwaan geliyay — xubin kale ayaa ansixinaysa. Labo qof ayaa loo baahan yahay." /> : null}
      {!can.approve(profile) ? <Notice text="Guddiga ama maamulaha ayaa go’aamiya kharashyada." /> : null}
      {allowed ? (
        <>
          <Field label="Qoraal" optional multiline value={note} onChangeText={setNote} placeholder="Ikhtiyaari marka la ansixinayo; qasab marka la diidayo" />
          {err ? <Notice tone="bad" text={err} /> : null}
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button title="Diid" kind="danger" icon="x" style={{ flex: 1 }} loading={busy === 'la diiday'} onPress={() => decide('la diiday')} />
            <Button title="Ansixi" icon="check" style={{ flex: 1.4 }} loading={busy === 'la ansixiyay'} haptic="success" onPress={() => decide('la ansixiyay')} />
          </View>
        </>
      ) : null}
    </Screen>
  );
}
