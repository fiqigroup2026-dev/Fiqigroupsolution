/**
 * Khariidadda caddaynta — where the work is, on a map (charity: water's
 * strongest trust feature): every proof and news post staff sent with GPS
 * from the field, and every well in the public register. Drawn on the phone
 * from the country outlines the app already carries (assets/geo) — no maps
 * service, no key, works on slow data. Tap a point to see what it is.
 */
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { type LayoutChangeEvent, Linking, Pressable, Text, View } from 'react-native';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';

import { Radius, type Palette } from '@/constants/theme';
import { getMapPoints, type MapPoint, useLoad } from '@/lib/api';
import { ago } from '@/lib/format';
import { tr } from '@/lib/i18n';
import type { Shapes } from '@/lib/geo';
import { Button, Empty, Screen, Skeleton, tap, Txt, useTheme } from '@/ui/kit';

type Box = [number, number, number, number]; // lon0, lat0, lon1, lat1
const HORN: Box = [40, -2, 52, 12.5];

function fit(points: MapPoint[]): Box {
  if (!points.length) return HORN;
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of points) { x0 = Math.min(x0, p.lon); x1 = Math.max(x1, p.lon); y0 = Math.min(y0, p.lat); y1 = Math.max(y1, p.lat); }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const w = Math.max(6, (x1 - x0) * 1.3), h = Math.max(6, (y1 - y0) * 1.3);
  return [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2];
}

/** Points and land, in light or dark: proof is the strongest mark, a well is a ring. */
const mapColors = (t: Palette & { dark: boolean }) => ({
  proof: t.ink, news: t.muted, well: t.bg,
  sea: t.dark ? '#0A0A0B' : '#EEF1F4', served: t.dark ? '#2B2B2F' : '#FFFFFF', other: t.dark ? '#1E1E21' : '#F7F7F8', border: t.dark ? '#3F3F46' : '#C9CDD3',
});

