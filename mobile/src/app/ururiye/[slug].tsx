/**
 * A personal fundraiser's page: who is raising, why, how far they are, and
 * the project it is for. Giving here counts towards their goal and the
 * project's; sharing sends the link to the same page on the website.
 */
import { router, useLocalSearchParams } from 'expo-router';
import { Share, Text, View } from 'react-native';

import { CampaignCard, Cover } from '@/components/campaign';
import { fundraiserLink } from '@/components/fundraiser';
import { Ring } from '@/components/feed';
import { Radius } from '@/constants/theme';
import { getCampaign, getFundraiser, getFundraiserPosts, useLoad } from '@/lib/api';
import { fmtDate, tr } from '@/lib/i18n';
import { ago, moneyShort } from '@/lib/format';
import { Avatar, Button, Empty, Screen, Skeleton, Txt, useTheme } from '@/ui/kit';

export default function FundraiserPage() {
  const t = useTheme();
  const { slug, c } = useLocalSearchParams<{ slug: string; c: string }>();
  const { data, loading } = useLoad(async () => {
    const [f, d] = await Promise.all([getFundraiser(String(c), String(slug)), getCampaign(String(c))]);
    return f && d ? { f, camp: d.campaign, posts: await getFundraiserPosts(f.id).catch(() => []) } : null;
  }, [slug, c]);

  if (loading) return <Screen><Skeleton h={200} r={Radius.xl} /><Skeleton h={120} /></Screen>;
  if (!data) return <Screen><Empty icon="people" title={tr('Boggan lama helin', 'Page not found')} text={tr('Waxaa laga yaabaa in weli la eegayo ama la xiray.', 'It may still be under review, or closed.')} /></Screen>;
  const { f, camp, posts } = data;
  const goal = Number(f.goal || 0);
  const raised = Number(f.raised || 0);
  const pct = goal ? Math.min(100, (raised / goal) * 100) : 0;
  const open = camp.status === 'furan';
  const link = fundraiserLink(camp.slug, f.slug);

  return (
    <Screen>
      <View style={{ aspectRatio: 16 / 9, borderRadius: Radius.xl, overflow: 'hidden', backgroundColor: t.surface2 }}><Cover c={camp} iconSize={48} /></View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Avatar name={f.display_name} size={48} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 16, fontWeight: '600', color: t.ink }}>{f.display_name}</Text>
          <Text style={{ fontSize: 13.5, color: t.muted }}>{tr('ayaa u ururinaya', 'is raising for')} {camp.title}{f.approved_at ? ` · ${fmtDate(f.approved_at)}` : ''}</Text>
        </View>
      </View>
      <Txt v="h1">{f.title}</Txt>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 18, padding: 18, borderRadius: Radius.xl, backgroundColor: t.surface2 }}>
        {goal ? <Ring pct={pct} size={76} stroke={7} /> : null}
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ fontSize: 28, fontWeight: '700', letterSpacing: -0.5, color: t.ink, fontVariant: ['tabular-nums'] }}>{moneyShort(raised)}</Text>
          <Text style={{ fontSize: 14, color: t.muted }}>{goal ? tr(`laga ururiyay ${moneyShort(goal)}`, `raised of ${moneyShort(goal)}`) : tr('la ururiyay', 'raised')} · {f.givers} {tr('qof', f.givers === 1 ? 'person' : 'people')}</Text>
        </View>
      </View>

      {f.story ? <Txt>{f.story}</Txt> : null}
      {posts.length ? (
        <View style={{ gap: 10 }}>
          <Txt v="h3">{tr(`Waxaa qoray ${f.display_name}`, `From ${f.display_name}`)}</Txt>
          {posts.map((p) => (
            <View key={p.id} style={{ gap: 4, padding: 14, borderRadius: Radius.lg, borderTopLeftRadius: 4, backgroundColor: t.surface2 }}>
              <Text style={{ fontSize: 15, lineHeight: 22, color: t.ink }}>{p.body}</Text>
              <Text style={{ fontSize: 12.5, color: t.muted }}>{ago(p.created_at)}</Text>
            </View>
          ))}
        </View>
      ) : null}

      {open ? <Button title={tr('Ku deeq boggan', 'Give through this page')} icon="heart" haptic="medium" onPress={() => router.push({ pathname: '/bixi/[slug]', params: { slug: camp.slug, ururiye: f.slug } })} /> : null}
      <Button title={tr('Wadaag', 'Share')} kind="secondary" icon="share" onPress={() => Share.share({ message: `${f.title}\n${link}` })} />

      <View style={{ gap: 12 }}>
        <Txt v="h2">{tr('Mashruuca', 'The project')}</Txt>
        <CampaignCard c={camp} />
      </View>
      <Txt v="small" center>{tr('Lacagta waxay si toos ah u gashaa mashruuca oo waa la diiwaan geliyaa — qofka bogga sameeyay gacantiisa ma soo marto.', 'The money goes straight to the project and is recorded — it never passes through the page’s owner.')}</Txt>
    </Screen>
  );
}
