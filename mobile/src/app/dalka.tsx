/**
 * Dalkaaga — choose the country the app tailors itself to, or let the phone's
 * approximate location decide. Opened from Hoyga, Aniga and the donate screen.
 */
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Radius } from '@/constants/theme';
import { FALLBACK, flag, locationMessage, nameOf, useCountry } from '@/lib/country';
import { tr } from '@/lib/i18n';
import { Icon } from '@/ui/icon';
import { Button, Notice, Screen, tap, Txt, useTheme } from '@/ui/kit';

function Option({ name, sub, c, on, onPick }: { name: string; sub?: string; c: string | null; on: boolean; onPick: (c: string | null) => void }) {
  const t = useTheme();
  return (
    <Pressable onPress={() => onPick(c)} accessibilityRole="radio" aria-checked={on} accessibilityLabel={name}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, paddingHorizontal: 14, borderRadius: Radius.lg,
        backgroundColor: on ? t.surface2 : 'transparent', opacity: pressed ? 0.6 : 1 })}>
      <Text style={{ fontSize: 24 }}>{flag(c)}</Text>
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 16, color: t.ink, fontWeight: on ? '700' : '500' }}>{name}</Text>
        {sub ? <Text style={{ fontSize: 13, color: t.muted }}>{sub}</Text> : null}
      </View>
      {on ? <Icon name="check" size={18} color={t.ink} width={2} /> : null}
    </Pressable>
  );
}

export default function Dalka() {
  const { code, settled, countries, setCountry, detect } = useCountry();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; tone: 'ok' | 'warn' } | null>(null);
  const list = countries.length ? countries : Object.entries(FALLBACK).map(([c, [name]]) => ({ code: c, name }));

  const pick = (c: string | null) => { tap(); setCountry(c, 'manual'); router.back(); };
  const useLocation = async () => {
    setBusy(true); setMsg(null);
    try {
      const c = await detect();
      setMsg({ tone: 'ok', text: c ? tr(`Waxaad joogtaa ${nameOf(c, countries)}.`, `You’re in ${nameOf(c, countries)}.`) : tr('Waxaad joogtaa dal aanan weli liiska ku darin — waxaan ku tusaynaa macluumaadka guud.', 'You’re in a country we don’t list yet — we’ll show general information.') });
      setTimeout(() => router.back(), 900);
    } catch (e) {
      setMsg({ tone: 'warn', text: locationMessage(e) });
    } finally { setBusy(false); }
  };

  return (
    <Screen>
      <View style={{ gap: 6 }}>
        <Txt v="h1">{tr('Dalkaaga', 'Your country')}</Txt>
        <Txt>{tr('Waxaan kuu tusaynaa hababka lacag-bixinta, lambarrada xiriirka iyo ololeyaasha dalka aad joogto.', 'We’ll show you the ways to give, contact numbers and campaigns for the country you’re in.')}</Txt>
      </View>
      <Button title={tr('Isticmaal goobtayda', 'Use my location')} icon="pin" loading={busy} onPress={useLocation} haptic="medium" />
      {msg ? <Notice tone={msg.tone} text={msg.text} /> : null}
      <Txt v="small">{tr('Goobtaada waxaa lagu xisaabiyaa taleefankaaga oo keliya — nalama soo diro, lamana kaydiyo. Waxaa la xasuustaa dalka oo keliya.', 'Your location is worked out on your phone only — it is never sent to us or stored. Only the country is remembered.')}</Txt>
      <View style={{ gap: 2, marginTop: 4 }}>
        {list.map((c) => (
          <Option key={c.code} c={c.code} name={c.name} sub={c.code === 'SO' ? tr('Xafiiska dhexe', 'Head office') : undefined} on={settled && c.code === code} onPick={pick} />
        ))}
        <Option c={null} name={tr('Dal kale', 'Another country')} sub={tr('Macluumaadka guud', 'General information')} on={settled && code === null} onPick={pick} />
      </View>
    </Screen>
  );
}
