/**
 * Reactions on campaign news and proofs of work: 🤲 Duco, 🙏 Mahadsanid, ❤️.
 * Anonymous — a random id kept on this phone stands for "this person", so
 * each kind counts once per phone. Only the totals are public.
 */
import { useEffect, useState } from 'react';

import { getPref, setPref } from './prefs';
import { supabase } from './supabase';
import { tr } from '@/lib/i18n';

export type Kind = 'duco' | 'mahad' | 'jacayl';
export type Counts = { duco: number; mahad: number; jacayl: number };
export const ZERO: Counts = { duco: 0, mahad: 0, jacayl: 0 };
export const KINDS = (): [Kind, string, string][] => [['duco', '🤲', tr('Duco', 'Du’a')], ['mahad', '🙏', tr('Mahadsanid', 'Thanks')], ['jacayl', '❤️', tr('Jacayl', 'Love')]];

/** A version-4 style id; not a secret, only "the same phone as before". */
export function newId() {
  const hex = Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16));
  hex[12] = '4';
  hex[16] = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  const s = hex.join('');
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
}

export function voter() {
  let v = getPref<string | null>('voter', null);
  if (!v) { v = newId(); setPref('voter', v); }
  return v;
}

const reacted = () => getPref<Record<string, Kind[]>>('reacted', {});
export const myReactions = (id: string) => reacted()[id] || [];

export async function getCounts(ids: string[]): Promise<Record<string, Counts>> {
  if (!ids.length) return {};
  const { data } = await supabase.from('update_reaction_counts').select('update_id, duco, mahad, jacayl').in('update_id', ids.slice(0, 200));
  return Object.fromEntries((data || []).map((r: Counts & { update_id: string }) => [r.update_id, { duco: r.duco, mahad: r.mahad, jacayl: r.jacayl }]));
}

/** Add or take back one reaction; returns the new totals. */
export async function react(id: string, kind: Kind, on: boolean): Promise<Counts> {
  const { data, error } = await supabase.rpc('react', { p_update: id, p_voter: voter(), p_kind: kind, p_on: on });
  if (error) throw error;
  const all = reacted();
  const mine = new Set(all[id] || []);
  if (on) mine.add(kind); else mine.delete(kind);
  all[id] = [...mine];
  // keep the memory small: the newest 500 updates are plenty
  const keys = Object.keys(all);
  if (keys.length > 500) for (const k of keys.slice(0, keys.length - 500)) delete all[k];
  setPref('reacted', all);
  const row = (Array.isArray(data) ? data[0] : data) as Counts | undefined;
  return row ? { duco: row.duco, mahad: row.mahad, jacayl: row.jacayl } : ZERO;
}

/** Totals for a list of updates, refreshed when the list changes. */
export function useCounts(ids: string[]) {
  const key = ids.join(',');
  const [map, setMap] = useState<Record<string, Counts>>({});
  useEffect(() => {
    let alive = true;
    getCounts(key ? key.split(',') : []).then((m) => { if (alive) setMap(m); }).catch(() => {});
    return () => { alive = false; };
  }, [key]);
  return map;
}