export default function ProofMap() {
  const t = useTheme();
  const COLOR = mapColors(t);
  const { data, loading } = useLoad(getMapPoints, [], 'khariidad', ['wells', 'updates', 'campaigns']);
  const [w, setW] = useState(0);
  const [sel, setSel] = useState<MapPoint | null>(null);
  const [kind, setKind] = useState<'all' | MapPoint['kind']>('all');
  const points = useMemo(() => (data || []).filter((p) => kind === 'all' || p.kind === kind), [data, kind]);
  const box = useMemo(() => fit(points), [points]);
  const shapes = useMemo(() => require('@/assets/geo/countries.json') as Shapes, []);

  // equirectangular, corrected for latitude so the map isn't stretched
  const k = Math.cos((((box[1] + box[3]) / 2) * Math.PI) / 180);
  const spanX = (box[2] - box[0]) * k, spanY = box[3] - box[1];
  const h = w ? Math.min(w * 1.2, (w * spanY) / spanX) : 0;
  const sx = (lon: number) => ((lon - box[0]) * k / spanX) * w;
  const sy = (lat: number) => ((box[3] - lat) / spanY) * h;
  const paths = useMemo(() => {
    if (!w) return [] as { d: string; served: boolean }[];
    const out: { d: string; served: boolean }[] = [];
    const draw = (polys: number[][][], served: boolean) => {
      for (const poly of polys) {
        let d = '';
        for (const r of poly) {
          let rx0 = Infinity, rx1 = -Infinity, ry0 = Infinity, ry1 = -Infinity;
          for (let i = 0; i < r.length; i += 2) { rx0 = Math.min(rx0, r[i]); rx1 = Math.max(rx1, r[i]); ry0 = Math.min(ry0, r[i + 1]); ry1 = Math.max(ry1, r[i + 1]); }
          if (rx1 < box[0] || rx0 > box[2] || ry1 < box[1] || ry0 > box[3]) continue;
          for (let i = 0; i < r.length; i += 2) d += `${i ? 'L' : 'M'}${sx(r[i]).toFixed(1)} ${sy(r[i + 1]).toFixed(1)}`;
          d += 'Z';
        }
        if (d) out.push({ d, served });
      }
    };
    draw(shapes.other as number[][][], false);
    for (const c of Object.values(shapes.served)) draw(c.polys as number[][][], true);
    return out;
  }, [w, box, shapes]); // eslint-disable-line react-hooks/exhaustive-deps -- sx/sy derive from w and box

  const counts = { proof: 0, news: 0, well: 0 };
  for (const p of data || []) counts[p.kind]++;
  const onLayout = (e: LayoutChangeEvent) => setW(Math.round(e.nativeEvent.layout.width));

  return (
    <Screen>
      <View style={{ gap: 4 }}>
        <Txt v="h1">{tr('Khariidadda caddaynta', 'The proof map')}</Txt>
        <Text style={{ fontSize: 15, lineHeight: 22, color: t.muted }}>{tr('Meel kasta oo shaqo laga qabtay — caddaymaha GPS-ka leh iyo ceelasha diiwaanka. Riix dhibic.', 'Every place work was done — proofs with GPS and the wells register. Tap a point.')}</Text>
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {([['all', tr('Dhammaan', 'All'), (data || []).length], ['proof', tr('Caddayn', 'Proof'), counts.proof], ['news', tr('War', 'News'), counts.news], ['well', tr('Ceelal', 'Wells'), counts.well]] as const).map(([v, l, n]) => (
          <Pressable key={v} onPress={() => { tap(); setKind(v); setSel(null); }} accessibilityRole="radio" aria-checked={kind === v}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, paddingHorizontal: 13, borderRadius: Radius.pill, backgroundColor: kind === v ? t.ink : t.surface2 }}>
            <Text style={{ fontSize: 13.5, fontWeight: '600', color: kind === v ? t.onPri : t.ink }}>{l} · {n}</Text>
          </Pressable>
        ))}
      </View>

      {loading ? <Skeleton h={360} r={Radius.xl} /> : (
        <View onLayout={onLayout} style={{ borderRadius: Radius.xl, overflow: 'hidden', backgroundColor: COLOR.sea }}
          accessible accessibilityRole="image" accessibilityLabel={tr(`Khariidad: ${counts.proof} caddayn, ${counts.news} war, ${counts.well} ceel`, `Map: ${counts.proof} proofs, ${counts.news} news posts, ${counts.well} wells`)}>
          {w ? (
            <Svg width={w} height={h}>
              <Rect x={0} y={0} width={w} height={h} fill={COLOR.sea} />
              <G>{paths.map((p, i) => <Path key={i} d={p.d} fill={p.served ? COLOR.served : COLOR.other} stroke={COLOR.border} strokeWidth={0.8} />)}</G>
              {points.map((p) => {
                const on = sel?.id === p.id;
                return (
                  <G key={p.id} onPress={() => { tap(); setSel(p); }}>
                    <Circle cx={sx(p.lon)} cy={sy(p.lat)} r={on ? 10 : 7} fill={COLOR[p.kind]} stroke={p.kind === 'well' ? t.ink : t.bg} strokeWidth={2} />
                    <Circle cx={sx(p.lon)} cy={sy(p.lat)} r={16} fill="transparent" />
                  </G>
                );
              })}
            </Svg>
          ) : <View style={{ height: 300 }} />}
        </View>
      )}

      <View style={{ flexDirection: 'row', gap: 16, flexWrap: 'wrap' }}>
        <Legend fill={COLOR.proof} label={tr('Caddayn: shaqo la dhammeeyay', 'Proof: work completed')} />
        <Legend fill={COLOR.news} label={tr('War horumar', 'Progress news')} />
        <Legend fill={COLOR.well} ring label={tr('Ceel (diiwaanka)', 'Well (register)')} />
      </View>

      {sel ? (
        <View style={{ gap: 10, padding: 16, borderRadius: Radius.xl, backgroundColor: t.surface2 }}>
          <Text style={{ fontSize: 12.5, fontWeight: '700', color: t.muted }}>{sel.kind === 'proof' ? tr('CADDAYN', 'PROOF') : sel.kind === 'news' ? tr('WAR', 'NEWS') : tr('CEEL', 'WELL')}{sel.at ? ` · ${ago(sel.at)}` : ''}</Text>
          <Text style={{ fontSize: 17, lineHeight: 23, fontWeight: '600', color: t.ink }}>{sel.title}</Text>
          {sel.sub ? <Text style={{ fontSize: 14, color: t.muted }}>{sel.sub}</Text> : null}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {sel.kind !== 'well' ? <Button title={tr('Eeg warka', 'See the news')} small full={false} style={{ flex: 1 }} onPress={() => router.push({ pathname: '/war/[id]', params: { id: sel.id.slice(1) } })} /> : null}
            <Button title={tr('Khariidad dhab ah', 'Full map')} kind="secondary" icon="ext" small full={false} style={{ flex: 1 }}
              onPress={() => Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${sel.lat},${sel.lon}`)} />
          </View>
        </View>
      ) : null}

      {!loading && !(data || []).length ? (
        <Empty icon="pin" title={tr('Weli dhibic ma jirto', 'No points yet')}
          text={tr('Marka shaqaaluhu war ama caddayn GPS leh ka soo diraan goobta, ama ceel la diiwaan geliyo, halkan ayay ka muuqanayaan.', 'When staff send news or proof with GPS from the site, or a well is registered, it appears here.')} />
      ) : null}
    </Screen>
  );
}

function Legend({ fill, label, ring }: { fill: string; label: string; ring?: boolean }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: fill, borderWidth: ring ? 2 : 0, borderColor: t.ink }} />
      <Text style={{ fontSize: 12.5, color: t.ink2 }}>{label}</Text>
    </View>
  );
}
