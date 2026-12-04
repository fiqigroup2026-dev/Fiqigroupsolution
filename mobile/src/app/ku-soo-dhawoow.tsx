/**
 * First launch — four pages you take part in, not just read (like
 * Headspace's breathing intro):
 *   1  Welcome     the photo slowly zooms (Ken Burns); logo and headline rise in
 *   2  Community   three photos fan out as the page arrives
 *   3  Trust       tap "Tijaabi" and watch an example $25 gift travel:
 *                  received → receipt → two approvals → spent on the well
 *   4  You         choices appear one by one; tap what brought you here
 * Motion is eased (never bouncy), tied to the page you're on, and turned
 * off when the phone asks for reduced motion.
 */
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, Text, useWindowDimensions, View, type ViewStyle } from 'react-native';
import Animated, {
  Easing, Extrapolation, interpolate, type SharedValue, useAnimatedScrollHandler, useAnimatedStyle, useReducedMotion, useSharedValue,
  withDelay, withRepeat, withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { setPref } from '@/lib/prefs';
import { tr } from '@/lib/i18n';
import { Icon, type IconName } from '@/ui/icon';
import { Button, Progress, tap, useTheme } from '@/ui/kit';

const PAGES = 4;
const WANTS = (): [string, IconName, string][] => [
  ['deeq', 'heart', tr('Bixi deeq', 'Give')],
  ['caawimaad', 'hand', tr('Codso caawimaad', 'Ask for help')],
  ['mutadawac', 'people', tr('Noqo mutadawac', 'Volunteer')],
  ['wada', 'chat', tr('Kooxaha wada-hadalka', 'Chat groups')],
  ['war', 'bell', tr('La soco warka', 'Follow the news')],
  ['zakat', 'calc', tr('Xisaabi zakada', 'Work out my zakat')],
];

export default function Welcome() {
  const t = useTheme();
  const { width, height } = useWindowDimensions();
  const ins = useSafeAreaInsets();
  const ref = useRef<React.ComponentRef<typeof Animated.ScrollView>>(null);
  const x = useSharedValue(0);
  const [i, setI] = useState(0);
  const [wants, setWants] = useState<string[]>([]);
  const onScroll = useAnimatedScrollHandler((e) => { x.set(e.contentOffset.x); });
  const last = PAGES - 1;

  const goTo = (n: number) => { ref.current?.scrollTo({ x: n * width, animated: true }); if (Platform.OS === 'web') { tap(); setI(n); } };
  const settle = (off: number) => { const n = Math.round(off / width); if (n !== i) { tap(); setI(n); } };
  const finish = (skip = false) => {
    tap('success');
    setPref('onboarded', true);
    if (!skip) setPref('interests', wants);
    router.replace('/');
    if (!skip && wants.length === 1 && wants[0] === 'caawimaad') setTimeout(() => router.push('/caawimaad'), 350);
    else if (!skip && wants.length === 1 && wants[0] === 'mutadawac') setTimeout(() => router.push('/mutadawac'), 350);
  };
  const pageH = height - ins.bottom - 116;

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Animated.ScrollView ref={ref} horizontal pagingEnabled showsHorizontalScrollIndicator={false} bounces={false}
        onScroll={onScroll} scrollEventThrottle={16} onMomentumScrollEnd={(e) => settle(e.nativeEvent.contentOffset.x)}>
        <PageWelcome width={width} height={pageH} top={ins.top} active={i === 0} />
        <PageCommunity width={width} height={pageH} top={ins.top} active={i === 1} />
        <PageTrust width={width} height={pageH} top={ins.top} active={i === 2} />
        <PageYou width={width} height={pageH} top={ins.top} active={i === 3} wants={wants}
          toggle={(k) => { tap(); setWants((l) => (l.includes(k) ? l.filter((v) => v !== k) : [...l, k])); }} />
      </Animated.ScrollView>

      {i < last ? (
        <Pressable onPress={() => finish(true)} hitSlop={12} accessibilityRole="button"
          style={({ pressed }) => ({ position: 'absolute', top: ins.top + 10, right: 16, paddingHorizontal: 14, height: 34, borderRadius: 17, justifyContent: 'center',
            backgroundColor: i < 2 ? 'rgba(0,0,0,0.35)' : t.surface2, opacity: pressed ? 0.6 : 1 })}>
          <Text style={{ fontSize: 14, fontWeight: '600', color: i < 2 ? '#FFFFFF' : t.ink2 }}>{tr('Ka bood', 'Skip')}</Text>
        </Pressable>
      ) : null}

      <View style={{ paddingHorizontal: 24, paddingBottom: ins.bottom + 16, paddingTop: 8, gap: 16, width: '100%', maxWidth: 560, alignSelf: 'center' }}>
        <View style={{ flexDirection: 'row', gap: 6, justifyContent: 'center' }} accessibilityLabel={`Bogga ${i + 1} ee ${PAGES}`}>
          {Array.from({ length: PAGES }, (_, k) => <Dot key={k} k={k} x={x} width={width} />)}
        </View>
        <Button title={i < last ? tr('Sii wad', 'Continue') : tr('Bilow', 'Start')} haptic="medium" onPress={() => (i < last ? goTo(i + 1) : finish())} />
      </View>
    </View>
  );
}

