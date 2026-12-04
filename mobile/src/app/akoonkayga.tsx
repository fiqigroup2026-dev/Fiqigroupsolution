/**
 * Akoonkayga — your account and your data: download everything held about
 * you, or delete your account (Google Play / App Store require both to be in
 * the app; the web version is tirtir-akoon.html). Deleting removes the
 * account, profile, messages and phones; money records stay in the public
 * ledger without your name or account, as the privacy policy explains.
 * Staff accounts are removed by an administrator instead.
 */
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { router } from 'expo-router';
import { useState } from 'react';
import { Share, TextInput, View } from 'react-native';

import { Radius } from '@/constants/theme';
import { tr } from '@/lib/i18n';
import { can, useSession } from '@/lib/session';
import { friendly, supabase } from '@/lib/supabase';
import { Icon } from '@/ui/icon';
import { Button, Card, Empty, Notice, Screen, Txt, useTheme } from '@/ui/kit';
import { useToast } from '@/ui/toast';

export default function MyAccount() {
  const t = useTheme();
  const toast = useToast();
  const { session, profile, signOut } = useSession();
  const [busy, setBusy] = useState<'export' | 'delete' | null>(null);
  const [confirm, setConfirm] = useState('');
  const [err, setErr] = useState<string | null>(null);

  if (!session) {
    return (
      <Screen>
        <Empty icon="user" title={tr('Soo gal marka hore', 'Sign in first')} text={tr('Xogtaada iyo akoonkaaga waxaad halkan ka maamuli kartaa markaad soo gasho.', 'Sign in to manage your account and your data here.')}>
          <Button title={tr('Soo gal', 'Sign in')} full={false} onPress={() => router.push('/soo-gal')} />
        </Empty>
      </Screen>
    );
  }
  const staff = can.staff(profile);

  const exportData = async () => {
    setBusy('export'); setErr(null);
    const { data, error } = await supabase.rpc('my_data_export');
    setBusy(null);
    if (error) { setErr(friendly(error, tr('Xogta lama soo saari karin.', 'Couldn’t export your data.'))); return; }
    const text = JSON.stringify(data, null, 2);
    try {
      const file = new File(Paths.cache, `fiqi-group-xogtayda-${new Date().toISOString().slice(0, 10)}.json`);
      file.create({ overwrite: true });
      await file.write(text);
      if (await Sharing.isAvailableAsync()) { await Sharing.shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: tr('Xogtayda', 'My data'), UTI: 'public.json' }); return; }
    } catch { /* fall back to sharing the text itself */ }
    await Share.share({ message: text }).catch(() => {});
  };

  const remove = async () => {
    setBusy('delete'); setErr(null);
    const { error } = await supabase.rpc('delete_my_account', { p_confirm: confirm });
    if (error) { setBusy(null); setErr(friendly(error, tr('Akoonka lama tirtiri karin. Isku day mar kale.', 'Couldn’t delete the account. Please try again.'))); return; }
    await signOut().catch(() => {});
    toast(tr('Akoonkaaga waa la tirtiray. Nabad gelyo.', 'Your account has been deleted. Goodbye.'));
    router.replace('/');
  };

  return (
    <Screen>
      <View style={{ gap: 6 }}>
        <Txt v="h1">{tr('Akoonkayga iyo xogtayda', 'My account and data')}</Txt>
        <Txt>{session.user.email}</Txt>
      </View>

      <Card style={{ gap: 10 }}>
        <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
          <Icon name="download" size={22} color={t.ink} width={1.8} />
          <View style={{ flex: 1 }}>
            <Txt v="h3">{tr('Soo deji xogtayda', 'Download my data')}</Txt>
            <Txt v="small">{tr('Akoonkaaga, tabarucyadaada, xubinnimadaada, kooxahaaga iyo fariimahaaga — hal fayl (JSON).', 'Your account, gifts, membership, groups and messages — in one file (JSON).')}</Txt>
          </View>
        </View>
        <Button title={tr('Soo deji', 'Download')} kind="secondary" icon="download" small loading={busy === 'export'} onPress={exportData} />
      </Card>

      {staff ? (
        <Notice tone="info" text={tr('Akoonkaagu waa akoon shaqaale. Si loo tirtiro, maamule kale ha sameeyo (Portal → Isticmaalayaasha) — sidaas ayaa ururku ku ilaaliyaa lacagta iyo maamulka.', 'This is a staff account. To delete it, ask another administrator (Portal → Users) — that keeps the organisation’s money and administration safe.')} />
      ) : (
        <View style={{ gap: 12, padding: 16, borderRadius: Radius.lg, borderWidth: 1.5, borderColor: t.bad }}>
          <Txt v="h3" color={t.bad}>{tr('Tirtir akoonkayga', 'Delete my account')}</Txt>
          <Txt v="small">{tr('Waa la tirtirayaa: akoonka, magacaaga iyo taleefankaaga, fariimahaaga, kooxahaaga iyo ogeysiisyada taleefankan. Lama soo celin karo.', 'This removes: your account, your name and phone, your messages, your groups and this phone’s notifications. It can’t be undone.')}</Txt>
          <Txt v="small">{tr('Waa la hayaa: tabarucyadii aad bixisay waxay ku jiraan diiwaanka lacagta bulshada (xisaabtan), laakiin akoonkaaga kuma xirna. Rasiidyadaadu way shaqaynayaan.', 'Kept: gifts you made stay in the community’s public ledger for accountability, no longer linked to you. Your receipts still work.')}</Txt>
          <TextInput value={confirm} onChangeText={setConfirm} autoCapitalize="characters" autoCorrect={false}
            placeholder={tr('Qor TIRTIR si aad u xaqiijiso', 'Type TIRTIR to confirm')} placeholderTextColor={t.muted} accessibilityLabel={tr('Xaqiijin', 'Confirmation')}
            style={{ minHeight: 50, borderRadius: Radius.md, paddingHorizontal: 14, fontSize: 16, letterSpacing: 1, color: t.ink, backgroundColor: t.surface2 }} />
          <Button title={tr('Tirtir akoonkayga', 'Delete my account')} kind="danger" icon="trash" loading={busy === 'delete'}
            disabled={!['TIRTIR', 'DELETE'].includes(confirm.trim().toUpperCase())} onPress={remove} />
        </View>
      )}
      {err ? <Txt v="small" color={t.bad}>{err}</Txt> : null}
      <Txt v="small">{tr('Website-ka sidoo kale waad ka samayn kartaa: fiqigroup.org/tirtir-akoon.html', 'You can also do this on the website: fiqigroup.org/tirtir-akoon.html')}</Txt>
    </Screen>
  );
}
