/**
 * Start a personal fundraiser — your own page for a project, the way people
 * use GoFundMe or LaunchGood for a birthday, Ramadan or in someone's memory.
 * Pick the project (if not already chosen), the occasion (it writes the
 * title for you), your goal and a few words; staff check the page before it
 * goes live (usually within a day) and every gift through it counts towards
 * both your goal and the project's. Your phone is for staff only.
 */
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, Share, Text, View } from 'react-native';

import { Radius } from '@/constants/theme';
import { fundraiserLink } from '@/components/fundraiser';
import { getCampaigns, submitFundraiser, useLoad } from '@/lib/api';
import { phoneHint, useCountry } from '@/lib/country';
import { tr } from '@/lib/i18n';
import { getPref } from '@/lib/prefs';
import { useSession } from '@/lib/session';
import { Icon } from '@/ui/icon';
import { Button, Empty, Field, Notice, Screen, Skeleton, tap, Txt, useTheme } from '@/ui/kit';

type Occasion = 'dhalasho' | 'ramadan' | 'xus' | 'aroos' | 'kale';
const OCCASIONS = (): [Occasion, string, string][] => [
  ['dhalasho', '🎂', tr('Dhalashadayda', 'My birthday')], ['ramadan', '🌙', 'Ramadaan'], ['xus', '🤲', tr('Xus qof', 'In memory')],
  ['aroos', '💍', tr('Arooskayga', 'My wedding')], ['kale', '❤️', tr('Sababtayda', 'My own reason')],
];
const titleFor = (o: Occasion, project: string, who: string) => ({
  dhalasho: tr(`Dhalashadayda: ii raac ${project}`, `For my birthday: join me for ${project}`),
  ramadan: tr(`Ramadaankan: aan wada taageerno ${project}`, `This Ramadan: let’s back ${project} together`),
  xus: tr(`Xuska ${who || '…'}: sadaqo jaariya — ${project}`, `In memory of ${who || '…'}: a lasting charity — ${project}`),
  aroos: tr(`Arooskayga: hadiyadda ugu fiican — ${project}`, `For my wedding: the best gift — ${project}`),
  kale: tr(`Ii raac: ${project}`, `Join me: ${project}`),
})[o];
const GOALS = [100, 250, 500, 1000];

