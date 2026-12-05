/**
 * Push notifications for the Fiqi Group app, sent through Expo's push service.
 *
 * The database queues an event in push_outbox (push_enqueue) and wakes the
 * ogeysiis function with { push: id }. Here the event becomes one message
 * per phone that asked for it:
 *   war          news / proof of work → phones following the campaign, and
 *                donors who gave to it while signed in
 *   olole_cusub  a new campaign → phones in its country (all phones for a
 *                head-office campaign) that keep "olole_cusub" on
 *   codsi        a help request's status → phones watching it (status only —
 *                never the requester's name, phone or story)
 *   fariin       a chat message → the other members of a group or direct
 *                conversation, or the member when the organisation replies
 *   munaasabad   a new community event → phones in its country (all phones
 *                for a head-office event) that keep "olole_cusub" on
 *   codbixin     a published community poll → the same phones
 *   ogeysiis_bulsho  an approved community notice (a passing, a wedding, a
 *                birth, an achievement) → the same phones
 *   ururiye      to a personal fundraiser's owner: the page was approved, or
 *                someone gave through it
 *   xubinnimo    to a member on the 1st: this month's dues aren't recorded
 *                yet (skipped if they were paid since it was queued)
 *   ballanqaad   to a donor whose pledge (made while signed in) falls due
 *                (skipped if it was received or cancelled meanwhile)
 * Every phone can switch each kind off (push_devices.prefs). A phone Expo
 * reports as gone (DeviceNotRegistered) is switched off.
 *
 * EXPO_ACCESS_TOKEN (optional secret): only needed if "enhanced push
 * security" is turned on for the project in the Expo dashboard.
 */
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.118.0';

type Row = { id: number; event: 'war' | 'olole_cusub' | 'codsi' | 'fariin' | 'munaasabad' | 'codbixin' | 'ogeysiis_bulsho' | 'ururiye' | 'xubinnimo' | 'ballanqaad'; ref_id: string; detail: string | null };
type Device = { id: string; token: string };
type Message = { title: string; body: string; url: string; channel: 'war' | 'codsi' | 'fariin' };

const EXPO = 'https://exp.host/--/api/v2/push/send';

const STATUS: Record<string, string> = {
  'la eegayaa': 'Codsigaaga hadda waa la eegayaa.',
  'la ansixiyay': 'Codsigaaga waa la ansixiyay — waa laguula soo xiriiri doonaa.',
  'la diiday': 'Go’aan ayaa laga gaaray codsigaaga. Fur si aad u aragto.',
  'la caawiyay': 'Caawimaadda waa la bixiyay. Alle ha fududeeyo.',
};

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
const MONTHS = ['Janaayo', 'Febraayo', 'Maarso', 'Abriil', 'Maajo', 'Juun', 'Luulyo', 'Agoosto', 'Sebtembar', 'Oktoobar', 'Nofembar', 'Disembar'];
const amount = (n: number | string, cur: string) => {
  const v = Number(n || 0);
  const s = v.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 });
  return cur === 'SOS' ? `${s} SOS` : `$${s}`;
};
const addMonth = (iso: string) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + 1); return d.toISOString().slice(0, 10); };

/** Active phones, optionally only those that keep this kind of notification on. */
async function devices(admin: SupabaseClient, pref: string, filter: (q: any) => any): Promise<Device[]> {
  // deno-lint-ignore no-explicit-any
  let q: any = admin.from('push_devices').select('id, token').is('disabled_at', null).not(`prefs->>${pref}`, 'eq', 'false');
  q = filter(q);
  const { data } = await q.limit(20000);
  return (data || []) as Device[];
}

