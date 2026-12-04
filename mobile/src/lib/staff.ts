/**
 * Staff data — read and written under the signed-in person's own session,
 * so Row Level Security, the two-person expense rule and 2-step
 * verification are enforced by the database exactly as on the website.
 */
import { supabase } from './supabase';

export type Expense = {
  id: string; created_at: string; updated_at: string; campaign_id: string; title: string; description: string | null; amount: number; currency: string;
  payee: string | null; spent_on: string; receipt_url: string | null; status: string; recorded_by: string | null; fund: string; zakat_category: string | null;
};
export type Case = {
  id: string; created_at: string; updated_at: string; ref_code: string; full_name: string; phone: string; village: string | null; district: string | null;
  category: string; urgency: 'caadi' | 'degdeg'; household_size: number | null; description: string; for_someone_else: boolean; status: string;
  assigned_to: string | null; decision_note: string | null; support_given: string | null; support_amount: number | null; decided_by: string | null;
  decided_at: string | null; follow_up_on: string | null; subject_name: string | null; relation: string | null; contact_pref: string; email: string | null;
  /** The country (branch) the request belongs to; null = head office. */
  country: string | null;
};
export type Note = { id: string; created_at: string; request_id: string; author: string | null; kind: string; body: string };
export type Volunteer = {
  id: string; created_at: string; full_name: string; phone: string; email: string | null; area: string | null; skills: string[];
  availability: string[]; note: string | null; status: string; staff_note: string | null;
};

export const CASE_STATUS: Record<string, [string, 'info' | 'warn' | 'ok' | 'bad' | 'mute']> = {
  cusub: ['Cusub', 'info'], 'la eegayaa': ['La eegayaa', 'warn'], 'la ansixiyay': ['La ansixiyay', 'ok'],
  'la caawiyay': ['La caawiyay', 'ok'], 'la diiday': ['La diiday', 'bad'], 'la xiray': ['La xiray', 'mute'],
};
export const needName = (c: Pick<Case, 'for_someone_else' | 'subject_name' | 'full_name'>) => (c.for_someone_else && c.subject_name) || c.full_name;

export async function loadDesk() {
  const [exp, cases, vols, camps, people] = await Promise.all([
    supabase.from('expenses').select('*').eq('status', 'la gudbiyay').order('created_at', { ascending: true }),
    supabase.from('help_requests').select('*').order('created_at', { ascending: false }).limit(300),
    supabase.from('volunteers').select('*').order('created_at', { ascending: false }).limit(300),
    supabase.from('campaigns').select('id, title'),
    supabase.from('profiles').select('id, full_name'),
  ]);
  return {
    expenses: (exp.data || []) as Expense[],
    cases: (cases.data || []) as Case[],
    volunteers: (vols.data || []) as Volunteer[],
    campaign: Object.fromEntries(((camps.data || []) as { id: string; title: string }[]).map((c) => [c.id, c.title])),
    person: Object.fromEntries(((people.data || []) as { id: string; full_name: string }[]).map((p) => [p.id, p.full_name])),
  };
}

export async function loadCase(id: string) {
  const [c, notes, people] = await Promise.all([
    supabase.from('help_requests').select('*').eq('id', id).maybeSingle(),
    supabase.from('help_request_notes').select('*').eq('request_id', id).order('created_at', { ascending: true }),
    supabase.from('profiles').select('id, full_name'),
  ]);
  if (c.error) throw new Error(c.error.message);
  const phoneKey = String((c.data as Case | null)?.phone || '').replace(/\D/g, '').slice(-9);
  const others = phoneKey ? await supabase.from('help_requests').select('id, ref_code, category, status, created_at, support_amount').eq('phone_key', phoneKey).neq('id', id) : { data: [] };
  return {
    c: c.data as Case | null,
    notes: (notes.data || []) as Note[],
    others: (others.data || []) as Pick<Case, 'id' | 'ref_code' | 'category' | 'status' | 'created_at' | 'support_amount'>[],
    person: Object.fromEntries(((people.data || []) as { id: string; full_name: string }[]).map((p) => [p.id, p.full_name])),
  };
}

export async function receiptLink(path: string) {
  if (/^https?:\/\//.test(path)) return path;
  const { data } = await supabase.storage.from('rasiidyo').createSignedUrl(path, 300);
  return data?.signedUrl || null;
}
