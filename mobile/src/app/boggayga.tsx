/**
 * Boggayga — the pages I raise money with (GoFundMe's organiser dashboard):
 * each page's state (waiting for staff, live, declined), how far it is, who
 * gave through it (anonymous stays anonymous), a thank-you or news to post on
 * it once it is live, and its link to share. The phone is notified when a
 * page is approved and when someone gives through it.
 */
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Share, Text, TextInput, View } from 'react-native';

import { Ring } from '@/components/feed';
import { fundraiserLink } from '@/components/fundraiser';
import { Radius } from '@/constants/theme';
import { getFundraiserPosts, type MyFundraiser, myFundraiserGifts, myFundraisers, postFundraiserUpdate, useLoad } from '@/lib/api';
import { ago, money, moneyShort, soDate } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { Icon } from '@/ui/icon';
import type { Palette } from '@/constants/theme';
import { Button, Empty, Notice, Screen, Skeleton, tap, Txt, useTheme } from '@/ui/kit';
import { useToast } from '@/ui/toast';

const STATE = (t: Palette): Record<MyFundraiser['status'], [string, string]> => ({
  sugaya: [tr('Shaqaalaha ayaa eegaya', 'Waiting for staff'), t.gold],
  'la ansixiyay': [tr('Waa shaqaynayaa', 'Live'), t.ink],
  'la diiday': [tr('Lama ansixin', 'Not approved'), t.bad],
  'la xiray': [tr('La xiray', 'Closed'), t.muted],
});

export default function MyPages() {
  const { session } = useSession();
  const { data, loading, refresh, refreshing, error } = useLoad(async () => (session ? myFundraisers() : []), [session?.user.id]);
  const [open, setOpen] = useState<string | null>(null);

  if (!session) {
    return (
      <Screen>
        <Empty icon="people" title={tr('Soo gal si aad u aragto boggaaga', 'Sign in to see your pages')}
          text={tr('Bogagga aad samaysay adigoo soo galay ayaa halkan ka muuqda — inta la ururiyay, cidda ku deeqday iyo mahadcelin aad qorto.', 'Pages you made while signed in show here — what they raised, who gave and thank-yous you post.')}>
          <Button title={tr('Soo gal', 'Sign in')} full={false} onPress={() => router.push('/soo-gal')} />
        </Empty>
      </Screen>
    );
  }
  if (loading) return <Screen><Skeleton h={160} r={Radius.xl} /><Skeleton h={160} r={Radius.xl} /></Screen>;

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <View style={{ gap: 4 }}>
        <Txt v="h1">{tr('Boggayga ururinta', 'My fundraising pages')}</Txt>
        <Txt v="small">{tr('Ogeysiis ayaad helaysaa marka boggaaga la ansixiyo iyo marka qof ku deeqo.', 'You’re notified when a page is approved and when someone gives through it.')}</Txt>
      </View>
      {error ? <Notice tone="warn" text={error} /> : null}
      {data?.length ? data.map((f) => <Page key={f.id} f={f} open={open === f.id} onToggle={() => setOpen(open === f.id ? null : f.id)} />) : (
        <Empty icon="people" title={tr('Weli bog ma samaysan', 'No pages yet')} text={tr('Samee bog adiga kuu gaar ah oo saaxiibbadaa ha kugu soo biireen — dhalasho, Ramadaan ama xus.', 'Make your own page and let friends join you — a birthday, Ramadan or in memory.')}>
          <Button title={tr('U ururi saaxiibbadaa', 'Raise with your friends')} icon="people" full={false} onPress={() => router.push('/ururi')} />
        </Empty>
      )}
    </Screen>
  );
}

