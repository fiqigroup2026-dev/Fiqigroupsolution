/**
 * Codso caawimaad — the same four steps as the website (what, situation,
 * contact, review), sent through submit_help_request(), plus the status
 * check with the reference and the last four digits of the phone.
 */
import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, ScrollView, Share, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInRight } from 'react-native-reanimated';

import { Radius, Space } from '@/constants/theme';
import { FALLBACK, nameOf, phoneHint, useCountry } from '@/lib/country';
import { digits, isEmail, soDate } from '@/lib/format';
import { pushMessage, watchRequest } from '@/lib/push';
import { friendly, supabase } from '@/lib/supabase';
import { tr } from '@/lib/i18n';
import { Icon, type IconName } from '@/ui/icon';
import { Button, Card, Check, Chip, Field, KV, Notice, Screen, Segmented, tap, Txt, useTheme } from '@/ui/kit';
import { useToast } from '@/ui/toast';

/** The category as stored (Somali) → what the person reads. */
const catName = (c: string) => tr(c, ({ Caafimaad: 'Health', Aas: 'Funeral', Cunto: 'Food', Biyo: 'Water', Hoy: 'Shelter', Waxbarasho: 'Education', 'Mag / Diya': 'Blood money', Khilaaf: 'Dispute', Kale: 'Other' } as Record<string, string>)[c] || c);
const CATS = (): [string, string, IconName][] => [
  ['Caafimaad', tr('Daawo, isbitaal', 'Medicine, hospital'), 'heart'], ['Aas', tr('Kharashka aaska', 'Funeral costs'), 'flag'], ['Cunto', tr('Raashin qoys', 'Food for a family'), 'inbox'],
  ['Biyo', tr('Ceel, biyo la’aan', 'Well, no water'), 'water'], ['Hoy', tr('Guri, barakac', 'Home, displacement'), 'home'], ['Waxbarasho', tr('Dugsi, buugaag', 'School, books'), 'report'],
  ['Mag / Diya', tr('Xal beeleed', 'Clan settlement'), 'shield'], ['Khilaaf', tr('Wadatashi', 'Mediation'), 'people'], ['Kale', tr('Wax kale', 'Something else'), 'help'],
];
const PROMPTS = (): Record<string, string> => ({
  Caafimaad: tr('Xanuunka, isbitaalka, kharashka daawada ama qalliinka (qiyaas), iyo inuu jiro warqad dhakhtar.', 'The illness, the hospital, the cost of medicine or surgery (estimate), and whether there is a doctor’s letter.'),
  Aas: tr('Qofka geeriyooday iyo goorta, meesha aaska, iyo kharashka loo baahan yahay.', 'Who passed away and when, where the burial is, and the cost needed.'),
  Cunto: tr('Imisa qof ayaa qoyska ku jira, intee in le’eg ayaad cunto la’aan ahaydeen, iyo sababta.', 'How many are in the family, how long you have been without food, and why.'),
  Biyo: tr('Ceelka ama ilaha biyaha, waxa ku dhacay, imisa qoys ayaa isticmaala.', 'The well or water source, what happened to it, how many families use it.'),
  Hoy: tr('Sababta hoy la’aanta (barakac, dab, kiro), imisa qof, iyo meesha aad hadda joogtaan.', 'Why you have no home (displacement, fire, rent), how many people, and where you are now.'),
  Waxbarasho: tr('Ardayga, fasalka iyo dugsiga, iyo lacagta loo baahan yahay.', 'The student, the class and school, and the money needed.'),
  'Mag / Diya': tr('Waxa dhacay, beelaha ku lug leh, iyo heerka xalka hadda marayo.', 'What happened, the clans involved, and how far the settlement has come.'),
  Khilaaf: tr('Murannada, cidda ku lug leh, iyo waxa aad rajaynayso.', 'The dispute, who is involved, and what you hope for.'),
  Kale: tr('Maxaa dhacay, goorma, maxaad u baahan tahay, iyo qiyaasta kharashka.', 'What happened, when, what you need, and an estimate of the cost.'),
});
const STATUS = (): Record<string, [string, string]> => ({
  cusub: [tr('Waa la helay', 'Received'), tr('Codsigaaga wuxuu sugayaa in la eego.', 'Your request is waiting to be reviewed.')],
  'la eegayaa': [tr('La eegayaa', 'Under review'), tr('Xubin guddi ayaa eegaysa codsigaaga.', 'A committee member is reviewing your request.')],
  'la ansixiyay': [tr('Waa la ansixiyay', 'Approved'), tr('Guddigu wuu ansixiyay. Waxaa laguula soo xiriiri doonaa sida caawimaadda loo bixinayo.', 'The committee approved it. You’ll be contacted about how the help will be given.')],
  'la caawiyay': [tr('Waa la caawiyay', 'Helped'), tr('Caawimaadda waa la bixiyay. Alle ha fududeeyo.', 'The help has been given. May God make it easy.')],
  'la diiday': [tr('Lama aqbalin', 'Not accepted'), tr('Guddigu ma aqbalin codsigan hadda. Wixii su’aal ah, nala soo xiriir.', 'The committee could not accept this request now. For any questions, contact us.')],
  'la xiray': [tr('La xiray', 'Closed'), tr('Codsigan waa la xiray.', 'This request is closed.')],
});
const STEPS = () => [tr('Nooca', 'Type'), tr('Xaaladda', 'Situation'), tr('Xiriirka', 'Contact'), tr('Hubi', 'Review')];
const blank = { category: '', urgency: 'caadi' as 'caadi' | 'degdeg', description: '', household: '', village: '', district: '', country: '' as string,
  forOther: false, subject: '', relation: '', name: '', phone: '', pref: 'wac' as 'wac' | 'whatsapp' | 'sms', email: '', consent: false };

