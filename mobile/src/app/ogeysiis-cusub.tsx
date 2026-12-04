/**
 * Share news with the community: a passing and the funeral, a wedding, a
 * birth, an achievement, or a general notice. It waits for a member of staff
 * to check it (they may call the number) before it appears in the feed.
 */
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { NOTICE } from '@/components/community';
import { Radius } from '@/constants/theme';
import { type NoticeKind } from '@/lib/api';
import { submitNotice } from '@/lib/community';
import { phoneHint, useCountry } from '@/lib/country';
import { tr } from '@/lib/i18n';
import { getPref } from '@/lib/prefs';
import { useSession } from '@/lib/session';
import { Button, Field, Notice, Screen, tap, Txt, useTheme } from '@/ui/kit';
import { useToast } from '@/ui/toast';

const KINDS: NoticeKind[] = ['geeri', 'aroos', 'dhalasho', 'guul', 'ogeysiis'];
const HINT = (): Record<NoticeKind, [string, string]> => ({
  geeri: [tr('Tusaale: Geerida Xaaji Cali Maxamed', 'e.g. The passing of Haji Ali Mohamed'), tr('Goorta iyo goobta aaska ama tacsida, iyo cidda la la xiriiro.', 'When and where the funeral or condolences are, and who to contact.')],
  aroos: [tr('Tusaale: Arooska Cabdi iyo Hodan', 'e.g. The wedding of Abdi and Hodan'), tr('Maalinta, goobta iyo cidda lagu martiqaaday.', 'The day, the place and who is invited.')],
  dhalasho: [tr('Tusaale: Wiil ayaa u dhashay qoyska Xasan', 'e.g. A boy was born to the Hassan family'), tr('Hambalyo kooban oo qoyska ah.', 'A short note for the family.')],
  guul: [tr('Tusaale: Amina waxay ka qalin jabisay jaamacadda', 'e.g. Amina graduated from university'), tr('Maxaa la gaaray? Bulshadu way ku faani doontaa.', 'What was achieved? The community will be proud.')],
  ogeysiis: [tr('Tusaale: Kulanka waalidiinta Sabtida', 'e.g. Parents’ meeting on Saturday'), tr('Waxa bulshadu u baahan tahay inay ogaato.', 'What the community needs to know.')],
});

export default function NewNotice() {
  const t = useTheme();
  const toast = useToast();
  const { profile } = useSession();
  const { code, countries } = useCountry();
  const donor = getPref<{ name: string; phone: string } | null>('donor', null);
  const [kind, setKind] = useState<NoticeKind>('geeri');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [name, setName] = useState(profile?.full_name || donor?.name || '');
  const [phone, setPhone] = useState(donor?.phone || '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [hTitle, hBody] = HINT()[kind];

  const send = async () => {
    if (title.trim().length < 3) return setErr(tr('Geli cinwaan (ugu yaraan 3 xaraf).', 'Enter a title (at least 3 letters).'));
    if (name.trim().length < 2) return setErr(tr('Geli magacaaga.', 'Enter your name.'));
    if (phone.replace(/\D/g, '').length < 6) return setErr(tr('Geli lambar taleefan oo sax ah — shaqaalaha ayaa ku hubin kara.', 'Enter a valid phone number — staff may check with you.'));
    setBusy(true); setErr(null);
    try {
      await submitNotice({ kind, title: title.trim(), body: body.trim(), name: name.trim(), contact: phone.trim(), country: code });
      tap('success');
      toast(tr('Mahadsanid — waa la eegi doonaa, kadibna bulshada ayaa arki doonta', 'Thank you — it will be checked, then the community will see it'));
      router.back();
    } catch (e) {
      setErr((e as Error).message);
    } finally { setBusy(false); }
  };

  return (
    <Screen>
      <View style={{ gap: 4 }}>
        <Txt v="h1">{tr('La wadaag bulshada', 'Share with the community')}</Txt>
        <Txt v="small">{tr('Shaqaalaha ayaa eegaya ka hor intaan la muujin. Lambarkaaga lama muujiyo.', 'Staff check it before it appears. Your number is never shown.')}</Txt>
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {KINDS.map((k) => {
          const on = kind === k;
          const x = NOTICE()[k];
          return (
            <Pressable key={k} onPress={() => { tap(); setKind(k); }} accessibilityRole="radio" aria-checked={on}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 7, height: 40, paddingHorizontal: 14, borderRadius: Radius.pill, backgroundColor: on ? t.ink : t.surface2 }}>
              <Text style={{ fontSize: 15 }}>{x.emoji}</Text>
              <Text style={{ fontSize: 14.5, fontWeight: '600', color: on ? '#FFFFFF' : t.ink }}>{x.label}</Text>
            </Pressable>
          );
        })}
      </View>

      <Field label={tr('Cinwaanka', 'Title')} value={title} onChangeText={setTitle} maxLength={140} placeholder={hTitle} />
      <Field label={tr('Faahfaahin', 'Details')} optional multiline value={body} onChangeText={setBody} maxLength={1500} placeholder={hBody} />
      <Field label={tr('Magacaaga', 'Your name')} value={name} onChangeText={setName} maxLength={80} autoComplete="name" hint={tr('Waxaa lagu qorayaa “Waxaa soo diray …”', 'Shown as “Shared by …”')} />
      <Field label={tr('Taleefankaaga', 'Your phone')} value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" placeholder={phoneHint(code, countries)}
        hint={tr('Shaqaalaha keliya ayaa arka — si ay kuu hubiyaan haddii loo baahdo.', 'Only staff see it — to check with you if needed.')} />
      {err ? <Notice tone="bad" text={err} /> : null}
      <Button title={tr('Dir', 'Send')} icon="send" loading={busy} onPress={send} haptic="medium" />
    </Screen>
  );
}
