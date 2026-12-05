/**
 * A group's info page: description, join / leave, members (tap someone to
 * message them privately; admins can make them an admin or remove them),
 * and — for staff — the group's settings and adding members.
 */
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Switch, Text, TextInput, View } from 'react-native';

import { Radius } from '@/constants/theme';
import { addToGroup, joinGroup, leaveGroup, openDM, people, type Person, setGroupRole, type Thread, updateGroup } from '@/lib/chat';
import { can, useSession } from '@/lib/session';
import { friendly, supabase } from '@/lib/supabase';
import { Avatar, Button, Card, Field, IconTile, ListRow, Notice, Screen, Skeleton, Tag, Txt, useTheme } from '@/ui/kit';
import { useToast } from '@/ui/toast';
import { tr } from '@/lib/i18n';

export default function GroupInfo() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useTheme();
  const toast = useToast();
  const { profile } = useSession();
  const me = profile?.id || '';
  const staff = can.staff(profile);
  const [g, setG] = useState<Thread | null>(null);
  const [crowd, setCrowd] = useState<Person[] | null>(null);
  const [edit, setEdit] = useState(false);
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    const { data } = await supabase.from('chat_threads').select('*').eq('id', String(id)).maybeSingle();
    setG(data as Thread | null);
    try { setCrowd(await people(String(id))); } catch { setCrowd([]); }
  }, [id]);
  useEffect(() => { const x = setTimeout(load, 0); return () => clearTimeout(x); }, [load]);

  const fail = (e: unknown) => toast(friendly(e as { code?: string; message?: string }, 'Lama samayn karin.'), 'bad');
  const inside = !!crowd?.some((x) => x.user_id === me);
  const admin = staff || crowd?.find((x) => x.user_id === me)?.role === 'maamule';

  const personMenu = (p: Person) => {
    if (p.user_id === me) return;
    const options: { text: string; style?: 'destructive' | 'cancel'; onPress?: () => void }[] = [
      { text: 'Fariin gaar ah', onPress: async () => { try { const tid = await openDM(p.user_id); router.push({ pathname: '/chat/[id]', params: { id: tid } }); } catch (e) { fail(e); } } },
    ];
    if (admin) {
      options.push({ text: p.role === 'maamule' ? 'Ka qaad maamulka' : 'Ka dhig maamule kooxda', onPress: async () => {
        try { await setGroupRole(String(id), p.user_id, p.role === 'maamule' ? 'xubin' : 'maamule'); await load(); } catch (e) { fail(e); }
      } });
      options.push({ text: 'Ka saar kooxda', style: 'destructive', onPress: async () => {
        try { await leaveGroup(String(id), p.user_id); toast(tr(`${p.full_name} waa laga saaray`, `${p.full_name} was removed`)); await load(); } catch (e) { fail(e); }
      } });
    }
    options.push({ text: 'Ka noqo', style: 'cancel' });
    Alert.alert(p.full_name, p.is_staff ? 'Shaqaalaha Fiqi Group' : undefined, options);
  };

  if (!g) return <Screen><Stack.Screen options={{ title: 'Kooxda' }} /><Skeleton h={120} /><Skeleton h={300} /></Screen>;

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Kooxda' }} />
      <View style={{ alignItems: 'center', gap: 8, paddingTop: 8 }}>
        <IconTile icon="people" size={76} />
        <Txt v="h1" center>{g.name}</Txt>
        <Txt v="small" center>{crowd ? tr(`${crowd.length} xubin`, `${crowd.length} members`) : ' '}{g.is_open ? tr(" · koox furan", " · open group") : tr(" · koox xiran", " · closed group")}{g.admins_only ? tr(" · maamulayaasha oo keliya ayaa qora", " · only admins write") : ''}</Txt>
        {g.description ? <Txt center style={{ maxWidth: 420 }}>{g.description}</Txt> : null}
      </View>

      {inside ? (
        <View style={{ gap: 10 }}>
          <Button title="Fur wada-hadalka" icon="chat" onPress={() => router.replace({ pathname: '/chat/[id]', params: { id: String(id) } })} />
          {!g.is_default || staff ? (
            <Button title={tr("Ka bax kooxda", "Leave the group")} kind="secondary" small onPress={() => Alert.alert(tr("Ka bax kooxda?", "Leave the group?"), tr("Fariimaha kooxda mar dambe ma arki doontid ilaa aad dib ugu biirto.", "You won’t see the group’s messages until you join again."), [
              { text: 'Ka noqo', style: 'cancel' },
              { text: 'Ka bax', style: 'destructive', onPress: async () => { try { await leaveGroup(String(id), me); router.replace('/wadahadal'); } catch (e) { fail(e); } } },
            ])} />
          ) : null}
        </View>
      ) : g.is_open ? (
        <Button title="Ku biir kooxda" icon="plus" onPress={async () => {
          try { await joinGroup(String(id), me); router.replace({ pathname: '/chat/[id]', params: { id: String(id) } }); } catch (e) { fail(e); }
        }} />
      ) : staff ? <Notice text="Kooxdan waa xiran tahay. Shaqaale ahaan waad akhrin kartaa, xubnahana waad ku dari kartaa." /> : (
        <Notice text="Kooxdan waa xiran tahay — maamulaha kooxda ayaa ku dari kara." />
      )}

      {staff ? (
        <Card style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Txt v="h3">Dejinta kooxda</Txt>
            <Button title={edit ? tr("Xir", "Close") : tr("Wax ka beddel", "Edit")} kind="ghost" small full={false} onPress={() => setEdit((v) => !v)} />
          </View>
          {edit ? <Settings g={g} onSaved={async () => { setEdit(false); await load(); toast(tr("Waa la kaydiyay", "Saved")); }} onError={fail} /> : (
            <Txt v="small">{tr("Magaca, sharaxaadda, cid ku biiri karta iyo cid wax qori karta.", "The name, description, who can join and who can write.")}</Txt>
          )}
        </Card>
      ) : null}

      <View style={{ gap: 8 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Txt v="eyebrow">Xubnaha · {crowd?.length ?? 0}</Txt>
          {admin && staff ? <Button title={adding ? 'Xir' : 'Ku dar xubin'} kind="ghost" small full={false} onPress={() => setAdding((v) => !v)} /> : null}
        </View>
        {adding ? <AddPeople groupId={String(id)} have={new Set((crowd || []).map((x) => x.user_id))} onAdded={load} onError={fail} /> : null}
        {!crowd ? <Skeleton h={200} /> : (
          <Card pad={0} style={{ paddingHorizontal: 14, paddingVertical: 2 }}>
            {crowd.map((p, i) => (
              <ListRow key={p.user_id} first={i === 0} title={p.user_id === me ? `${p.full_name} (adiga)` : p.full_name}
                sub={p.is_staff ? 'Shaqaalaha Fiqi Group' : undefined}
                right={p.role === 'maamule' ? <Tag text="Maamule" tone="ok" /> : undefined}
                onPress={p.user_id === me ? undefined : () => personMenu(p)} />
            ))}
          </Card>
        )}
      </View>
      <Text style={{ fontSize: 12.5, color: t.muted, textAlign: 'center' }}>{tr("Fariimaha kooxda waxaa arka xubnaha kooxda iyo maamulka Fiqi Group.", "Group members and Fiqi Group’s administrators see the group’s messages.")}</Text>
    </Screen>
  );
}

