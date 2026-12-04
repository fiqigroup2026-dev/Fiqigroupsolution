/**
 * The community feed, shared by Hoyga and Bulshada: what is happening, in
 * posts you scroll like any social app.
 *
 *   update     news from a project — photos and clips to swipe, the
 *              project's progress under it, reactions
 *   campaign   a new project opened — its cover, the goal, how far it is
 *   milestone  a project passed 25 / 50 / 75 / 100 % — a progress ring
 *   gifts      "Amina, Hodan and 3 others gave to …" this week
 *   event      a community event, a week before it happens
 *   word       words of support someone wrote
 *   poll       a question the community votes on
 *   notice     a passing, a wedding, a birth, an achievement
 *
 * Newest first; posts from the person's own country are lifted a little
 * (three days) instead of pushing everything else to the bottom, and the
 * small posts (givers, milestones, words) sit a little lower than news, so
 * a photo from a project leads.
 */
import { router } from 'expo-router';
import { memo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { Cover, catIcon } from '@/components/campaign';
import { NoticeCard, PollCard } from '@/components/community';
import { EventCard } from '@/components/events';
import { MediaCarousel, mediaOf } from '@/components/media';
import { Reactions } from '@/components/reactions';
import { Radius } from '@/constants/theme';
import { type Campaign, type Event, type Gift, type Notice, phaseOf, type Poll, type SupportWord, type Update } from '@/lib/api';
import { flag } from '@/lib/country';
import { ago, moneyShort, soDate } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { type Counts } from '@/lib/reactions';
import { Icon, type IconName } from '@/ui/icon';
import { Avatar, tap, useTheme } from '@/ui/kit';

export type Post = { id: string; at: string; country: string | null } & (
  | { kind: 'update'; u: Update; camp?: Campaign }
  | { kind: 'campaign'; camp: Campaign }
  | { kind: 'milestone'; camp: Campaign; pct: number }
  | { kind: 'gifts'; camp: Campaign; names: string[]; count: number; total: number }
  | { kind: 'event'; e: Event }
  | { kind: 'word'; w: SupportWord; camp?: Campaign }
  | { kind: 'poll'; poll: Poll }
  | { kind: 'notice'; n: Notice });

export type FeedData = { updates: Update[]; camps: Campaign[]; gifts?: Gift[]; events?: Event[]; words?: SupportWord[]; polls?: Poll[]; notices?: Notice[] };

const DAY = 864e5;

export function buildFeed(d: FeedData, code: string | null): Post[] {
  const byId = new Map(d.camps.map((c) => [c.campaign_id, c]));
  const bySlug = new Map(d.camps.map((c) => [c.slug, c]));
  const now = Date.now();
  const out: Post[] = [];
  for (const u of d.updates) out.push({ kind: 'update', id: `u${u.id}`, at: u.created_at, country: u.country, u, camp: byId.get(u.campaign_id) });
  for (const c of d.camps) {
    if (c.status === 'qabyo') continue;
    out.push({ kind: 'campaign', id: `c${c.campaign_id}`, at: c.created_at, country: c.country, camp: c });
    const pct = Number(c.percent_funded || 0);
    const hit = [100, 75, 50, 25].find((m) => pct >= m);
    if (hit && c.last_gift_at) out.push({ kind: 'milestone', id: `m${c.campaign_id}`, at: c.last_gift_at, country: c.country, camp: c, pct: hit });
  }
  // This week's gifts, one post per project.
  const week = new Map<string, Gift[]>();
  for (const g of d.gifts || []) {
    if (now - new Date(g.created_at).getTime() > 7 * DAY) continue;
    week.set(g.campaign_id, [...(week.get(g.campaign_id) || []), g]);
  }
  for (const [id, gs] of week) {
    const camp = byId.get(id);
    if (!camp) continue;
    const names = [...new Set(gs.filter((g) => !g.is_anonymous).map((g) => g.display_name.split(' ')[0]))];
    out.push({ kind: 'gifts', id: `g${id}`, at: gs[0].created_at, country: camp.country, camp, names, count: gs.length, total: gs.reduce((s, g) => s + Number(g.amount), 0) });
  }
  // An event surfaces a week before it starts (never in the future, never once it is over).
  for (const e of d.events || []) {
    const start = new Date(e.starts_at).getTime();
    if (start < now) continue;
    out.push({ kind: 'event', id: `e${e.id}`, at: new Date(Math.min(now, start - 7 * DAY)).toISOString(), country: e.country, e });
  }
  for (const w of d.words || []) {
    const camp = bySlug.get(w.campaign_slug) || byId.get(w.campaign_id);
    out.push({ kind: 'word', id: `w${w.id}`, at: w.created_at, country: camp?.country ?? null, w, camp });
  }
  // An open poll stays near the top for its first three days.
  for (const poll of d.polls || []) out.push({ kind: 'poll', id: `p${poll.id}`, at: poll.closed ? poll.created_at : new Date(Math.min(now, new Date(poll.created_at).getTime() + 3 * DAY)).toISOString(), country: poll.country, poll });
  for (const n of d.notices || []) out.push({ kind: 'notice', id: `n${n.id}`, at: n.created_at, country: n.country, n });
  const LOWER: Partial<Record<Post['kind'], number>> = { milestone: DAY, gifts: DAY / 2, word: DAY / 4 };
  const score = (p: Post) => new Date(p.at).getTime() + (code && p.country === code ? 3 * DAY : 0) - (LOWER[p.kind] || 0);
  return out.sort((a, b) => score(b) - score(a));
}

/* ------------------------------------------------------------- pieces */

const openCampaign = (slug: string) => router.push({ pathname: '/olole/[slug]', params: { slug } });

/** Who posted: the project's round picture, its name, and a quiet line under it. */
function Head({ camp, title, sub, icon }: { camp?: Pick<Campaign, 'cover_url' | 'category' | 'slug'>; title: string; sub: string; icon?: IconName }) {
  const t = useTheme();
  return (
    <Pressable onPress={camp ? () => { tap(); openCampaign(camp.slug); } : undefined} disabled={!camp} accessibilityRole={camp ? 'link' : undefined}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 11 }}>
      <View style={{ width: 40, height: 40, borderRadius: 20, overflow: 'hidden', backgroundColor: t.surface2, alignItems: 'center', justifyContent: 'center' }}>
        {camp ? <Cover c={camp} iconSize={18} /> : <Icon name={icon || 'people'} size={19} color={t.ink2} width={1.8} />}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ fontSize: 15, fontWeight: '600', color: t.ink }}>{title}</Text>
        <Text numberOfLines={1} style={{ fontSize: 13, color: t.muted }}>{sub}</Text>
      </View>
    </Pressable>
  );
}