export default function Help() {
  // A notification about a request opens its status check: /caawimaad?ref=CC-XXXXXX
  const { ref } = useLocalSearchParams<{ ref?: string }>();
  const [mode, setMode] = useState<'codso' | 'xaalad'>(ref ? 'xaalad' : 'codso');
  return (
    <Screen>
      <View style={{ gap: 6 }}>
        <Txt v="eyebrow">{tr('Adeegga bulshada', 'Community services')}</Txt>
        <Txt v="display">{tr('Ma u baahan tahay caawimaad?', 'Do you need help?')}</Txt>
        <Txt>{tr('Guddiga ayaa eegaya codsi kasta. Go’aankana waxaa lagu sheegayaa sababtiisa. Xogtaadu waa qarsoodi.', 'The committee reviews every request and explains every decision. Your details stay private.')}</Txt>
      </View>
      <Segmented options={[['codso', 'Codso'], ['xaalad', tr('Eeg codsi hore', 'Check a request')]]} value={mode} onChange={setMode} />
      {mode === 'codso' ? <Wizard /> : <StatusCheck initialRef={ref} />}
    </Screen>
  );
}

/* ------------------------------------------------------------- wizard */
function Wizard() {
  const t = useTheme();
  // The help is filed under the country it is needed in (the person's country unless they change it).
  const { code, countries } = useCountry();
  const [s, setS] = useState({ ...blank, country: code || '' });
  const places = countries.length ? countries.map((c) => [c.code, c.name] as const) : Object.entries(FALLBACK).map(([c, [n]]) => [c, n] as const);
  const somali = !s.country || s.country === 'SO';
  const [step, setStep] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [ref, setRef] = useState<string | null>(null);
  const set = (p: Partial<typeof blank>) => { setS((x) => ({ ...x, ...p })); setErr(null); };

  const check = () => {
    if (step === 0 && !s.category) return tr('Dooro nooca caawimaadda aad u baahan tahay.', 'Choose the kind of help you need.');
    if (step === 1) {
      if (s.description.trim().length < 10) return tr('Wax yar ka sheeg xaaladda (ugu yaraan 10 xaraf).', 'Tell us a little about the situation (at least 10 characters).');
      if (s.household && !(Number.isInteger(Number(s.household)) && Number(s.household) >= 1 && Number(s.household) <= 100)) return tr('Tirada qoysku waa inay noqoto 1 ilaa 100.', 'Household size must be between 1 and 100.');
    }
    if (step === 2) {
      if (s.forOther && s.subject.trim().length < 2) return tr('Geli magaca qofka caawimaadda u baahan.', 'Enter the name of the person who needs help.');
      if (s.name.trim().length < 2) return tr('Geli magacaaga.', 'Enter your name.');
      const d = digits(s.phone);
      if (d.length < 7 || d.length > 15) return tr('Geli taleefan sax ah (7–15 lambar).', 'Enter a valid phone number (7–15 digits).');
      if (s.email.trim() && !isEmail(s.email)) return tr('Iimaylku sax ma aha — sax ama ka tag madhan.', 'That email isn’t valid — fix it or leave it empty.');
    }
    if (step === 3 && !s.consent) return tr('Fadlan calaamadee oggolaanshaha.', 'Please tick the consent box.');
    return null;
  };
  const next = async () => {
    const e = check();
    if (e) { tap('warning'); setErr(e); return; }
    if (step < 3) { tap(); setStep(step + 1); return; }
    setBusy(true);
    const { data, error } = await supabase.rpc('submit_help_request', {
      p_full_name: s.name.trim(), p_phone: s.phone.trim(), p_village: s.village.trim(), p_district: s.district.trim(),
      p_category: s.category, p_urgency: s.urgency, p_household_size: s.household ? Number(s.household) : null,
      p_description: s.description.trim(), p_for_someone_else: s.forOther, p_consent: s.consent,
      p_subject_name: s.forOther ? s.subject.trim() : null, p_relation: s.forOther ? (s.relation.trim() || null) : null,
      p_contact_pref: s.pref, p_email: s.email.trim() || null, p_country: s.country || null,
    });
    setBusy(false);
    if (error) { tap('warning'); setErr(friendly(error, tr('Codsiga lama diri karin. Hubi xogta oo isku day mar kale.', 'The request couldn’t be sent. Check the details and try again.'))); return; }
    tap('success');
    setRef(String(data));
  };

  if (ref) return <Receipt refCode={ref} s={s} onAgain={() => { setRef(null); setS({ ...blank, country: code || '' }); setStep(0); }} />;

  return (
    <View style={{ gap: Space.xl }}>
      {/* progress */}
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {STEPS().map((l, i) => (
          <Pressable key={l} disabled={i >= step} onPress={() => setStep(i)} style={{ flex: 1, gap: 6 }} accessibilityLabel={`Tallaabada ${i + 1}: ${l}`}>
            <View style={{ height: 4, borderRadius: 2, backgroundColor: i <= step ? t.pri : t.line2 }} />
            <Text style={{ fontSize: 12, fontWeight: i === step ? '800' : '600', color: i <= step ? t.ink : t.muted }}>{i + 1}. {l}</Text>
          </Pressable>
        ))}
      </View>

      <Animated.View key={step} entering={FadeInRight.duration(260)} style={{ gap: Space.lg }}>
        {step === 0 ? (
          <>
            <Txt v="h2">{tr('Maxaad u baahan tahay?', 'What do you need?')}</Txt>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {CATS().map(([name, hint, icon]) => {
                const on = s.category === name;
                return (
                  <Pressable key={name} onPress={() => { tap(); set({ category: name }); }} accessibilityRole="radio" aria-checked={on}
                    style={{ width: '31.5%', minHeight: 104, padding: 12, gap: 6, borderRadius: Radius.md, borderWidth: on ? 2 : 1, borderColor: on ? t.pri : t.line2, backgroundColor: on ? t.priTint : t.surface }}>
                    <View style={{ width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? t.pri : t.priSoft }}>
                      <Icon name={icon} size={18} color={on ? t.onPri : t.pri} />
                    </View>
                    <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={{ fontSize: 13.5, fontWeight: '800', color: t.ink }}>{catName(name)}</Text>
                    <Text numberOfLines={2} style={{ fontSize: 11.5, color: t.muted }}>{hint}</Text>
                  </Pressable>
                );
              })}
            </View>
            <Txt v="label">{tr('Intee bay degdeg tahay?', 'How urgent is it?')}</Txt>
            <Segmented options={[['caadi', 'Caadi'], ['degdeg', 'Degdeg']]} value={s.urgency} onChange={(v) => set({ urgency: v })} />
            <Txt v="small" color={s.urgency === 'degdeg' ? t.bad : t.muted}>
              {s.urgency === 'degdeg' ? tr('Degdeg: nolol, caafimaad ama hoy khatar ku jira, aas, ama wax aan sugi karin dhowr maalmood.', 'Urgent: life, health or shelter at risk, a funeral, or something that can’t wait a few days.') : tr('Caadi: baahi run ah oo sugi karta toddobaad gudihiis.', 'Normal: a real need that can wait up to a week.')}
            </Txt>
          </>
        ) : step === 1 ? (
          <>
            <Txt v="h2">Xaaladda</Txt>
            <View style={{ flexDirection: 'row', gap: 10, padding: 12, borderRadius: Radius.md, backgroundColor: t.priSoft }}>
              <Icon name="sparkle" size={18} color={t.pri} />
              <Text style={{ flex: 1, color: t.ink2, fontSize: 13.5, lineHeight: 19 }}><Text style={{ fontWeight: '800' }}>{catName(s.category)}: </Text>{PROMPTS()[s.category] || PROMPTS().Kale}</Text>
            </View>
            <Field label={tr('Sharax', 'Describe')} multiline value={s.description} onChangeText={(v) => set({ description: v })} maxLength={3000}
              placeholder={tr('Maxaa dhacay? Maxaad u baahan tahay?', 'What happened? What do you need?')} hint={`${s.description.length} / 3000`} />
            <View style={{ gap: 8 }}>
              <Txt v="label">{tr('Dalka caawimaadda loo baahan yahay', 'Country where help is needed')}</Txt>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingRight: 8 }}>
                {places.map(([c, n]) => <Chip key={c} label={n} on={s.country === c} onPress={() => set({ country: c })} />)}
                <Chip label={tr('Dal kale', 'Another country')} on={!s.country} onPress={() => set({ country: '' })} />
              </ScrollView>
              <Txt v="small">{tr('Laanta Fiqi Group ee dalkaas ayaa eegaysa codsiga.', 'Fiqi Group’s branch in that country reviews the request.')}</Txt>
            </View>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}><Field label={somali ? 'Tuulada' : 'Magaalada'} optional value={s.village} onChangeText={(v) => set({ village: v })} placeholder={somali ? 'Buurtinle' : 'Magaalada'} /></View>
              <View style={{ flex: 1 }}><Field label={somali ? 'Gobolka' : 'Xaafadda'} optional value={s.district} onChangeText={(v) => set({ district: v })} placeholder={somali ? 'Nugaal' : tr('Xaafadda / gobolka', 'Neighbourhood / region')} /></View>
            </View>
            <Field label={tr('Imisa qof ayaa qoyska ku jira?', 'How many people are in the household?')} optional keyboardType="number-pad" value={s.household} onChangeText={(v) => set({ household: v })} placeholder="6" />
          </>
        ) : step === 2 ? (
          <>
            <Txt v="h2">Xiriirka</Txt>
            <Segmented options={[['self', 'Naftayda'], ['other', tr('Qof kale', 'Someone else')]]} value={s.forOther ? 'other' : 'self'} onChange={(v) => set({ forOther: v === 'other' })} />
            {s.forOther ? (
              <View style={{ gap: 12, padding: 14, borderRadius: Radius.md, borderWidth: 1, borderStyle: 'dashed', borderColor: t.pri, backgroundColor: t.priTint }}>
                <Field label={tr('Magaca qofka caawimaadda u baahan', 'Name of the person who needs help')} value={s.subject} onChangeText={(v) => set({ subject: v })} />
                <Field label={tr('Xiriirkiina', 'Your relationship')} optional value={s.relation} onChangeText={(v) => set({ relation: v })} placeholder={tr('Hooyaday, deris…', 'My mother, a neighbour…')} />
                <Txt v="small">{tr('Adiga ayaa lagu soo wacayaa. Hubi in qofku oggol yahay.', 'You’ll be the one we call. Make sure the person agrees.')}</Txt>
              </View>
            ) : null}
            <Field label={s.forOther ? tr('Magacaaga (codsadaha)', 'Your name (the person asking)') : 'Magacaaga'} value={s.name} onChangeText={(v) => set({ name: v })} autoComplete="name" />
            <Field label={tr('Taleefankaaga', 'Your phone')} value={s.phone} onChangeText={(v) => set({ phone: v })} keyboardType="phone-pad" autoComplete="tel" placeholder={phoneHint(code, countries)}
              hint={tr('4-ta lambar ee dambe ayaad ku eegaysaa xaaladda', 'You’ll use its last 4 digits to check the status')} />
            <Txt v="label">{tr('Habka aad door bidayso', 'How you prefer to be contacted')}</Txt>
            <Segmented options={[['wac', 'Wac'], ['whatsapp', 'WhatsApp'], ['sms', 'SMS']]} value={s.pref} onChange={(v) => set({ pref: v })} />
            <Field label={tr('Iimaylkaaga', 'Your email')} optional value={s.email} onChangeText={(v) => set({ email: v })} keyboardType="email-address" autoCapitalize="none"
              hint={tr('Waxaad helaysaa xaqiijin iyo ogeysiis marka go’aan la gaaro', 'You’ll get a confirmation and a message when a decision is made')} />
          </>
        ) : (
          <>
            <Txt v="h2">{tr('Hubi oo dir', 'Review and send')}</Txt>
            <Txt>{tr('Sidan oo kale ayuu guddigu u arkayaa codsigaaga.', 'This is how the committee will see your request.')}</Txt>
            <Summary s={s} onEdit={setStep} />
            <Card pad={14} style={{ backgroundColor: t.surface2 }}>
              <Check value={s.consent} onChange={(v) => set({ consent: v })}
                label={tr('Waxaan oggolahay in guddiga Fiqi Group ay akhriyaan xogtan, ila soo xiriiraan, oo ay u isticmaalaan go’aanka caawimaadda oo keliya.', 'I agree that Fiqi Group’s committee may read these details, contact me, and use them only to decide on help.')} />
            </Card>
          </>
        )}
      </Animated.View>

      {err ? <Notice tone="bad" text={err} /> : null}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {step > 0 ? <Button title={tr('Dib', 'Back')} kind="secondary" icon="back" full={false} onPress={() => setStep(step - 1)} /> : null}
        <Button title={step < 3 ? tr('Sii wad', 'Continue') : tr('Dir codsiga', 'Send request')} icon={step < 3 ? 'arrow' : 'send'} loading={busy} style={{ flex: 1 }} onPress={next} haptic="medium" />
      </View>
    </View>
  );
}

