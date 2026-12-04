/**
 * One campaign, bright and tactile: the cover photo full width with round
 * white buttons, then a sheet with the title, a money card (big figure,
 * thick progress bar, three coloured facts), what each gift does as
 * pressable amounts, the story / news / gifts / spending, and following by
 * email. The "give" button stays at the bottom.
 * Like GoFundMe and LaunchGood: a sponsor's match is announced ("every gift
 * doubled"), people can start their own page for the project and see
 * others' pages, write words of support, and see where the money went as a
 * chart before the list of expenses.
 */
import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { catIcon, Cover, GiftRow } from '@/components/campaign';
import { HBars } from '@/components/charts';
import { FundraiserCard, StartFundraiser } from '@/components/fundraiser';
import { SupportComposer } from '@/components/support';
import { MediaCarousel, mediaOf } from '@/components/media';
import { Reactions } from '@/components/reactions';
import { catColor, MaxWidth, Radius, Space } from '@/constants/theme';
import { getCampaign, getFundraisers, getMatches, getOrg, phaseOf, useLoad } from '@/lib/api';
import { SITE } from '@/lib/config';
import { useCountry } from '@/lib/country';
import { isEmail, money, moneyShort, soDate } from '@/lib/format';
import { saved } from '@/lib/prefs';
import { followCampaign, isFollowing, PushError, pushMessage } from '@/lib/push';
import { useCounts } from '@/lib/reactions';
import { friendly, supabase } from '@/lib/supabase';
import { tr } from '@/lib/i18n';
import { Icon, type IconName } from '@/ui/icon';
import { Button, Card, Empty, hair, KV, Notice, Progress, Segmented, Skeleton, Tactile, Tag, Txt, useTheme } from '@/ui/kit';
import { useToast } from '@/ui/toast';

type TabKey = 'story' | 'news' | 'gifts' | 'spend';
const COVER = 300;

