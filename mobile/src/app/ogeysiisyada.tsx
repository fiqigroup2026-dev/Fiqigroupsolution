/**
 * Ogeysiisyada — notification settings: which kinds this phone gets, the
 * campaigns it follows, and the zakat reminder. Nothing is switched on
 * until the person taps "Shid ogeysiisyada" (or follows a campaign).
 */
import { router } from 'expo-router';
import { useState } from 'react';
import { Switch, Text, View } from 'react-native';

import { useCountry } from '@/lib/country';
import { DEFAULT_PREFS, enablePush, followCampaign, pushMessage, pushSaved, type PushPrefs, setPushPrefs, zakatReminder } from '@/lib/push';
import { tr } from '@/lib/i18n';
import { Button, ListRow, Notice, Screen, Txt, useTheme } from '@/ui/kit';
import { useToast } from '@/ui/toast';

const ROWS = (): [keyof PushPrefs, string, string][] => [
  ['war', tr('Wararka ololeyaasha aan raaco', 'News from campaigns I follow'), tr('Caddaynta shaqada la dhammeeyay iyo war kasta — iyo ololeyaasha aad wax ku bixisay', 'Proof of finished work and every update — also from campaigns you gave to')],
  ['olole_cusub', tr('Wax cusub oo dalkaaga', 'New in your country'), tr('Mashaariic cusub, munaasabado, codbixin iyo ogeysiisyada bulshada', 'New projects, events, polls and community notices')],
  ['codsi', tr('Codsigayga caawimaadda', 'My help request'), tr('Marka xaaladda codsigaagu isbeddesho', 'When your request’s status changes')],
  ['fariin', 'Fariimaha', tr('Fariimaha gaarka ah, kooxaha iyo jawaabaha ururka', 'Direct messages, groups and replies from the organisation')],
  ['xasuusin', tr('Xasuusinta', 'Reminders'), tr('Xubinnimadaada bisha kasta iyo ballanqaadkaaga marka waqtigiisu yimaado — marka aad soo gashan tahay', 'Your monthly dues, and a pledge when it falls due — while you are signed in')],
];

const MONTHS = ['Janaayo', 'Febraayo', 'Maarso', 'Abriil', 'Maajo', 'Juun', 'Luulyo', 'Agoosto', 'Sebtembar', 'Oktoobar', 'Nofembar', 'Disembar'];

export default function Notifications() {
  const t = useTheme();
  const toast = useToast();
  const { code } = useCountry();
  const [s, setS] = useState(() => pushSaved());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const prefs = s?.prefs || DEFAULT_PREFS;
  const z = zakatReminder();

  const turnOn = async () => {
    setBusy(true); setErr(null);
    try { setS(await enablePush(code)); toast(tr('Ogeysiisyada waa la shiday', 'Notifications are on')); } catch (e) { setErr(pushMessage(e)); } finally { setBusy(false); }
  };
  const flip = async (k: keyof PushPrefs, v: boolean) => {
    const next = { ...prefs, [k]: v };
    setS(s ? { ...s, prefs: next } : s);
    try { const p = await setPushPrefs(next, code); setS((x) => (x ? { ...x, prefs: p } : x)); }
    catch (e) { setS(pushSaved()); setErr(pushMessage(e)); }
  };

  return (
    <Screen>
      <View style={{ gap: 6 }}>
        <Txt v="h1">{tr('Ogeysiisyada', 'Notifications')}</Txt>
        <Txt>{tr('Ka war hel marka ceel la qodo, gargaar la gaarsiiyo, ama lagugu soo jawaabo — adigaa dooranaya waxa kuu yimaada.', 'Hear when a well is dug, aid is delivered or someone replies to you — you choose what reaches you.')}</Txt>
      </View>
      {err ? <Notice tone="warn" text={err} /> : null}

      {!s ? (
        <Button title={tr('Shid ogeysiisyada', 'Turn on notifications')} icon="bell" loading={busy} onPress={turnOn} haptic="medium" />
      ) : (
        <View>
          {ROWS().map(([k, title, sub], i) => (
            <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14, borderTopWidth: i ? 1 : 0, borderTopColor: t.line }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ fontSize: 16, color: t.ink }}>{title}</Text>
                <Text style={{ fontSize: 13.5, color: t.muted, lineHeight: 19 }}>{sub}</Text>
              </View>
              <Switch value={prefs[k] !== false} onValueChange={(v) => flip(k, v)} accessibilityLabel={title} />
            </View>
          ))}
        </View>
      )}

      {s?.follows.length ? (
        <View style={{ gap: 4 }}>
          <Txt v="h3">{tr('Ololeyaasha aad raacayso', 'Campaigns you follow')}</Txt>
          {s.follows.map((slug, i) => (
            <ListRow key={slug} first={i === 0} icon="bell" title={slug.replace(/-/g, ' ')} sub={tr('Riix si aad u furto', 'Tap to open')}
              onPress={() => router.push({ pathname: '/olole/[slug]', params: { slug } })}
              right={<Text onPress={async () => { try { await followCampaign(slug, false, code); setS(pushSaved()); toast(tr('Lama raacayo', 'Unfollowed')); } catch (e) { setErr(pushMessage(e)); } }}
                style={{ color: t.muted, fontSize: 13.5, fontWeight: '600', paddingHorizontal: 6 }}>{tr('Jooji', 'Stop')}</Text>} />
          ))}
        </View>
      ) : null}

      <ListRow icon="calc" title={tr('Xasuusinta zakada', 'Zakat reminder')} sub={z ? `Sannad walba ${z.day} ${MONTHS[z.month]}` : tr('Maalinta zakadaadu dhacdo, sannad walba', 'On the day your zakat falls due, every year')} onPress={() => router.push('/zakat')} />
      <Txt v="small">{tr('Ogeysiisyada codsiga ma sheegaan magacaaga ama xaaladdaada — keliya in xaaladdu isbeddeshay. Waad joojin kartaa goor kasta, halkan ama Settings-ka taleefanka.', 'Help-request notifications never show your name or situation — only that the status changed. You can stop them any time, here or in your phone’s Settings.')}</Txt>
    </Screen>
  );
}