function Page({ f, open, onToggle }: { f: MyFundraiser; open: boolean; onToggle: () => void }) {
  const t = useTheme();
  const toast = useToast();
  const goal = Number(f.goal || 0);
  const raised = Number(f.raised || 0);
  const [label, color] = STATE(t)[f.status] || [f.status, t.muted];
  const live = f.status === 'la ansixiyay';
  const { data, refresh } = useLoad(async () => (open ? Promise.all([myFundraiserGifts(f.id), getFundraiserPosts(f.id).catch(() => [])]) : null), [open, f.id]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const post = async () => {
    if (text.trim().length < 2) return;
    setBusy(true);
    try { await postFundraiserUpdate(f.id, text.trim()); setText(''); tap('success'); toast(tr('Waa la daabacay boggaaga', 'Posted on your page')); await refresh(); }
    catch (e) { toast((e as Error).message, 'bad'); }
    finally { setBusy(false); }
  };

  return (
    <View style={{ gap: 14, padding: 16, borderRadius: Radius.xl, backgroundColor: t.surface2 }}>
      <Pressable onPress={onToggle} accessibilityRole="button" aria-expanded={open} style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        {goal ? <Ring pct={Math.min(100, (raised / goal) * 100)} size={64} stroke={6} /> : null}
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={{ fontSize: 12.5, fontWeight: '700', color }}>{label}</Text>
          <Text numberOfLines={2} style={{ fontSize: 16, lineHeight: 21, fontWeight: '600', color: t.ink }}>{f.title}</Text>
          <Text style={{ fontSize: 13.5, color: t.muted }}>{moneyShort(raised)}{goal ? ` / ${moneyShort(goal)}` : ''} · {f.givers} {tr('qof', Number(f.givers) === 1 ? 'person' : 'people')} · {f.campaign_title}</Text>
        </View>
        <Icon name="chevron" size={16} color={t.muted} width={1.8} />
      </Pressable>
      {open ? (
        <View style={{ gap: 14 }}>
          {live ? (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button title={tr('Wadaag', 'Share')} icon="share" small full={false} style={{ flex: 1 }} onPress={() => Share.share({ message: `${f.title}\n${fundraiserLink(f.campaign_slug, f.slug)}` })} />
              <Button title={tr('Eeg bogga', 'View page')} kind="secondary" small full={false} style={{ flex: 1 }} onPress={() => router.push({ pathname: '/ururiye/[slug]', params: { slug: f.slug, c: f.campaign_slug } })} />
            </View>
          ) : f.status === 'sugaya' ? <Notice text={tr('Shaqaalaha ayaa eegaya — inta badan maalin gudaheed. Ogeysiis ayaad helaysaa.', 'Staff are checking it — usually within a day. You’ll be notified.')} /> : null}

          <View style={{ gap: 6 }}>
            <Txt v="label">{tr('Kuwa ku deeqay', 'Who gave')}</Txt>
            {data?.[0]?.length ? data[0].slice(0, 30).map((g, i) => (
              <View key={i} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10, paddingVertical: 6, borderTopWidth: i ? 1 : 0, borderTopColor: t.line }}>
                <Text style={{ flex: 1, fontSize: 14.5, color: t.ink }}>{g.display_name}{g.dedication_name ? tr(` · ${g.dedication_kind === 'xus' ? 'xuska' : g.dedication_kind === 'qurbaan' ? 'qurbaanka' : 'sharafta'} ${g.dedication_name}`, ` · ${g.dedication_kind === 'xus' ? 'in memory of' : g.dedication_kind === 'qurbaan' ? 'qurbani for' : 'in honour of'} ${g.dedication_name}`) : ''}</Text>
                <Text style={{ fontSize: 14.5, fontWeight: '600', color: t.ink, fontVariant: ['tabular-nums'] }}>{money(g.amount, g.currency)}</Text>
                <Text style={{ width: 70, textAlign: 'right', fontSize: 12.5, color: t.muted }}>{soDate(g.received_on)}</Text>
              </View>
            )) : <Text style={{ fontSize: 14, color: t.muted }}>{tr('Weli cidna kuma deeqin. Wadaag xiriirka — WhatsApp iyo status-ka ayaa ugu wanaagsan.', 'Nobody has given yet. Share the link — WhatsApp and your status work best.')}</Text>}
          </View>

          {live ? (
            <View style={{ gap: 8 }}>
              <Txt v="label">{tr('Mahadcelin ama war boggaaga', 'A thank-you or news on your page')}</Txt>
              <TextInput value={text} onChangeText={setText} multiline maxLength={1000} placeholder={tr('Mahadsanidiin! Waxaan gaarnay …', 'Thank you! We reached …')} placeholderTextColor={t.muted}
                accessibilityLabel={tr('Qoraalkaaga', 'Your post')} style={{ minHeight: 80, borderRadius: Radius.md, backgroundColor: t.bg, padding: 12, fontSize: 15.5, color: t.ink, textAlignVertical: 'top' }} />
              <Button title={tr('Daabac', 'Post')} icon="send" small loading={busy} disabled={text.trim().length < 2} onPress={post} />
              {data?.[1]?.length ? data[1].map((p) => <Text key={p.id} style={{ fontSize: 13.5, color: t.ink2 }}>“{p.body}” · {ago(p.created_at)}</Text>) : null}
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
