/**
 * maamul-isticmaale — account administration for the Fiqi Group portal.
 *
 * Why this exists: Supabase's built-in mailer only reaches the project team.
 * This function makes the one-time link itself; the administrator can send
 * it by WhatsApp, and when SMTP is configured (see _shared/mail.ts) it is
 * also emailed to the person in Somali — pass send_email: true.
 *
 * The service-role key is injected by Supabase into this function's
 * environment. It never reaches the browser and is not stored in the repo.
 *
 * Actions (POST JSON, caller must be an active 'maamule'):
 *   { action: 'invite', email, full_name, role, redirect_to }
 *       -> creates the account (or reuses it) with the role, returns a link
 *          that lets the person set their own password.
 *   { action: 'reset_link', user_id, redirect_to }
 *       -> returns a one-time link to choose a new password. For staff the link is
 *          only emailed to them, never returned: whoever holds it can sign in as them.
 *   { action: 'list' }                           -> every account, with sign-in facts
 *   { action: 'set_role', user_id, role }        -> change a role
 *   { action: 'set_active', user_id, active }    -> block / unblock (also blocks sign-in)
 *   { action: 'resend_confirm', user_id }        -> confirmation or invitation again
 *   { action: 'confirm_email', user_id }         -> mark the address as confirmed
 *   { action: 'reset_2fa', user_id }             -> remove authenticator apps (lost phone); for staff, a second
 *                                                   administrator approves it (approve_role) when there is one
 *   { action: 'delete', user_id, confirm_email } -> delete the account; records are kept
 *   { action: 'set_branch', user_id, branch }    -> move someone to a country branch (null = head office)
 *   { action: 'sign_out', user_id }             -> end every session of that person ("sign out everywhere")
 *   { action: 'review_done', summary }          -> record that the access review was done (activity log)
 *   { action: 'approve_role', request_id }      -> a second administrator grants a requested money/people role
 *   { action: 'decline_role', request_id, note }-> …or declines it
 *
 * Two people to grant power: making someone maamule or xisaabiye (set_role,
 * or an invite with that role) becomes a role request when another
 * administrator who could approve it exists — head office, or one of the
 * same branch. That administrator, never the one who asked, approves it.
 * With a single administrator it is granted at once, and the log says so.
 *
 * Changes need a two-step (aal2) session, never act on the caller, and never
 * leave the organisation without an active head-office administrator (the
 * database enforces that too: guard_last_admin).
 *
 * Country branches: an administrator with a branch (profiles.branch) is a
 * branch administrator. They see and manage only people of their branch,
 * everyone they invite joins their branch, and they cannot move anyone
 * between branches — head office does that. This function runs with the
 * service key, which the database's branch policies do not apply to, so
 * the same rules are checked here.
 */
import { createClient } from 'npm:@supabase/supabase-js@2.118.0';
import { layout, mailConfig, mask, sendMail } from '../_shared/mail.ts';

const ROLES = ['maamule', 'xisaabiye', 'guddi', 'xubin'];
/** Roles that move money or manage people: granted only with a second administrator's approval. */
const SENSITIVE = ['maamule', 'xisaabiye'];
/** Staff approve money or people: anything that lets someone sign in as them goes to them, never to whoever asked. */
const STAFF = ['maamule', 'xisaabiye', 'guddi'];

// Only these sites may call the function from a browser.
const ORIGINS = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'https://fiqigroup2026-dev.github.io',
  'https://fiqigroup.vercel.app',
  'https://fiqigroup.org',
  'https://www.fiqigroup.org',
];

function cors(origin: string | null) {
  const allow = origin && ORIGINS.includes(origin) ? origin : ORIGINS[0];
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  };
}

function reply(body: unknown, status: number, origin: string | null) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors(origin), 'Content-Type': 'application/json' },
  });
}

/** Redirects may only point back to an allowed site, never elsewhere. */
function safeRedirect(url: unknown): string | undefined {
  if (typeof url !== 'string') return undefined;
  try {
    const u = new URL(url);
    return ORIGINS.includes(u.origin) ? u.toString() : undefined;
  } catch { return undefined; }
}

