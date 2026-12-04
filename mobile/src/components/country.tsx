/** The country button in Hoyga's header, and the one-time "use my location?" card. */
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Radius, Space } from '@/constants/theme';
import { flag, locationMessage, nameOf, useCountry } from '@/lib/country';
import { getPref, setPref } from '@/lib/prefs';
import { tr } from '@/lib/i18n';
import { Icon } from '@/ui/icon';
import { Button, tap, Txt, useTheme } from '@/ui/kit';

export function CountryChip() {
  const t = useTheme();
  const { code, settled, countries } = useCountry();
  return (
    <Pressable onPress={() => { tap(); router.push('/dalka'); }} accessibilityRole="button" hitSlop={8}
      accessibilityLabel={settled ? tr(`Dalkaaga: ${nameOf(code, countries)}. Beddel`, `Your country: ${nameOf(code, countries)}. Change`) : tr('Dooro dalkaaga', 'Choose your country')}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 11, height: 36, borderRadius: Radius.pill, backgroundColor: t.surface2, opacity: pressed ? 0.7 : 1 })}>
      {settled ? <Text style={{ fontSize: 16 }}>{flag(code)}</Text> : <Icon name="pin" size={16} color={t.ink} width={1.9} />}
      <Text style={{ fontSize: 14, fontWeight: '600', color: t.ink }}>{settled ? (code || tr('Dal', 'Other')) : tr('Dalka', 'Country')}</Text>
    </Pressable>
  );
}

const ASKED = 'country-asked';

/** Shown on Hoyga until the person has a country (or says "not now" — then again in a week). */
export function CountryPrompt() {
  const t = useTheme();
  const { settled, detect } = useCountry();
  const [hidden, setHidden] = useState(() => Date.now() - getPref<number>(ASKED, 0) < 7 * 24 * 3600e3);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (settled || hidden) return null;
  return (
    <View style={{ gap: 12, padding: Space.lg, borderRadius: Radius.xl, backgroundColor: t.surface2 }}>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
        <Icon name="pin" size={22} color={t.ink} width={1.8} />
        <View style={{ flex: 1, gap: 2 }}>
          <Txt v="label">{tr('Ma ku tusnaa macluumaadka dalkaaga?', 'Show info for your country?')}</Txt>
          <Txt v="small">{tr('Hababka deeqda, lambarrada iyo ololeyaasha meesha aad joogto. Goobtu taleefankaaga kama baxdo.', 'Ways to give, numbers and campaigns where you are. Your location never leaves your phone.')}</Txt>
          {err ? <Txt v="small" color={t.warn}>{err}</Txt> : null}
        </View>
        <Pressable hitSlop={10} accessibilityRole="button" accessibilityLabel={tr('Xir', 'Close')} onPress={() => { setPref(ASKED, Date.now()); setHidden(true); }}>
          <Icon name="x" size={18} color={t.muted} />
        </Pressable>
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button title={tr('Isticmaal goobtayda', 'Use my location')} icon="pin" small full={false} loading={busy} style={{ flex: 1 }}
          onPress={async () => { setBusy(true); setErr(null); try { await detect(); } catch (e) { setErr(locationMessage(e)); } finally { setBusy(false); } }} />
        <Button title={tr('Dooro', 'Choose')} kind="secondary" small full={false} onPress={() => router.push('/dalka')} />
      </View>
    </View>
  );
}
