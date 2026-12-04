/**
 * ogeysiis — Fiqi Group's email notifications.
 *
 * Two kinds of caller:
 *
 *  1. The database. Triggers write a row to email_outbox and POST its id
 *     here (pg_net) with the header x-ogeysiis-key. App push notifications
 *     come the same way as { push: id } (push_outbox, see _shared/push.ts)
 *     and need no email setup. The key is compared with
 *     integration_secrets.ogeysiis_key, which no API key can read. The row is
 *     then turned into an email, sent, and marked 'la diray' or 'khalad'.
 *     Any earlier row still waiting is retried on the same visit.
 *
 *  2. The portal, signed in as an active maamule:
 *       { action: 'status' }  -> is email configured, and from which address
 *       { action: 'test' }    -> send a test email to the caller
 *       { action: 'flush' }   -> retry everything waiting or failed
 *
 * Privacy: staff emails about help requests carry the category, urgency,
 * place and reference — not the requester's name, phone or story. Those are
 * read in the portal, behind sign-in and two-step verification.
 *
 * Deploy with --no-verify-jwt: the database call carries no user token, and
 * portal calls are verified here.
 */
import { createClient } from 'npm:@supabase/supabase-js@2.118.0';
import { cors, reply } from '../_shared/http.ts';
import { SITE, isEmail, layout, mailConfig, mask, sendMail } from '../_shared/mail.ts';
import { deliverPush, flushPush } from '../_shared/push.ts';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const PORTAL = `${SITE}/maamulka.html`;
const STATUS: Record<string, [string, string]> = {
  'cusub': ['Waa la helay', 'Codsigaaga wuxuu sugayaa in la eego.'],
  'la eegayaa': ['La eegayaa', 'Xubin guddi ayaa hadda eegaysa codsigaaga, waxaana laga yaabaa inay kula soo xiriirto.'],
  'la ansixiyay': ['Waa la ansixiyay', 'Guddigu wuu ansixiyay codsigaaga. Waxaa laguula soo xiriiri doonaa sida caawimaadda loo bixinayo.'],
  'la caawiyay': ['Waa la caawiyay', 'Caawimaadda waa la bixiyay. Alle ha fududeeyo.'],
  'la diiday': ['Lama aqbalin', 'Guddigu ma aqbalin codsigan hadda. Wixii su’aal ah, nala soo xiriir.'],
  'la xiray': ['La xiray', 'Codsigan waa la xiray.'],
};
const CONTACT: Record<string, string> = { wac: 'Wac', whatsapp: 'WhatsApp', sms: 'SMS (fariin qoraal)' };
const money = (n: unknown, cur = 'USD') => `${cur === 'SOS' ? 'SOS ' : '$'}${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const soDate = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Mogadishu' });

/**
 * Active staff in these roles, plus any extra addresses from Dejinta.
 * Country branches: something that belongs to a country goes to that
 * country's branch and to head office; head office's own goes to head office.
 */
async function staff(roles: string[], exclude?: string | null, country?: string | null) {
  let q = admin.from('profiles').select('id').in('role', roles).eq('is_active', true);
  q = country && /^[A-Z]{2}$/.test(country) ? q.or(`branch.is.null,branch.eq.${country}`) : q.is('branch', null);
  const { data: ps } = await q;
  const out = new Set<string>();
  for (const p of ps || []) {
    if (p.id === exclude) continue;
    const { data } = await admin.auth.admin.getUserById(p.id);
    if (data?.user?.email) out.add(data.user.email.toLowerCase());
  }
  const { data: s } = await admin.from('org_settings').select('notify_extra').eq('id', 1).maybeSingle();
  for (const e of String(s?.notify_extra || '').split(/[,;\s]+/)) if (isEmail(e)) out.add(e.trim().toLowerCase());
  return [...out];
}

type Mail = { to: string[]; subject: string; html: string; text: string; replyTo?: string } | null;

/** Turn an outbox row into the email it stands for (or null: nothing to send). */
async function compose(row: { event: string; ref_table: string | null; ref_id: string | null; detail: string | null }): Promise<Mail> {
  const why = 'Email-kan waxaa si toos ah u diray nidaamka Fiqi Group.';

  if (row.event === 'codsi_cusub' || row.event === 'codsi_la_helay' || row.event === 'codsi_xaalad') {
    const { data: c } = await admin.from('help_requests').select('*').eq('id', row.ref_id).maybeSingle();
    if (!c) return null;
    const place = [c.village, c.district].filter(Boolean).join(', ');

    if (row.event === 'codsi_cusub') {
      const to = await staff(['maamule', 'guddi'], null, c.country);
      const urgent = c.urgency === 'degdeg';
      const { html, text } = layout({
        tone: urgent ? 'urgent' : 'info', badge: urgent ? 'Degdeg' : 'Codsi cusub', kicker: 'Codsiyada',
        preheader: `${c.category}${place ? ' · ' + place : ''} · ${c.ref_code}`,
        title: `${c.category} — codsi caawimaad oo cusub`,
        intro: urgent
          ? 'Qof ayaa codsaday caawimaad, wuxuuna u calaamadeeyay degdeg. Fadlan qof ha eego maanta.'
          : 'Qof bulshada ka mid ah ayaa codsaday caawimaad. Xogtiisa oo dhan waxaad ka arkaysaa portalka.',
        rows: [['Tixraac', c.ref_code], ['Nooca', c.category], ['Degdeg', urgent ? 'Haa' : 'Caadi'], ['Goobta', place || '—'],
          ['Qoyska', c.household_size ? `${c.household_size} qof` : '—'], ['Qof kale ayaa u codsaday', c.for_someone_else ? 'Haa' : 'Maya'],
          ['La diray', soDate(c.created_at)]],
        button: { label: 'Ka fur portalka', href: `${PORTAL}#codsiyada` },
        secondary: { label: 'Ama ka fur app-ka Fiqi Group (Portal → Codsiyada)', href: `${PORTAL}#codsiyada` },
        after: 'Magaca, taleefanka iyo sharaxaadda qofka lama soo dirin email-kan — waxay ku jiraan portalka oo keliya, si xogtiisu u ahaato qarsoodi.',
        why: `${why} Waxaad heshay sababtoo ah waxaad tahay maamule ama xubin guddi.`,
      });
      return { to, subject: `${urgent ? '[Degdeg] ' : ''}Codsi cusub ${c.ref_code} · ${c.category}`, html, text };
    }

    if (!c.email) return null;
    const status = row.event === 'codsi_la_helay' ? 'cusub' : (row.detail || c.status);
    const [label, line] = STATUS[status] || [status, ''];
    const first = row.event === 'codsi_la_helay';
    const { html, text } = layout({
      tone: status === 'la diiday' ? 'gold' : status === 'la caawiyay' || status === 'la ansixiyay' ? 'ok' : 'info',
      badge: first ? 'Waa la helay' : label, kicker: 'Codsigaaga',
      steps: { labels: ['La helay', 'La eegayaa', 'Go’aan', 'Caawimaad'], at: ({ cusub: 0, 'la eegayaa': 1, 'la ansixiyay': 2, 'la diiday': 2, 'la caawiyay': 3, 'la xiray': 3 } as Record<string, number>)[status] ?? 0, stopped: status === 'la diiday' },
      figure: first ? { label: 'Tixraacaaga', value: c.ref_code, sub: 'Hayso — xaaladda ayaad ku eegaysaa' } : undefined,
      preheader: first ? `Tixraacaagu waa ${c.ref_code}` : `Codsigaaga ${c.ref_code}: ${label}`,
      title: first ? 'Codsigaaga waa la helay' : `Codsigaaga: ${label}`,
      intro: first
        ? `Asc ${c.full_name}. Waad ku mahadsan tahay inaad nala soo xiriirtay. Xubin guddi ayaa eegaysa codsigaaga oo kula soo xiriiraysa (${CONTACT[c.contact_pref] || 'Wac'}).`
        : `Asc ${c.full_name}. ${line}`,
      rows: first ? [['Nooca', c.category], ['La diray', soDate(c.created_at)]] : [['Tixraac', c.ref_code], ['Nooca', c.category], ['La diray', soDate(c.created_at)]],
      button: { label: 'Eeg xaaladda codsiga', href: `${SITE}/caawimaad.html?ref=${encodeURIComponent(c.ref_code)}#xaalad` },
      after: 'Xaaladda waxaad ku eegi kartaa tixraaca iyo 4-ta lambar ee ugu dambeeya taleefankaaga. Ha la wadaagin tixraacan cid aadan aqoon.',
      why: `${why} Waxaad heshay sababtoo ah iimaylkan ayaa lagu qoray codsiga ${c.ref_code}.`,
    });
    return { to: [c.email], subject: first ? `Codsigaaga ${c.ref_code} waa la helay — Fiqi Group` : `Codsigaaga ${c.ref_code}: ${label}`, html, text };
  }

  if (row.event === 'fariin_cusub') {
    const { data: m } = await admin.from('contact_messages').select('*').eq('id', row.ref_id).maybeSingle();
    if (!m) return null;
    const to = await staff(['maamule'], null, m.country);
    const { html, text } = layout({
      tone: 'info', badge: m.reason, kicker: 'Fariimaha', quoteBy: m.full_name,
      preheader: `${m.reason} · ${m.full_name}`,
      title: 'Fariin cusub oo bogga laga soo diray',
      intro: `${m.full_name} ayaa fariin uga soo diray foomka "Nala soo xiriir".`,
      quote: String(m.message || '').slice(0, 1500),
      rows: [['Sababta', m.reason], ['Xiriirka', m.contact], ['La diray', soDate(m.created_at)]],
      button: { label: 'Ka fur Fariimaha', href: `${PORTAL}#fariimaha` },
      after: isEmail(m.contact) ? 'Haddii aad “Reply” riixdo, jawaabtu waxay si toos ah u gaaraysaa qofka.' : undefined,
      why: `${why} Waxaad heshay sababtoo ah waxaad tahay maamule.`,
    });
    return { to, subject: `Fariin cusub: ${m.reason} — ${m.full_name}`, html, text, replyTo: isEmail(m.contact) ? m.contact.trim() : undefined };
  }

  if (row.event === 'kharash_sugaya') {
    const { data: e } = await admin.from('expenses').select('id, title, amount, currency, payee, spent_on, status, recorded_by, campaign_id, country').eq('id', row.ref_id).maybeSingle();
    if (!e || e.status !== 'la gudbiyay') return null;
    const [{ data: camp }, { data: by }] = await Promise.all([
      admin.from('campaigns').select('title').eq('id', e.campaign_id).maybeSingle(),
      e.recorded_by ? admin.from('profiles').select('full_name').eq('id', e.recorded_by).maybeSingle() : Promise.resolve({ data: null }),
    ]);
    const to = await staff(['maamule', 'guddi'], e.recorded_by, e.country);
    const { html, text } = layout({
      tone: 'gold', badge: 'Sugaya ansixin', kicker: 'Kharashyada',
      figure: { label: 'Qiimaha', value: money(e.amount, e.currency), sub: camp?.title || undefined },
      preheader: `${money(e.amount, e.currency)} · ${e.title}`,
      title: e.title,
      intro: 'Kharash cusub ayaa la gudbiyay. Ma bixi karo ilaa qof kale oo aan diiwaan gelin uu ansixiyo — hubi rasiidka iyo haraaga sanduuqa ka hor.',
      rows: [['Ololaha', camp?.title || '—'], ['Loo bixiyay', e.payee || '—'],
        ['Taariikhda', soDate(e.spent_on)], ['Waxaa gudbiyay', by?.full_name || '—']],
      button: { label: 'Eeg oo go’aami', href: `${PORTAL}#sugaya` },
      why: `${why} Waxaad heshay sababtoo ah waxaad ansixin kartaa kharashyada.`,
    });
    return { to, subject: `Ansixin: ${money(e.amount, e.currency)} — ${e.title}`, html, text };
  }

  if (row.event === 'ansixin_sugta') {
    const isPage = row.ref_table === 'fundraisers';
    const { data: x } = await admin.from(isPage ? 'fundraisers' : 'support_messages').select('*').eq('id', row.ref_id).maybeSingle();
    if (!x || x.status !== 'sugaya') return null;
    const to = await staff(['maamule'], null, x.country);
    const { html, text } = layout({
      tone: 'gold', badge: 'Sugaya ansixin', kicker: 'Dadweynaha', quoteBy: isPage ? x.display_name : x.name,
      preheader: isPage ? `${x.display_name} — ${x.title}` : `${x.name}`,
      title: isPage ? 'Bog shakhsi ah ayaa sugaya ansixin' : 'Eray taageero ayaa sugaya ansixin',
      intro: isPage
        ? `${x.display_name} ayaa sameeyay bog lacag-ururin ah. Dadweynuhu ma arkaan ilaa la ansixiyo.`
        : `${x.name} ayaa erayo taageero ah ka qoray olole. Lama muujinayo ilaa la ansixiyo.`,
      quote: isPage ? (x.story ? String(x.story).slice(0, 600) : undefined) : String(x.message || ''),
      rows: isPage ? [['Cinwaanka', x.title], ['Yoolka', x.goal ? money(x.goal) : '—']] : [],
      button: { label: 'Eeg oo go’aami', href: `${PORTAL}#sugaya` },
      why: `${why} Waxaad heshay sababtoo ah waxaad tahay maamule.`,
    });
    return { to, subject: isPage ? `Ansixin: bogga “${x.title}”` : `Ansixin: eray taageero — ${x.name}`, html, text };
  }

  if (row.event === 'mutadawac_cusub') {
    const { data: v } = await admin.from('volunteers').select('*').eq('id', row.ref_id).maybeSingle();
    if (!v) return null;
    const to = await staff(['maamule'], null, v.country);
    const { html, text } = layout({
      tone: 'ok', badge: 'Mutadawac cusub', kicker: 'Mutadawiciinta', quoteBy: v.full_name,
      preheader: `${v.full_name} · ${(v.skills || []).join(', ')}`,
      title: 'Mutadawac cusub ayaa is diiwaan geliyay',
      intro: `${v.full_name} ayaa doonaya inuu la shaqeeyo Fiqi Group. U wac toddobaadkan gudihiis — mutadawiciinta si dhakhso ah loola xiriiro ayaa sii jira.`,
      rows: [['Xirfadaha', (v.skills || []).join(', ')], ['Waqtiga', (v.availability || []).join(', ') || '—'], ['Goobta', v.area || '—'], ['La diray', soDate(v.created_at)]],
      quote: v.note || undefined,
      button: { label: 'Ka fur Mutadawiciinta', href: `${PORTAL}#mutadawiciinta` },
      why: `${why} Waxaad heshay sababtoo ah waxaad tahay maamule.`,
    });
    return { to, subject: `Mutadawac cusub: ${v.full_name}`, html, text };
  }

  if (row.event === 'wadahadal_cusub') {
    const { data: th } = await admin.from('chat_threads').select('id, name, created_at').eq('id', row.ref_id).maybeSingle();
    if (!th) return null;
    const to = await staff(['maamule', 'guddi']);
    const { html, text } = layout({
      tone: 'info', badge: 'Wada-hadal cusub', kicker: 'Wada-hadal',
      preheader: `${th.name} ayaa wada-hadal bilaabay`,
      title: 'Wada-hadal cusub oo app-ka ka yimid',
      intro: `${th.name} ayaa fariin uga soo diray tabka “Wada-hadal” ee app-ka Fiqi Group. Ujeeddadu waa in saacad gudaheed loo jawaabo inta xafiisku furan yahay.`,
      rows: [['Goorta', soDate(th.created_at)]],
      after: 'Fariinta lafteeda lama soo dirin email-kan — ka akhri oo uga jawaab app-ka: Portal → Wada-hadal.',
      why: `${why} Waxaad heshay sababtoo ah waxaad tahay maamule ama xubin guddi.`,
    });
    return { to, subject: `Wada-hadal cusub: ${th.name}`, html, text };
  }

  if (row.event === 'raac_xaqiiji') {
    const { data: f } = await admin.from('followers').select('email, token, confirmed_at, campaign_id').eq('id', row.ref_id).maybeSingle();
    if (!f || f.confirmed_at) return null;
    const { data: camp } = f.campaign_id ? await admin.from('campaigns').select('title').eq('id', f.campaign_id).maybeSingle() : { data: null };
    const what = camp?.title ? `ololaha “${camp.title}”` : 'ololayaasha Fiqi Group';
    const { html, text } = layout({
      tone: 'ok', badge: 'Hal riix', kicker: 'La soco',
      preheader: 'Hal riix ayaa haray',
      title: 'Xaqiiji inaad rabto warka',
      intro: `Waxaa la codsaday in iimaylkan uu helo warka horumarka ee ${what} — marka ceel la qodo, cunto la qaybiyo ama lacag la isticmaalo. Riix badhanka si aad u xaqiijiso.`,
      button: { label: 'Haa, ii soo dir warka', href: `${SITE}/raac.html?t=${f.token}&a=xaqiiji` },
      after: 'Haddii aadan adigu codsan, iska dhaaf email-kan — waxba laguuma soo diri doono.',
      why: why,
    });
    return { to: [f.email], subject: `Xaqiiji: warka ${camp?.title || 'Fiqi Group'}`, html, text };
  }

  // Where the public's money goes is changing: every administrator of that place hears, the one who asked included.
  if (row.event === 'lacag_beddel') {
    const { data: r } = await admin.from('payment_change_requests').select('*').eq('id', row.ref_id).maybeSingle();
    if (!r || r.status !== row.detail) return null; // already decided: the next email says what happened
    const ids = [r.requested_by, r.decided_by].filter(Boolean) as string[];
    const { data: people } = ids.length ? await admin.from('profiles').select('id, full_name').in('id', ids) : { data: [] };
    const nameOf = (id: string | null) => (people || []).find((p) => p.id === id)?.full_name || '—';
    let place = 'Xafiiska dhexe';
    if (r.target !== 'org') {
      const { data: c } = await admin.from('countries').select('name').eq('code', r.target).maybeSingle();
      place = c?.name || r.target;
    }
    const LABEL: Record<string, string> = {
      evc_number: 'EVC Plus', zaad_number: 'Zaad', sahal_number: 'Sahal', edahab_number: 'eDahab',
      hawala_details: 'Hawaala', bank_details: 'Bangi', payment_methods: 'Hababka lacag-bixinta',
    };
    const show = (v: unknown) => Array.isArray(v)
      ? (v.length ? v.map((m: { name?: string; details?: string }) => `${m.name}: ${m.details}`).join('; ') : '—')
      : (v == null || v === '' ? '—' : String(v));
    const rows: [string, string][] = Object.keys(r.changes).map((k) => [LABEL[k] || k, `${show(r.before?.[k])}  →  ${show(r.changes[k])}`]);
    const waiting = r.status === 'sugaya';
    const alone = !waiting && r.requested_by === r.decided_by;
    const to = await staff(['maamule'], null, r.target === 'org' ? null : r.target);
    const { html, text } = layout({
      tone: 'urgent', badge: waiting ? 'Sugaya ansixin' : 'Waa la beddelay', kicker: 'Amniga lacagta',
      preheader: `${place}: ${rows.map(([l]) => l).join(', ')}`,
      title: waiting ? 'Lambarrada lacag-bixinta: codsi beddel' : 'Lambarrada lacag-bixinta waa la beddelay',
      intro: waiting
        ? `${nameOf(r.requested_by)} ayaa codsaday in la beddelo lambarrada dadweynuhu lacagta ku soo diraan (${place}). Bogga iyo app-ku waxay muujinayaan kuwii hore ilaa maamule kale uu ansixiyo. Ka hor intaadan ansixin, wac qofka codsaday oo lambarka cusub ku tijaabi lacag yar.`
        : alone
          ? `${nameOf(r.requested_by)} ayaa beddelay lambarrada lacag-bixinta (${place}). Maamule kale ma jiro, sidaas darteed isla markiiba ayay dhaqan galeen — bogga iyo app-ku hadda waxay muujinayaan kuwan cusub.`
          : `${nameOf(r.decided_by)} ayaa ansixiyay codsigii ${nameOf(r.requested_by)} (${place}). Bogga iyo app-ku hadda waxay muujinayaan lambarradan cusub.`,
      rows: [...rows, ['Goorta', soDate(r.decided_at || r.created_at)]],
      button: { label: waiting ? 'Eeg oo go’aami' : 'Ka eeg portalka', href: `${PORTAL}#${waiting ? 'sugaya' : 'dejinta'}` },
      after: 'Haddii aadan aqoon isbeddelkan, ha ansixin. Isla markiiba beddel eraygaaga sirta ah, ka bax meelaha oo dhan (Dejinta → Amniga), oo la xiriir maamulayaasha kale.',
      why: `${why} Waxaad heshay sababtoo ah waxaad tahay maamule — isbeddelka lambarrada lacagta mar walba waa la sheegaa.`,
    });
    return { to, subject: waiting ? `Ansixin: lambarrada lacag-bixinta (${place})` : `Waa la beddelay: lambarrada lacag-bixinta (${place})`, html, text };
  }

  // Saturday morning: the week in one email for head office (queued by the job_weekly_summary cron job).
  if (row.event === 'toddobaad') {
    const { data: s } = await admin.rpc('week_summary', { p_days: 7 });
    if (!s) return null;
    type Sum = { currency: string; n: number; amount: number };
    const sums = (xs: Sum[]) => xs.length ? xs.map((g) => `${money(g.amount, g.currency)} (${g.n})`).join(' · ') : '—';
    const waiting: [string, number][] = [
      ['Kharash sugaya ansixin', s.expenses_waiting], ['Codsi caawimaad oo furan', s.help_open],
      ['Beddel lambarrada lacagta', s.pay_changes_waiting], ['Lacag online ah oo xayiran', s.online_stuck],
    ];
    const happened = (s.gifts as Sum[]).length + (s.spent as Sum[]).length + s.help_new + s.messages_new + s.volunteers_new + s.emails_failed + s.errors;
    // A quiet week with nothing waiting is not worth an email.
    if (!happened && !waiting.some(([, n]) => n > 0)) return null;
    const to = await staff(['maamule', 'xisaabiye', 'guddi'], null, null);
    const pending = waiting.filter(([, n]) => n > 0);
    const { html, text } = layout({
      tone: pending.length ? 'gold' : 'normal', badge: pending.length ? `${pending.reduce((t, [, n]) => t + n, 0)} sugaya` : 'Toddobaadka', kicker: 'Warbixinta toddobaadka',
      preheader: `La helay: ${sums(s.gifts)} · La bixiyay: ${sums(s.spent)}`,
      title: `Toddobaadka ${soDate(s.since)} – ${soDate(s.until)}`,
      intro: pending.length
        ? 'Waa kan toddobaadkii hore oo kooban. Waxyaabaha hoose ee “sugaya” waxay u baahan yihiin go’aan qof — fur portalka.'
        : 'Waa kan toddobaadkii hore oo kooban. Wax go’aan sugaya ma jiro.',
      rows: [
        ['Tabarucyada la helay', sums(s.gifts)],
        ['Kharashyada la ansixiyay', sums(s.spent)],
        ['Codsiyo caawimaad oo cusub', String(s.help_new)],
        ['Fariimo cusub', String(s.messages_new)],
        ['Mutadawaciin cusub', String(s.volunteers_new)],
        ...pending.map(([k, n]): [string, string] => [k, `${n} sugaya`]),
        ...(s.emails_failed ? [['Email aan gaarin', String(s.emails_failed)] as [string, string]] : []),
        ...(s.errors ? [['Khaladaad bogagga / app-ka', `${s.errors} nooc · ${s.error_hits} jeer`] as [string, string]] : []),
      ],
      button: { label: pending.length ? 'Eeg waxa sugaya' : 'Fur portalka', href: `${PORTAL}#${pending.length ? 'sugaya' : 'guudmar'}` },
      why: `${why} Waxaad heshay sababtoo ah waxaad ka mid tahay maamulka xafiiska dhexe. Waa la joojin karaa: Dejinta → Email.`,
    });
    return { to, subject: pending.length ? `Toddobaadka: ${pending.reduce((t, [, n]) => t + n, 0)} arrin ayaa sugaya` : 'Toddobaadka Fiqi Group oo kooban', html, text };
  }

  return null;
}