/* ---------------------------------------------------------------- motion */
/** Fades and rises into place when `show` turns on (after `delay` ms). */
function Reveal({ show, delay = 0, dy = 16, children, style }: { show: boolean; delay?: number; dy?: number; children: ReactNode; style?: ViewStyle }) {
  const reduce = useReducedMotion();
  const v = useSharedValue(0);
  useEffect(() => {
    if (reduce) { v.set(show ? 1 : 0); return; }
    v.set(show ? withDelay(delay, withTiming(1, { duration: 520, easing: Easing.out(Easing.cubic) })) : withTiming(0, { duration: 150 }));
  }, [show, delay, reduce, v]);
  const st = useAnimatedStyle(() => ({ opacity: v.get(), transform: [{ translateY: (1 - v.get()) * dy }] }));
  return <Animated.View style={[st, style]}>{children}</Animated.View>;
}

/** A photograph that slowly zooms in and out (Ken Burns). */
function Drift({ src, style }: { src: number; style?: ViewStyle }) {
  const reduce = useReducedMotion();
  const s = useSharedValue(1);
  useEffect(() => {
    if (reduce) return;
    s.set(withRepeat(withTiming(1.12, { duration: 14000, easing: Easing.inOut(Easing.quad) }), -1, true));
  }, [reduce, s]);
  const st = useAnimatedStyle(() => ({ transform: [{ scale: s.get() }] }));
  return (
    <View style={[{ overflow: 'hidden' }, style]}>
      <Animated.View style={[{ width: '100%', height: '100%' }, st]}>
        <Image source={src} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={250} />
      </Animated.View>
    </View>
  );
}

/** A slow, gentle pulse that invites a tap; stops when `on` turns off. */
function Breathe({ on, children }: { on: boolean; children: ReactNode }) {
  const reduce = useReducedMotion();
  const s = useSharedValue(1);
  useEffect(() => {
    s.set(on && !reduce ? withDelay(1200, withRepeat(withTiming(1.05, { duration: 900, easing: Easing.inOut(Easing.quad) }), -1, true)) : withTiming(1, { duration: 150 }));
  }, [on, reduce, s]);
  const st = useAnimatedStyle(() => ({ transform: [{ scale: s.get() }] }));
  return <Animated.View style={[{ alignSelf: 'flex-start' }, st]}>{children}</Animated.View>;
}

function Credit({ children }: { children: string }) {
  return <Text style={{ position: 'absolute', left: 14, bottom: 34, fontSize: 11, color: 'rgba(255,255,255,0.85)', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 4 }}>{children}</Text>;
}