Deno.serve(async (req) => {
  const origin = req.headers.get('origin');
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(origin) });
  if (req.method !== 'POST') return reply({ error: 'method' }, 405, origin);

  const url = Deno.env.get('SUPABASE_URL')!;
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  // ---- who is calling? -------------------------------------------------
  const jwt = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!jwt) return reply({ error: 'Fadlan soo gal.' }, 401, origin);

  const { data: who, error: whoErr } = await admin.auth.getUser(jwt);
  if (whoErr || !who?.user) return reply({ error: 'Kalfadhigaagu wuu dhacay. Dib u soo gal.' }, 401, origin);

  const { data: caller } = await admin.from('profiles')
    .select('id, full_name, role, is_active, branch').eq('id', who.user.id).maybeSingle();
  if (!caller || caller.role !== 'maamule' || !caller.is_active) {
    return reply({ error: 'Maamulaha oo keliya ayaa sameyn kara tan.' }, 403, origin);
  }
  /** NULL = head office (every branch); otherwise the caller's own branch. */
  const myBranch: string | null = caller.branch ?? null;
  const NOT_YOURS = 'Qofkani kama tirsana laantaada.';
  /** A country code we know, null for head office, or undefined when unknown. */
  const validBranch = async (b: unknown): Promise<string | null | undefined> => {
    if (b == null || b === '') return null;
    const code = String(b).trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(code)) return undefined;
    const { data } = await admin.from('countries').select('code').eq('code', code).maybeSingle();
    return data ? code : undefined;
  };
  /** Another active administrator, other than the caller, who could approve a role for someone in this branch? */
  const approverExists = async (branch: string | null, about?: string) => {
    let q = admin.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'maamule').eq('is_active', true).neq('id', caller.id);
    if (about) q = q.neq('id', about);
    q = branch ? q.or(`branch.is.null,branch.eq.${branch}`) : q.is('branch', null);
    const { count } = await q;
    return (count ?? 0) > 0;
  };
  /** Ask a second administrator to grant this role. Replaces an earlier open request for the same person. */
  const requestRole = async (userId: string, name: string, role: string, branch: string | null) => {
    await admin.from('role_requests').update({ status: 'la joojiyay', decided_at: new Date().toISOString() }).eq('user_id', userId).eq('status', 'sugaya');
    const { error } = await admin.from('role_requests').insert({ user_id: userId, role, branch, requested_by: caller.id });
    if (error) throw new Error(error.message);
    await admin.from('audit_log').insert({ actor: caller.id, actor_name: caller.full_name, action: 'codsaday door', entity: 'isticmaale', record_id: userId, summary: `${name} → ${role} (sugaya maamule labaad)` });
  };

  /** Does this person belong to the caller's branch? Head office: everyone does. */
  const inMyBranch = async (userId: string) => {
    if (!myBranch) return true;
    const { data: tp } = await admin.from('profiles').select('branch').eq('id', userId).maybeSingle();
    return !!tp && tp.branch === myBranch;
  };

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return reply({ error: 'Codsi khaldan.' }, 400, origin); }
  const redirectTo = safeRedirect(body.redirect_to);

  const log = (action: string, summary: string, recordId?: string) =>
    admin.from('audit_log').insert({
      actor: caller.id, actor_name: caller.full_name,
      action, entity: 'isticmaale', record_id: recordId ?? null, summary,
    });

  /** Email the link too, when asked and when SMTP is set. Never fails the call. */
  const emailLink = async (kind: 'casuumaad' | 'furaha', to: string, name: string, link: string, role?: string, force = false) => {
    if ((!body.send_email && !force) || !mailConfig().ready) return false;
    const { data: row } = await admin.from('email_outbox').insert({ event: kind, detail: name }).select('id').single();
    const invite = kind === 'casuumaad';
    const { html, text } = layout({
      tone: invite ? 'ok' : 'info', badge: invite ? 'Casuumaad' : 'Furo cusub', kicker: 'Portalka',
      preheader: invite ? 'Akoonkaaga portalka Fiqi Group waa diyaar' : 'Dooro furo cusub',
      title: invite ? 'Lagugu casuumay portalka Fiqi Group' : 'Dooro furo cusub',
      intro: invite
        ? `Asc ${name}. ${caller.full_name} ayaa kuu sameeyay akoon portalka Fiqi Group${role ? ` (doorka: ${role})` : ''}. Riix badhanka si aad u doorato furahaaga.`
        : `Asc ${name}. ${caller.full_name} ayaa kuu sameeyay xiriir aad ku dooran karto furo cusub.`,
      button: { label: invite ? 'Dooro furahaaga' : 'Dooro furo cusub', href: link },
      after: 'Xiriirkani hal mar ayuu shaqeeyaa, waqti kooban kadibna wuu dhacayaa. Ha u gudbin cid kale. Haddii aadan filayn email-kan, iska dhaaf.',
      why: 'Email-kan waxaa diray maamulaha portalka Fiqi Group.',
    });
    try {
      await sendMail({ to, subject: invite ? 'Casuumaad: portalka Fiqi Group' : 'Furo cusub — portalka Fiqi Group', html, text });
      await admin.from('email_outbox').update({ status: 'la diray', subject: invite ? 'Casuumaad' : 'Furo cusub', sent_to: mask(to), sent_at: new Date().toISOString(), attempts: 1 }).eq('id', row!.id);
      return true;
    } catch (e) {
      await admin.from('email_outbox').update({ status: 'khalad', attempts: 1, error: String((e as Error).message || e).slice(0, 500) }).eq('id', row!.id);
      return false;
    }
  };

  /** Remove every authenticator app of a person; the number removed, or -1 if they couldn't be read. */
  const clearTwoStep = async (userId: string) => {
    const { data, error } = await admin.auth.admin.mfa.listFactors({ userId });
    if (error) return -1;
    let removed = 0;
    for (const f of data.factors) {
      const d = await admin.auth.admin.mfa.deleteFactor({ id: f.id, userId });
      if (!d.error) removed++;
    }
    return removed;
  };

  /** Tell someone their two-step sign-in was removed: if they didn't ask, they know at once. Never fails the call. */
  const tellTwoStepReset = async (to: string, name: string) => {
    if (!mailConfig().ready) return false;
    const { data: row } = await admin.from('email_outbox').insert({ event: 'akoon', detail: name }).select('id').single();
    const { html, text } = layout({
      tone: 'urgent', badge: 'Amniga', kicker: 'Akoonkaaga',
      preheader: 'Laba-tallaabada akoonkaaga waa la dib u dejiyay',
      title: 'Laba-tallaabada akoonkaaga waa la dib u dejiyay',
      intro: `Asc ${name}. ${caller.full_name} ayaa ka saaray abka xaqiijinta (laba-tallaabada) ee akoonkaaga portalka Fiqi Group. Marka xigta ee aad soo gasho, mar kale ayaad dejin doontaa.`,
      after: 'Haddii aadan adigu codsan, isla markiiba beddel furahaaga oo la xiriir maamulayaasha kale.',
      why: 'Email-kan waxaa diray nidaamka portalka Fiqi Group: isbeddel kasta oo amniga akoonkaaga ah waa laguu sheegaa.',
    });
    try {
      await sendMail({ to, subject: 'Amniga: laba-tallaabada akoonkaaga waa la dib u dejiyay', html, text });
      await admin.from('email_outbox').update({ status: 'la diray', subject: 'Laba-tallaabo dib loo dejiyay', sent_to: mask(to), sent_at: new Date().toISOString(), attempts: 1 }).eq('id', row!.id);
      return true;
    } catch (e) {
      await admin.from('email_outbox').update({ status: 'khalad', attempts: 1, error: String((e as Error).message || e).slice(0, 500) }).eq('id', row!.id);
      return false;
    }
  };

  // ---- invite ----------------------------------------------------------
  if (body.action === 'invite') {
    const email = String(body.email || '').trim().toLowerCase();
    const fullName = String(body.full_name || '').trim();
    const role = String(body.role || 'xubin');

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return reply({ error: 'Iimaylku sax ma aha.' }, 400, origin);
    if (fullName.length < 2) return reply({ error: 'Geli magaca qofka.' }, 400, origin);
    if (!ROLES.includes(role)) return reply({ error: 'Door aan la aqoon.' }, 400, origin);
    // Head office chooses the branch; a branch administrator always invites into their own.
    const branch = myBranch ?? await validBranch(body.branch);
    if (branch === undefined) return reply({ error: 'Laan aan la aqoon.' }, 400, origin);

    // A brand-new address gets an invite link; an existing account gets a
    // password link instead, so re-inviting someone never fails.
    let link = await admin.auth.admin.generateLink({
      type: 'invite', email, options: { data: { full_name: fullName }, redirectTo },
    });
    let existed = false;
    if (link.error && /already|registered|exists/i.test(link.error.message)) {
      existed = true;
      link = await admin.auth.admin.generateLink({ type: 'recovery', email, options: { redirectTo } });
    }
    if (link.error || !link.data?.user) {
      return reply({ error: 'Xiriirka lama samayn karin: ' + (link.error?.message || 'khalad') }, 500, origin);
    }

    const userId = link.data.user.id;
    // A branch administrator may take on an existing member, but never someone
    // who already works for another branch or for head office. (The link just
    // made is never shown, so refusing here leaves nothing behind.)
    if (myBranch && existed) {
      const { data: found } = await admin.from('profiles').select('role, branch').eq('id', userId).maybeSingle();
      if (found && found.role !== 'xubin' && found.branch !== myBranch) return reply({ error: NOT_YOURS }, 403, origin);
    }
    // The sign-up trigger always creates 'xubin'; the role and branch are set
    // here, by the server, on an administrator's authority. A money or people
    // role waits for a second administrator (the account starts as it is).
    const needsSecond = SENSITIVE.includes(role) && await approverExists(branch);
    const { data: before } = await admin.from('profiles').select('role').eq('id', userId).maybeSingle();
    const { error: roleErr } = await admin.from('profiles')
      .update({ role: needsSecond ? (before?.role ?? 'xubin') : role, full_name: fullName, is_active: true, branch }).eq('id', userId);
    if (!roleErr && needsSecond) {
      try { await requestRole(userId, fullName, role, branch); } catch (e) { return reply({ error: 'Codsiga doorka lama samayn karin: ' + (e as Error).message }, 500, origin); }
    }
    if (roleErr) return reply({ error: /maamulaha keliya/.test(roleErr.message) ? roleErr.message : 'Doorka lama dejin karin: ' + roleErr.message }, 409, origin);

    await admin.from('user_invites').upsert({
      email, role, full_name: fullName, invited_by: caller.id, link_sent_at: new Date().toISOString(), branch,
    });
    await log('casuumay', `${fullName} (${email}) → ${role} · ${branch ?? 'xafiiska dhexe'}`, userId);

    const staffAccount = existed && STAFF.includes(before?.role ?? '') && userId !== caller.id;
    const emailed = await emailLink('casuumaad', email, fullName, link.data.properties.action_link, role, staffAccount);
    if (staffAccount) return reply({ link: null, withheld: true, user_id: userId, existed, emailed, pending: needsSecond }, 200, origin);
    return reply({ link: link.data.properties.action_link, user_id: userId, existed, emailed, pending: needsSecond }, 200, origin);
  }

  // ---- reset link ------------------------------------------------------
  if (body.action === 'reset_link') {
    const userId = String(body.user_id || '');
    if (!(await inMyBranch(userId))) return reply({ error: NOT_YOURS }, 403, origin);
    const { data: target, error } = await admin.auth.admin.getUserById(userId);
    if (error || !target?.user?.email) return reply({ error: 'Isticmaalaha lama helin.' }, 404, origin);

    const link = await admin.auth.admin.generateLink({ type: 'recovery', email: target.user.email, options: { redirectTo } });
    if (link.error) return reply({ error: 'Xiriirka lama samayn karin: ' + link.error.message }, 500, origin);

    const { data: p } = await admin.from('profiles').select('full_name, role').eq('id', userId).maybeSingle();
    const staffAccount = STAFF.includes(p?.role ?? '') && userId !== caller.id;
    await log('sameeyay xiriir furaha', `${p?.full_name || target.user.email}${staffAccount ? ' (iimayl keliya)' : ''}`, userId);
    const emailed = await emailLink('furaha', target.user.email, p?.full_name || '', link.data.properties.action_link, undefined, staffAccount);
    if (staffAccount) return reply({ link: null, withheld: true, emailed }, 200, origin);
    return reply({ link: link.data.properties.action_link, emailed }, 200, origin);
  }

  // ---- the account directory and its actions ---------------------------
  // Everything below changes someone's access, so it needs the same
  // two-step session the portal asks of administrators for money.
  const aal = (() => {
    try { return JSON.parse(atob(jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).aal; } catch { return null; }
  })();
  const targetId = String(body.user_id || '');
  const MUTATING = ['set_role', 'set_active', 'resend_confirm', 'confirm_email', 'reset_2fa', 'delete', 'set_branch', 'sign_out'];
  const DECIDING = ['approve_role', 'decline_role'];
  if (DECIDING.includes(String(body.action)) && aal !== 'aal2') {
    return reply({ error: 'Tallaabadan waxay u baahan tahay koodka laba-tallaabo. Ka bax oo dib u soo gal adigoo geliya koodka.' }, 403, origin);
  }
  if (MUTATING.includes(String(body.action))) {
    if (aal !== 'aal2') {
      return reply({ error: 'Tallaabadan waxay u baahan tahay koodka laba-tallaabo. Ka bax oo dib u soo gal adigoo geliya koodka.' }, 403, origin);
    }
    if (!/^[0-9a-f-]{36}$/i.test(targetId)) return reply({ error: 'Isticmaale aan la aqoon.' }, 400, origin);
    if (targetId === caller.id) {
      return reply({ error: 'Akoonkaaga halkan kama bedeli kartid — maamule kale ha sameeyo, ama isticmaal Dejinta → Akoonkayga.' }, 400, origin);
    }
    // A branch administrator acts only on people of their own branch.
    if (!(await inMyBranch(targetId))) return reply({ error: NOT_YOURS }, 403, origin);
  }

  const getTarget = async () => {
    const [{ data: u }, { data: p }] = await Promise.all([
      admin.auth.admin.getUserById(targetId),
      admin.from('profiles').select('id, full_name, role, is_active, branch').eq('id', targetId).maybeSingle(),
    ]);
    return u?.user ? { user: u.user, profile: p, name: p?.full_name || u.user.email || '' } : null;
  };
  /** Would this change leave the organisation without an active head-office administrator? */
  const lastAdmin = async (p: { id: string; role: string; is_active: boolean; branch?: string | null } | null) => {
    if (!p || p.role !== 'maamule' || !p.is_active || p.branch) return false;
    const { count } = await admin.from('profiles').select('id', { count: 'exact', head: true })
      .eq('role', 'maamule').eq('is_active', true).is('branch', null).neq('id', p.id);
    return (count ?? 0) === 0;
  };
  const LAST = 'Kani waa maamulaha keliya ee guud (xafiiska dhexe) ee firfircoon. Marka hore maamule guud kale samee.';
  const friendly = (m: string) => /maamulaha keliya/.test(m) ? LAST : 'Lama samayn karin: ' + m;

  if (body.action === 'list') {
    // A branch administrator sees the people of their branch only.
    let mine: Set<string> | null = null;
    if (myBranch) {
      const { data: ps } = await admin.from('profiles').select('id').eq('branch', myBranch);
      mine = new Set((ps || []).map((p: { id: string }) => p.id));
      mine.add(caller.id);
    }
    const users: Record<string, unknown>[] = [];
    for (let page = 1; page <= 50; page++) {
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
      if (error) return reply({ error: 'Liiska lama heli karin: ' + error.message }, 500, origin);
      for (const u of data.users) {
        if (mine && !mine.has(u.id)) continue;
        users.push({
          id: u.id, email: u.email ?? null,
          created_at: u.created_at,
          confirmed_at: u.email_confirmed_at ?? null,
          invited_at: u.invited_at ?? null,
          last_sign_in_at: u.last_sign_in_at ?? null,
          banned_until: (u as { banned_until?: string }).banned_until ?? null,
          providers: (u.app_metadata?.providers as string[] | undefined) ?? (u.app_metadata?.provider ? [u.app_metadata.provider] : []),
        });
      }
      if (data.users.length < 1000) break;
    }
    const { data: mfa } = await admin.rpc('admin_mfa_counts');
    const two = new Map((mfa || []).map((r: { user_id: string; verified: number }) => [r.user_id, r.verified]));
    for (const u of users) u.factors = two.get(u.id as string) ?? 0;
    return reply({ users }, 200, origin);
  }

  if (body.action === 'set_role') {
    const role = String(body.role || '');
    if (!ROLES.includes(role)) return reply({ error: 'Door aan la aqoon.' }, 400, origin);
    const t = await getTarget();
    if (!t?.profile) return reply({ error: 'Isticmaalaha lama helin.' }, 404, origin);
    if (t.profile.role === role) return reply({ ok: true, unchanged: true }, 200, origin);
    if (role !== 'maamule' && await lastAdmin(t.profile)) return reply({ error: LAST }, 409, origin);
    if (SENSITIVE.includes(role)) {
      if (await approverExists(t.profile.branch ?? null)) {
        try { await requestRole(targetId, t.name, role, t.profile.branch ?? null); } catch (e) { return reply({ error: 'Codsiga lama samayn karin: ' + (e as Error).message }, 500, origin); }
        return reply({ ok: true, pending: true }, 200, origin);
      }
      await log('bedelay doorka (maamule keliya)', `${t.name}: ${t.profile.role} → ${role} — maamule kale ma jiro oo ansixiya`, targetId);
    }
    const { error } = await admin.from('profiles').update({ role }).eq('id', targetId);
    if (error) return reply({ error: friendly(error.message) }, 409, origin);
    await log('bedelay doorka', `${t.name}: ${t.profile.role} → ${role}`, targetId);
    return reply({ ok: true }, 200, origin);
  }

  if (body.action === 'approve_role' || body.action === 'decline_role') {
    const id = String(body.request_id || '');
    if (!/^[0-9a-f-]{36}$/i.test(id)) return reply({ error: 'Codsi aan la aqoon.' }, 400, origin);
    const { data: r } = await admin.from('role_requests').select('*').eq('id', id).maybeSingle();
    if (!r || r.status !== 'sugaya') return reply({ error: 'Codsigan horay ayaa go’aan loo gaaray.' }, 409, origin);
    if (r.requested_by === caller.id) return reply({ error: 'Qofka codsaday ma ansixin karo — maamule kale ha go’aamiyo.' }, 403, origin);
    if (r.user_id === caller.id) return reply({ error: 'Doorkaaga adigu ma go’aamin kartid.' }, 403, origin);
    if (myBranch && r.branch !== myBranch) return reply({ error: NOT_YOURS }, 403, origin);
    const { data: p } = await admin.from('profiles').select('id, full_name, role, is_active, branch').eq('id', r.user_id).maybeSingle();
    if (!p) return reply({ error: 'Isticmaalaha lama helin.' }, 404, origin);
    const now = new Date().toISOString();
    if (r.kind === 'reset_2fa') {
      if (body.action === 'decline_role') {
        await admin.from('role_requests').update({ status: 'la diiday', decided_by: caller.id, decided_at: now, note: String(body.note || '').slice(0, 300) || null }).eq('id', id);
        await log('diiday dib u dejin laba-tallaabo', p.full_name, r.user_id);
        return reply({ ok: true }, 200, origin);
      }
      const removed = await clearTwoStep(r.user_id);
      if (removed < 0) return reply({ error: 'Lama akhrin karin abka xaqiijinta.' }, 500, origin);
      await admin.from('role_requests').update({ status: 'la ansixiyay', decided_by: caller.id, decided_at: now }).eq('id', id);
      await log('ansixiyay dib u dejin laba-tallaabo', `${p.full_name} (${removed})`, r.user_id);
      const { data: u } = await admin.auth.admin.getUserById(r.user_id);
      if (u?.user?.email) await tellTwoStepReset(u.user.email, p.full_name);
      return reply({ ok: true, removed }, 200, origin);
    }
    if (body.action === 'decline_role') {
      await admin.from('role_requests').update({ status: 'la diiday', decided_by: caller.id, decided_at: now, note: String(body.note || '').slice(0, 300) || null }).eq('id', id);
      await log('diiday codsi door', `${p.full_name} → ${r.role}`, r.user_id);
      return reply({ ok: true }, 200, origin);
    }
    const { error } = await admin.from('profiles').update({ role: r.role }).eq('id', r.user_id);
    if (error) return reply({ error: friendly(error.message) }, 409, origin);
    await admin.from('role_requests').update({ status: 'la ansixiyay', decided_by: caller.id, decided_at: now }).eq('id', id);
    await log('ansixiyay codsi door', `${p.full_name}: ${p.role} → ${r.role}`, r.user_id);
    return reply({ ok: true }, 200, origin);
  }

  if (body.action === 'set_branch') {
    if (myBranch) return reply({ error: 'Laanta waxaa bedeli kara xafiiska dhexe oo keliya.' }, 403, origin);
    const branch = await validBranch(body.branch);
    if (branch === undefined) return reply({ error: 'Laan aan la aqoon.' }, 400, origin);
    const t = await getTarget();
    if (!t?.profile) return reply({ error: 'Isticmaalaha lama helin.' }, 404, origin);
    if ((t.profile.branch ?? null) === branch) return reply({ ok: true, unchanged: true }, 200, origin);
    if (branch && await lastAdmin(t.profile)) return reply({ error: LAST }, 409, origin);
    const { error } = await admin.from('profiles').update({ branch }).eq('id', targetId);
    if (error) return reply({ error: friendly(error.message) }, 409, origin);
    await log('bedelay laanta', `${t.name}: ${t.profile.branch ?? 'xafiiska dhexe'} → ${branch ?? 'xafiiska dhexe'}`, targetId);
    return reply({ ok: true }, 200, origin);
  }

  if (body.action === 'sign_out') {
    const t = await getTarget();
    if (!t) return reply({ error: 'Isticmaalaha lama helin.' }, 404, origin);
    const { data: n, error } = await admin.rpc('admin_sign_out_everywhere', { p_user: targetId });
    if (error) return reply({ error: 'Lama saari karin: ' + error.message }, 500, origin);
    await log('ka saaray meel kasta', `${t.name} (${n ?? 0} kalfadhi)`, targetId);
    return reply({ ok: true, sessions: n ?? 0 }, 200, origin);
  }

  if (body.action === 'review_done') {
    if (aal !== 'aal2') return reply({ error: 'Tallaabadan waxay u baahan tahay koodka laba-tallaabo.' }, 403, origin);
    const summary = String(body.summary || '').slice(0, 300) || 'Dib u eegis gelitaan';
    await log('dib u eegay gelitaanka', `${myBranch ? myBranch + ' · ' : ''}${summary}`);
    return reply({ ok: true }, 200, origin);
  }

  if (body.action === 'set_active') {
    const active = body.active === true;
    const t = await getTarget();
    if (!t?.profile) return reply({ error: 'Isticmaalaha lama helin.' }, 404, origin);
    if (!active && await lastAdmin(t.profile)) return reply({ error: LAST }, 409, origin);
    const { error } = await admin.from('profiles').update({ is_active: active }).eq('id', targetId);
    if (error) return reply({ error: friendly(error.message) }, 409, origin);
    // A blocked account can't sign in or refresh its session at all, rather
    // than only seeing nothing. ~100 years; 'none' lifts it. Its open
    // sessions end now too, not when they next try to refresh.
    const ban = await admin.auth.admin.updateUserById(targetId, { ban_duration: active ? 'none' : '876000h' });
    if (!active) await admin.rpc('admin_sign_out_everywhere', { p_user: targetId });
    await log(active ? 'dib u furay akoonka' : 'joojiyay akoonka', t.name, targetId);
    return reply({ ok: true, signin_blocked: !active && !ban.error }, 200, origin);
  }

  if (body.action === 'resend_confirm') {
    const t = await getTarget();
    if (!t?.user.email) return reply({ error: 'Isticmaalaha lama helin.' }, 404, origin);
    if (t.user.email_confirmed_at) return reply({ error: 'Iimaylkan horay ayaa loo xaqiijiyay.' }, 400, origin);
    // An invited person never chose a password: send a fresh link to choose
    // one. Someone who signed up gets their confirmation email again.
    if (t.user.invited_at) {
      const link = await admin.auth.admin.generateLink({ type: 'recovery', email: t.user.email, options: { redirectTo } });
      if (link.error) return reply({ error: 'Xiriirka lama samayn karin: ' + link.error.message }, 500, origin);
      body.send_email = true;
      const emailed = await emailLink('casuumaad', t.user.email, t.name, link.data.properties.action_link, t.profile?.role);
      await log('mar kale u diray casuumaad', t.name, targetId);
      return reply({ ok: true, link: link.data.properties.action_link, emailed }, 200, origin);
    }
    const anon = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });
    const back = redirectTo ? new URL('maamulka.html', redirectTo).toString() : undefined;
    const { error } = await anon.auth.resend({ type: 'signup', email: t.user.email, options: { emailRedirectTo: back } });
    if (error) {
      const slow = error.status === 429;
      return reply({ error: slow ? 'Hal daqiiqo sug ka hor intaadan mar kale dirin.' : 'Lama diri karin: ' + error.message }, slow ? 429 : 500, origin);
    }
    await log('mar kale u diray xaqiijinta', t.name, targetId);
    return reply({ ok: true, emailed: true }, 200, origin);
  }

  if (body.action === 'confirm_email') {
    const t = await getTarget();
    if (!t) return reply({ error: 'Isticmaalaha lama helin.' }, 404, origin);
    if (t.user.email_confirmed_at) return reply({ ok: true, unchanged: true }, 200, origin);
    const { error } = await admin.auth.admin.updateUserById(targetId, { email_confirm: true });
    if (error) return reply({ error: 'Lama xaqiijin karin: ' + error.message }, 500, origin);
    await log('xaqiijiyay iimaylka', t.name, targetId);
    return reply({ ok: true }, 200, origin);
  }

  if (body.action === 'reset_2fa') {
    const t = await getTarget();
    if (!t) return reply({ error: 'Isticmaalaha lama helin.' }, 404, origin);
    // Staff: a second administrator decides, as with powerful roles (with nobody else to ask, it goes ahead).
    const staffAccount = STAFF.includes(t.profile?.role ?? '') && targetId !== caller.id;
    if (staffAccount && await approverExists(t.profile?.branch ?? null, targetId)) {
      await admin.from('role_requests').update({ status: 'la joojiyay', decided_at: new Date().toISOString() })
        .eq('user_id', targetId).eq('kind', 'reset_2fa').eq('status', 'sugaya');
      const { error } = await admin.from('role_requests').insert({
        user_id: targetId, role: t.profile!.role, branch: t.profile?.branch ?? null, requested_by: caller.id, kind: 'reset_2fa',
      });
      if (error) return reply({ error: 'Codsiga lama samayn karin: ' + error.message }, 500, origin);
      await log('codsaday dib u dejin laba-tallaabo', `${t.name} (sugaya maamule labaad)`, targetId);
      return reply({ ok: true, pending: true }, 200, origin);
    }
    const removed = await clearTwoStep(targetId);
    if (removed < 0) return reply({ error: 'Lama akhrin karin abka xaqiijinta.' }, 500, origin);
    await log('dib u dejiyay laba-tallaabada', `${t.name} (${removed})`, targetId);
    await tellTwoStepReset(t.user.email, t.name);
    return reply({ ok: true, removed }, 200, origin);
  }

  if (body.action === 'delete') {
    const t = await getTarget();
    if (!t?.user.email) return reply({ error: 'Isticmaalaha lama helin.' }, 404, origin);
    // The administrator types the address, so a slip of the mouse deletes no one.
    if (String(body.confirm_email || '').trim().toLowerCase() !== t.user.email.toLowerCase()) {
      return reply({ error: 'Qor iimaylka qofka si sax ah si aad u xaqiijiso.' }, 400, origin);
    }
    if (await lastAdmin(t.profile)) return reply({ error: LAST }, 409, origin);
    const { error } = await admin.auth.admin.deleteUser(targetId);
    if (error) return reply({ error: friendly(error.message) }, 409, origin);
    await admin.from('user_invites').delete().eq('email', t.user.email.toLowerCase());
    // Their records stay (who-did-it fields become empty); the log keeps who it was.
    await log('tirtiray akoonka', `${t.name} (${mask(t.user.email)})`, targetId);
    return reply({ ok: true }, 200, origin);
  }

  return reply({ error: 'Hawl aan la aqoon.' }, 400, origin);
});
