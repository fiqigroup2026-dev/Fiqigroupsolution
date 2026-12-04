/**
 * One event: when and where, what it is about, how many are coming, and
 * "I'm coming" — anonymous (an optional first name for the organisers),
 * with a reminder on the phone two hours before.
 */
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, Platform, Share, Text, TextInput, View } from 'react-native';

import { DateBlock, KIND } from '@/components/events';
import { Radius } from '@/constants/theme';
import { eventEnd, getEvent, publicFile, useLoad } from '@/lib/api';
import { SITE } from '@/lib/config';
import { fmtUntil, fmtWhen, useLang } from '@/lib/i18n';
import { forgetRsvp, rememberRsvp, rsvps } from '@/lib/push';
import { voter } from '@/lib/reactions';
import { supabase } from '@/lib/supabase';
import { Icon, type IconName } from '@/ui/icon';
import { Button, Empty, Notice, Screen, Skeleton, Txt, useTheme } from '@/ui/kit';
import { useToast } from '@/ui/toast';

export default function EventScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useTheme();
  const toast = useToast();
  const { lang, tr } = useLang();
  const { data: e, loading, refresh, refreshing, setData } = useLoad(() => getEvent(String(id)), [id], undefined, ['events']);
  const [mine, setMine] = useState(() => !!rsvps()[String(id)]);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  if (loading) return <Screen><Skeleton h={200} r={20} /><Skeleton h={120} r={16} /></Screen>;
  if (!e) return <Screen><Empty icon="calendar" title={tr('Munaasabaddan lama helin', 'Event not found')} text={tr('Waxaa laga yaabaa in la qariyay ama ay dhammaatay.', 'It may have been removed or has ended.')} /></Screen>;

  const ended = eventEnd(e) < new Date();
  const full = e.capacity != null && e.going >= e.capacity && !mine;
  const kind = KIND[e.kind][lang === 'en' ? 1 : 0];

  const rsvp = async (on: boolean) => {
    setBusy(true); setErr(null);
    const { data, error } = await supabase.rpc('rsvp', { p_event: e.id, p_voter: voter(), p_on: on, p_name: on ? name.trim() || null : null });
    setBusy(false);
    if (error) { setErr(/buuxsantay/.test(error.message) ? tr('Boosaskii way buuxsameen.', 'This event is full.') : /dhammaatay/.test(error.message) ? tr('Munaasabaddan way dhammaatay.', 'This event has ended.') : tr('Lama diri karin. Isku day mar kale.', 'Could not send. Please try again.')); return; }
    setData({ ...e, going: Number(data) });
    setMine(on);
    if (on) {
      const reminded = await rememberRsvp(e, name.trim() || null, lang);
      toast(reminded ? tr('Waad imanaysaa — waan ku xusuusin doonnaa 2 saac ka hor', 'You’re going — we’ll remind you 2 hours before') : tr('Waad imanaysaa — mahadsanid', 'You’re going — thank you'));
    } else {
      await forgetRsvp(e.id);
      toast(tr('Waa la saaray', 'Removed'));
    }
  };

  const openMap = () => {
    if (!e.location) return;
    const q = encodeURIComponent(e.location);
    Linking.openURL(Platform.OS === 'ios' ? `maps:0,0?q=${q}` : `geo:0,0?q=${q}`).catch(() => Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${q}`));
  };
  const share = () => Share.share({ message: `${e.title} — ${fmtWhen(e.starts_at, lang)}${e.location ? ` · ${e.location}` : ''}. ${tr('Ku soo biir', 'Join us')}: ${SITE}` }).catch(() => {});

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      {e.cover_url ? (
        <View style={{ aspectRatio: 16 / 9, borderRadius: Radius.xl, overflow: 'hidden', backgroundColor: t.surface2 }}>
          <Image accessibilityLabel={e.title} source={{ uri: publicFile(e.cover_url)! }} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={200} />
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
        <DateBlock iso={e.starts_at} size={64} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ fontSize: 13, fontWeight: '700', color: t.muted }}>{kind} · {ended ? tr('Waa dhammaatay', 'Ended') : fmtUntil(e.starts_at, lang)}</Text>
          <Txt v="h1">{e.title}</Txt>
        </View>
      </View>

      <View style={{ gap: 2 }}>
        <Line icon="clock" text={`${fmtWhen(e.starts_at, lang)}${e.ends_at ? ` – ${fmtWhen(e.ends_at, lang).split(' · ')[1]}` : ''}`} />
        {e.location ? <Line icon="pin" text={e.location} action={tr('Khariidad', 'Map')} onPress={openMap} /> : null}
        {e.online_url ? <Line icon="link" text={tr('Online — ku biir xiriirka', 'Online — join with the link')} action={tr('Fur', 'Open')} onPress={() => Linking.openURL(e.online_url!)} /> : null}
        <Line icon="people" text={e.going
          ? (lang === 'en' ? `${e.going} going${e.capacity ? ` · ${Math.max(0, e.capacity - e.going)} places left` : ''}` : `${e.going} ayaa imanaya${e.capacity ? ` · ${Math.max(0, e.capacity - e.going)} boos ayaa haray` : ''}`)
          : tr('Noqo qofka ugu horreeya ee sheega inuu imanayo', 'Be the first to say you’re coming')} />
        {e.campaign_slug ? <Line icon="flag" text={e.campaign_title || ''} action={tr('Ololaha', 'Campaign')} onPress={() => router.push({ pathname: '/olole/[slug]', params: { slug: e.campaign_slug! } })} /> : null}
      </View>

      {e.description ? e.description.split(/\n{2,}/).map((p, i) => <Txt key={i}>{p.trim()}</Txt>) : null}

      {!ended ? (
        mine ? (
          <View style={{ gap: 10 }}>
            <Notice tone="ok" text={tr('Waad imanaysaa. Taleefankaaga ayaa ku xusuusin doona 2 saac ka hor.', 'You’re going. Your phone will remind you 2 hours before.')} />
            <Button title={tr('Ma imanayo', 'I can’t come')} kind="secondary" loading={busy} onPress={() => rsvp(false)} />
          </View>
        ) : full ? <Notice tone="warn" text={tr('Boosaskii way buuxsameen.', 'This event is full.')} /> : (
          <View style={{ gap: 10 }}>
            <TextInput value={name} onChangeText={setName} maxLength={80} placeholder={tr('Magacaaga hore (ikhtiyaari)', 'Your first name (optional)')} placeholderTextColor={t.muted}
              accessibilityLabel={tr('Magacaaga hore', 'Your first name')} style={{ minHeight: 50, borderRadius: Radius.md, paddingHorizontal: 14, fontSize: 16, color: t.ink, backgroundColor: t.surface2 }} />
            <Button title={tr('Waan imanayaa', 'I’m coming')} icon="check" loading={busy} haptic="medium" onPress={() => rsvp(true)} />
            <Txt v="small">{tr('Magacaaga waxaa arka qabanqaabiyayaasha oo keliya. Dadweynuhu waxay arkaan tirada oo keliya.', 'Only the organisers see your name. The public only sees how many are coming.')}</Txt>
          </View>
        )
      ) : null}
      {err ? <Txt v="small" color={t.bad}>{err}</Txt> : null}
      <Button title={tr('Wadaag', 'Share')} kind="ghost" icon="share" onPress={share} />
    </Screen>
  );
}

function Line({ icon, text, action, onPress }: { icon: IconName; text: string; action?: string; onPress?: () => void }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 9 }}>
      <Icon name={icon} size={19} color={t.ink2} width={1.8} />
      <Text style={{ flex: 1, fontSize: 15, color: t.ink, lineHeight: 21 }}>{text}</Text>
      {action && onPress ? <Text onPress={onPress} style={{ fontSize: 14, fontWeight: '600', color: t.ink }}>{action}</Text> : null}
    </View>
  );
}
