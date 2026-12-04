/**
 * Words of support — a few kind lines for the people behind a project
 * (GoFundMe calls them "words of support"; they bring others to give).
 * Staff approve them before they appear. On a campaign page the project is
 * fixed; in Bulshada the writer picks one.
 */
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Radius } from '@/constants/theme';
import { type Campaign } from '@/lib/api';
import { tr } from '@/lib/i18n';
import { getPref } from '@/lib/prefs';
import { friendly, supabase } from '@/lib/supabase';
import { Button, Card, Check, Field, Notice, tap, Txt, useTheme } from '@/ui/kit';
import { useToast } from '@/ui/toast';

export function SupportComposer({ camps, onDone, fixed }: { camps: Campaign[]; onDone: () => void; fixed?: boolean }) {
  const t = useTheme();
  const toast = useToast();
  const [slug, setSlug] = useState(camps[0]?.slug || '');
  const donor = getPref<{ name: string } | null>('donor', null);
  const [name, setName] = useState(donor?.name || '');
  const [msg, setMsg] = useState('');
  const [anon, setAnon] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (!camps.length) return <Notice text={tr('Weli olole furan ma jiro oo erayo loo qoro.', 'There is no open campaign to write to yet.')} />;
  const send = async () => {
    if (name.trim().length < 2 && !anon) return setErr(tr('Geli magacaaga ama dooro qarsoodi.', 'Enter your name or choose anonymous.'));
    if (msg.trim().length < 2) return setErr(tr('Qor erayadaada.', 'Write your words.'));
    setBusy(true); setErr(null);
    const { error } = await supabase.rpc('submit_support', { p_campaign_slug: slug, p_fundraiser_slug: null, p_name: anon ? 'Qof qarsoodi ah' : name.trim(), p_message: msg.trim(), p_anonymous: anon });
    setBusy(false);
    if (error) return setErr(friendly(error));
    toast(tr('Mahadsanid — erayadaada way muuqan doonaan marka la ansixiyo', 'Thank you — your words will appear once approved'));
    onDone();
  };
  return (
    <Card style={{ gap: 12 }}>
      {fixed ? null : <Txt v="label">{tr('Mashruuca', 'Project')}</Txt>}
      {fixed ? null : <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {camps.slice(0, 8).map((c) => (
          <Pressable key={c.slug} onPress={() => { tap(); setSlug(c.slug); }}
            style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: Radius.pill, borderWidth: 1, borderColor: slug === c.slug ? t.pri : t.line2, backgroundColor: slug === c.slug ? t.priSoft : t.surface }}>
            <Text numberOfLines={1} style={{ fontSize: 13, fontWeight: '700', color: slug === c.slug ? t.pri : t.ink2, maxWidth: 220 }}>{c.title}</Text>
          </Pressable>
        ))}
      </View>}
      {!anon ? <Field label={tr('Magacaaga', 'Your name')} value={name} onChangeText={setName} /> : null}
      <Field label={tr('Erayadaada', 'Your words')} multiline value={msg} onChangeText={setMsg} maxLength={500} placeholder={tr('Alle ha idiin abaal mariyo…', 'May God reward you…')} hint={tr(`${msg.length} / 500 · shaqaalaha ayaa eegaya ka hor intaan la muujin`, `${msg.length} / 500 · staff check it before it appears`)} />
      <Check label={tr('Ha muujin magacayga', 'Don’t show my name')} value={anon} onChange={setAnon} />
      {err ? <Notice tone="bad" text={err} /> : null}
      <Button title={tr('Dir', 'Send')} icon="send" loading={busy} onPress={send} />
    </Card>
  );
}