/** Who gets it, and what it says. Null: nothing to send (row gone or not public). */
async function compose(admin: SupabaseClient, row: Row): Promise<{ to: Device[]; msg: Message } | null> {
  if (row.event === 'war') {
    const { data: u } = await admin.from('campaign_updates').select('id, title, kind, is_published, campaign_id').eq('id', row.ref_id).maybeSingle();
    if (!u?.is_published) return null;
    const { data: c } = await admin.from('campaigns').select('id, slug, title, is_published').eq('id', u.campaign_id).maybeSingle();
    if (!c?.is_published) return null;
    const [{ data: f }, { data: g }] = await Promise.all([
      admin.from('push_follows').select('device_id').eq('campaign_id', c.id).limit(20000),
      admin.from('contributions').select('profile_id').eq('campaign_id', c.id).eq('status', 'la helay').not('profile_id', 'is', null).limit(20000),
    ]);
    const ids = [...new Set((f || []).map((x: { device_id: string }) => x.device_id))];
    const people = [...new Set((g || []).map((x: { profile_id: string }) => x.profile_id))];
    const a = ids.length ? await devices(admin, 'war', (q) => q.in('id', ids)) : [];
    const b = people.length ? await devices(admin, 'war', (q) => q.in('profile_id', people)) : [];
    const proof = u.kind === 'dhammays';
    return {
      to: [...a, ...b],
      msg: {
        title: proof ? `✅ ${clip(c.title, 60)}` : clip(c.title, 70),
        body: proof ? `Shaqada waa la dhammeeyay: ${clip(u.title, 120)}` : clip(u.title, 140),
        url: `/olole/${c.slug}`, channel: 'war',
      },
    };
  }

  if (row.event === 'olole_cusub') {
    const { data: c } = await admin.from('campaigns').select('slug, title, location, country, is_published, status').eq('id', row.ref_id).maybeSingle();
    if (!c?.is_published || c.status !== 'furan') return null;
    // A country's campaign: phones in that country. Head office's: everyone.
    const to = await devices(admin, 'olole_cusub', (q) => (c.country ? q.eq('country', c.country) : q));
    return { to, msg: { title: 'Olole cusub', body: clip([c.title, c.location].filter(Boolean).join(' · '), 150), url: `/olole/${c.slug}`, channel: 'war' } };
  }

  if (row.event === 'munaasabad') {
    const { data: e } = await admin.from('events').select('id, title, starts_at, location, country, is_published').eq('id', row.ref_id).maybeSingle();
    if (!e?.is_published || new Date(e.starts_at).getTime() < Date.now()) return null;
    const to = await devices(admin, 'olole_cusub', (q) => (e.country ? q.eq('country', e.country) : q));
    const when = new Date(e.starts_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Africa/Mogadishu' });
    return { to, msg: { title: 'Munaasabad cusub', body: clip([e.title, when, e.location].filter(Boolean).join(' · '), 150), url: `/munaasabad/${e.id}`, channel: 'war' } };
  }

  if (row.event === 'codbixin') {
    const { data: p } = await admin.from('polls').select('id, question, country, is_published, closes_at').eq('id', row.ref_id).maybeSingle();
    if (!p?.is_published || (p.closes_at && new Date(p.closes_at).getTime() < Date.now())) return null;
    const to = await devices(admin, 'olole_cusub', (q) => (p.country ? q.eq('country', p.country) : q));
    return { to, msg: { title: 'Codbixin cusub — codkaaga ku dar', body: clip(p.question, 150), url: '/bulshada', channel: 'war' } };
  }

  if (row.event === 'ogeysiis_bulsho') {
    const { data: n } = await admin.from('notices').select('id, kind, title, country, status').eq('id', row.ref_id).maybeSingle();
    if (n?.status !== 'la ansixiyay') return null;
    const to = await devices(admin, 'olole_cusub', (q) => (n.country ? q.eq('country', n.country) : q));
    const head: Record<string, string> = { geeri: 'Geeri · Innaa lillaahi wa innaa ilayhi raajicuun', aroos: 'Aroos 🎉', dhalasho: 'Dhalasho 👶', guul: 'Guul 🎓', ogeysiis: 'Ogeysiis bulsho' };
    return { to, msg: { title: head[n.kind] || 'Ogeysiis bulsho', body: clip(n.title, 150), url: '/bulshada', channel: 'war' } };
  }

  if (row.event === 'ururiye') {
    const { data: f } = await admin.from('fundraisers').select('id, slug, title, owner_id, status, campaign_id').eq('id', row.ref_id).maybeSingle();
    if (!f?.owner_id || f.status !== 'la ansixiyay') return null;
    const { data: c } = await admin.from('campaigns').select('slug').eq('id', f.campaign_id).maybeSingle();
    const to = await devices(admin, 'war', (q) => q.eq('profile_id', f.owner_id));
    const url = `/ururiye/${f.slug}?c=${c?.slug || ''}`;
    if (row.detail === 'ansixin') return { to, msg: { title: 'Boggaaga waa la ansixiyay 🎉', body: clip(`${f.title} — hadda wadaag xiriirka.`, 150), url, channel: 'war' } };
    const amount = Number(String(row.detail || '').replace(/^deeq:/, ''));
    return { to, msg: { title: 'Deeq cusub boggaaga', body: clip(`${Number.isFinite(amount) ? `${amount} · ` : ''}${f.title}`, 150), url, channel: 'war' } };
  }

  if (row.event === 'xubinnimo') {
    const { data: m } = await admin.from('members').select('id, profile_id, monthly_amount, currency, joined_on, is_active').eq('id', row.ref_id).maybeSingle();
    if (!m?.is_active || !m.profile_id || !/^\d{4}-\d{2}$/.test(row.detail || '')) return null;
    const month = `${row.detail}-01`;
    const { data: paid } = await admin.from('contributions').select('period').eq('member_id', m.id).eq('status', 'la helay').not('period', 'is', null).limit(2000);
    const have = new Set((paid || []).map((x: { period: string }) => String(x.period).slice(0, 10)));
    if (have.has(month)) return null;                       // paid since the reminder was queued
    let owed = 0;
    for (let d = String(m.joined_on).slice(0, 7) + '-01', i = 0; d <= month && i < 240; d = addMonth(d), i++) if (!have.has(d)) owed++;
    const to = await devices(admin, 'xasuusin', (q) => q.eq('profile_id', m.profile_id));
    const each = amount(m.monthly_amount, m.currency);
    const name = MONTHS[Number(row.detail!.slice(5, 7)) - 1];
    return {
      to,
      msg: {
        title: `Xubinnimada ${name}`,
        body: owed > 1
          ? `${each} bishan · ${owed} bilood oo aan weli la diiwaan gelin (${amount(owed * Number(m.monthly_amount), m.currency)}). Haddii aad bixisay, mahadsanid — xisaabiyaha ayaa diiwaan gelinaya.`
          : `${each} bishan. Haddii aad horay u bixisay, mahadsanid — xisaabiyaha ayaa diiwaan gelinaya.`,
        url: '/aniga', channel: 'war',
      },
    };
  }

  if (row.event === 'ballanqaad') {
    const { data: c } = await admin.from('contributions').select('id, profile_id, amount, currency, status, campaign_id').eq('id', row.ref_id).maybeSingle();
    if (!c?.profile_id || c.status !== 'ballanqaad') return null;   // received or cancelled since
    const { data: k } = await admin.from('campaigns').select('slug, title, is_published').eq('id', c.campaign_id).maybeSingle();
    const to = await devices(admin, 'xasuusin', (q) => q.eq('profile_id', c.profile_id));
    return {
      to,
      msg: {
        title: 'Ballanqaadkaaga',
        body: clip(`${amount(c.amount, c.currency)} · ${k?.title || 'ololaha'} — waqtigii la ballamay waa la gaaray. Haddii aad bixisay, mahadsanid.`, 170),
        url: k?.is_published ? `/olole/${k.slug}` : '/aniga', channel: 'war',
      },
    };
  }

  if (row.event === 'codsi') {
    const { data: h } = await admin.from('help_requests').select('id, ref_code').eq('id', row.ref_id).maybeSingle();
    if (!h) return null;
    const { data: w } = await admin.from('push_watches').select('device_id').eq('request_id', h.id);
    const ids = (w || []).map((x: { device_id: string }) => x.device_id);
    const to = ids.length ? await devices(admin, 'codsi', (q) => q.in('id', ids)) : [];
    return { to, msg: { title: `Codsiga ${h.ref_code}`, body: STATUS[row.detail || ''] || 'Xaaladda codsigaaga way isbeddeshay.', url: `/caawimaad?ref=${h.ref_code}`, channel: 'codsi' } };
  }

  // fariin
  const { data: m } = await admin.from('chat_messages').select('id, thread_id, sender, author, author_name, body, kind, deleted_at').eq('id', Number(row.ref_id)).maybeSingle();
  if (!m || m.kind !== 'qoraal' || m.deleted_at) return null;
  const { data: t } = await admin.from('chat_threads').select('id, kind, name, member_id').eq('id', m.thread_id).maybeSingle();
  if (!t) return null;
  let people: string[] = [];
  if (t.kind === 'xubin') people = m.sender === 'shaqaale' && t.member_id ? [t.member_id] : [];
  else if (t.kind === 'gaar' || t.kind === 'koox') {
    const { data: mem } = await admin.from('chat_members').select('user_id').eq('thread_id', t.id);
    people = (mem || []).map((x: { user_id: string }) => x.user_id).filter((id: string) => id !== m.author);
  }
  if (!people.length) return { to: [], msg: { title: '', body: '', url: '', channel: 'fariin' } };
  const to = await devices(admin, 'fariin', (q) => q.in('profile_id', people));
  const who = (m.author_name || '').trim();
  const title = t.kind === 'xubin' ? 'Fiqi Group' : t.kind === 'koox' ? clip(t.name || 'Koox', 60) : clip(who || 'Fariin cusub', 60);
  const body = t.kind === 'koox' && who ? `${who.split(' ')[0]}: ${m.body}` : m.body;
  return { to, msg: { title, body: clip(body, 160), url: `/chat/${t.id}`, channel: 'fariin' } };
}

/** Send one queued notification. Claims the row first, so it is sent once. */
export async function deliverPush(admin: SupabaseClient, id: number) {
  const { data: claimed } = await admin.from('push_outbox').update({ status: 'la diray', sent_at: new Date().toISOString() })
    .eq('id', id).eq('status', 'sugaya').select('id, event, ref_id, detail').maybeSingle();
  if (!claimed) return;
  const row = claimed as Row;
  try {
    const out = await compose(admin, row);
    const seen = new Set<string>();
    const to = (out?.to || []).filter((d) => !seen.has(d.token) && seen.add(d.token));
    if (!out || !to.length) {
      await admin.from('push_outbox').update({ status: 'madhan', sent: 0 }).eq('id', row.id);
      return;
    }
    const headers: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'application/json' };
    const token = Deno.env.get('EXPO_ACCESS_TOKEN');
    if (token) headers.Authorization = `Bearer ${token}`;
    let sent = 0;
    const gone: string[] = [];
    for (let i = 0; i < to.length; i += 100) {
      const chunk = to.slice(i, i + 100);
      const messages = chunk.map((d) => ({
        to: d.token, title: out.msg.title, body: out.msg.body, data: { url: out.msg.url },
        sound: 'default', channelId: out.msg.channel, priority: out.msg.channel === 'fariin' ? 'high' : 'default',
      }));
      let res: Response | null = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        res = await fetch(EXPO, { method: 'POST', headers, body: JSON.stringify(messages) });
        if (res.status !== 429 && res.status < 500) break;
        await new Promise((r) => setTimeout(r, 800 * 2 ** attempt));
      }
      if (!res?.ok) throw new Error(`Expo ${res?.status}: ${(await res?.text())?.slice(0, 300)}`);
      const { data: tickets } = await res.json() as { data: { status: string; details?: { error?: string } }[] };
      tickets.forEach((tk, k) => {
        if (tk.status === 'ok') sent++;
        else if (tk.details?.error === 'DeviceNotRegistered') gone.push(chunk[k].token);
      });
    }
    if (gone.length) await admin.from('push_devices').update({ disabled_at: new Date().toISOString() }).in('token', gone);
    await admin.from('push_outbox').update({ status: 'la diray', sent }).eq('id', row.id);
  } catch (e) {
    await admin.from('push_outbox').update({ status: 'khalad', error: String((e as Error).message || e).slice(0, 500) }).eq('id', row.id);
  }
}

/** Anything still waiting from the last day (the sender was down, a call was lost). */
export async function flushPush(admin: SupabaseClient, limit = 10) {
  const since = new Date(Date.now() - 24 * 3600e3).toISOString();
  const { data } = await admin.from('push_outbox').select('id').eq('status', 'sugaya').gt('created_at', since)
    .order('created_at', { ascending: true }).limit(limit);
  for (const r of data || []) await deliverPush(admin, r.id);
}
