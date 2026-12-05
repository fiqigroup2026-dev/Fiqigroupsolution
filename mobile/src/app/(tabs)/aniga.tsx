/**
 * Aniga — "me", kept short. Who you are at the top (an invitation to join,
 * your giving and dues, or — for staff — your workspace), then three small
 * groups, each a few rows with the current value on the right:
 *   my giving    impact · giving plan · receipts and saved
 *   settings     country · language · notifications
 *   community    events · contact us · the accounts · raise with friends
 * The services (give, help, volunteer, zakat) live on Hoyga; the contact
 * details, saved campaigns and receipts each have their own page.
 */
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { Radius } from '@/constants/theme';
import { useLoad } from '@/lib/api';
import { useAppearance } from '@/lib/appearance';
import { SITE } from '@/lib/config';
import { flag, nameOf, useCountry } from '@/lib/country';
import { money, moneyShort } from '@/lib/format';
import { currentLang, tr } from '@/lib/i18n';
import { loadMember, MONTHS_SO } from '@/lib/member';
import { receipts, saved } from '@/lib/prefs';
import { challenge, givingPlan } from '@/lib/push';
import { can, ROLE_LABEL, useSession } from '@/lib/session';
import { Icon, type IconName } from '@/ui/icon';
import { Avatar, Button, hair, Screen, Skeleton, tap, Txt, useTheme } from '@/ui/kit';