/**
 * A campaign's progress update, to everyone following it (or following
 * everything). One email each, so each carries its own stop link.
 */
async function sendUpdate(row: { id: number; ref_id: string | null }) {
  const { data: u } = await admin.from('campaign_updates_public').select('*').eq('id', row.ref_id).maybeSingle();
  if (!u) return { sent: 0, subject: null as string | null };
  const { data: fs } = await admin.from('followers').select('id, email, token, campaign_id')
    .not('confirmed_at', 'is', null).is('stopped_at', null)
    .or(`campaign_id.eq.${u.campaign_id},campaign_id.is.null`).limit(450);
  // Someone following both this campaign and "everything" gets it once.
  const seen = new Set<string>();
  const list = (fs || []).filter((f: { email: string }) => !seen.has(f.email) && seen.add(f.email));
  const subject = `${u.campaign_title}: ${u.title}`;
  let sent = 0;
  for (const f of list) {
    const stop = `${SITE}/raac.html?t=${f.token}&a=jooji`;
    const { html, text } = layout({
      tone: u.kind === 'dhammays' ? 'ok' : 'info', badge: u.kind === 'dhammays' ? 'Shaqo la dhammeeyay' : 'War cusub', kicker: u.campaign_title,
      unsubscribe: stop,
      preheader: String(u.body || '').slice(0, 110),
      title: u.title,
      intro: `War cusub oo ka socda ololaha “${u.campaign_title}”${u.location ? ` · ${u.location}` : ''}.`,
      quote: String(u.body || '').slice(0, 1800),
      rows: [['Taariikhda', soDate(u.happened_on || u.created_at)], ['Waxaa qoray', u.author_name || '—'], ['Waxaa xaqiijiyay', u.confirmed_by_name || '—']],
      button: { label: 'Eeg ololaha', href: `${SITE}/o/${u.campaign_slug}` },
      why: 'Waxaad heshay sababtoo ah waxaad xaqiijisay inaad raacayso ololahan.',
    });
    try {
      await sendMail({ to: f.email, subject, html, text, tag: 'olole_war', headers: { 'List-Unsubscribe': `<${stop}>` } });
      await admin.from('followers').update({ last_sent_at: new Date().toISOString() }).eq('id', f.id);
      sent++;
    } catch { /* one bad address must not stop the rest */ }
  }
  return { sent, subject, total: list.length };
}

