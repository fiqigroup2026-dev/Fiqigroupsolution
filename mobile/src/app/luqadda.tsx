/**
 * Luqadda iyo muuqaalka · Language and appearance — Somali or English for the app's screens
 * (server messages stay in Somali), and light, dark or the phone's own setting.
 */
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { Radius } from '@/constants/theme';
import { type Appearance, useAppearance } from '@/lib/appearance';
import { type Lang, useLang } from '@/lib/i18n';
import { Icon } from '@/ui/icon';
import { Screen, tap, Txt, useTheme } from '@/ui/kit';

const OPTIONS: [Lang, string, string][] = [
  ['so', 'Soomaali', 'Luqadda ururka — default'],
  ['en', 'English', 'For the diaspora and young readers'],
];

function Choice({ on, name, sub, onPress }: { on: boolean; name: string; sub: string; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable accessibilityRole="radio" aria-checked={on} accessibilityLabel={name} onPress={onPress}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: Radius.lg, backgroundColor: on ? t.ink : t.surface2, opacity: pressed ? 0.7 : 1 })}>
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 17, fontWeight: '700', color: on ? t.onPri : t.ink }}>{name}</Text>
        <Text style={{ fontSize: 13.5, color: on ? t.onPri2 : t.muted }}>{sub}</Text>
      </View>
      {on ? <Icon name="check" size={20} color={t.onPri} width={2.2} /> : null}
    </Pressable>
  );
}

export default function Language() {
  const { lang, setLang, tr } = useLang();
  const { appearance, setAppearance } = useAppearance();
  const LOOKS: [Appearance, string, string][] = [
    ['system', tr('Sida taleefanka', 'Same as the phone'), tr('Iftiin maalintii, mugdi habeenkii — haddii taleefankaagu sidaas yahay', 'Light or dark, following your phone’s setting')],
    ['light', tr('Iftiin', 'Light'), tr('Bog cad, qoraal madow', 'White page, dark text')],
    ['dark', tr('Mugdi', 'Dark'), tr('Bog madow — indhaha ugu nasasho badan habeenkii', 'Dark page — easier on the eyes at night')],
  ];
  return (
    <Screen>
      <View style={{ gap: 6 }}>
        <Txt v="h1">{tr('Luqadda', 'Language')}</Txt>
        <Txt>{tr('Dooro luqadda app-ka. Fariimaha nidaamka qaarkood (rasiidyada, khaladaadka server-ka) waxay ahaanayaan Soomaali.', 'Choose the app’s language. A few system messages (receipts, server errors) stay in Somali.')}</Txt>
      </View>
      <View style={{ gap: 8 }} accessibilityRole="radiogroup">
        {OPTIONS.map(([code, name, sub]) => (
          <Choice key={code} on={code === lang} name={name} sub={sub}
            onPress={() => { tap('medium'); setLang(code); setTimeout(() => router.back(), 250); }} />
        ))}
      </View>

      <View style={{ gap: 6, marginTop: 12 }}>
        <Txt v="h2">{tr('Muuqaalka', 'Appearance')}</Txt>
        <Txt>{tr('Iftiin ama mugdi. Waxaa lagu kaydiyaa taleefankan oo keliya.', 'Light or dark. Kept on this phone only.')}</Txt>
      </View>
      <View style={{ gap: 8 }} accessibilityRole="radiogroup">
        {LOOKS.map(([code, name, sub]) => (
          <Choice key={code} on={code === appearance} name={name} sub={sub}
            onPress={() => { if (code === appearance) return; tap('medium'); setAppearance(code); }} />
        ))}
      </View>
    </Screen>
  );
}
