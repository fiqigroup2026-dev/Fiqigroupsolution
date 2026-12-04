/**
 * The community's voice on this phone: votes in polls and taps on notices.
 * One anonymous id per phone (the same as reactions); what this phone chose
 * is remembered here so the screen shows it straight away.
 */
import { getPref, setPref } from './prefs';
import { voter } from './reactions';
import { supabase } from './supabase';

export const myVotes = () => getPref<Record<string, number>>('poll-votes', {});
export const myNoticeTaps = () => new Set(getPref<string[]>('notice-taps', []));

/** Vote (or take the vote back with null). Returns the new counts. */
export async function vote(poll: string, choice: number | null): Promise<number[]> {
  const { data, error } = await supabase.rpc('vote', { p_poll: poll, p_voter: voter(), p_choice: choice });
  if (error) throw new Error(error.message);
  const all = myVotes();
  if (choice === null) delete all[poll]; else all[poll] = choice;
  setPref('poll-votes', all);
  return (data as number[]) || [];
}

/** "Alle ha u naxariisto" / "Hambalyo" — returns the new total. */
export async function tapNotice(id: string, on: boolean): Promise<number> {
  const { data, error } = await supabase.rpc('notice_react', { p_notice: id, p_voter: voter(), p_on: on });
  if (error) throw new Error(error.message);
  const s = myNoticeTaps();
  if (on) s.add(id); else s.delete(id);
  setPref('notice-taps', [...s].slice(-500));
  return Number(data) || 0;
}

export async function submitNotice(p: { kind: string; title: string; body: string; name: string; contact: string; country: string | null }) {
  const { error } = await supabase.rpc('submit_notice', {
    p_kind: p.kind, p_title: p.title, p_body: p.body, p_name: p.name, p_contact: p.contact, p_country: p.country,
  });
  if (error) throw new Error(error.message);
}
