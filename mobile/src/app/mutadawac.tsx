/** Noqo mutadawac — volunteer sign-up through submit_volunteer(). */
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { Share, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { Space } from '@/constants/theme';
import { SITE } from '@/lib/config';
import { phoneHint, useCountry } from '@/lib/country';
import { digits, isEmail } from '@/lib/format';
import { friendly, supabase } from '@/lib/supabase';
import { tr } from '@/lib/i18n';
import { Icon } from '@/ui/icon';
import { Button, Card, Check, Chip, Field, Notice, Screen, tap, Txt, useTheme } from '@/ui/kit';

const SKILLS = ['Caafimaad', 'Waxbarasho', 'Gaadiid', 'Qaybinta gargaarka', 'Farsamada', 'Wacyigelin iyo nabad', 'Turjumaad', 'Xisaabaadka', 'Dhismo iyo dayactir', 'Wax kale'];
const WHEN = ['Subaxda', 'Galabta', 'Fiidka', 'Dhammaadka toddobaadka', 'Xaaladaha degdegga'];
// What the chips say in English; the Somali value is what is saved.
const EN: Record<string, string> = {
  Caafimaad: 'Health', Waxbarasho: 'Education', Gaadiid: 'Transport', 'Qaybinta gargaarka': 'Aid distribution', Farsamada: 'Technical skills',
  'Wacyigelin iyo nabad': 'Awareness & peace', Turjumaad: 'Translation', Xisaabaadka: 'Accounting', 'Dhismo iyo dayactir': 'Building & repair', 'Wax kale': 'Something else',
  Subaxda: 'Mornings', Galabta: 'Afternoons', Fiidka: 'Evenings', 'Dhammaadka toddobaadka': 'Weekends', 'Xaaladaha degdegga': 'Emergencies',
};

export default function Volunteer() {
  const t = useTheme();
  const { code, countries } = useCountry();
  const [skills, setSkills] = useState<string[]>([]);
  const [when, setWhen] = useState<string[]>([]);
  const [f, setF] = useState({ name: '', phone: '', email: '', area: '', note: '' });
  const [consent, setConsent] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const toggle = (list: string[], set: (x: string[]) => void, v: string) => set(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  const submit = async () => {
    setErr(null);
    if (!skills.length) return setErr(tr('Dooro ugu yaraan hal xirfad.', 'Choose at least one skill.'));
    if (f.name.trim().length < 2) return setErr(tr('Geli magacaaga.', 'Enter your name.'));
    const d = digits(f.phone);
    if (d.length < 7 || d.length > 15) return setErr(tr('Geli taleefan sax ah.', 'Enter a valid phone number.'));
    if (f.email.trim() && !isEmail(f.email)) return setErr(tr('Iimaylku sax ma aha.', 'That email isn’t valid.'));
    if (!consent) return setErr(tr('Fadlan calaamadee oggolaanshaha.', 'Please tick the consent box.'));
    setBusy(true);
    const { data, error } = await supabase.rpc('submit_volunteer', {
      p_full_name: f.name.trim(), p_phone: f.phone.trim(), p_email: f.email.trim() || null, p_area: f.area.trim() || null,
      p_skills: skills, p_availability: when, p_note: f.note.trim() || null, p_consent: true, p_country: code,
    });
    setBusy(false);
    if (error) { tap('warning'); return setErr(friendly(error, tr('Lama diri karin. Isku day mar kale.', 'Could not send. Please try again.'))); }
    tap('success');
    setDone(String(data));
  };

  if (done) {
    return (
      <Screen top>
        <Animated.View entering={FadeIn.duration(260)} style={{ alignItems: 'center', gap: 14, paddingTop: 30 }}>
          <View style={{ width: 84, height: 84, borderRadius: 42, backgroundColor: t.pri, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="check" size={40} color={t.onPri} width={2.6} />
          </View>
          <Txt v="display" center>{done === 'la cusboonaysiiyay' ? tr('Waa la cusboonaysiiyay', 'Updated') : `Mahadsanid, ${f.name.trim().split(' ')[0]}`}</Txt>
          <Txt center>{done === 'la cusboonaysiiyay' ? tr('Horay ayaad isu diiwaan gelisay — waxaan ku darnay isbeddelladaada.', 'You had already signed up — we’ve added your changes.') : tr('Waad ku biirtay mutadawiciinta Fiqi Group. Xubin guddi ayaa kugu soo wacaysa toddobaad gudihiis.', 'You’ve joined Fiqi Group’s volunteers. A committee member will call you within a week.')}</Txt>
        </Animated.View>
        <Button title={tr('Saaxiibbadaa u sheeg', 'Tell your friends')} icon="share" onPress={() => Share.share({ message: `Waxaan isu diiwaan geliyay mutadawac Fiqi Group. Adna ku soo biir: ${SITE}/mutadawac.html` })} />
        <Button title={tr('Dib u noqo', 'Go back')} kind="secondary" onPress={() => router.back()} />
      </Screen>
    );
  }

  return (
    <Screen top>
      <Card pad={0} style={{ overflow: 'hidden' }}>
        <Image accessibilityLabel={tr('Sawir bulsho', 'Community photo')} source={require('@/assets/images/photos/dhallinyaro-kulan.webp')} style={{ width: '100%', height: 190 }} contentFit="cover" />
        <View style={{ padding: Space.lg, gap: 6 }}>
          <Txt v="h1">{tr('Waqtigaaga ayaa nolol beddeli kara', 'Your time can change a life')}</Txt>
          <Txt>{tr('Dhakhtar, macallin, darawal, farsamo yaqaan ama gacmo shaqeeya — bulshadu way kuu baahan tahay.', 'Doctor, teacher, driver, technician or a pair of willing hands — your community needs you.')}</Txt>
          <Txt v="small">Sawir tusaale ah · Muqdisho 2016 · AMISOM, CC0</Txt>
        </View>
      </Card>

      <View style={{ gap: 10 }}>
        <Txt v="h3">{tr('Maxaad ku caawin kartaa?', 'How can you help?')}</Txt>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {SKILLS.map((s) => <Chip key={s} label={tr(s, EN[s] || s)} on={skills.includes(s)} onPress={() => toggle(skills, setSkills, s)} />)}
        </View>
      </View>
      <View style={{ gap: 10 }}>
        <Txt v="h3">{tr('Goorma ayaad diyaar tahay?', 'When are you free?')}</Txt>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {WHEN.map((s) => <Chip key={s} label={tr(s, EN[s] || s)} on={when.includes(s)} onPress={() => toggle(when, setWhen, s)} />)}
        </View>
      </View>
      <Field label={tr('Magacaaga', 'Your name')} value={f.name} onChangeText={(v) => setF({ ...f, name: v })} autoComplete="name" />
      <Field label={tr('Taleefankaaga', 'Your phone')} value={f.phone} onChangeText={(v) => setF({ ...f, phone: v })} keyboardType="phone-pad" placeholder={phoneHint(code, countries)} />
      <Field label={tr('Iimaylkaaga', 'Your email')} optional value={f.email} onChangeText={(v) => setF({ ...f, email: v })} keyboardType="email-address" autoCapitalize="none" />
      <Field label={tr('Halka aad joogto', 'Where you live')} optional value={f.area} onChangeText={(v) => setF({ ...f, area: v })} placeholder="Garoowe, Nugaal" />
      <Field label={tr('Wax kale oo aad noo sheegto', 'Anything else to tell us')} optional multiline value={f.note} onChangeText={(v) => setF({ ...f, note: v })} />
      <Check value={consent} onChange={setConsent} label={tr('Waxaan oggolahay in Fiqi Group ay xogtan u isticmaasho inay ila soo xiriirto oo ay hawl ii qorsheyso.', 'I agree that Fiqi Group may use these details to contact me and plan volunteering with me.')} />
      {err ? <Notice tone="bad" text={err} /> : null}
      <Button title={tr('Isu diiwaan geli', 'Sign up')} icon="hand" loading={busy} onPress={submit} haptic="medium" />
    </Screen>
  );
}
