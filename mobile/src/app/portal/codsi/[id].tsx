/**
 * One help request: who needs help and who asked, the story, earlier
 * requests from the same phone, the case notes, and the next step —
 * start review, decide (committee only, with a written reason), record the
 * help given, close.
 */
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { Radius } from '@/constants/theme';
import { useLoad } from '@/lib/api';
import { SITE } from '@/lib/config';
import { dialOf, useCountry } from '@/lib/country';
import { ago, intlPhone, money, soDate } from '@/lib/format';
import { can, useSession } from '@/lib/session';
import { CASE_STATUS, loadCase, needName } from '@/lib/staff';
import { friendly, supabase } from '@/lib/supabase';
import { Icon, type IconName } from '@/ui/icon';
import { Button, Card, Empty, Field, KV, Notice, Screen, Segmented, Skeleton, Tag, Txt, useTheme } from '@/ui/kit';
import { useToast } from '@/ui/toast';

const NOTE_KIND: Record<string, [string, IconName]> = { wac: ['Wicitaan', 'phone'], booqasho: ['Booqasho', 'pin'], qoraal: ['Qoraal', 'edit'], dukumenti: ['Dukumenti', 'doc'] };
const STATUS_TEXT: Record<string, string> = { 'la eegayaa': 'La eegayaa', 'la ansixiyay': 'Waa la ansixiyay', 'la caawiyay': 'Waa la caawiyay', 'la diiday': 'Lama aqbalin', 'la xiray': 'La xiray' };