export default function Me() {
  const t = useTheme();
  const { appearance } = useAppearance();
  const { session, profile, signOut } = useSession();
  const [local, setLocal] = useState({ saved: saved.list().length, receipts: receipts.list().length, plan: givingPlan() });
  useFocusEffect(useCallback(() => { setLocal({ saved: saved.list().length, receipts: receipts.list().length, plan: givingPlan() }); }, []));
  const { code, settled, countries } = useCountry();
  const staff = can.staff(profile);
  const member = !!session && profile?.role === 'xubin';
  const plan = local.plan;
  const planLabel = !plan ? tr('Dami', 'Off') : plan.cadence === 'bil' ? tr('Bil walba', 'Monthly') : plan.cadence === 'jimce' ? tr('Jimce walba', 'Fridays') : 'Ramadan';
  const kept = local.saved + local.receipts;

  return (
    <Screen top>
      {/* who you are */}
      {!session ? (
        <View style={{ gap: 16, paddingTop: 4 }}>
          <View style={{ gap: 4 }}>
            <Txt v="h1">{tr('Ku biir bulshada', 'Join the community')}</Txt>
            <Text style={{ fontSize: 15.5, lineHeight: 22, color: t.muted }}>{tr('Tabarucyadaada, rasiidyada iyo wada-hadalka — meel keliya.', 'Your gifts, receipts and chat — in one place.')}</Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button title={tr('Samee akoon', 'Create account')} full={false} style={{ flex: 1 }} onPress={() => router.push({ pathname: '/soo-gal', params: { mode: 'signup' } })} />
            <Button title={tr('Soo gal', 'Sign in')} kind="secondary" full={false} style={{ flex: 1 }} onPress={() => router.push('/soo-gal')} />
          </View>
        </View>
      ) : (
        <View style={{ gap: 18, paddingTop: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <Avatar name={profile?.full_name} size={56} />
            <View style={{ flex: 1, gap: 2 }}>
              <Txt v="h2">{profile?.full_name}</Txt>
              <Text style={{ fontSize: 14, color: t.muted }}>{profile ? ROLE_LABEL[profile.role] : ''}{session.user.email ? ` · ${session.user.email}` : ''}</Text>
            </View>
          </View>
          {staff ? <Button title={tr('Fur goobta shaqada', 'Open workspace')} icon="grid" onPress={() => router.replace('/maamul')} /> : null}
          {member ? <Membership pid={profile!.id} /> : null}
        </View>
      )}

      <Group title={tr('Deeqdayda', 'My giving')}>
        <Row first icon="sparkle" title={tr('Saamaynta deeqdayda', 'My impact')} to="/saamayn" />
        <Row icon="report" title={tr('Bayaanka deeqaha', 'Giving statement')} value={String(new Date().getFullYear())} to="/bayaan" />
        <Row icon="calendar" title={tr('Qorshaha deeqda', 'Giving plan')} value={planLabel} to="/qorshe" />
        <Row icon="sparkle" title={tr('Tobanka habeen · Dul Xijja', 'Ten nights · Dhul Hijjah')} to="/tobanka" />
        <Row icon="heart" title={tr('Qurbaanka', 'Qurbani')} to="/qurbaan" />
        <Row icon="flag" title={tr('30 maalmood oo khayr ah', '30 days of good')} value={challenge() ? `${challenge()!.given.length}/30` : undefined} to="/khayr30" />
        <Row icon="receipt" title={tr('Rasiidyada iyo kaydka', 'Receipts and saved')} value={kept ? String(kept) : undefined} to="/kayd" />
      </Group>

      <Group title={tr('Dejinta', 'Settings')}>
        <Row first icon="pin" title={tr('Dalka', 'Country')} value={settled ? `${flag(code)} ${nameOf(code, countries)}` : tr('Dooro', 'Choose')} to="/dalka" />
        <Row icon="globe" title={tr('Luqadda iyo muuqaalka', 'Language and appearance')}
          value={`${currentLang() === 'en' ? 'English' : 'Soomaali'}${appearance === 'system' ? '' : appearance === 'dark' ? tr(' · Mugdi', ' · Dark') : tr(' · Iftiin', ' · Light')}`} to="/luqadda" />
        <Row icon="bell" title={tr('Ogeysiisyada', 'Notifications')} to="/ogeysiisyada" />
      </Group>

      <Group title={tr('Bulshada', 'Community')}>
        <Row first icon="calendar" title={tr('Munaasabadaha', 'Events')} to="/munaasabado" />
        <Row icon="chat" title={tr('Nala soo xiriir', 'Contact us')} to="/xiriir" />
        <Row icon="chart" title={tr('Xisaabta bulshada', 'The community’s accounts')} to="/xisaab" />
        <Row icon="people" title={tr('Boggayga ururinta', 'My fundraising pages')} to="/boggayga" />
        <Row icon="pin" title={tr('Khariidadda caddaynta', 'The proof map')} to="/khariidad" />
      </Group>

      {session ? (
        <Group>
          <Row first icon="lock" title={tr('Akoonkayga iyo xogtayda', 'My account and data')} to="/akoonkayga" />
          <Row icon="logout" title={tr('Ka bax', 'Sign out')} onPress={signOut} plain />
        </Group>
      ) : null}

      <View style={{ alignItems: 'center', gap: 8, paddingTop: 4 }}>
        <View style={{ flexDirection: 'row', gap: 18 }}>
          <FootLink label={tr('Asturnaanta', 'Privacy')} onPress={() => Linking.openURL(`${SITE}/siyaasadda.html`)} />
          <FootLink label="fiqigroup.org" onPress={() => Linking.openURL(SITE)} />
          <FootLink label={tr('Hordhaca', 'Introduction')} onPress={() => router.push('/ku-soo-dhawoow')} />
        </View>
        <Text style={{ fontSize: 12.5, color: t.muted }}>Fiqi Group · Garasho Dhaqan iyo Guri Nabaddeed</Text>
      </View>
    </Screen>
  );
}

/** A member's giving at a glance: the total, and this year's dues month by month. */
function Membership({ pid }: { pid: string }) {
  const t = useTheme();
  const { data, loading } = useLoad(() => loadMember(pid), [pid]);
  if (loading) return <Skeleton h={120} r={Radius.xl} />;
  const m = data?.member;
  const given = data?.gifts.filter((g) => g.status === 'la helay').length || 0;
  return (
    <Animated.View entering={FadeInDown.duration(260)} style={{ gap: 14, padding: 18, borderRadius: Radius.xl, backgroundColor: t.surface2 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 10 }}>
        <View style={{ gap: 2 }}>
          <Text style={{ fontSize: 13, color: t.muted }}>{tr('Wadarta aad bixisay', 'Given in total')}</Text>
          <Text style={{ fontWeight: '700', fontSize: 30, letterSpacing: -0.6, color: t.ink, fontVariant: ['tabular-nums'] }}>{moneyShort(data?.total || 0)}</Text>
        </View>
        <Text style={{ fontSize: 13.5, color: t.muted }}>{given} {tr('tabaruc', 'gifts')}</Text>
      </View>
      {m ? (
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
            <Text style={{ fontSize: 13.5, color: t.ink2 }}>{tr('Xubinnimo', 'Membership')} · {money(m.monthly_amount, m.currency)}/{tr('bil', 'mo')}</Text>
            <Text style={{ fontSize: 13.5, fontWeight: '600', color: data!.owed ? t.bad : t.ink }}>{data!.owed ? tr(`${money(data!.owed, m.currency)} ka dambeeya`, `${money(data!.owed, m.currency)} behind`) : tr('Waad dhammaystirtay', 'All paid')}</Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 4 }}>
            {data!.months.map((x) => (
              <View key={x.month} style={{ flex: 1, alignItems: 'center', gap: 4 }}
                accessibilityLabel={`${MONTHS_SO[Number(x.month.slice(5, 7)) - 1]}: ${x.before ? 'ka hor xubinnimada' : x.paid ? 'la bixiyay' : 'lama bixin'}`}>
                <View style={{ width: '100%', height: 8, borderRadius: 4, backgroundColor: x.before ? 'transparent' : x.paid ? t.ink : t.unpaid }} />
                <Text style={{ color: t.muted, fontSize: 10 }}>{MONTHS_SO[Number(x.month.slice(5, 7)) - 1].slice(0, 3)}</Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}
    </Animated.View>
  );
}

function Group({ title, children }: { title?: string; children: React.ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ gap: 8 }}>
      {title ? <Text style={{ fontSize: 13, fontWeight: '600', color: t.muted, paddingLeft: 4 }}>{title}</Text> : null}
      <View style={{ borderRadius: Radius.xl, backgroundColor: t.surface2, paddingHorizontal: 16 }}>{children}</View>
    </View>
  );
}

/** A settings row: icon, title, the current value on the right, a chevron when it opens a page. */
function Row({ icon, title, value, to, onPress, first, plain }: { icon: IconName; title: string; value?: string; to?: Parameters<typeof router.push>[0]; onPress?: () => void; first?: boolean; plain?: boolean }) {
  const t = useTheme();
  const go = () => { tap(); if (to) router.push(to); else onPress?.(); };
  return (
    <Pressable onPress={go} accessibilityRole="button" accessibilityLabel={value ? `${title}, ${value}` : title}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 54, opacity: pressed ? 0.55 : 1 })}>
      <Icon name={icon} size={20} color={t.ink} width={1.8} />
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, alignSelf: 'stretch', borderTopWidth: first ? 0 : hair, borderTopColor: t.line2 }}>
        <Text numberOfLines={1} style={{ flex: 1, fontSize: 16, color: t.ink }}>{title}</Text>
        {value ? <Text numberOfLines={1} style={{ fontSize: 15, color: t.muted, maxWidth: 170 }}>{value}</Text> : null}
        {plain ? null : <Icon name="chevron" size={15} color={t.muted} width={1.8} />}
      </View>
    </Pressable>
  );
}

function FootLink({ label, onPress }: { label: string; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} hitSlop={8} accessibilityRole="link">
      <Text style={{ fontSize: 13.5, color: t.ink2, textDecorationLine: 'underline' }}>{label}</Text>
    </Pressable>
  );
}