function Summary({ s, onEdit }: { s: typeof blank; onEdit?: (i: number) => void }) {
  const t = useTheme();
  const sec = (title: string, i: number, rows: [string, string][]) => (
    <Card pad={14}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
        <Txt v="eyebrow">{title}</Txt>
        {onEdit ? <Pressable onPress={() => onEdit(i)} hitSlop={8}><Text style={{ color: t.pri, fontWeight: '700', fontSize: 13.5 }}>{tr('Wax ka beddel', 'Edit')}</Text></Pressable> : null}
      </View>
      {rows.map(([k, v]) => <KV key={k} k={k} v={v || '—'} />)}
    </Card>
  );
  return (
    <View style={{ gap: 10 }}>
      {sec('Nooca', 0, [['Caawimaadda', s.category], ['Degdeg', s.urgency === 'degdeg' ? 'Degdeg' : 'Caadi']])}
      {sec('Xaaladda', 1, [['Sharaxaadda', s.description.trim()], ['Goobta', [s.village, s.district].map((x) => x.trim()).filter(Boolean).join(', ')], ['Dalka', nameOf(s.country || null)], ['Qoyska', s.household ? `${s.household} qof` : '']])}
      {sec('Xiriirka', 2, [[tr('Loo codsaday', 'Asked for'), s.forOther ? `${s.subject.trim()}${s.relation.trim() ? ` (${s.relation.trim()})` : ''}` : 'Naftayda'],
        ['Codsadaha', s.name.trim()], ['Taleefan', s.phone.trim()], ['Habka', { wac: 'Wac', whatsapp: 'WhatsApp', sms: 'SMS' }[s.pref]], ['Iimayl', s.email.trim()]])}
    </View>
  );
}