export default function CampaignScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const t = useTheme();
  const ins = useSafeAreaInsets();
  const toast = useToast();
  const { data, loading, refreshing, refresh, error } = useLoad(async () => {
    const [d, org] = await Promise.all([getCampaign(String(slug)), getOrg()]);
    if (!d) return null;
    const [matches, frs] = await Promise.all([getMatches(d.campaign.campaign_id).catch(() => []), getFundraisers(d.campaign.campaign_id).catch(() => [])]);
    return { ...d, org, matches, frs };
  }, [slug], 'olole-v2', ['campaigns', 'money', 'updates', 'community']);
  const [writing, setWriting] = useState(false);
  const [tab, setTab] = useState<TabKey>('story');
  const [isSaved, setIsSaved] = useState(() => saved.has(String(slug)));
  const counts = useCounts((data?.updates || []).map((u) => u.id));
  const back = () => (router.canGoBack() ? router.back() : router.replace('/ololeyaasha'));

  if (loading) {
    return <View style={{ flex: 1, backgroundColor: t.bg, padding: Space.xl, paddingTop: ins.top + 60, gap: 16 }}><Skeleton h={220} r={Radius.xl} /><Skeleton h={30} w="75%" /><Skeleton h={170} r={Radius.lg} /></View>;
  }
  if (!data) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg, padding: Space.xl, paddingTop: ins.top + 60 }}>
        <Empty icon="flag" title={error || tr('Ololahan lama helin', 'Campaign not found')} text={tr('Waxaa laga yaabaa in la xiray ama aan weli la daabicin.', 'It may have closed or not be published yet.')}>
          <Button title={tr('Dib u noqo', 'Go back')} kind="secondary" full={false} onPress={back} />
        </Empty>
      </View>
    );
  }

  const { campaign: c, gifts, spends, updates, support, org, matches, frs } = data;
  const match = matches[0];
  const cc = catColor(c.category);
  const goal = Number(c.goal_amount || 0);
  const raised = Number(c.total_raised || 0);
  const spent = Number(c.total_spent || 0);
  const pct = goal ? Math.min(100, (raised / goal) * 100) : 0;
  const closed = c.status !== 'furan';
  const upcoming = phaseOf(c) === 'upcoming';
  const url = `${SITE}/o/${c.slug}`;
  const impact = (c.impact || []).filter((x) => Number(x.amount) > 0 && x.label);
  const give = (amount?: number) => router.push({ pathname: '/bixi/[slug]', params: { slug: c.slug, ...(amount ? { lacag: String(amount) } : {}) } });
  // Share opens the picture card (campaign photo, progress, short link); plain text is one tap away there.
  const share = () => router.push({ pathname: '/wadaag/[slug]', params: { slug: c.slug } });

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView style={{ flex: 1 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={t.pri} progressViewOffset={ins.top + 40} />}
        contentContainerStyle={{ paddingBottom: ins.bottom + (closed ? 40 : 120) }}>
        <View style={{ height: COVER + ins.top, backgroundColor: cc.soft }}><Cover c={c} iconSize={64} /></View>

        <View style={{ marginTop: -28, backgroundColor: t.bg, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingTop: Space.xl }}>
          <View style={{ width: '100%', maxWidth: MaxWidth, alignSelf: 'center', paddingHorizontal: Space.xl, gap: Space.xl }}>
            {/* title */}
            <View style={{ gap: 10 }}>
              <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 5, borderRadius: Radius.pill, backgroundColor: cc.soft }}>
                  <Icon name={catIcon(c.category)} size={14} color={cc.edge} width={2.4} />
                  <Text style={{ fontWeight: '700', fontSize: 13, color: cc.edge }}>{c.category}</Text>
                </View>
                {closed ? <Tag text={tr('La xiray', 'Closed')} tone="mute" /> : <Tag text={tr('Furan', 'Open')} tone="ok" />}
              </View>
              <Txt v="h1">{c.title}</Txt>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>
                {c.location ? <Meta icon="pin" text={c.location} /> : null}
                {c.organiser ? <Meta icon="user" text={c.organiser} /> : null}
                {c.starts_on ? <Meta icon="calendar" text={soDate(c.starts_on)} /> : null}
              </View>
            </View>

            {/* money */}
            <Card>
              <Txt v="numBig">{moneyShort(raised, c.currency)}</Txt>
              <Txt v="small" style={{ fontWeight: '600' }}>{goal ? tr(`laga ururiyay yoolka ${money(goal, c.currency)}`, `raised of a ${money(goal, c.currency)} goal`) : tr('la ururiyay', 'raised')}</Txt>
              {goal ? (
                <View style={{ marginTop: 14, gap: 8 }}>
                  <Progress pct={pct} height={16} />
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Text style={{ fontWeight: '700', fontSize: 14, color: t.pri2 }}>{Math.round(pct)}% {tr('la gaaray', 'reached')}</Text>
                    <Text style={{ fontWeight: '600', fontSize: 13.5, color: t.muted }}>{pct >= 100 ? tr('Yoolka waa la gaaray', 'Goal reached') : `${money(Math.max(0, goal - raised), c.currency)} ${tr('ka maqan', 'to go')}`}</Text>
                  </View>
                </View>
              ) : null}
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 16 }}>
                <Fact n={String(c.contributor_count || 0)} l={tr('tabaruc', 'gifts')} bg={t.surface2} fg={t.pri2} />
                <Fact n={moneyShort(spent, c.currency)} l={tr('la bixiyay', 'spent')} bg={t.surface2} fg={t.muted} />
                <Fact n={c.days_left != null ? String(c.days_left) : closed ? '0' : '∞'} l={c.days_left != null ? tr('maalmood', 'days left') : tr('muddo', 'open-ended')} bg={t.surface2} fg={t.muted} />
              </View>
              {gifts.length ? <View style={{ marginTop: 10 }}>{gifts.slice(0, 3).map((g, i) => <GiftRow key={g.id} g={g} first={i === 0} />)}</View> : null}
            </Card>

            {match && !closed ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: Radius.xl, backgroundColor: t.ink }}>
                <Text style={{ fontSize: 24, color: '#FFFFFF', fontWeight: '700' }}>×2</Text>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ color: '#FFFFFF', fontSize: 16, fontWeight: '700' }}>{tr('Deeq kasta waa la labanlaabayaa', 'Every gift is doubled')}</Text>
                  <Text style={{ color: 'rgba(255,255,255,0.78)', fontSize: 13.5, lineHeight: 19 }}>{tr(`${match.sponsor} ayaa ku daraya inta la mid ah — ${moneyShort(match.remaining, match.currency)} ayaa haray.`, `${match.sponsor} matches each gift — ${moneyShort(match.remaining, match.currency)} left.`)}</Text>
                </View>
              </View>
            ) : null}

            {/* what a gift does */}
            {impact.length && !closed ? (
              <View style={{ gap: 10 }}>
                <Txt v="h2">{tr('Waxa tabarucaagu qabto', 'What your gift does')}</Txt>
                {impact.map((x, i) => (
                  <Tactile key={x.amount} onPress={() => give(Number(x.amount))} label={`${moneyShort(x.amount, c.currency)}: ${x.label}`}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 13, borderTopWidth: i ? hair : 0, borderTopColor: t.line2 }}>
                      <Text style={{ width: 64, fontWeight: '700', fontSize: 17, color: t.ink, fontVariant: ['tabular-nums'] }}>{moneyShort(x.amount, c.currency)}</Text>
                      <Text style={{ flex: 1, fontSize: 15, lineHeight: 21, color: t.ink2 }}>{x.label}</Text>
                      <Icon name="chevron" size={16} color={t.muted} width={1.8} />
                    </View>
                  </Tactile>
                ))}
              </View>
            ) : null}

            {upcoming ? <Notice icon="calendar" text={tr(`Mashruucani wuxuu bilaabanayaa ${soDate(c.starts_on)}. Hore ayaad u taageeri kartaa — deeqdaadu waxay diyaar u tahay maalinta shaqadu bilaabato.`, `This project starts ${soDate(c.starts_on)}. You can back it early — your gift is ready the day work begins.`)} /> : null}
            {closed ? <Notice text={`${tr('Ololahan waa la xiray.', 'This campaign has closed.')} ${c.closed_note || tr('Mahadsanid cid kasta oo ka qayb qaadatay.', 'Thank you to everyone who took part.')}`} /> : null}

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Button title={tr('Wadaag', 'Share')} kind="secondary" icon="share" style={{ flex: 1 }} full={false} onPress={share} />
              <Button title={tr('Koobi', 'Copy')} kind="secondary" icon="link" style={{ flex: 1 }} full={false} onPress={async () => { await Clipboard.setStringAsync(url); toast(tr('Xiriirka waa la koobiyeeyay', 'Link copied')); }} />
            </View>

            {/* people raising for it */}
            {frs.length || !closed ? (
              <View style={{ gap: 12 }}>
                {frs.length ? <Txt v="h2">{tr(`${frs.length} qof ayaa u ururinaya`, `${frs.length} ${frs.length === 1 ? 'person is' : 'people are'} raising for it`)}</Txt> : null}
                {frs.length ? (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingRight: Space.xl }} style={{ marginRight: -Space.xl }}>
                    {frs.map((f) => <FundraiserCard key={f.id} f={f} wide />)}
                  </ScrollView>
                ) : null}
                {!closed ? <StartFundraiser slug={c.slug} title={c.title} /> : null}
              </View>
            ) : null}

            {/* the record */}
            <Segmented<TabKey> value={tab} onChange={setTab} options={[
              ['story', tr('Sheekada', 'Story')], ['news', `${tr('War', 'News')}${updates.length ? ` ${updates.length}` : ''}`], ['gifts', `${tr('Bixiye', 'Donors')}${gifts.length ? ` ${gifts.length}` : ''}`], ['spend', tr('Kharash', 'Spending')],
            ]} />
            {tab === 'story' ? (
              <View style={{ gap: 12 }}>
                {(c.description || c.summary || tr('Faahfaahin dheeraad ah weli lama qorin.', 'No further details yet.')).split(/\n{2,}/).map((p, i) => <Txt key={i}>{p.trim()}</Txt>)}
                <View style={{ gap: 10, marginTop: 6 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Txt v="h3">{tr('Erayada taageerada', 'Words of support')}{support.length ? ` · ${support.length}` : ''}</Txt>
                    {!closed ? <Text onPress={() => setWriting((v) => !v)} accessibilityRole="button" style={{ fontSize: 14.5, fontWeight: '600', color: t.ink }}>{writing ? tr('Xir', 'Close') : tr('Qor', 'Write')}</Text> : null}
                  </View>
                  {writing ? <SupportComposer camps={[c]} fixed onDone={() => setWriting(false)} /> : null}
                  {!support.length && !writing ? <Txt v="small">{tr('Noqo qofka ugu horreeya ee dhiirrigeliya dadka mashruucan ka shaqeeya.', 'Be the first to encourage the people behind this project.')}</Txt> : null}
                </View>
                {support.length ? (
                  <View style={{ gap: 10 }}>
                    {support.slice(0, 8).map((s) => (
                      <View key={s.id} style={{ gap: 4, paddingVertical: 4 }}>
                        <Txt v="quote">“{s.message}”</Txt>
                        <Text style={{ fontWeight: '700', fontSize: 13, color: t.muted }}>{s.name}</Text>
                      </View>
                    ))}
                  </View>
                ) : null}
              </View>
            ) : tab === 'news' ? (
              updates.length ? updates.map((u) => (
                <Card key={u.id}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
                    {u.kind === 'dhammays' ? <Tag text={tr('Caddayn: la dhammeeyay', 'Proof: completed')} tone="ok" /> : <Tag text={tr('War', 'News')} tone="info" />}
                    <Txt v="small">{soDate(u.happened_on || u.created_at)}</Txt>
                  </View>
                  <Txt v="h3">{u.title}</Txt>
                  {u.body ? <Txt style={{ marginTop: 6 }}>{u.body}</Txt> : null}
                  {mediaOf(u).length ? <View style={{ marginTop: 10 }}><MediaCarousel items={mediaOf(u)} ratio={4 / 3} /></View> : null}
                  <Txt v="small" style={{ marginTop: 8 }}>{[u.author_name ? `Waxaa qoray ${u.author_name}` : null, u.confirmed_by_name ? `waxaa xaqiijiyay ${u.confirmed_by_name}` : null].filter(Boolean).join(' · ')}</Txt>
                  <View style={{ marginTop: 10 }}><Reactions id={u.id} counts={counts[u.id]} /></View>
                </Card>
              )) : <Empty icon="report" title={tr('Weli war lama daabicin', 'No news yet')} text={tr('Raac ololaha si aad email u hesho marka war la daabaco.', 'Follow the campaign to hear when news is posted.')} />
            ) : tab === 'gifts' ? (
              gifts.length ? <Card pad={14}>{gifts.map((g, i) => <GiftRow key={g.id} g={g} first={i === 0} sub={g.fund !== 'Guud' ? g.fund : undefined} />)}</Card>
                : <Empty icon="heart" title={tr('Noqo kii ugu horreeyay', 'Be the first')} text={tr('Weli tabaruc lama diiwaan gelin.', 'No gifts recorded yet.')} />
            ) : (
              spends.length ? [
                <View key="chart" style={{ gap: 12, paddingBottom: 6 }}>
                  <Txt v="h3">{tr('Halka lacagtu tagtay', 'Where the money went')}</Txt>
                  <Txt v="small">{tr(`${moneyShort(spent, c.currency)} ayaa la bixiyay — ${raised ? Math.round((spent / raised) * 100) : 0}% inta la ururiyay.`, `${moneyShort(spent, c.currency)} spent — ${raised ? Math.round((spent / raised) * 100) : 0}% of what was raised.`)}</Txt>
                  <HBars rows={Object.entries(spends.reduce<Record<string, number>>((m, x) => { m[x.title] = (m[x.title] || 0) + Number(x.amount); return m; }, {}))
                    .sort((a, b) => b[1] - a[1]).slice(0, 6).map(([label, value]) => ({ label, value }))} />
                </View>,
                ...spends.map((s) => (
                <Card key={s.id} pad={14}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
                    <Txt v="h3" style={{ flex: 1 }}>{s.title}</Txt>
                    <Txt v="num">{money(s.amount, s.currency)}</Txt>
                  </View>
                  <Txt v="small" style={{ marginTop: 4 }}>{[soDate(s.spent_on), s.payee, s.fund === 'Zakada' ? `Zakat: ${s.zakat_category}` : null].filter(Boolean).join(' · ')}</Txt>
                  {s.description ? <Txt style={{ marginTop: 6 }}>{s.description}</Txt> : null}
                  {s.approved_by_name ? (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8, alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: t.priSoft }}>
                      <Icon name="shield" size={14} color={t.pri2} width={2.2} />
                      <Text style={{ color: t.pri2, fontSize: 13, fontWeight: '700' }}>Ansixiyay {s.approved_by_name}</Text>
                    </View>
                  ) : null}
                </Card>
              ))] : <Empty icon="receipt" title={tr('Weli kharash lama ansixin', 'No approved spending yet')} text={tr('Kharash kasta waxaa ansixiya xubin guddi oo aan ahayn qofka diiwaan geliyay.', 'Every expense is approved by a committee member other than the person who recorded it.')} />
            )}

            <Follow slug={c.slug} onDone={(m) => toast(m)} />

            {org?.org_name ? <KV k="Ururka" v={`${org.org_name}${org.phone ? ' · ' + org.phone : ''}`} /> : null}
            <Txt v="small" center>{tr('Kharash kasta waxaa ansixiya xubin guddi oo aan ahayn qofka diiwaan geliyay.', 'Every expense is approved by a committee member other than the person who recorded it.')}</Txt>
          </View>
        </View>
      </ScrollView>

      {/* round white buttons over the photo */}
      <View pointerEvents="box-none" style={{ position: 'absolute', top: ins.top + 8, left: 14, right: 14, flexDirection: 'row', justifyContent: 'space-between' }}>
        <RoundBtn icon="back" label={tr('Dib u noqo', 'Go back')} onPress={back} />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <RoundBtn icon="bookmark" label={isSaved ? tr('Ka saar kaydka', 'Remove from saved') : 'Kaydi'} active={isSaved}
            onPress={() => { const on = saved.toggle(c.slug, c.title); setIsSaved(on); toast(on ? tr('Waa la kaydiyay — ka eeg “Aniga”', 'Saved — find it under “Me”') : tr('Kaydka waa laga saaray', 'Removed from saved')); }} />
          <RoundBtn icon="share" label={tr('Wadaag', 'Share')} onPress={share} />
        </View>
      </View>

      {/* sticky give bar */}
      {!closed ? (
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingBottom: Math.max(ins.bottom, 10) + 4, paddingTop: 12, paddingHorizontal: Space.xl,
          borderTopWidth: 2, borderTopColor: t.line, backgroundColor: t.bg }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, maxWidth: MaxWidth, width: '100%', alignSelf: 'center' }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '800', fontSize: 18, color: t.ink, fontVariant: ['tabular-nums'] }}>{moneyShort(raised, c.currency)}</Text>
              <Txt v="small" style={{ fontWeight: '600' }}>{goal ? `${Math.round(pct)}% ${tr('ee yoolka', 'of goal')}` : `${c.contributor_count} ${tr('tabaruc', 'gifts')}`}</Txt>
            </View>
            <Button title={org?.online_payments_enabled ? tr('Bixi hadda', 'Give now') : tr('Deeq bixi', 'Give')} icon="heart" full={false} haptic="medium" onPress={() => give()} style={{ minWidth: 160 }} />
          </View>
        </View>
      ) : null}
    </View>
  );
}

