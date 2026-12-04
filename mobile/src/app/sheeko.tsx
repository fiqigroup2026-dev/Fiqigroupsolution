/**
 * The story viewer: a campaign's recent news photo by photo, full screen.
 * Bars at the top show the progress; it moves on by itself, tap the left
 * side to go back, the right to go on, hold to pause. After the last
 * campaign it closes. Reactions and "Eeg ololaha" sit at the bottom.
 */
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Reactions } from '@/components/reactions';
import { markSeen, storyGroups } from '@/components/stories';
import { Radius } from '@/constants/theme';
import { getUpdates, publicFile, type Update, useLoad } from '@/lib/api';
import { useCountry } from '@/lib/country';
import { ago } from '@/lib/format';
import { useCounts } from '@/lib/reactions';
import { tr } from '@/lib/i18n';
import { Icon } from '@/ui/icon';
import { tap } from '@/ui/kit';

const SLIDE_MS = 6000;
type Slide = { u: Update; photo: string };

export default function Story() {
  const { c } = useLocalSearchParams<{ c?: string }>();
  const ins = useSafeAreaInsets();
  const { code } = useCountry();
  const { data } = useLoad(() => getUpdates(60));
  const groups = useMemo(() => storyGroups(data || [], code), [data, code]);
  // Start at the tapped campaign; after that the viewer moves on by itself.
  const start = useMemo(() => Math.max(0, groups.findIndex((g) => g.campaign_id === c)), [groups, c]);
  const [moved, setGi] = useState<number | null>(null);
  const gi = groups.length ? moved ?? start : null;
  const [si, setSi] = useState(0);
  const [progress] = useState(() => new Animated.Value(0));
  const paused = useRef(false);

  const group = gi !== null ? groups[gi] : null;
  const slides: Slide[] = useMemo(() => (group ? group.items.flatMap((u) => (u.photos || []).slice(0, 4).map((photo) => ({ u, photo }))) : []), [group]);
  const slide = slides[si];
  const counts = useCounts(group ? group.items.map((u) => u.id) : []);

  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const next = () => {
    if (si + 1 < slides.length) setSi(si + 1);
    else if (gi !== null && gi + 1 < groups.length) { setGi(gi + 1); setSi(0); }
    else close();
  };
  const prev = () => {
    if (si > 0) setSi(si - 1);
    else if (gi !== null && gi > 0) { setGi(gi - 1); setSi(0); }
    else { progress.setValue(0); run(0); }
  };

  const run = (from: number) => {
    Animated.timing(progress, { toValue: 1, duration: SLIDE_MS * (1 - from), easing: Easing.linear, useNativeDriver: false })
      .start(({ finished }) => { if (finished && !paused.current) next(); });
  };

  // Each slide: mark it seen and run its bar.
  useEffect(() => {
    if (!slide) return;
    markSeen(slide.u.id);
    progress.stopAnimation();
    progress.setValue(0);
    paused.current = false;
    run(0);
    return () => progress.stopAnimation();
  }, [gi, si, slide?.photo]); // eslint-disable-line react-hooks/exhaustive-deps -- restart per slide

  const pause = () => { paused.current = true; progress.stopAnimation(); };
  const resume = () => {
    if (!paused.current) return;
    paused.current = false;
    progress.stopAnimation((v) => run(v));
  };

  if (!group || !slide) {
    return (
      <View style={{ flex: 1, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' }}>
        <StatusBar style="light" />
        {data && !groups.length ? <Text style={{ color: '#fff' }}>{tr('Sheeko cusub ma jirto hadda.', 'No new stories right now.')}</Text> : <ActivityIndicator color="#fff" />}
        <Pressable onPress={close} style={{ position: 'absolute', top: ins.top + 12, right: 16 }} hitSlop={12} accessibilityLabel={tr('Xir', 'Close')}><Icon name="close" size={26} color="#fff" /></Pressable>
      </View>
    );
  }

  const u = slide.u;
  const proof = u.kind === 'dhammays';
  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <StatusBar style="light" />
      <Image accessibilityLabel={slide.u.title} source={{ uri: publicFile(slide.photo)! }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} contentFit="cover" transition={180} />
      {/* shade so the words stay readable on any photo */}
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 160, backgroundColor: 'rgba(0,0,0,0.28)' }} />
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 340, backgroundColor: 'rgba(0,0,0,0.45)' }} />

      {/* tap zones: left goes back, right goes on, holding pauses */}
      <View style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, flexDirection: 'row' }}>
        <Pressable style={{ flex: 1 }} onPress={() => { tap(); prev(); }} onLongPress={pause} onPressOut={resume} delayLongPress={220} accessibilityLabel={tr('Kii hore', 'Previous')} />
        <Pressable style={{ flex: 2 }} onPress={() => { tap(); next(); }} onLongPress={pause} onPressOut={resume} delayLongPress={220} accessibilityLabel={tr('Kan xiga', 'Next')} />
      </View>

      {/* top: progress bars, campaign, close */}
      <View pointerEvents="box-none" style={{ position: 'absolute', top: ins.top + 8, left: 12, right: 12, gap: 12 }}>
        <View style={{ flexDirection: 'row', gap: 4 }}>
          {slides.map((s, i) => (
            <View key={`${s.u.id}${s.photo}`} style={{ flex: 1, height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.35)', overflow: 'hidden' }}>
              {i < si ? <View style={{ flex: 1, backgroundColor: '#fff' }} />
                : i === si ? <Animated.View style={{ height: 3, backgroundColor: '#fff', width: progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }} />
                : null}
            </View>
          ))}
        </View>
        <View pointerEvents="box-none" style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Text numberOfLines={1} style={{ color: '#fff', fontWeight: '700', fontSize: 15 }}>{group.title}</Text>
            <Text style={{ color: 'rgba(255,255,255,0.8)', fontSize: 12.5 }}>{ago(u.created_at)}{u.location ? ` · ${u.location}` : ''}</Text>
          </View>
          <Pressable onPress={close} hitSlop={12} accessibilityRole="button" accessibilityLabel={tr('Xir', 'Close')}><Icon name="close" size={26} color="#fff" /></Pressable>
        </View>
      </View>

      {/* bottom: the words, reactions, the campaign */}
      <View pointerEvents="box-none" style={{ position: 'absolute', left: 16, right: 16, bottom: ins.bottom + 16, gap: 12 }}>
        {proof ? (
          <View style={{ alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4, borderRadius: Radius.pill, backgroundColor: 'rgba(255,255,255,0.2)' }}>
            <Text style={{ color: '#fff', fontWeight: '700', fontSize: 12.5 }}>✅ {tr('Shaqada waa la dhammeeyay', 'Work completed')}{u.confirmed_by_name ? ` · ${tr('waxaa xaqiijiyay', 'confirmed by')} ${u.confirmed_by_name}` : ''}</Text>
          </View>
        ) : null}
        <Text style={{ color: '#fff', fontSize: 21, fontWeight: '700', lineHeight: 27 }}>{u.title}</Text>
        {u.body ? <Text numberOfLines={4} style={{ color: 'rgba(255,255,255,0.92)', fontSize: 15, lineHeight: 21 }}>{u.body}</Text> : null}
        <Reactions id={u.id} counts={counts[u.id]} dark />
        <Pressable onPress={() => { tap(); router.replace({ pathname: '/olole/[slug]', params: { slug: group.slug } }); }} accessibilityRole="button"
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 48, borderRadius: Radius.pill, backgroundColor: '#fff', opacity: pressed ? 0.8 : 1 })}>
          <Text style={{ color: '#0A0A0B', fontWeight: '700', fontSize: 15.5 }}>{tr('Eeg ololaha', 'See the campaign')}</Text>
          <Icon name="arrow" size={17} color="#0A0A0B" width={2} />
        </Pressable>
      </View>
    </View>
  );
}