/** A project's progress: a bar and the numbers, with a way to give. */
export function ProgressStrip({ c, give = true }: { c: Campaign; give?: boolean }) {
  const t = useTheme();
  const goal = Number(c.goal_amount || 0);
  const raised = Number(c.total_raised || 0);
  const pct = goal ? Math.min(100, (raised / goal) * 100) : 0;
  const open = c.status === 'furan';
  return (
    <View style={{ gap: 8 }}>
      {goal ? (
        <View style={{ height: 6, borderRadius: 3, backgroundColor: t.surface3, overflow: 'hidden' }}>
          <View style={{ width: `${Math.max(pct, 2)}%`, height: '100%', borderRadius: 3, backgroundColor: t.ink }} />
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Text style={{ flex: 1, fontSize: 14, color: t.muted, fontVariant: ['tabular-nums'] }}>
          <Text style={{ fontWeight: '700', color: t.ink }}>{moneyShort(raised, c.currency)}</Text>
          {goal ? ` ${tr('ee', 'of')} ${moneyShort(goal, c.currency)} · ${Math.round(pct)}%` : ''}
          {` · ${c.contributor_count} ${tr('tabaruc', 'gifts')}`}
        </Text>
        {give && open ? (
          <Pressable onPress={() => { tap('medium'); router.push({ pathname: '/bixi/[slug]', params: { slug: c.slug } }); }} accessibilityRole="button"
            style={({ pressed }) => ({ height: 34, paddingHorizontal: 14, borderRadius: Radius.pill, backgroundColor: t.ink, justifyContent: 'center', opacity: pressed ? 0.75 : 1 })}>
            <Text style={{ color: '#FFFFFF', fontSize: 13.5, fontWeight: '600' }}>{tr('Bixi', 'Give')}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

/** A ring that fills to pct. */
export function Ring({ pct, size = 64, stroke = 6, label }: { pct: number; size?: number; stroke?: number; label?: string }) {
  const t = useTheme();
  const r = (size - stroke) / 2;
  const len = 2 * Math.PI * r;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={t.surface3} strokeWidth={stroke} fill="none" />
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={t.ink} strokeWidth={stroke} fill="none" strokeLinecap="round"
          strokeDasharray={`${len} ${len}`} strokeDashoffset={len * (1 - Math.min(100, pct) / 100)} />
      </Svg>
      <Text style={{ fontSize: size / 4, fontWeight: '700', color: t.ink, fontVariant: ['tabular-nums'] }}>{label ?? `${Math.round(pct)}%`}</Text>
    </View>
  );
}

function Body({ text }: { text: string }) {
  const t = useTheme();
  const [all, setAll] = useState(false);
  const long = text.length > 180;
  return (
    <Text onPress={long ? () => setAll((v) => !v) : undefined} numberOfLines={all ? undefined : 3} style={{ fontSize: 15, lineHeight: 22, color: t.ink2 }}>
      {text}
    </Text>
  );
}

const placeOf = (country: string | null) => (country ? `${flag(country)} ` : '');

/* --------------------------------------------------------------- posts */

/**
 * One post. Memoised, and given only its own reaction totals: reacting to
 * one post redraws that post, not the whole feed.
 */
export const FeedPost = memo(function FeedPost({ p, count }: { p: Post; count?: Counts }) {
  const t = useTheme();
  if (p.kind === 'update') {
    const { u, camp } = p;
    const done = u.kind === 'dhammays';
    const media = mediaOf(u);
    return (
      <View style={{ gap: 12 }}>
        <Head camp={camp ? camp : { cover_url: null, category: '', slug: u.campaign_slug }} title={u.campaign_title}
          sub={`${placeOf(u.country)}${done ? tr('Shaqo la dhammeeyay', 'Work completed') : tr('War cusub', 'News')} · ${ago(u.created_at)}${u.location ? ` · ${u.location}` : ''}${u.latitude != null ? ' · 📍' : ''}`} />
        <View style={{ gap: 4 }}>
          <Text onPress={() => router.push({ pathname: '/war/[id]', params: { id: u.id } })} accessibilityRole="link" style={{ fontSize: 17, lineHeight: 23, fontWeight: '600', color: t.ink }}>{u.title}</Text>
          {u.body ? <Body text={u.body} /> : null}
        </View>
        {media.length ? <MediaCarousel items={media} ratio={1} onPress={() => openCampaign(u.campaign_slug)} /> : null}
        {done && u.confirmed_by_name ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Icon name="checkCircle" size={16} color={t.ink} width={1.9} />
            <Text style={{ fontSize: 13.5, color: t.ink2 }}>{tr(`Waxaa xaqiijiyay ${u.confirmed_by_name}`, `Checked by ${u.confirmed_by_name}`)}</Text>
          </View>
        ) : null}
        {camp ? <ProgressStrip c={camp} /> : null}
        <View style={{ gap: 10 }}>
          <Reactions id={u.id} counts={count} />
          <Pressable onPress={() => { tap(); router.push({ pathname: '/war/[id]', params: { id: u.id } }); }} accessibilityRole="link"
            accessibilityLabel={u.replies ? tr(`${u.replies} jawaab — akhri ama ka jawaab`, `${u.replies} replies — read or reply`) : tr('Ka jawaab', 'Reply')}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', opacity: pressed ? 0.6 : 1 })}>
            <Icon name="chat" size={16} color={t.muted} width={1.8} />
            <Text style={{ fontSize: 14, color: t.muted }}>{u.replies ? tr(`${u.replies} jawaab`, `${u.replies} ${u.replies === 1 ? 'reply' : 'replies'}`) : tr('Ka jawaab', 'Reply')}</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  if (p.kind === 'campaign') {
    const c = p.camp;
    return (
      <View style={{ gap: 12 }}>
        <Head camp={c} title={c.title} sub={`${placeOf(c.country)}${phaseOf(c) === 'upcoming' ? tr(`Soo socda · wuxuu bilaabanayaa ${soDate(c.starts_on)}`, `Coming up · starts ${soDate(c.starts_on)}`) : `${tr('Mashruuc cusub', 'New project')} · ${ago(c.created_at)}`}`} />
        <Pressable onPress={() => { tap(); openCampaign(c.slug); }} accessibilityRole="button" accessibilityLabel={c.title}
          style={({ pressed }) => ({ gap: 10, opacity: pressed ? 0.85 : 1 })}>
          <View style={{ aspectRatio: 16 / 10, borderRadius: Radius.lg, overflow: 'hidden', backgroundColor: t.surface2 }}><Cover c={c} /></View>
          {c.summary ? <Text numberOfLines={3} style={{ fontSize: 15, lineHeight: 22, color: t.ink2 }}>{c.summary}</Text> : null}
        </Pressable>
        <ProgressStrip c={c} />
      </View>
    );
  }

  if (p.kind === 'milestone') {
    const c = p.camp;
    return (
      <Pressable onPress={() => { tap(); openCampaign(c.slug); }} accessibilityRole="button" accessibilityLabel={`${c.title}: ${p.pct}%`}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 16, padding: 16, borderRadius: Radius.xl, backgroundColor: t.surface2, opacity: pressed ? 0.8 : 1 })}>
        <Ring pct={Number(c.percent_funded || p.pct)} size={68} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ fontSize: 13, color: t.muted }}>{tr('Guul', 'Milestone')} · {ago(p.at)}</Text>
          <Text style={{ fontSize: 16.5, fontWeight: '600', color: t.ink }}>
            {p.pct >= 100 ? tr('Yoolka waa la gaaray — mahadsanidiin!', 'Goal reached — thank you!') : tr(`Waxaa laga gudbay ${p.pct}% yoolka`, `Passed ${p.pct}% of the goal`)}
          </Text>
          <Text numberOfLines={1} style={{ fontSize: 13.5, color: t.muted }}>{c.title} · {moneyShort(c.total_raised, c.currency)}</Text>
        </View>
      </Pressable>
    );
  }

  if (p.kind === 'gifts') {
    const c = p.camp;
    const shown = p.names.slice(0, 2);
    const others = p.count - shown.length;
    const who = shown.length
      ? tr(`${shown.join(' iyo ')}${others > 0 ? ` iyo ${others} kale` : ''}`, `${shown.join(' and ')}${others > 0 ? ` and ${others} other${others > 1 ? 's' : ''}` : ''}`)
      : tr(`${p.count} qof`, `${p.count} ${p.count > 1 ? 'people' : 'person'}`);
    return (
      <Pressable onPress={() => { tap(); openCampaign(c.slug); }} accessibilityRole="button"
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, opacity: pressed ? 0.7 : 1 })}>
        <View style={{ width: 68, height: 40 }}>
          {(shown.length ? shown : ['?']).slice(0, 2).map((n, i) => (
            <View key={n + i} style={{ position: 'absolute', left: i * 28, borderRadius: 22, borderWidth: 2, borderColor: t.bg }}>
              <Avatar name={n === '?' ? null : n} anon={n === '?'} size={36} />
            </View>
          ))}
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ fontSize: 15, lineHeight: 21, color: t.ink }}>
            <Text style={{ fontWeight: '600' }}>{who}</Text>{tr(' ayaa ku deeqay ', ' gave to ')}<Text style={{ fontWeight: '600' }}>{c.title}</Text>
          </Text>
          <Text style={{ fontSize: 13, color: t.muted }}>{tr('Toddobaadkan', 'This week')} · {moneyShort(p.total, c.currency)} · {ago(p.at)}</Text>
        </View>
      </Pressable>
    );
  }

  if (p.kind === 'poll') return <PollCard p={p.poll} />;
  if (p.kind === 'notice') return <NoticeCard n={p.n} />;

  if (p.kind === 'event') {
    return (
      <View style={{ gap: 4 }}>
        <Text style={{ fontSize: 13, color: t.muted }}>{placeOf(p.country)}{tr('Munaasabad soo socota', 'Coming up')}</Text>
        <EventCard e={p.e} first />
      </View>
    );
  }

  const { w, camp } = p;
  const anon = w.name === 'Qof qarsoodi ah';
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 11 }}>
        <Avatar name={w.name} anon={anon} size={40} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={{ fontSize: 15, fontWeight: '600', color: t.ink }}>{anon ? tr('Qof qarsoodi ah', 'Someone') : w.name}</Text>
          <Text numberOfLines={1} style={{ fontSize: 13, color: t.muted }}>{tr('Erayo taageero', 'Words of support')} · {ago(w.created_at)}</Text>
        </View>
      </View>
      <Pressable onPress={camp ? () => { tap(); openCampaign(camp.slug); } : undefined} disabled={!camp}
        style={{ paddingVertical: 14, paddingHorizontal: 16, borderRadius: Radius.xl, borderTopLeftRadius: 6, backgroundColor: t.surface2, gap: 6 }}>
        <Text style={{ fontSize: 15.5, lineHeight: 23, color: t.ink }}>“{w.message}”</Text>
        {camp ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Icon name={catIcon(camp.category)} size={13} color={t.muted} width={1.8} />
            <Text numberOfLines={1} style={{ fontSize: 13, color: t.muted }}>{camp.title}</Text>
          </View>
        ) : null}
      </Pressable>
    </View>
  );
});