export default function StartFundraiser() {
  const t = useTheme();
  const { slug: given } = useLocalSearchParams<{ slug?: string }>();
  const { profile } = useSession();
  const { code, countries } = useCountry();
  const donor = getPref<{ name: string; phone: string } | null>('donor', null);
  const { data: camps, loading } = useLoad(async () => (await getCampaigns()).filter((c) => c.status === 'furan'), []);
  const [slug, setSlug] = useState<string | null>(given || null);
  const [occasion, setOccasion] = useState<Occasion>('dhalasho');
  const [memory, setMemory] = useState('');
  const [name, setName] = useState(profile?.full_name || donor?.name || '');
  const [title, setTitle] = useState<string | null>(null);
  const [story, setStory] = useState('');
  const [goal, setGoal] = useState<number>(250);
  const [custom, setCustom] = useState('');
  const [phone, setPhone] = useState(donor?.phone || '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  if (loading) return <Screen><Skeleton h={300} r={Radius.lg} /></Screen>;
  if (!camps?.length) return <Screen><Empty icon="flag" title={tr('Hadda mashruuc furan ma jiro', 'No open project right now')} text={tr('Marka mashruuc la furo, waxaad u samayn kartaa bog adiga kuu gaar ah.', 'When a project opens you can make your own page for it.')} /></Screen>;
  const camp = camps.find((c) => c.slug === (slug || camps[0].slug)) || camps[0];
  const shownTitle = title ?? titleFor(occasion, camp.title, memory.trim());
  const amount = custom ? Number(custom) : goal;

  if (done) {
    const link = fundraiserLink(camp.slug, done);
    return (
      <Screen>
        <View style={{ alignItems: 'center', gap: 14, paddingTop: 24 }}>
          <View style={{ width: 80, height: 80, borderRadius: 40, backgroundColor: t.ink, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="check" size={38} color="#FFFFFF" width={2.6} />
          </View>
          <Txt v="h1" center>{tr('Boggaaga waa la helay', 'Your page is in')}</Txt>
          <Txt center>{tr('Shaqaalaha ayaa eegaya — inta badan maalin gudaheed. Marka la ansixiyo, wadaag xiriirkan oo saaxiibbadaa ha kugu soo biireen.', 'Staff will check it — usually within a day. Once approved, share this link so friends can join you.')}</Txt>
        </View>
        <View style={{ padding: 14, borderRadius: Radius.md, backgroundColor: t.surface2 }}><Text selectable style={{ fontSize: 13.5, color: t.ink2 }}>{link}</Text></View>
        <Button title={tr('Wadaag xiriirka', 'Share the link')} icon="share" onPress={() => Share.share({ message: `${shownTitle}\n${link}` })} />
        {profile ? <Button title={tr('La soco boggaaga', 'Follow your page')} kind="secondary" icon="people" onPress={() => router.replace('/boggayga')} />
          : <Notice text={tr('Talo: soo gal marka xigta si aad boggaaga ula socoto — cidda ku deeqday iyo ogeysiisyada.', 'Tip: sign in next time to follow your page — who gave, and notifications.')} />}
        <Button title={tr('Ku noqo mashruuca', 'Back to the project')} kind="ghost" onPress={() => router.replace({ pathname: '/olole/[slug]', params: { slug: camp.slug } })} />
      </Screen>
    );
  }

  const send = async () => {
    if (name.trim().length < 2) return setErr(tr('Geli magacaaga.', 'Enter your name.'));
    if (shownTitle.trim().length < 3) return setErr(tr('Geli cinwaan.', 'Enter a title.'));
    if (occasion === 'xus' && memory.trim().length < 2 && title === null) return setErr(tr('Geli magaca qofka la xusayo.', 'Enter the name of the person remembered.'));
    if (!(amount >= 5 && amount <= 100000)) return setErr(tr('Yoolku waa inuu u dhexeeyo $5 iyo $100,000.', 'The goal must be between $5 and $100,000.'));
    if (phone.replace(/\D/g, '').length < 6) return setErr(tr('Geli lambar taleefan — shaqaalaha ayaa kugu xaqiijinaya.', 'Enter a phone number — staff use it to confirm with you.'));
    setBusy(true); setErr(null);
    try {
      const s = await submitFundraiser({ campaign: camp.slug, name: name.trim(), title: shownTitle.trim().slice(0, 120), story: story.trim(), goal: amount, phone: phone.trim() });
      tap('success');
      setDone(s);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };

  return (
    <Screen>
      <View style={{ gap: 4 }}>
        <Txt v="h1">{tr('U ururi saaxiibbadaa', 'Raise with your friends')}</Txt>
        <Txt v="small">{tr('Bog adiga kuu gaar ah — saaxiibbadaa iyo qoyskaagu waxay ku deeqi karaan, tabaruc kastana wuxuu gaaraa mashruuca.', 'Your own page — friends and family give through it, and every gift reaches the project.')}</Txt>
      </View>

      {!given ? (
        <View style={{ gap: 8 }}>
          <Txt v="label">{tr('Mashruuca', 'Project')}</Txt>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {camps.slice(0, 12).map((c) => {
              const on = c.slug === camp.slug;
              return (
                <Pressable key={c.slug} onPress={() => { tap(); setSlug(c.slug); }} accessibilityRole="radio" aria-checked={on}
                  style={{ paddingHorizontal: 13, paddingVertical: 9, borderRadius: Radius.pill, backgroundColor: on ? t.ink : t.surface2 }}>
                  <Text numberOfLines={1} style={{ fontSize: 14, fontWeight: '600', color: on ? '#FFFFFF' : t.ink, maxWidth: 240 }}>{c.title}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : <Notice text={tr(`Mashruuca: ${camp.title}`, `Project: ${camp.title}`)} />}

      <View style={{ gap: 8 }}>
        <Txt v="label">{tr('Munaasabadda', 'Occasion')}</Txt>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {OCCASIONS().map(([k, emoji, label]) => {
            const on = occasion === k;
            return (
              <Pressable key={k} onPress={() => { tap(); setOccasion(k); setTitle(null); }} accessibilityRole="radio" aria-checked={on}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 40, paddingHorizontal: 13, borderRadius: Radius.pill, backgroundColor: on ? t.ink : t.surface2 }}>
                <Text style={{ fontSize: 15 }}>{emoji}</Text>
                <Text style={{ fontSize: 14, fontWeight: '600', color: on ? '#FFFFFF' : t.ink }}>{label}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
      {occasion === 'xus' ? <Field label={tr('Magaca qofka la xusayo', 'Name of the person remembered')} value={memory} onChangeText={setMemory} maxLength={60} /> : null}

      <Field label={tr('Cinwaanka boggaaga', 'Your page title')} value={shownTitle} onChangeText={setTitle} maxLength={120} />
      <Field label={tr('Sababta aad u ururinayso', 'Why you’re raising')} optional multiline value={story} onChangeText={setStory} maxLength={1500}
        placeholder={tr('Hal ama laba weedh — dadku waxay ku deeqaan marka ay garanayaan sababta ay kuu muhiim u tahay.', 'A sentence or two — people give when they know why it matters to you.')} />

      <View style={{ gap: 8 }}>
        <Txt v="label">{tr('Yoolkaaga (USD)', 'Your goal (USD)')}</Txt>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {GOALS.map((g) => {
            const on = !custom && goal === g;
            return (
              <Pressable key={g} onPress={() => { tap(); setGoal(g); setCustom(''); }} accessibilityRole="radio" aria-checked={on}
                style={{ flex: 1, height: 50, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? t.ink : t.surface2 }}>
                <Text style={{ fontSize: 16, fontWeight: '700', color: on ? '#FFFFFF' : t.ink }}>${g}</Text>
              </Pressable>
            );
          })}
        </View>
        <Field label={tr('Qiime kale', 'Other amount')} optional value={custom} onChangeText={setCustom} keyboardType="number-pad" placeholder="750" />
      </View>

      <Field label={tr('Magacaaga (bogga ayuu ka muuqanayaa)', 'Your name (shown on the page)')} value={name} onChangeText={setName} maxLength={80} autoComplete="name" />
      <Field label={tr('Taleefankaaga', 'Your phone')} value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" placeholder={phoneHint(code, countries)}
        hint={tr('Shaqaalaha keliya ayaa arka — si ay kuu xaqiijiyaan.', 'Only staff see it — to confirm with you.')} />
      {err ? <Notice tone="bad" text={err} /> : null}
      <Button title={tr('Samee boggayga', 'Create my page')} icon="people" loading={busy} onPress={send} haptic="medium" />
      <Txt v="small" center>{tr('Lacagta waxay si toos ah u gashaa mashruuca — adiga gacantaada ma soo marto.', 'The money goes straight to the project — it never passes through you.')}</Txt>
    </Screen>
  );
}