/** Send one outbox row and record what happened. */
async function deliver(id: number) {
  const { data: row } = await admin.from('email_outbox').select('*').eq('id', id).maybeSingle();
  if (!row || row.status === 'la diray' || row.status === 'la dhaafay') return;
  if (row.event === 'olole_war') {
    // Never re-send a news email to people who already got it: one attempt only.
    try {
      const r = await sendUpdate(row);
      await admin.from('email_outbox').update({
        status: r.sent ? 'la diray' : 'la dhaafay', subject: r.subject, sent_to: `${r.sent} qof oo raacaya`,
        sent_at: new Date().toISOString(), attempts: 5, error: r.sent ? null : 'Cid raacaysa ma jirto weli.',
      }).eq('id', id);
    } catch (e) {
      await admin.from('email_outbox').update({ status: 'khalad', attempts: 5, error: String((e as Error).message || e).slice(0, 500) }).eq('id', id);
    }
    return;
  }
  try {
    const m = await compose(row);
    if (!m || !m.to.length) {
      await admin.from('email_outbox').update({ status: 'la dhaafay', error: m ? 'Cid loo diro ma jirto (iimayl shaqaale lama helin).' : 'Wax la diro ma jiro.', attempts: row.attempts + 1 }).eq('id', id);
      return;
    }
    if (!m.replyTo) {
      const { data: s } = await admin.from('org_settings').select('email').eq('id', 1).maybeSingle();
      if (isEmail(s?.email)) m.replyTo = String(s!.email).trim();
    }
    await sendMail({ ...m, tag: row.event });
    await admin.from('email_outbox').update({ status: 'la diray', subject: m.subject, sent_to: m.to.map(mask).join(', '), sent_at: new Date().toISOString(), attempts: row.attempts + 1, error: null }).eq('id', id);
  } catch (e) {
    await admin.from('email_outbox').update({ status: 'khalad', attempts: row.attempts + 1, error: String((e as Error).message || e).slice(0, 500) }).eq('id', id);
  }
}