function Settings({ g, onSaved, onError }: { g: Thread; onSaved: () => void; onError: (e: unknown) => void }) {
  const t = useTheme();
  const [name, setName] = useState(g.name || '');
  const [desc, setDesc] = useState(g.description || '');
  const [open, setOpen] = useState(!!g.is_open);
  const [adminsOnly, setAdminsOnly] = useState(!!g.admins_only);
  const [busy, setBusy] = useState(false);
  return (
    <View style={{ gap: 12 }}>
      <Field label="Magaca kooxda" value={name} onChangeText={setName} maxLength={80} />
      <Field label="Sharaxaad" optional value={desc} onChangeText={setDesc} multiline maxLength={500} />
      <Toggle label="Koox furan" hint="Xubin kasta wuu ku biiri karaa naftiisa." value={open} onChange={setOpen} color={t.pri} />
      <Toggle label="Maamulayaasha oo keliya ayaa qora" hint="Sida kanaal: xubnuhu way akhriyaan oo keliya." value={adminsOnly} onChange={setAdminsOnly} color={t.pri} />
      <Button title="Kaydi" small loading={busy} onPress={async () => {
        setBusy(true);
        try { await updateGroup(g.id, { name: name.trim(), description: desc.trim() || null, is_open: open, admins_only: adminsOnly }); onSaved(); }
        catch (e) { onError(e); } finally { setBusy(false); }
      }} />
    </View>
  );
}

function Toggle({ label, hint, value, onChange, color }: { label: string; hint: string; value: boolean; onChange: (v: boolean) => void; color: string }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <View style={{ flex: 1 }}>
        <Text style={{ fontWeight: '600', fontSize: 15, color: t.ink }}>{label}</Text>
        <Text style={{ fontSize: 13, color: t.muted }}>{hint}</Text>
      </View>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: color }} accessibilityLabel={label} />
    </View>
  );
}

/** Staff: find people by name and add them to the group. */
function AddPeople({ groupId, have, onAdded, onError }: { groupId: string; have: Set<string>; onAdded: () => void; onError: (e: unknown) => void }) {
  const t = useTheme();
  const [q, setQ] = useState('');
  const [found, setFound] = useState<{ id: string; full_name: string }[]>([]);
  useEffect(() => {
    const s = q.trim();
    if (s.length < 2) { const x = setTimeout(() => setFound([]), 0); return () => clearTimeout(x); }
    const x = setTimeout(async () => {
      const { data } = await supabase.from('profiles').select('id, full_name').eq('is_active', true).ilike('full_name', `%${s.replace(/[%_]/g, '')}%`).limit(12);
      setFound((data || []) as { id: string; full_name: string }[]);
    }, 250);
    return () => clearTimeout(x);
  }, [q]);
  return (
    <Card style={{ gap: 8 }}>
      <TextInput value={q} onChangeText={setQ} placeholder="Raadi magac…" placeholderTextColor={t.muted} accessibilityLabel="Raadi magac"
        style={{ minHeight: 46, borderRadius: Radius.md, borderWidth: 1.5, borderColor: t.line, backgroundColor: t.surface2, paddingHorizontal: 14, fontSize: 16, color: t.ink }} />
      {found.map((p, i) => (
        <ListRow key={p.id} first={i === 0} title={p.full_name} right={have.has(p.id) ? <Tag text="Ku jira" tone="mute" /> : <Avatar name={p.full_name} size={30} />}
          onPress={have.has(p.id) ? undefined : async () => { try { await addToGroup(groupId, p.id); onAdded(); } catch (e) { onError(e); } }} />
      ))}
    </Card>
  );
}
