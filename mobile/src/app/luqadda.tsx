/** Luqadda · Language — Somali or English for the app's screens (server messages stay in Somali). */
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { Radius } from '@/constants/theme';
import { type Lang, useLang } from '@/lib/i18n';
import { Icon } from '@/ui/icon';
import { Screen, tap, Txt, useTheme } from '@/ui/kit';

const OPTIONS: [Lang, string, string][] = [
  ['so', 'Soomaali', 'Luqadda ururka — default'],
  ['en', 'English', 'For the diaspora and young readers'],
];

export default function Language() {
  const t = useTheme();
  const { lang, setLang, tr } = useLang();
  return (
    <Screen>
      <View style={{ gap: 6 }}>
        <Txt v="h1">{tr('Luqadda', 'Language')}</Txt>
        <Txt>{tr('Dooro luqadda app-ka. Fariimaha nidaamka qaarkood (rasiidyada, khaladaadka server-ka) waxay ahaanayaan Soomaali.', 'Choose the app’s language. A few system messages (receipts, server errors) stay in Somali.')}</Txt>
      </View>
      <View style={{ gap: 8 }}>
        {OPTIONS.map(([code, name, sub]) => {
          const on = code === lang;
          return (
            <Pressable key={code} accessibilityRole="radio" aria-checked={on} accessibilityLabel={name}
              onPress={() => { tap('medium'); setLang(code); setTimeout(() => router.back(), 250); }}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: Radius.lg, backgroundColor: on ? t.ink : t.surface2, opacity: pressed ? 0.7 : 1 })}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 17, fontWeight: '700', color: on ? '#fff' : t.ink }}>{name}</Text>
                <Text style={{ fontSize: 13.5, color: on ? 'rgba(255,255,255,0.75)' : t.muted }}>{sub}</Text>
              </View>
              {on ? <Icon name="check" size={20} color="#fff" width={2.2} /> : null}
            </Pressable>
          );
        })}
      </View>
    </Screen>
  );
}