/** Everything still waiting (or failed fewer than 5 times), oldest first. */
async function flush(limit = 25) {
  const { data } = await admin.from('email_outbox').select('id').in('status', ['sugaya', 'khalad']).lt('attempts', 5)
    .order('created_at', { ascending: true }).limit(limit);
  for (const r of data || []) await deliver(r.id);
  return (data || []).length;
}

const same = (a: string, b: string) => {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
};

Deno.serve(async (req) => {
  const origin = req.headers.get('origin');
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(origin) });
  if (req.method !== 'POST') return reply({ error: 'method' }, 405, origin);

  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { /* empty body */ }

  // ---- 1. the database --------------------------------------------------
  const hook = req.headers.get('x-ogeysiis-key');
  if (hook) {
    const { data: k } = await admin.from('integration_secrets').select('value').eq('name', 'ogeysiis_key').maybeSingle();
    if (!k?.value || !same(hook, k.value)) return reply({ error: 'forbidden' }, 403, origin);
    if (typeof body.push === 'number') {
      await deliverPush(admin, body.push);
      await flushPush(admin, 5);
      return reply({ ok: true }, 200, origin);
    }
    if (!mailConfig().ready) return reply({ ok: false, reason: 'smtp' }, 200, origin);
    if (typeof body.outbox === 'number') await deliver(body.outbox);
    await flush(10);
    return reply({ ok: true }, 200, origin);
  }

  // ---- 2. the portal ----------------------------------------------------
  const jwt = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const { data: who } = jwt ? await admin.auth.getUser(jwt) : { data: null };
  if (!who?.user) return reply({ error: 'Fadlan soo gal.' }, 401, origin);
  const { data: caller } = await admin.from('profiles').select('id, full_name, role, is_active').eq('id', who.user.id).maybeSingle();
  if (!caller || caller.role !== 'maamule' || !caller.is_active) return reply({ error: 'Maamulaha oo keliya.' }, 403, origin);

  const cfg = mailConfig();
  if (body.action === 'status') {
    const { data: k } = await admin.from('integration_secrets').select('name').eq('name', 'ogeysiis_key').maybeSingle();
    return reply({ ready: cfg.ready, provider: cfg.provider, from: cfg.ready ? cfg.from : null, host: cfg.host, port: cfg.port, hook: Boolean(k) }, 200, origin);
  }
  if (body.action === 'test') {
    if (!cfg.ready) return reply({ error: 'Email weli lama dejin. Geli RESEND_API_KEY sirta Edge Functions.' }, 400, origin);
    const to = who.user.email!;
    const { data: row } = await admin.from('email_outbox').insert({ event: 'tijaabo', detail: caller.full_name }).select('id').single();
    const { html, text } = layout({
      tone: 'ok', badge: 'Tijaabo', kicker: 'Dejinta',
      figure: { label: 'Xaaladda', value: 'Wuu shaqaynayaa', sub: cfg.provider === 'resend' ? 'Resend · fiqigroup.org' : 'SMTP' },
      preheader: 'Email-ka Fiqi Group wuu shaqaynayaa',
      title: 'Email-ku wuu shaqaynayaa',
      intro: `Asc ${caller.full_name}. Haddii aad tan akhrinayso, nidaamka email-ka ee Fiqi Group si sax ah ayuu u dejisan yahay.`,
      rows: [['Ka yimid', cfg.from], ['Adeegga', cfg.provider === 'resend' ? 'Resend (api.resend.com)' : `${cfg.host}:${cfg.port}`], ['Goorta', new Date().toISOString().replace('T', ' ').slice(0, 16) + ' UTC']],
      button: { label: 'Fur portalka', href: `${PORTAL}#dejinta` },
      why: 'Email tijaabo ah oo aad ka dirtay Dejinta portalka.',
    });
    try {
      await sendMail({ to, subject: 'Tijaabo: email-ka Fiqi Group', html, text, tag: 'tijaabo' });
      await admin.from('email_outbox').update({ status: 'la diray', subject: 'Tijaabo', sent_to: mask(to), sent_at: new Date().toISOString(), attempts: 1 }).eq('id', row!.id);
      return reply({ ok: true, to: mask(to) }, 200, origin);
    } catch (e) {
      const msg = String((e as Error).message || e).slice(0, 500);
      await admin.from('email_outbox').update({ status: 'khalad', error: msg, attempts: 1 }).eq('id', row!.id);
      const hint = /Resend 40[13]/.test(msg) ? 'Resend ma aqbalin furaha (RESEND_API_KEY). Hubi inuu sax yahay oo uu leeyahay oggolaansho dirid.'
        : /Resend 403|domain|verify/i.test(msg) ? 'Resend: domain-ka fiqigroup.org weli lama xaqiijin — hubi DNS-ka Resend dashboard-ka.'
        : /535|Username and Password/i.test(msg) ? 'Gmail ma aqbalin magaca/furaha. Hubi in SMTP_PASS uu yahay “App password”.'
        : msg;
      return reply({ error: hint }, 502, origin);
    }
  }
  if (body.action === 'flush') {
    if (!cfg.ready) return reply({ error: 'Email weli lama dejin.' }, 400, origin);
    const n = await flush(50);
    return reply({ ok: true, tried: n }, 200, origin);
  }
  return reply({ error: 'Hawl aan la aqoon.' }, 400, origin);
});
