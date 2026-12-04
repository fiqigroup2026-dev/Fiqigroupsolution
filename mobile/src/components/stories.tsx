/**
 * Stories on Hoyga: one round photo per campaign that posted news with
 * photos lately (proof of finished work first). A dark ring = not seen yet.
 * Tapping opens the full-screen viewer (src/app/sheeko.tsx).
 */
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { type Update, publicFile } from '@/lib/api';
import { mineFirst } from '@/lib/country';
import { getPref, setPref } from '@/lib/prefs';
import { tap, useTheme } from '@/ui/kit';

const DAYS = 60;
export type StoryGroup = { campaign_id: string; slug: string; title: string; country: string | null; items: Update[] };

/** Recent updates with photos, grouped by campaign — the visitor's country first, newest first. */
export function storyGroups(updates: Update[], country: string | null): StoryGroup[] {
  const since = Date.now() - DAYS * 864e5;
  const by = new Map<string, StoryGroup>();
  for (const u of updates) {
    if (!u.photos?.length || new Date(u.created_at).getTime() < since) continue;
    const g = by.get(u.campaign_id) || { campaign_id: u.campaign_id, slug: u.campaign_slug, title: u.campaign_title, country: u.country, items: [] };
    g.items.push(u);
    by.set(u.campaign_id, g);
  }
  const groups = [...by.values()].map((g) => ({ ...g, items: g.items.sort((a, b) => a.created_at.localeCompare(b.created_at)) }));
  groups.sort((a, b) => b.items[b.items.length - 1].created_at.localeCompare(a.items[a.items.length - 1].created_at));
  return mineFirst(groups, country);
}

export const seenStories = () => new Set(getPref<string[]>('story-seen', []));
export function markSeen(id: string) {
  const s = getPref<string[]>('story-seen', []);
  if (s.includes(id)) return;
  setPref('story-seen', [id, ...s].slice(0, 400));
}

export function StoriesRow({ updates, country }: { updates: Update[]; country: string | null }) {
  const t = useTheme();
  const groups = useMemo(() => storyGroups(updates, country), [updates, country]);
  const seen = seenStories();
  if (!groups.length) return null;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14, paddingRight: 20 }} style={{ marginRight: -20 }}>
      {groups.map((g) => {
        const last = g.items[g.items.length - 1];
        const fresh = g.items.some((u) => !seen.has(u.id));
        const proof = g.items.some((u) => u.kind === 'dhammays');
        const src = publicFile(last.photos![0]);
        return (
          <Pressable key={g.campaign_id} accessibilityRole="button" accessibilityLabel={`Sheekada ${g.title}`}
            onPress={() => { tap(); router.push({ pathname: '/sheeko', params: { c: g.campaign_id } }); }}
            style={({ pressed }) => ({ width: 74, alignItems: 'center', gap: 6, opacity: pressed ? 0.7 : 1 })}>
            <View style={{ width: 70, height: 70, borderRadius: 35, padding: 3, borderWidth: 2.5, borderColor: fresh ? t.ink : t.line2 }}>
              <View style={{ flex: 1, borderRadius: 32, overflow: 'hidden', backgroundColor: t.surface2 }}>
                {src ? <Image accessibilityLabel="" accessible={false} source={{ uri: src }} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={150} /> : null}
              </View>
              {proof ? (
                <View style={{ position: 'absolute', right: -2, bottom: -2, width: 22, height: 22, borderRadius: 11, backgroundColor: t.bg, alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ fontSize: 13 }}>✅</Text>
                </View>
              ) : null}
            </View>
            <Text numberOfLines={1} style={{ fontSize: 12, color: fresh ? t.ink : t.muted, fontWeight: fresh ? '600' : '400', maxWidth: 74 }}>{g.title}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}