/** The lower half of a photo page: a white sheet with rounded top corners. */
function Sheet({ children }: { children: ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ flex: 1, marginTop: -24, backgroundColor: t.bg, borderTopLeftRadius: 26, borderTopRightRadius: 26, paddingHorizontal: 24, paddingTop: 26, gap: 10 }}>
      {children}
    </View>
  );
}

function Title({ children }: { children: string }) {
  const t = useTheme();
  return <Text style={{ fontSize: 30, lineHeight: 36, fontWeight: '700', letterSpacing: -0.6, color: t.ink }}>{children}</Text>;
}
function Lead({ children }: { children: string }) {
  const t = useTheme();
  return <Text style={{ fontSize: 16.5, lineHeight: 24, color: t.ink2 }}>{children}</Text>;
}

/* ----------------------------------------------------------------- pages */
type PageProps = { width: number; height: number; top: number; active: boolean };

function PageWelcome({ width, height, active }: PageProps) {
  const t = useTheme();
  return (
    <View style={{ width, height }}>
      <View style={{ height: height * 0.58 }}>
        <Drift src={require('@/assets/images/photos/acacia-dusk.webp')} style={{ flex: 1 }} />
        <Credit>Geed qudhac ah, Tanzania · Sawir: John Storr (PD)</Credit>
      </View>
      <Sheet>
        <Reveal show={active} delay={100}>
          <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: t.surface2, alignItems: 'center', justifyContent: 'center', marginBottom: 6 }}>
            <Image accessibilityLabel="Fiqi Group" source={require('@/assets/images/mark.png')} style={{ width: 38, height: 38 }} contentFit="contain" />
          </View>
        </Reveal>
        <Reveal show={active} delay={250}><Title>{tr('Ku soo dhawoow Fiqi Group', 'Welcome to Fiqi Group')}</Title></Reveal>
        <Reveal show={active} delay={420}><Lead>{tr('Garasho dhaqan iyo guri nabaddeed — bulsho ku dhisan wadatashi, kalsooni iyo wax-wada-qabsi.', 'Cultural understanding and a home of peace — a community built on consultation, trust and working together.')}</Lead></Reveal>
      </Sheet>
    </View>
  );
}

const STACK = [
  require('@/assets/images/photos/hero.webp'),
  require('@/assets/images/photos/geel-juba.webp'),
  require('@/assets/images/photos/tooxin-xeeb.webp'),
];

function PageCommunity({ width, height, top, active }: PageProps) {
  const reduce = useReducedMotion();
  const f = useSharedValue(0);
  useEffect(() => {
    f.set(reduce ? (active ? 1 : 0) : withDelay(active ? 120 : 0, withTiming(active ? 1 : 0, { duration: active ? 900 : 200, easing: Easing.out(Easing.cubic) })));
  }, [active, reduce, f]);
  const card = Math.min(width * 0.56, 260);
  return (
    <View style={{ width, height }}>
      <View style={{ height: height * 0.58, backgroundColor: '#0E1A14', alignItems: 'center', justifyContent: 'center', paddingTop: top }}>
        {STACK.map((src, k) => <FanCard key={k} k={k} f={f} src={src} w={card} />)}
        <Credit>Sawirro: Fiqi Group · UN Photo (PD) · A. Shire (PD)</Credit>
      </View>
      <Sheet>
        <Reveal show={active} delay={300}><Title>{tr('Bulsho isku duuban', 'A close-knit community')}</Title></Reveal>
        <Reveal show={active} delay={450}><Lead>{tr('Odayaal, culimo iyo dhallinyaro — waxaan wada dhisnaa nabad, waxaanna wada daryeelnaa kuwa u baahan.', 'Elders, scholars and young people — together we build peace and care for those in need.')}</Lead></Reveal>
      </Sheet>
    </View>
  );
}

