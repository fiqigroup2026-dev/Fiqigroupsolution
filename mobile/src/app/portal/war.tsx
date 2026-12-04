/**
 * Post news from the field: a few lines, photos and short clips straight
 * from the phone. The same rules as the portal:
 *   war       progress news — publish now, or keep it as a draft
 *   dhammays  proof of finished work — saved for a second person (guddi or
 *             maamule) to confirm before it can be published
 * Photos are made smaller on the phone (at most 1600 px wide, JPEG) before
 * they are sent; a clip goes as it is, up to 50 MB (about 1½ minutes).
 * With "Ku dar goobta" on, the phone's position is attached (GPS proof, shown
 * on the proof map); it is asked for only when sending.
 */
import { File } from 'expo-file-system';
import { Image } from 'expo-image';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Radius } from '@/constants/theme';
import { useLoad } from '@/lib/api';
import { tr } from '@/lib/i18n';
import { newId } from '@/lib/reactions';
import { useSession } from '@/lib/session';
import { friendly, supabase } from '@/lib/supabase';
import { Icon } from '@/ui/icon';
import { Button, Check, Empty, Field, Notice, Screen, Segmented, Skeleton, tap, Txt, useTheme } from '@/ui/kit';
import { useToast } from '@/ui/toast';

const MAX_PHOTOS = 6;
const MAX_CLIPS = 3;
const CLIP_MAX = 50 * 1024 * 1024;
const CLIP_SECONDS = 90;

type Picked = { uri: string; kind: 'photo' | 'clip'; width: number; mime?: string | null; size?: number | null; seconds?: number | null };

const fromAsset = (a: ImagePicker.ImagePickerAsset): Picked => ({
  uri: a.uri, kind: a.type === 'video' ? 'clip' : 'photo', width: a.width, mime: a.mimeType, size: a.fileSize,
  seconds: a.duration ? Math.round(a.duration / 1000) : null,
});
const mmss = (s?: number | null) => (s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : '');

async function upload(p: Picked, campaign: string): Promise<string> {
  if (p.kind === 'photo') {
    const ctx = ImageManipulator.manipulate(p.uri);
    if (p.width > 1600) ctx.resize({ width: 1600 });
    const img = await (await ctx.renderAsync()).saveAsync({ compress: 0.75, format: SaveFormat.JPEG });
    const path = `wararka/${campaign}/${newId()}.jpg`;
    const { error } = await supabase.storage.from('olole-sawirro').upload(path, await new File(img.uri).arrayBuffer(), { contentType: 'image/jpeg', upsert: false });
    if (error) throw error;
    return path;
  }
  const bytes = await new File(p.uri).arrayBuffer();
  if (bytes.byteLength > CLIP_MAX) throw new Error(tr('Muuqaalku wuu ka weyn yahay 50 MB — gaabi (qiyaastii 1½ daqiiqo).', 'The clip is over 50 MB — make it shorter (about 1½ minutes).'));
  const mime = p.mime && p.mime.startsWith('video/') ? p.mime : 'video/mp4';
  const ext = ({ 'video/quicktime': 'mov', 'video/webm': 'webm', 'video/3gpp': '3gp' } as Record<string, string>)[mime] || 'mp4';
  const path = `wararka/${campaign}/${newId()}.${ext}`;
  const { error } = await supabase.storage.from('olole-muuqaal').upload(path, bytes, { contentType: mime, upsert: false });
  if (error) throw error;
  return path;
}

