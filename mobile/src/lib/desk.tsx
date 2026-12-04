/**
 * The staff workspace's shared data: what is waiting, the conversations,
 * campaign totals, the last six months of gifts and recent activity.
 * Loaded once for all staff tabs, refreshed every minute, and within
 * seconds when something changes: a chat message, or a request, an expense
 * or a gift recorded elsewhere (lib/live.ts). Background refreshes are quiet.
 */
import { createContext, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';

import { type Campaign, fetchAll } from './api';
import { listThreads, subscribeChat, type Thread } from './chat';
import { listenLive } from './live';
import { useSession } from './session';
import { type Case, type Expense, type Volunteer } from './staff';
import { supabase } from './supabase';

export type Moderation = { id: string; table: 'support_messages' | 'fundraisers' | 'notices'; title: string; text: string | null; campaign_id: string; created_at: string };
export type Activity = { id: number; at: string; actor_name: string | null; action: string; entity: string; summary: string | null };
export type Desk = {
  expenses: Expense[]; mine: Expense[]; cases: Case[]; volunteers: Volunteer[]; threads: Thread[]; moderation: Moderation[];
  campaigns: Campaign[]; months: { month: string; amount: number }[]; activity: Activity[];
  campaign: Record<string, string>; person: Record<string, string>;
};

async function load(me: string): Promise<Desk> {
  const since = new Date(); since.setMonth(since.getMonth() - 5); since.setDate(1);
  const [exp, mine, cases, vols, threads, words, pages, camps, gifts, audit, people, notes] = await Promise.all([
    supabase.from('expenses').select('*').eq('status', 'la gudbiyay').order('created_at', { ascending: true }),
    supabase.from('expenses').select('*').eq('recorded_by', me).order('updated_at', { ascending: false }).limit(20),
    supabase.from('help_requests').select('*').order('created_at', { ascending: false }).limit(300),
    supabase.from('volunteers').select('*').order('created_at', { ascending: false }).limit(300),
    listThreads().catch(() => [] as Thread[]),
    supabase.from('support_messages').select('id, name, message, campaign_id, created_at').eq('status', 'sugaya').limit(50),
    supabase.from('fundraisers').select('id, display_name, title, story, campaign_id, created_at').eq('status', 'sugaya').limit(50),
    supabase.from('campaign_totals').select('*'),
    // every gift of the six months, page by page (one request stops at 1,000)
    fetchAll<{ amount: number; received_on: string }>(() => supabase.from('contributions').select('amount, received_on').eq('status', 'la helay').gte('received_on', since.toISOString().slice(0, 10)).order('id')),
    supabase.from('audit_log').select('id, at, actor_name, action, entity, summary').order('at', { ascending: false }).limit(12),
    supabase.from('profiles').select('id, full_name'),
    supabase.from('notices').select('id, kind, title, body, name, contact, created_at').eq('status', 'sugaya').limit(50),
  ]);
  const campaigns = (camps.data || []) as Campaign[];
  const byMonth: Record<string, number> = {};
  for (let i = 0; i < 6; i++) { const d = new Date(since); d.setMonth(since.getMonth() + i); byMonth[d.toISOString().slice(0, 7)] = 0; }
  for (const g of (gifts.data || []) as { amount: number; received_on: string }[]) {
    const k = g.received_on.slice(0, 7);
    if (k in byMonth) byMonth[k] += Number(g.amount);
  }
  return {
    expenses: (exp.data || []) as Expense[],
    mine: (mine.data || []) as Expense[],
    cases: (cases.data || []) as Case[],
    volunteers: (vols.data || []) as Volunteer[],
    threads,
    moderation: [
      ...((words.data || []) as { id: string; name: string; message: string; campaign_id: string; created_at: string }[])
        .map((w) => ({ id: w.id, table: 'support_messages' as const, title: `Eray taageero · ${w.name}`, text: w.message, campaign_id: w.campaign_id, created_at: w.created_at })),
      ...((pages.data || []) as { id: string; display_name: string; title: string; story: string | null; campaign_id: string; created_at: string }[])
        .map((p) => ({ id: p.id, table: 'fundraisers' as const, title: `Bog shakhsi · ${p.display_name} — ${p.title}`, text: p.story, campaign_id: p.campaign_id, created_at: p.created_at })),
      ...((notes.data || []) as { id: string; kind: string; title: string; body: string | null; name: string; contact: string; created_at: string }[])
        .map((n) => ({ id: n.id, table: 'notices' as const, title: `Ogeysiis (${n.kind}) · ${n.title}`, text: [n.body, `${n.name} · ${n.contact}`].filter(Boolean).join(' — '), campaign_id: '', created_at: n.created_at })),
    ],
    campaigns,
    months: Object.entries(byMonth).map(([month, amount]) => ({ month, amount })),
    activity: (audit.data || []) as Activity[],
    campaign: Object.fromEntries(campaigns.map((c) => [c.campaign_id, c.title])),
    person: Object.fromEntries(((people.data || []) as { id: string; full_name: string }[]).map((p) => [p.id, p.full_name])),
  };
}

type Ctx = { desk: Desk | null; loading: boolean; refreshing: boolean; refresh: (quiet?: boolean) => Promise<void>; counts: { approve: number; cases: number; chat: number; follow: number } };
const DeskCtx = createContext<Ctx | null>(null);
export const useDesk = () => {
  const v = useContext(DeskCtx);
  if (!v) throw new Error('DeskProvider missing');
  return v;
};

export function DeskProvider({ children }: { children: ReactNode }) {
  const { profile } = useSession();
  const [desk, setDesk] = useState<Desk | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const me = profile?.id || '';
  const busy = useRef(false);

  const refresh = useCallback(async (quiet = false) => {
    if (!me || busy.current) return;
    busy.current = true;
    if (!quiet) setRefreshing(true); // only a pull shows the spinner
    try { setDesk(await load(me)); } catch { /* keep the last good data */ }
    finally { busy.current = false; setRefreshing(false); setLoading(false); }
  }, [me]);

  useEffect(() => {
    if (!me) return;
    const first = setTimeout(() => refresh(true), 0);
    const id = setInterval(() => refresh(true), 60_000);
    let soon: ReturnType<typeof setTimeout> | undefined;
    const offLive = listenLive((changed) => {
      if (!['staff', 'money', 'community', 'campaigns'].some((a) => changed.has(a))) return;
      clearTimeout(soon);
      soon = setTimeout(() => refresh(true), 1500); // a burst of changes, one refresh
    });
    const off = subscribeChat(() => { listThreads().then((threads) => setDesk((d) => (d ? { ...d, threads } : d))).catch(() => {}); });
    return () => { clearTimeout(first); clearInterval(id); off(); offLive(); clearTimeout(soon); };
  }, [me, refresh]);

  const today = new Date().toISOString().slice(0, 10);
  const approver = !!profile && ['maamule', 'guddi'].includes(profile.role);
  const counts = {
    approve: (desk?.expenses.filter((e) => approver && e.recorded_by !== me).length || 0) + (desk?.moderation.length || 0),
    cases: desk?.cases.filter((c) => c.status === 'cusub').length || 0,
    chat: desk?.threads.reduce((s, t) => s + (t.unread_staff || 0), 0) || 0,
    follow: desk?.cases.filter((c) => c.status === 'la caawiyay' && c.follow_up_on && c.follow_up_on <= today).length || 0,
  };
  return <DeskCtx.Provider value={{ desk, loading, refreshing, refresh, counts }}>{children}</DeskCtx.Provider>;
}
