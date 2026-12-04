/** The staff workspace — only for active maamule / xisaabiye / guddi accounts (checked again by the database). */
import { Redirect, Stack } from 'expo-router';
import { Linking } from 'react-native';

import { SITE } from '@/lib/config';
import { DeskProvider } from '@/lib/desk';
import { tr } from '@/lib/i18n';
import { can, useSession } from '@/lib/session';
import { Button, Empty, Screen, useTheme } from '@/ui/kit';

/** The roles that move or approve money: the database accepts their changes only after the second step (mfa_ok). */
const NEEDS_TWO_STEP = ['maamule', 'xisaabiye', 'guddi'];

export default function StaffLayout() {
  const t = useTheme();
  const { ready, session, needsCode, profile, factorId } = useSession();
  if (!ready) return null;
  if (!session || needsCode || !can.staff(profile)) return <Redirect href="/soo-gal" />;
  // No authenticator yet: say so up front, instead of every approval failing later.
  if (NEEDS_TWO_STEP.includes(profile!.role) && !factorId) {
    return (
      <Screen top>
        <Empty icon="lock" title={tr('Marka hore shid laba-tallaabada', 'Turn on two-step sign-in first')}
          text={tr('Doorkaagu wuxuu maareeyaa ama ansixiyaa lacagta bulshada, sidaas darteed waxaa loo baahan yahay kood ka yimaada abka xaqiijinta. Ka shid portalka (Dejinta → Amniga), kadibna mar kale soo gal.',
            'Your role moves or approves the community’s money, so a code from an authenticator app is needed. Turn it on in the portal (Dejinta → Amniga), then sign in again.')}>
          <Button title={tr('Ka fur portalka', 'Open the portal')} icon="lock" onPress={() => Linking.openURL(`${SITE}/maamulka.html#dejinta`)} />
        </Empty>
      </Screen>
    );
  }
  return (
    <DeskProvider>
      <Stack screenOptions={{ headerTintColor: t.ink, headerTitleStyle: { fontWeight: '600', color: t.ink }, headerShadowVisible: false,
        headerStyle: { backgroundColor: t.bg }, contentStyle: { backgroundColor: t.bg }, headerBackButtonDisplayMode: 'minimal' }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="thread/[id]" options={{ title: 'Wada-hadal' }} />
      </Stack>
    </DeskProvider>
  );
}
