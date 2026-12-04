/**
 * Contact us — the ways to reach Fiqi Group from the person's country (its
 * contact person and numbers, head office's otherwise), the chat, and a
 * short email when there is news.
 */
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, View } from 'react-native';

import { getOrg, useLoad } from '@/lib/api';
import { contactFor, dialOf, nameOf, useCountry } from '@/lib/country';
import { intlPhone, isEmail } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { friendly, supabase } from '@/lib/supabase';
import { Button, Field, ListRow, Notice, Screen, tap, Txt } from '@/ui/kit';

export default function Contact() {
  const { session } = useSession();
  const { data: org } = useLoad(getOrg);
  const { code, countries, info } = useCountry();
  const k = contactFor(org ?? null, info);
  const dial = dialOf(info?.phone || info?.whatsapp ? code : 'SO', countries);

  return (
    <Screen>
      <View style={{ gap: 4 }}>
        <Txt v="h1">{tr('Nala soo xiriir', 'Contact us')}</Txt>
        <Txt v="small">{k.contact_name ? tr(`Xiriirka ${nameOf(code, countries)}: ${k.contact_name}`, `Your contact in ${nameOf(code, countries)}: ${k.contact_name}`) : tr('Waxaan ku jawaabnaa sida ugu dhaqsaha badan.', 'We reply as soon as we can.')}</Txt>
      </View>
      <View>
        <ListRow first icon="chat" title={tr('Wada-hadal', 'Chat')} sub={tr('Fariin u dir kooxda', 'Message the team')} onPress={() => router.push('/wadahadal')} />
        {k.phone ? <ListRow icon="phone" title={tr('Wac', 'Call')} sub={k.phone} onPress={() => Linking.openURL(`tel:+${intlPhone(k.phone, dial)}`)} /> : null}
        {k.whatsapp ? <ListRow icon="wa" title="WhatsApp" sub={k.whatsapp} onPress={() => Linking.openURL(`https://wa.me/${intlPhone(k.whatsapp, dial)}`)} /> : null}
        {k.email ? <ListRow icon="mail" title={tr('Iimayl', 'Email')} sub={k.email} onPress={() => Linking.openURL(`mailto:${k.email}`)} /> : null}
      </View>
      <Follow email0={session?.user.email || ''} />
    </Screen>
  );
}

/** "La soco warka": a short email when a well is dug or aid is delivered. */
function Follow({ email0 }: { email0: string }) {
  const [email, setEmail] = useState(email0);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const go = async () => {
    if (!isEmail(email)) return setMsg({ text: tr('Geli iimayl sax ah.', 'Enter a valid email.'), ok: false });
    setBusy(true);
    const { data, error } = await supabase.rpc('follow', { p_email: email.trim(), p_campaign_slug: null });
    setBusy(false);
    if (error) return setMsg({ text: friendly(error), ok: false });
    tap('success');
    setMsg({ text: data === 'horay' ? tr('Horeba waad la socotay.', 'You were already following.') : tr(`Eeg sanduuqaaga: email xaqiijin ah ayaa loo diray ${email.trim()}.`, `Check your inbox: a confirmation email was sent to ${email.trim()}.`), ok: true });
  };
  return (
    <View style={{ gap: 10 }}>
      <Txt v="eyebrow">{tr('La soco warka', 'Follow the news')}</Txt>
      <Txt v="small">{tr('Email kooban marka ceel la qodo ama gargaar la qaybiyo.', 'A short email when a well is dug or aid is delivered.')}</Txt>
      <Field label={tr('Iimaylkaaga', 'Your email')} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
      <Button title={tr('La soco', 'Follow')} kind="secondary" icon="bell" loading={busy} onPress={go} />
      {msg ? <Notice tone={msg.ok ? 'ok' : 'bad'} text={msg.text} /> : null}
    </View>
  );
}