function FanCard({ k, f, src, w }: { k: number; f: SharedValue<number>; src: number; w: number }) {
  const side = k - 1; // -1, 0, 1
  const st = useAnimatedStyle(() => ({
    transform: [
      { translateX: side * w * 0.42 * f.get() },
      { translateY: (side === 0 ? -10 : 14) * f.get() },
      { rotate: `${side * 9 * f.get()}deg` },
      { scale: (side === 0 ? 1 : 0.9) + 0.06 * f.get() },
    ],
    opacity: side === 0 ? 1 : 0.4 + 0.6 * f.get(),
  }));
  return (
    <Animated.View style={[{ position: 'absolute', width: w, aspectRatio: 3 / 4, borderRadius: 18, overflow: 'hidden', backgroundColor: '#22332B',
      zIndex: side === 0 ? 3 : 1, shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 14, shadowOffset: { width: 0, height: 8 }, elevation: 8 }, st]}>
      <Image source={src} style={{ width: '100%', height: '100%' }} contentFit="cover" />
    </Animated.View>
  );
}

/** An example gift (clearly marked as one) travels through the four steps. */
function PageTrust({ width, height, top, active }: PageProps) {
  const t = useTheme();
  const [stage, setStage] = useState(0);
  const [amount, setAmount] = useState(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const run = () => {
    timers.current.forEach(clearTimeout);
    tap('medium');
    setStage(1); setAmount(0);
    const t0 = Date.now();
    const tick = () => {
      const k = Math.min(1, (Date.now() - t0) / 700);
      setAmount(Math.round(25 * (1 - Math.pow(1 - k, 3))));
      if (k < 1) timers.current.push(setTimeout(tick, 30));
    };
    tick();
    [2, 3, 4].forEach((s, n) => timers.current.push(setTimeout(() => { tap(); setStage(s); }, 1000 + n * 1000)));
  };
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  useEffect(() => { if (!active) { timers.current.forEach(clearTimeout); const r = setTimeout(() => { setStage(0); setAmount(0); }, 300); return () => clearTimeout(r); } }, [active]);

  const steps: [IconName, string, string][] = [
    ['heart', tr(`Tabaruc ${amount} ayaa la helay`, `A ${amount} gift arrives`), tr('Lacagtu waxay gashaa sanduuqa ololaha', 'The money goes into the campaign’s fund')],
    ['receipt', tr('Rasiid ayaa laguu diray', 'A receipt is sent to you'), tr('Waad hubin kartaa in ay timid', 'You can check that it arrived')],
    ['checkCircle', tr('Laba qof ayaa ansixiyay', 'Two people approved the spending'), tr('Xisaabiye iyo xubin guddi — mid kasta gooni', 'A treasurer and a committee member — each separately')],
    ['water', '$25 → ceelka bulshada', tr('Qof walba wuu arki karaa halka ay tagtay', 'Anyone can see where it went')],
  ];
  return (
    <View style={{ width, height, paddingTop: top + 64, paddingHorizontal: 24, gap: 14 }}>
      <Reveal show={active} delay={80}><Title>{tr('Lacag kasta waa la xisaabtamaa', 'Every shilling is accounted for')}</Title></Reveal>
      <Reveal show={active} delay={200}><Lead>{tr('Tijaabi: eeg sida tabaruc u socdo — tallaabo tallaabo.', 'Try it: see how a gift travels — step by step.')}</Lead></Reveal>
      <View style={{ marginTop: 6, gap: 0 }}>
        {steps.map(([ic, title, sub], n) => {
          const on = stage > n;
          return (
            <View key={ic} style={{ flexDirection: 'row', gap: 14 }}>
              <View style={{ alignItems: 'center' }}>
                <View style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? t.ink : t.surface2 }}>
                  <Icon name={ic} size={19} color={on ? '#FFFFFF' : t.muted} width={1.9} />
                </View>
                {n < steps.length - 1 ? <View style={{ width: 2, flex: 1, minHeight: 22, backgroundColor: stage > n + 1 ? t.ink : t.surface3 }} /> : null}
              </View>
              <Reveal show={active && (stage === 0 || on)} delay={stage === 0 ? 300 + n * 90 : 0} dy={8} style={{ flex: 1, paddingTop: 2, paddingBottom: 14 }}>
                <Text style={{ fontSize: 16, fontWeight: '600', color: on ? t.ink : t.muted, fontVariant: ['tabular-nums'] }}>{title}</Text>
                <Text style={{ fontSize: 13.5, color: t.muted, marginTop: 1 }}>{sub}</Text>
                {n === 3 && on ? <View style={{ marginTop: 8 }}><Progress pct={100} height={5} /></View> : null}
              </Reveal>
            </View>
          );
        })}
      </View>
      <Reveal show={active} delay={500}>
        <Breathe on={active && stage === 0}>
        <Pressable onPress={run} accessibilityRole="button" accessibilityLabel={tr('Tijaabi tusaale tabaruc', 'Try a sample gift')}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', height: 42, paddingHorizontal: 16, borderRadius: 21,
            backgroundColor: t.surface2, opacity: pressed ? 0.7 : 1 })}>
          <Icon name={stage >= 4 ? 'refresh' : 'heart'} size={17} color={t.ink} width={1.9} />
          <Text style={{ fontSize: 15, fontWeight: '600', color: t.ink }}>{stage >= 4 ? tr('Mar kale', 'Again') : tr('Tijaabi: bixi $25', 'Try it: give $25')}</Text>
          <Text style={{ fontSize: 12.5, color: t.muted }}>{tr('tusaale', 'example')}</Text>
        </Pressable>
        </Breathe>
      </Reveal>
    </View>
  );
}

