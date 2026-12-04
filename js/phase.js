/**
 * Fiqi Group — where a published project stands, shared by the website and
 * the portal. The same rule as public.campaign_phase() in the database and
 * phaseOf() in the app, so all three always agree:
 *   draft      not published, or still qabyo (nobody sees it)
 *   completed  closed (xiran)
 *   upcoming   open, but its start date is still ahead (Mogadishu time)
 *   ongoing    everything else
 */
export const mogadishuToday = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);

export function phaseOf(c, today = mogadishuToday()) {
  if (c.is_published === false || c.status === 'qabyo') return 'draft';
  if (c.status === 'xiran') return 'completed';
  return c.starts_on && c.starts_on > today ? 'upcoming' : 'ongoing';
}

/**
 * The public summary (public_impact). When the database can't give it — not
 * deployed yet, or the call fails — the figures that can be counted from the
 * projects themselves are, and the rest are left null (pages hide those
 * rather than show a wrong 0). `partial: true` marks that case.
 */
export async function loadImpact(supabase, rows = null) {
  const { data, error } = await supabase.rpc('public_impact');
  if (!error && data) return data;
  const camps = rows || (await supabase.from('campaign_totals').select('status, starts_on, currency, total_raised, total_spent, contributor_count, category, country')).data;
  if (!camps) return null;
  const today = mogadishuToday();
  const projects = { upcoming: 0, ongoing: 0, completed: 0 };
  const causes = new Map();
  let raised = 0, spent = 0, gifts = 0;
  for (const c of camps) {
    const p = phaseOf(c, today);
    if (p in projects) projects[p] += 1;
    if (c.currency && c.currency !== 'USD') continue; // the same US-dollar rule as the summary
    raised += Number(c.total_raised) || 0;
    spent += Number(c.total_spent) || 0;
    gifts += Number(c.contributor_count) || 0;
    if (Number(c.total_spent) > 0) causes.set(c.category || 'Kale', (causes.get(c.category || 'Kale') || 0) + Number(c.total_spent));
  }
  return {
    partial: true, raised, spent, gifts, projects,
    countries: new Set(camps.map((c) => c.country).filter(Boolean)).size,
    causes: [...causes].map(([category, total]) => ({ category, spent: total })).sort((a, b) => b.spent - a.spent),
    months: [], proofs: null, news: null, wells: null, households: null, people: null, helped: null, volunteers: null, events_upcoming: null,
    updated_at: new Date().toISOString(),
  };
}
