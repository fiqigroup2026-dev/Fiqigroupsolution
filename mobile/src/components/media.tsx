/**
 * Photos and clips of a news post, swiped one by one like a social feed:
 * a counter in the corner, dots underneath.
 *
 * A clip never plays (or downloads) until someone taps it — mobile data is
 * dear for many of our people. Then it plays with the phone's own controls,
 * full screen available.
 */
import { Image } from 'expo-image';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useState } from 'react';
import { type LayoutChangeEvent, Pressable, ScrollView, Text, View } from 'react-native';

import { Radius } from '@/constants/theme';
import { clipFile, publicFile } from '@/lib/api';
import { tr } from '@/lib/i18n';
import { Icon } from '@/ui/icon';
import { tap, useTheme } from '@/ui/kit';

export type Media = { kind: 'photo' | 'clip'; path: string };

/** Photos first (a picture is the most inviting first look), then the clips. */
export const mediaOf = (u: { photos?: string[] | null; videos?: string[] | null }): Media[] => [
  ...(u.photos || []).map((path) => ({ kind: 'photo' as const, path })),
  ...(u.videos || []).map((path) => ({ kind: 'clip' as const, path })),
];

export function MediaCarousel({ items, ratio = 4 / 5, onPress }: { items: Media[]; ratio?: number; onPress?: () => void }) {
  const t = useTheme();
  const [w, setW] = useState(0);
  const [i, setI] = useState(0);
  if (!items.length) return null;
  const onLayout = (e: LayoutChangeEvent) => setW(Math.round(e.nativeEvent.layout.width));
  const h = w ? w / ratio : undefined;
  return (
    <View style={{ gap: 8 }}>
      <View onLayout={onLayout} style={{ borderRadius: Radius.lg, overflow: 'hidden', backgroundColor: t.surface2, aspectRatio: ratio }}>
        {w ? (
          <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} scrollEnabled={items.length > 1}
            onMomentumScrollEnd={(e) => setI(Math.round(e.nativeEvent.contentOffset.x / w))}>
            {items.map((m) => (
              <View key={m.path} style={{ width: w, height: h }}>
                {m.kind === 'clip' ? <Clip path={m.path} /> : (
                  <Pressable onPress={onPress} disabled={!onPress} accessibilityRole="button" accessibilityLabel={onPress ? tr('Sawir — fur mashruuca', 'Photo — open the project') : tr('Sawir', 'Photo')} style={{ flex: 1 }}>
                    <Image accessibilityLabel={tr('Sawir warka', 'News photo')} source={{ uri: publicFile(m.path)! }} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={200} recyclingKey={m.path} />
                  </Pressable>
                )}
              </View>
            ))}
          </ScrollView>
        ) : null}
        {items.length > 1 ? (
          <View pointerEvents="none" style={{ position: 'absolute', top: 10, right: 10, paddingHorizontal: 9, paddingVertical: 4, borderRadius: Radius.pill, backgroundColor: 'rgba(0,0,0,0.55)' }}>
            <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '600', fontVariant: ['tabular-nums'] }}>{i + 1}/{items.length}</Text>
          </View>
        ) : null}
      </View>
      {items.length > 1 ? (
        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 5 }}>
          {items.map((m, k) => <View key={m.path} style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: k === i ? t.ink : t.surface3 }} />)}
        </View>
      ) : null}
    </View>
  );
}

/** A clip: a quiet dark tile with a play button until tapped. */
export function Clip({ path }: { path: string }) {
  const [on, setOn] = useState(false);
  if (on) return <Player uri={clipFile(path)} />;
  return (
    <Pressable onPress={() => { tap(); setOn(true); }} accessibilityRole="button" accessibilityLabel={tr('Daawo muuqaalka', 'Play the clip')}
      style={({ pressed }) => ({ flex: 1, backgroundColor: '#111113', alignItems: 'center', justifyContent: 'center', gap: 12, opacity: pressed ? 0.85 : 1 })}>
      <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: 'rgba(255,255,255,0.16)', alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="play" size={28} color="#FFFFFF" width={2} />
      </View>
      <Text style={{ color: 'rgba(255,255,255,0.8)', fontSize: 13.5, fontWeight: '600' }}>{tr('Daawo muuqaalka', 'Play the clip')}</Text>
    </Pressable>
  );
}

function Player({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (p) => { p.loop = false; p.play(); });
  return <VideoView player={player} style={{ width: '100%', height: '100%', backgroundColor: '#000' }} contentFit="contain" nativeControls fullscreenOptions={{ enable: true }} />;
}
