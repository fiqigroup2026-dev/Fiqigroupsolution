import { DarkTheme, DefaultTheme, Stack, ThemeProvider, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef } from 'react';

import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { AppearanceKey, AppearanceProvider } from '@/lib/appearance';
import { callsAvailable, setupCalls, watchIncoming } from '@/lib/calls';
import { CountryProvider, useCountry } from '@/lib/country';
import { LangKey, LangProvider, tr } from '@/lib/i18n';
import { getPref } from '@/lib/prefs';
import { installErrorReporting, setScreen } from '@/lib/report-errors';
import { NotificationRouter, PushAccountSync, setupNotifications } from '@/lib/push';
import { can, SessionProvider, useSession } from '@/lib/session';
import { StaffLock } from '@/lib/staff-lock';
import { useTheme } from '@/ui/kit';
import { ToastProvider } from '@/ui/toast';

SplashScreen.preventAutoHideAsync().catch(() => {});
setupCalls();
setupNotifications();

/** Notifications: open the screen a tap points to; keep this phone linked to whoever is signed in. */
function Notifications() {
  const { session } = useSession();
  const { code } = useCountry();
  return <><NotificationRouter /><PushAccountSync userId={session?.user.id ?? null} country={code} /></>;
}

/**
 * Where the app opens, once per launch:
 *   staff (signed in, verified)  → the staff workspace
 *   staff still needing the code → the code screen
 *   first launch, no account     → the short introduction
 *   everyone else                → the public app
 */
function LaunchRouter() {
  const { ready, session, profile, needsCode } = useSession();
  const segments = useSegments();
  const router = useRouter();
  const done = useRef(false);
  useEffect(() => {
    if (!ready || done.current) return;
    done.current = true;
    const at = segments[0] as string | undefined;
    if (at && at !== '(tabs)') return; // opened on a deep link — respect it
    if (session && needsCode) router.replace('/soo-gal');
    else if (can.staff(profile)) router.replace('/maamul');
    else if (!session && !getPref('onboarded', false)) router.push('/ku-soo-dhawoow');
  }, [ready, session, profile, needsCode, segments, router]);
  return null;
}

/** Rings: when a call for me starts anywhere, open the call screen (only in builds that can take calls). */
function IncomingCalls() {
  const { session, profile, needsCode } = useSession();
  const router = useRouter();
  const segments = useSegments();
  const onCall = useRef(false);
  const here = (segments[0] as string | undefined) === 'wac';
  useEffect(() => { onCall.current = here; }, [here]);
  useEffect(() => {
    if (!session || !profile || needsCode || !callsAvailable()) return;
    return watchIncoming(profile.id, can.staff(profile), (row) => {
      if (onCall.current) return; // already on a call: the other side sees it as unanswered
      router.push({ pathname: '/wac/[id]', params: { id: row.id, incoming: '1' } });
    });
  }, [session, profile, needsCode, router]);
  return null;
}

installErrorReporting();

export default function RootLayout() {
  return <AppearanceProvider><Root /></AppearanceProvider>;
}

function Root() {
  const t = useTheme();
  // The phone's own font: nothing to load before showing the app.
  useEffect(() => { SplashScreen.hideAsync().catch(() => {}); }, []);
  // Which screen an error happened on (the route pattern, never its values).
  const segments = useSegments();
  useEffect(() => { setScreen(segments.join('/')); }, [segments]);

  const nav = t.dark ? DarkTheme : DefaultTheme;
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ThemeProvider value={{ ...nav, colors: { ...nav.colors, background: t.bg, card: t.bg, text: t.ink, border: t.line2, primary: t.pri } }}>
        <SessionProvider>
          <LangProvider>
          <CountryProvider>
          <ToastProvider>
            <StatusBar style={t.dark ? 'light' : 'dark'} />
            <LaunchRouter />
            <IncomingCalls />
            <Notifications />
            <LangKey>
            <AppearanceKey>
            <AppStack />
            <StaffLock />
            </AppearanceKey>
            </LangKey>
          </ToastProvider>
          </CountryProvider>
          </LangProvider>
        </SessionProvider>
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}