export default function PostNews() {
  const t = useTheme();
  const toast = useToast();
  const { profile } = useSession();
  const allowed = !!profile?.is_active && ['maamule', 'xisaabiye'].includes(profile.role);
  const { data: camps, loading } = useLoad(async () => {
    const { data, error } = await supabase.from('campaigns').select('id, title, status').neq('status', 'qabyo').order('created_at', { ascending: false }).limit(40);
    if (error) throw new Error(error.message);
    return (data || []) as { id: string; title: string; status: string }[];
  }, []);

  const [camp, setCamp] = useState<string | null>(null);
  const [kind, setKind] = useState<'war' | 'dhammays'>('war');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [place, setPlace] = useState('');
  const [media, setMedia] = useState<Picked[]>([]);
  const [publish, setPublish] = useState(true);
  const [withGps, setWithGps] = useState(true);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  if (!allowed) return <Screen><Empty icon="lock" title={tr('Shaqaalaha keliya', 'Staff only')} text={tr('Maamulaha iyo xisaabiyaha ayaa war qori kara.', 'Admins and treasurers can post news.')} /></Screen>;
  if (loading) return <Screen><Skeleton h={320} r={Radius.lg} /></Screen>;

  const chosen = camp ?? camps?.[0]?.id ?? null;
  const photos = media.filter((m) => m.kind === 'photo').length;
  const clips = media.filter((m) => m.kind === 'clip').length;

  const add = (assets: ImagePicker.ImagePickerAsset[]) => {
    const next = [...media];
    let skipped = 0;
    for (const a of assets.map(fromAsset)) {
      const full = a.kind === 'clip' ? next.filter((m) => m.kind === 'clip').length >= MAX_CLIPS : next.filter((m) => m.kind === 'photo').length >= MAX_PHOTOS;
      if (full || (a.kind === 'clip' && a.size && a.size > CLIP_MAX)) { skipped++; continue; }
      next.push(a);
    }
    setMedia(next);
    if (skipped) setErr(tr(`Ugu badnaan ${MAX_PHOTOS} sawir iyo ${MAX_CLIPS} muuqaal (mid walba ≤ 50 MB). ${skipped} lama darin.`, `At most ${MAX_PHOTOS} photos and ${MAX_CLIPS} clips (each ≤ 50 MB). ${skipped} not added.`));
  };

  const pickLibrary = async () => {
    setErr(null);
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images', 'videos'], allowsMultipleSelection: true, selectionLimit: MAX_PHOTOS + MAX_CLIPS - media.length, quality: 1, videoMaxDuration: CLIP_SECONDS });
    if (!r.canceled) add(r.assets);
  };
  const shoot = async (what: 'images' | 'videos') => {
    setErr(null);
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) return setErr(tr('Kamaradda lama oggolaan. Ka fur dejinta taleefanka.', 'Camera access was not allowed. Turn it on in the phone’s settings.'));
    const r = await ImagePicker.launchCameraAsync({ mediaTypes: [what], quality: 1, videoMaxDuration: CLIP_SECONDS });
    if (!r.canceled) add(r.assets);
  };

  const send = async () => {
    if (!chosen) return setErr(tr('Dooro ololaha.', 'Choose the campaign.'));
    if (title.trim().length < 3) return setErr(tr('Geli cinwaan (ugu yaraan 3 xaraf).', 'Enter a title (at least 3 letters).'));
    if (kind === 'dhammays' && !media.length) return setErr(tr('Caddayntu waxay u baahan tahay ugu yaraan hal sawir ama muuqaal.', 'A proof needs at least one photo or clip.'));
    setBusy(true); setErr(null);
    try {
      const done: { photos: string[]; videos: string[] } = { photos: [], videos: [] };
      for (const [i, m] of media.entries()) {
        setStep(tr(`${m.kind === 'clip' ? 'Muuqaalka' : 'Sawirka'} ${i + 1} / ${media.length} ayaa la dirayaa…`, `Sending ${m.kind === 'clip' ? 'clip' : 'photo'} ${i + 1} of ${media.length}…`));
        (m.kind === 'clip' ? done.videos : done.photos).push(await upload(m, chosen));
      }
      setStep(null);
      let gps: { latitude: number; longitude: number } | null = null;
      if (withGps) {
        setStep(tr('Goobta ayaa la qaadayaa…', 'Getting the location…'));
        try {
          const perm = await Location.requestForegroundPermissionsAsync();
          if (perm.granted) {
            const pos = await Promise.race([
              Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
              new Promise<null>((r) => setTimeout(() => r(null), 15000)),
            ]);
            if (pos) gps = { latitude: Number(pos.coords.latitude.toFixed(5)), longitude: Number(pos.coords.longitude.toFixed(5)) };
          }
        } catch { /* no position: the news goes without it */ }
        setStep(null);
      }
      const { error } = await supabase.from('campaign_updates').insert({
        ...(gps || {}),
        campaign_id: chosen, kind, title: title.trim(), body: body.trim() || null, location: place.trim() || null,
        photos: done.photos, videos: done.videos, is_published: kind === 'war' && publish,
      });
      if (error) throw error;
      tap('success');
      toast(kind === 'dhammays' ? tr('Waa la kaydiyay — xubin kale ha xaqiijiso', 'Saved — someone else must now confirm it')
        : publish ? tr('Waa la daabacay — bulshadu way arkaysaa', 'Published — the community can see it') : tr('Waa la kaydiyay qabyo ahaan', 'Saved as a draft'));
      router.back();
    } catch (e) {
      setErr(friendly(e as { message: string }, (e as Error).message));
    } finally {
      setBusy(false); setStep(null);
    }
  };

  return (
    <Screen>
      <Segmented options={[['war', tr('War — horumar', 'News — progress')], ['dhammays', tr('Shaqo la dhammeeyay', 'Work completed')]]} value={kind} onChange={setKind} />
      {kind === 'dhammays' ? <Notice text={tr('Caddayntu ma muuqanayso ilaa xubin kale oo guddiga ah (ama maamule) xaqiijiso.', 'A proof stays hidden until another committee member (or an admin) confirms it.')} /> : null}

      <View style={{ gap: 8 }}>
        <Txt v="label">{tr('Ololaha', 'Campaign')}</Txt>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {(camps || []).slice(0, 12).map((c) => (
            <Pressable key={c.id} onPress={() => { tap(); setCamp(c.id); }} accessibilityRole="radio" aria-checked={chosen === c.id}
              style={{ paddingHorizontal: 13, paddingVertical: 8, borderRadius: Radius.pill, backgroundColor: chosen === c.id ? t.ink : t.surface2 }}>
              <Text numberOfLines={1} style={{ fontSize: 13.5, fontWeight: '600', color: chosen === c.id ? '#FFFFFF' : t.ink, maxWidth: 240 }}>{c.title}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      <Field label={tr('Cinwaanka', 'Title')} value={title} onChangeText={setTitle} maxLength={140} placeholder={tr('Tusaale: Ceelka biyo ayuu bixiyay', 'e.g. The well is giving water')} />
      <Field label={tr('Maxaa dhacay?', 'What happened?')} optional multiline value={body} onChangeText={setBody} maxLength={4000} placeholder={tr('Yaa ka faa’iidaystay? Maxaa xiga?', 'Who benefited? What’s next?')} />
      <Field label={tr('Goobta', 'Place')} optional value={place} onChangeText={setPlace} maxLength={160} placeholder={tr('Tuulada / degmada', 'Village / district')} />

      <View style={{ gap: 10 }}>
        <Txt v="label">{tr(`Sawirro iyo muuqaallo · ${photos}/${MAX_PHOTOS} · ${clips}/${MAX_CLIPS}`, `Photos and clips · ${photos}/${MAX_PHOTOS} · ${clips}/${MAX_CLIPS}`)}</Txt>
        {media.length ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {media.map((m) => (
              <View key={m.uri} style={{ width: 96, height: 96, borderRadius: 14, overflow: 'hidden', backgroundColor: '#111113' }}>
                {m.kind === 'photo' ? <Image accessibilityLabel={tr('Sawir la doortay', 'Chosen photo')} source={{ uri: m.uri }} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : (
                  <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4 }}>
                    <Icon name="play" size={22} color="#FFFFFF" width={2} />
                    <Text style={{ color: 'rgba(255,255,255,0.8)', fontSize: 12, fontVariant: ['tabular-nums'] }}>{mmss(m.seconds)}</Text>
                  </View>
                )}
                <Pressable onPress={() => setMedia(media.filter((x) => x.uri !== m.uri))} hitSlop={6} accessibilityRole="button" accessibilityLabel={tr('Ka saar', 'Remove')}
                  style={{ position: 'absolute', top: 5, right: 5, width: 24, height: 24, borderRadius: 12, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="close" size={13} color="#FFFFFF" width={2.4} />
                </Pressable>
              </View>
            ))}
          </View>
        ) : null}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button title={tr('Ka dooro', 'Choose')} icon="image" kind="secondary" small full={false} style={{ flex: 1 }} onPress={pickLibrary} disabled={busy} />
          <Button title={tr('Sawir', 'Photo')} icon="plus" kind="secondary" small full={false} style={{ flex: 1 }} onPress={() => shoot('images')} disabled={busy || photos >= MAX_PHOTOS} />
          <Button title={tr('Muuqaal', 'Clip')} icon="film" kind="secondary" small full={false} style={{ flex: 1 }} onPress={() => shoot('videos')} disabled={busy || clips >= MAX_CLIPS} />
        </View>
        <Txt v="small">{tr('Muuqaal gaaban ayaa la daawadaa — 20–60 ilbiriqsi ayaa ugu fiican. Ha soo galin wejiyada carruurta ama dad aan oggolaan.', 'Short clips get watched — 20–60 seconds is best. Don’t include children’s faces or people who haven’t agreed.')}</Txt>
      </View>

      <Check label={tr('Ku dar goobta (GPS) — waxay ka muuqanaysaa khariidadda caddaynta', 'Add the location (GPS) — it shows on the proof map')} value={withGps} onChange={setWithGps} />
      {kind === 'war' ? <Check label={tr('Daabac hadda — bulshadu way arkaysaa', 'Publish now — the community will see it')} value={publish} onChange={setPublish} /> : null}
      {step ? <Notice text={step} /> : null}
      {err ? <Notice tone="bad" text={err} /> : null}
      <Button title={kind === 'war' && publish ? tr('Daabac', 'Publish') : tr('Kaydi', 'Save')} icon="send" loading={busy} onPress={send} haptic="medium" />
    </Screen>
  );
}