function Receipt({ refCode, s, onAgain }: { refCode: string; s: typeof blank; onAgain: () => void }) {
  const t = useTheme();
  const toast = useToast();
  const last4 = digits(s.phone).slice(-4);
  const [watching, setWatching] = useState(false);
  const [wBusy, setWBusy] = useState(false);
  const [wErr, setWErr] = useState<string | null>(null);
  const watch = async () => {
    setWBusy(true); setWErr(null);
    try {
      if (await watchRequest(refCode, last4, s.country || null)) { setWatching(true); toast(tr('Waad la socon doontaa codsigaaga', 'You’ll be notified about your request')); }
      else setWErr(tr('Lama xiriirin karin — isku day mar kale.', 'Couldn’t connect — please try again.'));
    } catch (e) { setWErr(pushMessage(e)); } finally { setWBusy(false); }
  };
  return (
    <View style={{ gap: Space.lg }}>
      <Animated.View entering={FadeIn.duration(260)} style={{ alignItems: 'center', gap: 12 }}>
        <View style={{ width: 76, height: 76, borderRadius: 38, backgroundColor: t.pri, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="check" size={36} color={t.onPri} width={2.6} />
        </View>
        <Txt v="h1" center>{tr('Codsigaaga waa la helay', 'Your request was received')}</Txt>
        <Txt center>{s.urgency === 'degdeg' ? tr('Waxaa loo calaamadeeyay degdeg — xubin guddi ayaa kula soo xiriiraysa sida ugu dhakhsaha badan.', 'Marked urgent — a committee member will contact you as soon as possible.') : tr('Xubin guddi ayaa eegaysa oo kula soo xiriiraysa, inta badan toddobaad gudihiis.', 'A committee member will review it and contact you, usually within a week.')}</Txt>
      </Animated.View>
      <Pressable onPress={async () => { await Clipboard.setStringAsync(refCode); toast(tr('Tixraaca waa la koobiyeeyay', 'Reference copied')); }}
        style={{ alignSelf: 'center', alignItems: 'center', paddingVertical: 16, paddingHorizontal: 30, borderRadius: 18, borderWidth: 1.5, borderStyle: 'dashed', borderColor: t.pri, backgroundColor: t.priTint }}>
        <Txt v="eyebrow">{tr('Tixraacaaga · riix si aad u koobiyeyso', 'Your reference · tap to copy')}</Txt>
        <Text style={{ fontSize: 34, fontWeight: '800', letterSpacing: 2, color: t.ink, marginTop: 4, fontVariant: ['tabular-nums'] }}>{refCode}</Text>
      </Pressable>
      <Txt v="small" center>{tr(`Hayso tixraacan. Xaaladda waxaad ku eegi kartaa tixraaca iyo 4-ta lambar ee dambe ee taleefankaaga (${last4}).`, `Keep this reference. You can check the status with it and the last 4 digits of your phone (${last4}).`)}{s.email ? tr(" Xaqiijin ayaa loo diray iimaylkaaga.", " A confirmation was sent to your email.") : ''}</Txt>
      {watching
        ? <Notice tone="ok" text={tr('Ogeysiis ayaad heli doontaa marka codsigaaga la eego ama go’aan laga gaaro.', 'You’ll be notified when your request is reviewed or decided.')} />
        : <Button title={tr('Ii soo sheeg marka xaaladdu isbeddesho', 'Notify me when the status changes')} icon="bell" loading={wBusy} onPress={watch} haptic="medium" />}
      {wErr ? <Txt v="small" center color={t.bad}>{wErr}</Txt> : null}
      <Button title={tr('Kaydi / wadaag tixraaca', 'Save / share the reference')} icon="share" kind="secondary" onPress={() => Share.share({ message: `Tixraaca codsigayga Fiqi Group: ${refCode}` })} />
      <Button title={tr('Codsi kale', 'Another request')} kind="ghost" onPress={onAgain} />
    </View>
  );
}

/* --------------------------------------------------------------- status */
function StatusCheck({ initialRef }: { initialRef?: string }) {
  const t = useTheme();
  const [ref, setRef] = useState(initialRef && /^CC-[A-F0-9]{6}$/i.test(initialRef) ? initialRef.toUpperCase() : '');
  const [last4, setLast4] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [r, setR] = useState<{ status: string; category: string; created_at: string; updated_at: string } | null>(null);
  const look = async () => {
    const code = ref.trim().toUpperCase();
    if (!/^CC-[A-F0-9]{6}$/.test(code) || digits(last4).length !== 4) { setErr(tr('Geli tixraac sax ah (CC-XXXXXX) iyo 4 lambar.', 'Enter a valid reference (CC-XXXXXX) and 4 digits.')); return; }
    setBusy(true); setErr(null);
    const { data, error } = await supabase.rpc('help_status', { p_ref: code, p_phone_last4: digits(last4) });
    setBusy(false);
    if (error || !data?.length) { setR(null); setErr(error ? friendly(error) : tr('Codsi lagama helin tixraacan iyo lambarradan.', 'No request matches this reference and these digits.')); return; }
    tap('success'); setR(data[0]);
  };
  const order = ['cusub', 'la eegayaa', 'la ansixiyay', 'la caawiyay'];
  const at = r ? order.indexOf(r.status) : -1;
  return (
    <View style={{ gap: Space.lg }}>
      <Card pad={0} style={{ overflow: 'hidden' }}>
        <Image accessibilityLabel={tr('Sawir bulsho', 'Community photo')} source={require('@/assets/images/photos/sugitaan-gargaar.webp')} style={{ width: '100%', height: 130 }} contentFit="cover" />
        <View style={{ padding: 14, gap: 4 }}>
          <Txt v="h3">{tr('Ka eeg xaaladda codsigaaga', 'Check your request’s status')}</Txt>
          <Txt v="small">{tr('Geli tixraaca aad heshay iyo 4-ta lambar ee ugu dambeeya taleefankaaga.', 'Enter the reference you got and the last 4 digits of your phone.')}</Txt>
        </View>
      </Card>
      <Field label={tr('Tixraaca', 'Reference')} value={ref} onChangeText={setRef} autoCapitalize="characters" placeholder="CC-XXXXXX" maxLength={9} />
      <Field label={tr('4-ta lambar ee dambe', 'Last 4 digits')} value={last4} onChangeText={setLast4} keyboardType="number-pad" placeholder="1234" maxLength={4} />
      {err ? <Notice tone="bad" text={err} /> : null}
      <Button title={tr('Eeg xaaladda', 'Check status')} icon="search" loading={busy} onPress={look} />
      {r ? (
        <Card>
          <Txt v="h2" color={r.status === 'la diiday' ? t.bad : t.ink}>{STATUS()[r.status]?.[0] || r.status}</Txt>
          <Txt style={{ marginTop: 4 }}>{STATUS()[r.status]?.[1]}</Txt>
          {at >= 0 ? (
            <View style={{ flexDirection: 'row', gap: 6, marginTop: 14 }}>
              {order.map((x, i) => (
                <View key={x} style={{ flex: 1, gap: 6 }}>
                  <View style={{ height: 4, borderRadius: 2, backgroundColor: i <= at ? t.pri : t.line2 }} />
                  <Text style={{ fontSize: 11, color: i <= at ? t.ink : t.muted, fontWeight: i <= at ? '700' : '500' }}>{STATUS()[x][0]}</Text>
                </View>
              ))}
            </View>
          ) : null}
          <Txt v="small" style={{ marginTop: 12 }}>{catName(r.category)} · {tr("la diray", "sent")} {soDate(r.created_at)} · {tr("la cusboonaysiiyay", "updated")} {soDate(r.updated_at)}</Txt>
        </Card>
      ) : null}
      <Pressable onPress={() => Linking.openURL('tel:+252907796952')} style={{ alignSelf: 'center', flexDirection: 'row', gap: 8, alignItems: 'center', padding: 8 }}>
        <Icon name="phone" size={16} color={t.bad} />
        <Text style={{ color: t.bad, fontWeight: '700' }}>{tr('Nolol khatar ku jirta? Wac isla markiiba', 'A life in danger? Call right away')}</Text>
      </Pressable>
    </View>
  );
}