/** A post's own reaction totals (only news posts have them). */
export const countOf = (p: Post, counts: Record<string, Counts>) => (p.kind === 'update' ? counts[p.u.id] : undefined);

/** One post as a row of a feed: space, and a thin line above it (none above the first). */
export const FeedRow = memo(function FeedRow({ p, first, count }: { p: Post; first?: boolean; count?: Counts }) {
  const t = useTheme();
  return (
    <View style={{ paddingVertical: 20, borderTopWidth: first ? 0 : 1, borderTopColor: t.line }}>
      <FeedPost p={p} count={count} />
    </View>
  );
});

/** The feed: posts separated by space and a thin line, with something slotted in after the second. */
export function Feed({ posts, counts, insert }: { posts: Post[]; counts: Record<string, Counts>; insert?: React.ReactNode }) {
  const t = useTheme();
  return (
    <View>
      {posts.map((p, i) => (
        <View key={p.id}>
          {i === 2 && insert ? <View style={{ paddingVertical: 20, borderTopWidth: 1, borderTopColor: t.line }}>{insert}</View> : null}
          <FeedRow p={p} first={!i} count={countOf(p, counts)} />
        </View>
      ))}
      {posts.length < 3 && insert ? <View style={{ paddingVertical: 20, borderTopWidth: posts.length ? 1 : 0, borderTopColor: t.line }}>{insert}</View> : null}
    </View>
  );
}

