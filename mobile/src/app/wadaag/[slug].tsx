/**
 * Share a campaign as a picture — the kind people forward on WhatsApp,
 * Facebook and in status updates: the campaign photo, its title, how far it
 * has come and the short link, with the Fiqi Group mark. After giving
 * (?deeq=1) the card says "Waxaan taageeray" — never the amount.
 * The picture is made on the phone (react-native-view-shot) and handed to
 * the phone's own share sheet (expo-sharing).
 */
import * as Sharing from 'expo-sharing';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams } from 'expo-router';
import { type ComponentRef, useRef, useState } from 'react';
import { Share, Text, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';

import { catIcon } from '@/components/campaign';
import { getCampaign, publicFile, useLoad } from '@/lib/api';
import { SITE } from '@/lib/config';
import { moneyShort } from '@/lib/format';
import { useLang } from '@/lib/i18n';
import { Icon } from '@/ui/icon';
import { Button, Empty, Screen, Skeleton, Txt, useTheme } from '@/ui/kit';
import { useToast } from '@/ui/toast';

const W = 320;          // card size on screen; the picture is made at the phone's pixel density (~1000 px wide)
const H = 400;

export default function ShareCard() {
  const { slug, deeq } = useLocalSearchParams<{ slug: string; deeq?: string }>();
  const t = useTheme();
  const toast = useToast();
  const { tr } = useLang();
  const { data, loading } = useLoad(() => getCampaign(String(slug)), [slug]);
  const card = useRef<ComponentRef<typeof View>>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);

  if (loading) return <Screen><Skeleton h={H} r={24} /></Screen>;
  if (!data) return <Screen><Empty icon="flag" title={tr('Ololahan lama helin', 'Campaign not found')} /></Screen>;

  const c = data.campaign;
  const gave = deeq === '1';
  const goal = Number(c.goal_amount || 0);
  const raised = Number(c.total_raised || 0);
  const pct = goal ? Math.min(100, (raised / goal) * 100) : 0;
  const cover = publicFile(c.cover_url);
  const ready = loaded || !cover;
  const link = `${SITE.replace('https://', '')}/o/${c.slug}`;
  const message = gave
    ? tr(`Waxaan taageeray “${c.title}” — Fiqi Group. Adna ka qayb qaado: ${SITE}/o/${c.slug}`, `I supported “${c.title}” with Fiqi Group. Join in: ${SITE}/o/${c.slug}`)
    : tr(`${c.title} — ${moneyShort(raised, c.currency)} ayaa la ururiyay. Ka qayb qaado: ${SITE}/o/${c.slug}`, `${c.title} — ${moneyShort(raised, c.currency)} raised so far. Join in: ${SITE}/o/${c.slug}`);

  const sharePicture = async () => {
    setBusy(true);
    try {
      const uri = await captureRef(card as unknown as Parameters<typeof captureRef>[0], { format: 'png', quality: 1, result: 'tmpfile' });
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: c.title, UTI: 'public.png' });
      else await Share.share({ message, url: uri });
    } catch {
      toast(tr('Sawirka lama samayn karin — wadaag xiriirka', 'Couldn’t make the picture — share the link instead'), 'bad');
    } finally { setBusy(false); }
  };

  return (
    <Screen>
      <View style={{ gap: 6 }}>
        <Txt v="h1">{gave ? tr('U sheeg saaxiibbadaa', 'Tell your friends') : tr('Wadaag ololahan', 'Share this campaign')}</Txt>
        <Txt>{tr('Sawir ku habboon WhatsApp, Facebook iyo status-ka. Lacagta aad bixisay kuma qorna.', 'A picture made for WhatsApp, Facebook and your status. It never shows how much you gave.')}</Txt>
      </View>

      <View style={{ alignItems: 'center' }}>
        <View ref={card} collapsable={false} style={{ width: W, height: H, borderRadius: 24, overflow: 'hidden', backgroundColor: '#FFFFFF' }}>
          <View style={{ height: H * 0.58, backgroundColor: '#F4F4F5', alignItems: 'center', justifyContent: 'center' }}>
            {cover ? <Image accessibilityLabel={c.title} source={{ uri: cover }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} contentFit="cover" onLoad={() => setLoaded(true)} onError={() => setLoaded(true)} />
              : <Icon name={catIcon(c.category)} size={64} color="#A1A1AA" width={1.4} />}
            <LinearGradient colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.55)']} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 110 }} />
            <View style={{ position: 'absolute', left: 16, bottom: 14, right: 16, gap: 4 }}>
              {gave ? <Text style={{ color: '#FFFFFF', fontSize: 13, fontWeight: '800', letterSpacing: 0.4 }}>❤️ {tr('WAXAAN TAAGEERAY', 'I SUPPORTED')}</Text> : null}
              <Text numberOfLines={2} style={{ color: '#FFFFFF', fontSize: 22, fontWeight: '800', lineHeight: 27 }}>{c.title}</Text>
            </View>
          </View>
          <View style={{ flex: 1, padding: 16, gap: 10, justifyContent: 'space-between' }}>
            <View style={{ gap: 8 }}>
              <Text style={{ fontSize: 15, color: '#3F3F46' }}>
                <Text style={{ fontWeight: '800', color: '#0A0A0B', fontSize: 19 }}>{moneyShort(raised, c.currency)}</Text>
                {goal ? `  ${tr('ee', 'of')} ${moneyShort(goal, c.currency)}` : `  ${tr('la ururiyay', 'raised')}`}
              </Text>
              {goal ? (
                <View style={{ height: 8, borderRadius: 4, backgroundColor: '#E4E4E7', overflow: 'hidden' }}>
                  <View style={{ width: `${Math.max(3, pct)}%`, height: 8, backgroundColor: '#0A0A0B' }} />
                </View>
              ) : null}
              <Text style={{ fontSize: 13, color: '#63636B' }}>{[c.location, `${c.contributor_count} ${tr('tabaruc', 'gifts')}`, goal ? `${Math.round(pct)}%` : null].filter(Boolean).join(' · ')}</Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Image accessibilityLabel="Fiqi Group" source={require('@/assets/images/mark.png')} style={{ width: 22, height: 22 }} contentFit="contain" />
              <Text style={{ fontSize: 13.5, fontWeight: '800', color: '#0A0A0B' }}>Fiqi Group</Text>
              <Text numberOfLines={1} style={{ flex: 1, textAlign: 'right', fontSize: 12.5, color: '#52525B' }}>{link}</Text>
            </View>
          </View>
        </View>
      </View>

      <Button title={tr('Wadaag sawirka', 'Share the picture')} icon="share" loading={busy} disabled={!ready} haptic="medium" onPress={sharePicture} />
      <Button title={tr('Wadaag xiriirka oo keliya', 'Share just the link')} kind="secondary" icon="link" onPress={() => Share.share({ message }).catch(() => {})} />
      <Txt v="small" center color={t.muted}>{tr('Xiriirku wuxuu furaa bogga ololaha — cid kastaa way arki kartaa inta la ururiyay iyo meesha ay lacagtu tagtay.', 'The link opens the campaign page — anyone can see what was raised and where the money went.')}</Txt>
    </Screen>
  );
}