export default function CaseScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useTheme();
  const toast = useToast();
  const { profile } = useSession();
  const { countries } = useCountry();
  const { data, loading, refresh } = useLoad(() => loadCase(String(id)), [id]);
  const [note, setNote] = useState('');
  const [given, setGiven] = useState('');
  const [amount, setAmount] = useState('');
  const [nk, setNk] = useState<'wac' | 'booqasho' | 'qoraal'>('wac');
  const [nb, setNb] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  if (loading) return <Screen top><Skeleton h={260} r={20} /></Screen>;
  if (!data?.c) return <Screen top><Empty icon="inbox" title="Codsigan lama helin" /></Screen>;
  const c = data.c;
  const [lbl, tone] = CASE_STATUS[c.status] || [c.status, 'mute'];
  // A local number gets the dialling code of the country the request is from.
  const dial = dialOf(c.country, countries);
  const tel = `tel:+${intlPhone(c.phone, dial)}`;
  const wa = (text: string) => `https://wa.me/${intlPhone(c.phone, dial)}?text=${encodeURIComponent(text)}`;

  const save = async (key: string, patch: Record<string, unknown>, msg: string) => {
    setBusy(key); setErr(null);
    const { error } = await supabase.from('help_requests').update(patch).eq('id', c.id);
    setBusy(null);
    if (error) return setErr(friendly(error, error.message));
    toast(msg); refresh();
  };
  const addNote = async () => {
    if (nb.trim().length < 2) return setErr('Qor qoraalka.');
    setBusy('note'); setErr(null);
    const { error } = await supabase.from('help_request_notes').insert({ request_id: c.id, kind: nk, body: nb.trim(), author: profile?.id });
    setBusy(null);
    if (error) return setErr(friendly(error, error.message));
    setNb(''); toast('Qoraalka waa lagu daray'); refresh();
  };

  return (
    <Screen top>
      <Animated.View entering={FadeInDown.duration(380)} style={{ gap: 8 }}>
        <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
          <Tag text={lbl} tone={tone} />
          {c.urgency === 'degdeg' ? <Tag text="Degdeg" tone="bad" /> : null}
          {c.for_someone_else ? <Tag text="Qof kale ayaa u codsaday" tone="mute" /> : null}
        </View>
        <Txt v="eyebrow">{c.category} · {c.ref_code}</Txt>
        <Txt v="h1">{needName(c)}</Txt>
        <Txt v="small">{soDate(c.created_at)} · {ago(c.created_at)}</Txt>
      </Animated.View>

      <Card>
        <Txt>{c.description}</Txt>
        <View style={{ marginTop: 10 }}>
          {c.for_someone_else ? <KV k="Qofka u baahan" v={`${c.subject_name || '—'}${c.relation ? ` · ${c.relation}` : ''}`} /> : null}
          <KV k={c.for_someone_else ? 'Codsadaha' : 'Magaca'} v={c.full_name} />
          <KV k="Taleefan" v={`${c.phone} · ${{ wac: 'Wac', whatsapp: 'WhatsApp', sms: 'SMS' }[c.contact_pref] || 'Wac'}`} />
          <KV k="Iimayl" v={c.email} />
          <KV k="Goobta" v={[c.village, c.district].filter(Boolean).join(', ') || '—'} />
          <KV k="Qoyska" v={c.household_size ? `${c.household_size} qof` : '—'} />
          <KV k="Go’aanka" v={c.decision_note} />
          <KV k="La siiyay" v={c.support_given ? `${c.support_given}${c.support_amount ? ` · ${money(c.support_amount)}` : ''}` : null} />
          <KV k="Dib u eegid" v={c.follow_up_on ? soDate(c.follow_up_on) : null} />
        </View>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
          <Button title="Wac" icon="phone" small style={{ flex: 1 }} onPress={() => Linking.openURL(tel)} />
          <Button title="WhatsApp" icon="wa" small kind="secondary" style={{ flex: 1 }}
            onPress={() => Linking.openURL(wa(`Asc ${c.full_name}, codsigaaga ${c.ref_code} ee Fiqi Group: ${STATUS_TEXT[c.status] || 'Waa la helay'}. Xaaladda: ${SITE}/caawimaad.html?ref=${c.ref_code}#xaalad`))} />
        </View>
      </Card>

      {data.others.length ? (
        <Card>
          <Txt v="eyebrow">Codsiyo kale oo taleefankan ah · {data.others.length}</Txt>
          {data.others.map((o) => <KV key={o.id} k={o.ref_code} v={[o.category, soDate(o.created_at), CASE_STATUS[o.status]?.[0], o.support_amount ? money(o.support_amount) : null].filter(Boolean).join(' · ')} />)}
        </Card>
      ) : null}

      {/* next step */}
      {c.status === 'cusub' ? <Button title="Bilow eegidda" icon="check" loading={busy === 'start'} onPress={() => save('start', { status: 'la eegayaa', assigned_to: profile?.id }, 'Adiga ayaa hadda eegaya codsigan')} /> : null}
      {c.status === 'la eegayaa' && can.decide(profile) ? (
        <Card style={{ gap: 12 }}>
          <Txt v="h3">Go’aanka guddiga</Txt>
          <Field label="Sababta / qorshaha" multiline value={note} onChangeText={setNote} placeholder="Sababta waa qasab" />
          <Field label="Caawimaadda la qorsheeyay (USD)" optional keyboardType="decimal-pad" value={amount} onChangeText={setAmount} />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button title="Diid" kind="danger" icon="x" style={{ flex: 1 }} loading={busy === 'no'}
              onPress={() => note.trim().length < 3 ? setErr('Qor sababta diidmada.') : save('no', { status: 'la diiday', decision_note: note.trim() }, 'Waa la diiday')} />
            <Button title="Ansixi" icon="check" style={{ flex: 1.4 }} loading={busy === 'yes'}
              onPress={() => note.trim().length < 3 ? setErr('Qor sababta go’aanka.') : save('yes', { status: 'la ansixiyay', decision_note: note.trim(), support_amount: amount ? Number(amount) : null }, 'Waa la ansixiyay')} />
          </View>
        </Card>
      ) : c.status === 'la eegayaa' ? <Notice text="Guddiga ama maamulaha ayaa go’aamiya. Ku dar qoraal xogta aad ururisay." /> : null}
      {c.status === 'la ansixiyay' ? (
        <Card style={{ gap: 12 }}>
          <Txt v="h3">Caawimaadda la bixiyay</Txt>
          <Field label="Maxaa la siiyay?" value={given} onChangeText={setGiven} placeholder="Daawo iyo kharashka isbitaalka" />
          <Field label="Qiimaha (USD)" optional keyboardType="decimal-pad" value={amount} onChangeText={setAmount} />
          <Button title="Calaamadee la caawiyay" icon="check" loading={busy === 'given'}
            onPress={() => given.trim().length < 3 ? setErr('Qor waxa la siiyay.') : save('given', { status: 'la caawiyay', support_given: given.trim(), support_amount: amount ? Number(amount) : c.support_amount }, 'Waa la diiwaan geliyay')} />
        </Card>
      ) : null}
      {c.status === 'la caawiyay' ? <Button title="Xir codsiga" kind="secondary" loading={busy === 'close'} onPress={() => save('close', { status: 'la xiray' }, 'Waa la xiray')} /> : null}
      {err ? <Notice tone="bad" text={err} /> : null}

      {/* notes */}
      <View style={{ gap: 10 }}>
        <Txt v="eyebrow">Qoraallada kiiska · {data.notes.length}</Txt>
        {data.notes.map((n) => (
          <View key={n.id} style={{ flexDirection: 'row', gap: 12 }}>
            <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: t.priSoft, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={(NOTE_KIND[n.kind] || NOTE_KIND.qoraal)[1]} size={15} color={t.pri} />
            </View>
            <View style={{ flex: 1, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: t.line }}>
              <Text style={{ fontWeight: '700', color: t.ink, fontSize: 13.5 }}>{(NOTE_KIND[n.kind] || NOTE_KIND.qoraal)[0]} · {data.person[n.author || ''] || '—'}</Text>
              <Txt v="small">{soDate(n.created_at)} · {ago(n.created_at)}</Txt>
              <Txt style={{ marginTop: 4, fontSize: 14.5 }}>{n.body}</Txt>
            </View>
          </View>
        ))}
        <View style={{ gap: 10, padding: 14, borderRadius: Radius.lg, borderWidth: 1, borderColor: t.line, backgroundColor: t.surface }}>
          <Segmented options={[['wac', 'Wicitaan'], ['booqasho', 'Booqasho'], ['qoraal', 'Qoraal']]} value={nk} onChange={setNk} />
          <Field label="Qoraal cusub" multiline value={nb} onChangeText={setNb} placeholder="Tusaale: Waan wacay — warqadda dhakhtarka waa la helay" style={{ minHeight: 90 }} />
          <Button title="Ku dar" icon="plus" small loading={busy === 'note'} onPress={addNote} />
          <Txt v="small">Qoraallada lama beddeli karo — taariikhda kiisku waa mid la isku halleyn karo.</Txt>
        </View>
      </View>
    </Screen>
  );
}