/* --------------------------------------------------------------- pulse */

/** Gifts per week for the last n weeks, oldest first; the last is this week. */
export function weekly(rows: { amount: number; received_on: string }[], n = 8) {
  const out = Array.from({ length: n }, () => 0);
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  for (const r of rows) {
    const d = Date.parse(r.received_on);
    const k = Math.floor((today - d) / (7 * DAY));
    if (k >= 0 && k < n) out[n - 1 - k] += Number(r.amount || 0);
  }
  return out;
}

/**
 * The community at a glance: this month's gifts, eight weeks as bars, where
 * the money went, and — with `phases` (public_impact, the same figures as
 * the website) — how many projects are done, under way and coming up.
 */
export function Pulse({ weeks, raised, spent, projects, done, gifts, phases, onMore, onProgress }: {
  weeks: number[]; raised: number; spent: number; projects: number; done: number; gifts: number;
  phases?: { ongoing: number; upcoming: number; completed: number } | null; onMore?: () => void; onProgress?: () => void;
}) {
  const t = useTheme();
  const recent = weeks.slice(-4).reduce((s, x) => s + x, 0);
  const before = weeks.slice(0, 4).reduce((s, x) => s + x, 0);
  const change = before ? Math.round(((recent - before) / before) * 100) : null;
  const max = Math.max(1, ...weeks);
  const usedPct = raised ? Math.min(100, Math.round((spent / raised) * 100)) : 0;
  return (
    <View style={{ gap: 16, padding: 18, borderRadius: Radius.xl, backgroundColor: t.surface2 }}>
      {/* the figures read as one sentence; the links below stay separately reachable */}
      <View style={{ gap: 16 }} accessible
        accessibilityLabel={tr(`Bishan ${moneyShort(recent)} ayaa la helay. ${usedPct}% lacagta waa la geeyay mashaariicda.`, `${moneyShort(recent)} given this month. ${usedPct}% of the money has gone to projects.`)}>
      <View style={{ gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <Text style={{ fontSize: 13.5, color: t.muted }}>{tr('Deeqaha bishan', 'Given this month')}</Text>
          {change != null ? (
            <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: Radius.pill, backgroundColor: t.bg }}>
              <Text style={{ fontSize: 12.5, fontWeight: '600', color: change < 0 ? t.bad : t.ink, fontVariant: ['tabular-nums'] }}>{change >= 0 ? '▲' : '▼'} {Math.abs(change)}%</Text>
            </View>
          ) : null}
        </View>
        <Text style={{ fontSize: 32, fontWeight: '700', letterSpacing: -0.7, color: t.ink, fontVariant: ['tabular-nums'] }}>{moneyShort(recent)}</Text>
      </View>

      <View style={{ gap: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 6, height: 56 }}>
          {weeks.map((v, i) => (
            <View key={i} style={{ flex: 1, height: Math.max(4, (v / max) * 56), borderRadius: 4, backgroundColor: i === weeks.length - 1 ? t.ink : '#C4C4CB' }} />
          ))}
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={{ fontSize: 11.5, color: t.muted }}>{tr('8 toddobaad ka hor', '8 weeks ago')}</Text>
          <Text style={{ fontSize: 11.5, color: t.ink, fontWeight: '600' }}>{tr('Toddobaadkan', 'This week')}</Text>
        </View>
      </View>

      {raised ? (
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', height: 8, borderRadius: 4, overflow: 'hidden', backgroundColor: '#D9D9DE' }}>
            <View style={{ width: `${usedPct}%`, backgroundColor: t.ink }} />
          </View>
          <Text style={{ fontSize: 13.5, color: t.ink2 }}>
            <Text style={{ fontWeight: '700', color: t.ink }}>{usedPct}%</Text> {tr('lacagta la helay waxaa la geeyay mashaariicda', 'of the money given has reached the projects')}
            <Text style={{ color: t.muted }}> · {moneyShort(spent)} / {moneyShort(raised)}</Text>
          </Text>
        </View>
      ) : null}
      </View>

      <View style={{ flexDirection: 'row', gap: 10, paddingTop: 14, borderTopWidth: 1, borderTopColor: '#E4E4E7' }}>
        {phases ? (
          <>
            <Mini n={String(phases.completed)} l={tr('mashruuc la dhammeeyay', 'projects completed')} />
            <Mini n={String(phases.ongoing)} l={tr('hadda socda', 'under way now')} />
            <Mini n={String(phases.upcoming)} l={tr('soo socda', 'coming up')} />
          </>
        ) : (
          <>
            <Mini n={String(projects)} l={tr('mashruuc furan', 'open projects')} />
            <Mini n={String(done)} l={tr('shaqo la dhammeeyay', 'jobs completed')} />
            <Mini n={String(gifts)} l={tr('tabaruc labadii bilood', 'gifts in 2 months')} />
          </>
        )}
      </View>
      {onMore || onProgress ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {onProgress ? <PulseLink icon="flag" label={tr('Horumarka', 'Progress')} hint={tr('Waxa la qabtay, socda iyo soo socda', 'Done, under way and coming up')} onPress={onProgress} /> : null}
          {onMore ? <PulseLink icon="chart" label={onProgress ? tr('Xisaabta', 'Accounts') : tr('Eeg xisaabta oo dhan', 'See all the accounts')} hint={tr('Halka lacagtu ka timid iyo halka ay aaday', 'Where the money came from and went')} onPress={onMore} /> : null}
        </View>
      ) : null}
    </View>
  );
}

function PulseLink({ icon, label, hint, onPress }: { icon: IconName; label: string; hint: string; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable onPress={() => { tap(); onPress(); }} accessibilityRole="link" accessibilityHint={hint} hitSlop={6}
      style={({ pressed }) => ({ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 44, borderRadius: Radius.pill, backgroundColor: t.bg, opacity: pressed ? 0.7 : 1 })}>
      <Icon name={icon} size={16} color={t.ink} width={1.9} />
      <Text numberOfLines={1} style={{ fontSize: 14.5, fontWeight: '600', color: t.ink }}>{label}</Text>
    </Pressable>
  );
}

function Mini({ n, l }: { n: string; l: string }) {
  const t = useTheme();
  return (
    <View style={{ flex: 1, gap: 1 }}>
      <Text style={{ fontSize: 18, fontWeight: '700', color: t.ink, fontVariant: ['tabular-nums'] }}>{n}</Text>
      <Text numberOfLines={2} style={{ fontSize: 12, lineHeight: 16, color: t.muted }}>{l}</Text>
    </View>
  );
}
