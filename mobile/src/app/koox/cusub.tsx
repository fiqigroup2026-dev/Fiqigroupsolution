/** Staff: create a group. The creator becomes its admin. */
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Switch, Text, View } from 'react-native';


import { createGroup } from '@/lib/chat';
import { friendly } from '@/lib/supabase';
import { Button, Field, Notice, Screen, Txt, useTheme } from '@/ui/kit';
import { tr } from '@/lib/i18n';

export default function NewGroup() {
  const t = useTheme();
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [open, setOpen] = useState(true);
  const [adminsOnly, setAdminsOnly] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const go = async () => {
    if (name.trim().length < 2) { setErr('Geli magaca kooxda.'); return; }
    setBusy(true); setErr(null);
    try { const id = await createGroup(name.trim(), desc.trim(), open, adminsOnly); router.replace({ pathname: '/koox/[id]', params: { id } }); }
    catch (e) { setErr(friendly(e as { code?: string; message?: string }, tr("Kooxda lama samayn karin.", "Couldn’t create the group."))); }
    finally { setBusy(false); }
  };
  const toggle = (label: string, hint: string, value: boolean, set: (v: boolean) => void) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <View style={{ flex: 1 }}>
        <Text style={{ fontWeight: '600', fontSize: 15, color: t.ink }}>{label}</Text>
        <Text style={{ fontSize: 13, color: t.muted }}>{hint}</Text>
      </View>
      <Switch value={value} onValueChange={set} trackColor={{ true: t.pri }} accessibilityLabel={label} />
    </View>
  );
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Koox cusub' }} />
      <Txt>Tusaale: “Garoowe”, “Dhallinyarada”, “Mutadawiciinta”, “Warar” (kanaal).</Txt>
      <Field label="Magaca kooxda" value={name} onChangeText={setName} maxLength={80} />
      <Field label="Sharaxaad" optional value={desc} onChangeText={setDesc} multiline maxLength={500} placeholder="Kooxdani maxay u furan tahay?" />
      {toggle(tr("Koox furan", "Open group"), tr("Xubin kasta wuu ku biiri karaa naftiisa. Haddii kale adiga ayaa ku daraya.", "Any member can join by themselves. Otherwise you add people."), open, setOpen)}
      {toggle(tr("Maamulayaasha oo keliya ayaa qora", "Only admins write"), tr("Sida kanaal: xubnuhu way akhriyaan, wayna wici karaan.", "Like a channel: members read, and can still call."), adminsOnly, setAdminsOnly)}
      {err ? <Notice tone="bad" text={err} /> : null}
      <Button title="Samee kooxda" icon="plus" loading={busy} onPress={go} />
    </Screen>
  );
}