function PageYou({ width, height, top, active, wants, toggle }: PageProps & { wants: string[]; toggle: (k: string) => void }) {
  const t = useTheme();
  return (
    <View style={{ width, height, paddingTop: top + 64, paddingHorizontal: 24, gap: 12 }}>
      <Reveal show={active} delay={80}><Title>{tr('Maxaa ku keenay?', 'What brings you here?')}</Title></Reveal>
      <Reveal show={active} delay={200}><Lead>{tr('Dooro inta ku habboon — app-ka ayaa sidaas kuu habaynaya. Waad beddeli kartaa goor walba.', 'Pick what fits — the app will shape itself around it. You can change this any time.')}</Lead></Reveal>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 8 }}>
        {WANTS().map(([k, ic, label], n) => {
          const on = wants.includes(k);
          return (
            <Reveal key={k} show={active} delay={320 + n * 80} dy={12}>
              <Pressable onPress={() => toggle(k)} accessibilityRole="checkbox" aria-checked={on} accessibilityLabel={label}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 8, height: 46, paddingHorizontal: 16, borderRadius: 23,
                  backgroundColor: on ? t.ink : t.surface2, opacity: pressed ? 0.75 : 1 })}>
                <Icon name={on ? 'check' : ic} size={18} color={on ? '#FFFFFF' : t.ink} width={on ? 2.4 : 1.8} />
                <Text style={{ fontSize: 15.5, fontWeight: '500', color: on ? '#FFFFFF' : t.ink }}>{label}</Text>
              </Pressable>
            </Reveal>
          );
        })}
      </View>
      <Reveal show={active && wants.length > 0} delay={0}>
        <Text style={{ fontSize: 13.5, color: t.muted, marginTop: 6 }}>{tr(`${wants.length} ayaad dooratay · riix “Bilow”`, `${wants.length} chosen · tap “Start”`)}</Text>
      </Reveal>
    </View>
  );
}

function Dot({ k, x, width }: { k: number; x: SharedValue<number>; width: number }) {
  const t = useTheme();
  const st = useAnimatedStyle(() => {
    const on = interpolate(x.get(), [(k - 1) * width, k * width, (k + 1) * width], [0, 1, 0], Extrapolation.CLAMP);
    return { width: 8 + on * 20, opacity: 0.25 + on * 0.75 };
  });
  return <Animated.View style={[{ height: 8, borderRadius: 4, backgroundColor: t.ink }, st]} />;
}
