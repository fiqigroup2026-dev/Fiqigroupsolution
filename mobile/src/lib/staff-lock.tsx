/**
 * The staff workspace on a phone asks for the phone's own lock (fingerprint,
 * face or PIN) when it is first opened, and again after the app has been
 * away for 5 minutes. A lost or borrowed phone that is still signed in can't
 * be used to approve expenses or read help requests. The web portal signs
 * staff out after 15 idle minutes; this is the phone's version of that.
 *
 * Mounted once in the root layout; it shows only on staff screens (maamul/,
 * portal/), as a system modal so it also covers screens opened as modals.
 * A phone with no screen lock at all can't be protected this way: the person
 * is told so and asked to add one. Not used on the web.
 */
import * as LocalAuthentication from 'expo-local-authentication';
import { router, usePathname } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Modal, Platform, View } from 'react-native';

import { tr } from '@/lib/i18n';
import { Icon } from '@/ui/icon';
import { Button, Txt, useTheme } from '@/ui/kit';

const AWAY_MS = 5 * 60_000;
let unlocked = false; // for this run of the app: a restart asks again
let leftAt = 0;

const isStaffPath = (p: string) => /^\/(maamul|portal)(\/|$)/.test(p);

type State = 'idle' | 'asking' | 'failed' | 'nolock';

export function StaffLock() {
  const t = useTheme();
  const path = usePathname();
  const [locked, setLocked] = useState(() => !unlocked);
  const [state, setState] = useState<State>('idle');
  const asked = useRef(false);

  // back after 5 minutes or more in the background: ask again
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'background') leftAt = Date.now();
      else if (s === 'active' && leftAt && Date.now() - leftAt >= AWAY_MS) {
        unlocked = false;
        asked.current = false;
        setState('idle');
        setLocked(true);
      }
    });
    return () => sub.remove();
  }, []);

  const show = Platform.OS !== 'web' && locked && isStaffPath(path);

  const open = useCallback(() => { unlocked = true; setLocked(false); setState('idle'); }, []);

  const unlock = useCallback(async () => {
    setState('asking');
    try {
      const level = await LocalAuthentication.getEnrolledLevelAsync();
      if (level === LocalAuthentication.SecurityLevel.NONE) { setState('nolock'); return; }
      const r = await LocalAuthentication.authenticateAsync({
        promptMessage: tr('Fur qaybta shaqaalaha', 'Unlock the staff area'),
        cancelLabel: tr('Jooji', 'Cancel'),
        disableDeviceFallback: false, // the phone's PIN works too
      });
      if (r.success) open();
      else setState('failed');
    } catch {
      setState('failed');
    }
  }, [open]);

  // ask once on its own, a moment after the screen appears
  useEffect(() => {
    if (!show || asked.current) return;
    asked.current = true;
    const id = setTimeout(() => { unlock(); }, 250);
    return () => clearTimeout(id);
  }, [show, unlock]);

  if (!show) return null;
  const say = state === 'nolock'
    ? tr('Taleefankaagu quful ma laha (PIN, faraha ama weji), sidaas darteed xogta dadka lagama ilaalin karo qof kale oo qaata. Ku dar quful: Settings → Security.',
        'Your phone has no screen lock (PIN, fingerprint or face), so people’s data can’t be protected if someone else picks it up. Add one in Settings → Security.')
    : state === 'failed'
      ? tr('Lama furin. Isku day mar kale.', 'Not unlocked. Try again.')
      : tr('Si xogta dadka loo ilaaliyo, isticmaal faraha, wejiga ama PIN-ka taleefankaaga.', 'To protect people’s data, use your fingerprint, face or phone PIN.');

  return (
    <Modal visible animationType="fade" statusBarTranslucent onRequestClose={() => router.replace('/')}>
      <View style={{ flex: 1, backgroundColor: t.bg, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 14 }}
        accessibilityViewIsModal>
        <View style={{ width: 76, height: 76, borderRadius: 38, backgroundColor: t.surface2, alignItems: 'center', justifyContent: 'center' }}
          importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          <Icon name="lock" size={32} color={t.ink} />
        </View>
        <View accessibilityRole="header">
          <Txt v="h2" center>{tr('Qaybta shaqaalaha waa quful', 'The staff area is locked')}</Txt>
        </View>
        <View accessibilityLiveRegion="polite" style={{ maxWidth: 360 }}>
          <Txt center color={state === 'failed' ? t.bad : t.muted}>{say}</Txt>
        </View>
        <View style={{ width: '100%', maxWidth: 360, gap: 10, marginTop: 8 }}>
          {state === 'nolock'
            ? <Button title={tr('Sii wad hadda', 'Continue for now')} onPress={open} />
            : <Button title={tr('Fur', 'Unlock')} icon="lock" loading={state === 'asking'} haptic="medium" onPress={unlock} />}
          <Button title={tr('Ka bax qaybta shaqaalaha', 'Leave the staff area')} kind="secondary" onPress={() => router.replace('/')} />
        </View>
      </View>
    </Modal>
  );
}