/** The screens. Its own component, so the titles are worked out again when the language changes (LangKey remounts it). */
function AppStack() {
  const t = useTheme();
  return (
    <Stack screenOptions={{
      headerTintColor: t.ink, headerTitleStyle: { fontWeight: '600', color: t.ink }, headerShadowVisible: false,
      headerStyle: { backgroundColor: t.bg }, contentStyle: { backgroundColor: t.bg }, headerBackButtonDisplayMode: 'minimal',
    }}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="maamul" options={{ headerShown: false, animation: 'fade' }} />
      <Stack.Screen name="ku-soo-dhawoow" options={{ headerShown: false, presentation: 'fullScreenModal', animation: 'fade' }} />
      <Stack.Screen name="soo-gal" options={{ title: tr('Soo gal', 'Sign in'), presentation: 'modal' }} />
      <Stack.Screen name="olole/[slug]" options={{ headerShown: false }} />
      <Stack.Screen name="bixi/[slug]" options={{ presentation: 'modal', title: tr('Tabaruc', 'Give') }} />
      <Stack.Screen name="rasiid/[token]" options={{ title: tr('Rasiid', 'Receipt') }} />
      <Stack.Screen name="caawimaad" options={{ title: tr('Codso caawimaad', 'Ask for help') }} />
      <Stack.Screen name="zakat" options={{ title: tr('Xisaabiyaha zakada', 'Zakat calculator') }} />
      <Stack.Screen name="mutadawac" options={{ title: tr('Noqo mutadawac', 'Volunteer') }} />
      <Stack.Screen name="dalka" options={{ title: tr('Dalkaaga', 'Your country'), presentation: 'modal' }} />
      <Stack.Screen name="sheeko" options={{ headerShown: false, presentation: 'fullScreenModal', animation: 'fade' }} />
      <Stack.Screen name="saamayn" options={{ title: tr('Saamaynta', 'Impact') }} />
      <Stack.Screen name="bayaan" options={{ title: tr('Bayaanka deeqaha', 'Giving statement') }} />
      <Stack.Screen name="ogeysiisyada" options={{ title: tr('Ogeysiisyada', 'Notifications') }} />
      <Stack.Screen name="munaasabado" options={{ title: tr('Munaasabadaha', 'Events') }} />
      <Stack.Screen name="munaasabad/[id]" options={{ title: '' }} />
      <Stack.Screen name="wadaag/[slug]" options={{ title: '', presentation: 'modal' }} />
      <Stack.Screen name="luqadda" options={{ title: tr('Luqadda iyo muuqaalka', 'Language and appearance'), presentation: 'modal' }} />
      <Stack.Screen name="akoonkayga" options={{ title: '' }} />
      <Stack.Screen name="qorshe" options={{ title: '' }} />
      <Stack.Screen name="raadi" options={{ title: '', animation: 'fade' }} />
      <Stack.Screen name="portal/codsi/[id]" options={{ title: 'Codsi' }} />
      <Stack.Screen name="portal/kharash/[id]" options={{ presentation: 'modal', title: 'Go’aanka kharashka' }} />
      <Stack.Screen name="portal/war" options={{ presentation: 'modal', title: 'War cusub' }} />
      <Stack.Screen name="kayd" options={{ title: '' }} />
      <Stack.Screen name="xisaab" options={{ title: '' }} />
      <Stack.Screen name="horumarka" options={{ title: '' }} />
      <Stack.Screen name="khayr30" options={{ title: '' }} />
      <Stack.Screen name="ururi" options={{ title: '', presentation: 'modal' }} />
      <Stack.Screen name="ururiye/[slug]" options={{ title: '' }} />
      <Stack.Screen name="ogeysiis-cusub" options={{ title: '', presentation: 'modal' }} />
      <Stack.Screen name="xiriir" options={{ title: '' }} />
      <Stack.Screen name="war/[id]" options={{ title: '' }} />
      <Stack.Screen name="boggayga" options={{ title: '' }} />
      <Stack.Screen name="khariidad" options={{ title: '' }} />
      <Stack.Screen name="tobanka" options={{ title: '' }} />
      <Stack.Screen name="qurbaan" options={{ title: '' }} />
      <Stack.Screen name="chat/[id]" options={{ headerShown: false }} />
      <Stack.Screen name="koox/[id]" options={{ title: tr('Kooxda', 'Group') }} />
      <Stack.Screen name="koox/cusub" options={{ title: tr('Koox cusub', 'New group'), presentation: 'modal' }} />
      <Stack.Screen name="fariin-cusub" options={{ title: tr('Dooro qof', 'Choose a person') }} />
      <Stack.Screen name="wicitaannada" options={{ title: tr('Wicitaannada', 'Calls') }} />
      <Stack.Screen name="kooxo" options={{ title: tr('Kooxaha', 'Groups') }} />
      <Stack.Screen name="wac/[id]" options={{ headerShown: false, presentation: 'fullScreenModal', animation: 'fade', gestureEnabled: false }} />
    </Stack>
  );
}