function Meta({ icon, text }: { icon: IconName; text: string }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
      <Icon name={icon} size={15} color={t.muted} width={2.2} />
      <Text style={{ color: t.muted, fontSize: 13.5, fontWeight: '600' }}>{text}</Text>
    </View>
  );
}

/** A plain figure over its label (no tile). */
function Fact({ n, l }: { n: string; l: string; bg?: string; fg?: string }) {
  return (
    <View style={{ flex: 1, gap: 1 }}>
      <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontWeight: '700', fontSize: 19, color: '#0A0A0B', fontVariant: ['tabular-nums'] }}>{n}</Text>
      <Text style={{ fontSize: 13, color: '#63636B' }}>{l}</Text>
    </View>
  );
}

function RoundBtn({ icon, label, onPress, active }: { icon: IconName; label: string; onPress: () => void; active?: boolean }) {
  const t = useTheme();
  return (
    <Tactile onPress={onPress} color="#FFFFFF" edge="#D3DED7" radius={22} label={label} depth={3}>
      <View style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={icon} size={21} color={active ? t.pri : t.ink} width={active ? 2.8 : 2.2} />
      </View>
    </Tactile>
  );
}

function Follow({ slug, onDone }: { slug: string; onDone: (m: string) => void }) {
  const t = useTheme();
  const { code } = useCountry();
  const [following, setFollowing] = useState(() => isFollowing(slug));
  const [pushBusy, setPushBusy] = useState(false);
  const [byEmail, setByEmail] = useState(false);
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const submit = async () => {
    if (!isEmail(email)) { setMsg(tr('Geli iimayl sax ah.', 'Enter a valid email.')); return; }
    setBusy(true);
    const { data, error } = await supabase.rpc('follow', { p_email: email.trim(), p_campaign_slug: slug });
    setBusy(false);
    if (error) { setMsg(friendly(error, tr('Lama diri karin. Isku day mar kale.', 'Could not send. Please try again.'))); return; }
    setDone(true);
    const m = data === 'horay' ? tr('Horeba waad raacaysay ololahan.', 'You were already following this campaign.') : `Email xaqiijin ah ayaa loo diray ${email.trim()}.`;
    setMsg(m); onDone(m);
  };
  // Notifications first (one tap); email for phones without them, or for anyone who prefers it.
  const togglePush = async () => {
    setPushBusy(true); setMsg(null);
    try {
      const on = await followCampaign(slug, !following, code);
      setFollowing(on);
      onDone(on ? tr('Waad la socotaa — ogeysiis ayaad heli doontaa marka war yimaado', 'Following — you’ll be notified when there’s news') : tr('Ololahan lama raacayo', 'Stopped following'));
    } catch (e) {
      if (e instanceof PushError && (e.reason === 'unavailable' || e.reason === 'project')) setByEmail(true);
      setMsg(pushMessage(e));
    } finally { setPushBusy(false); }
  };
  return (
    <Card style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: t.priTint, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="bell" size={22} color={t.pri2} width={2} />
        </View>
        <View style={{ flex: 1 }}>
          <Txt v="h3">{following ? tr('Waad la socotaa ololahan', 'You follow this campaign') : tr('La soco ololahan', 'Follow this campaign')}</Txt>
          <Txt v="small">{tr('Ogeysiis marka ceel la qodo, gargaar la gaarsiiyo ama lacag la isticmaalo. Ma jiro spam.', 'A notification when a well is dug, aid is delivered or money is spent. No spam.')}</Txt>
        </View>
      </View>
      <Button title={following ? tr('Jooji la socodka', 'Stop following') : 'La soco'} kind={following ? 'secondary' : 'primary'} icon="bell" small loading={pushBusy} onPress={togglePush} />
      {!byEmail && !done ? <Text onPress={() => setByEmail(true)} style={{ color: t.muted, fontSize: 13.5, fontWeight: '600', textAlign: 'center' }}>{tr('Ama email ku hel', 'Or get it by email')}</Text> : null}
      {byEmail && !done ? (
        <View style={{ gap: 10 }}>
          <TextInput value={email} onChangeText={(v) => { setEmail(v); setMsg(null); }} placeholder={tr('Iimaylkaaga', 'Your email')} placeholderTextColor={t.muted}
            keyboardType="email-address" autoCapitalize="none" autoComplete="email" accessibilityLabel={tr('Iimaylkaaga', 'Your email')}
            style={{ minHeight: 50, borderRadius: Radius.md, borderWidth: 2, borderColor: t.line, paddingHorizontal: 14, fontSize: 16, color: t.ink, backgroundColor: t.surface2 }} />
          <Button title={tr('La soco', 'Follow')} kind="secondary" icon="bell" small loading={busy} onPress={submit} />
        </View>
      ) : null}
      {msg ? <Txt v="small" color={done ? t.pri2 : t.bad}>{msg}</Txt> : null}
    </Card>
  );
}
