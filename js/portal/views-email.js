/**
 * Fiqi Group portal — Dejinta → Email.
 *
 * What it shows the administrator:
 *   - whether email is connected (the "ogeysiis" function reports only yes/no
 *     and the sending address — never the password),
 *   - a test button that emails the administrator,
 *   - which emails go out (switches stored in org_settings.notify),
 *   - extra addresses that should receive staff alerts,
 *   - the send log (email_outbox): every email, its result and any error,
 *     with a retry for anything that failed.
 */
import { icon, h, btn, tag, fld, inp, soDate, ago, toast, empty } from './ui.js';
import { supabase, store, me, write } from './data.js';

const EVENTS = [
  ['codsi', 'Codsi caawimaad oo cusub', 'Maamulaha iyo guddiga. Nooca, degdegga, goobta iyo tixraaca — magaca iyo taleefanka qofka laguma daro.'],
  ['codsade', 'Qofka codsaday', 'Xaqiijin marka codsigu yimaado, iyo ogeysiis marka xaaladdu isbeddesho — kaliya haddii uu iimayl qoray.'],
  ['fariin', 'Fariin ka timid “Nala soo xiriir”', 'Maamulaha. “Reply” wuxuu si toos ah u gaaraa qofka haddii uu iimayl qoray.'],
  ['kharash', 'Kharash sugaya ansixin', 'Maamulaha iyo guddiga, marka laga reebo qofkii gudbiyay.'],
  ['ansixin', 'Bog shakhsi ah ama eray taageero oo sugaya', 'Maamulaha.'],
  ['mutadawac', 'Mutadawac cusub', 'Maamulaha — xirfadaha, waqtiga iyo goobta.'],
  ['raacayaal', 'Warka ololaha ee dadka raacaya', 'Marka war horumar ah la daabaco, dadka xaqiijiyay inay raacayaan ololaha ayaa helaya — mid kasta xiriir uu ku joojin karo.'],
  ['toddobaad', 'Warbixinta toddobaadka', 'Sabtida subaxa: maamulaha, xisaabiyaha iyo guddiga xafiiska dhexe — lacagta soo gashay iyo tii baxday, codsiyada cusub iyo waxa go’aan sugaya. Toddobaad aan waxba dhicin lama diro.'],
];
const EVENT_LABEL = {
  codsi_cusub: 'Codsi cusub', codsi_la_helay: 'Xaqiijin codsade', codsi_xaalad: 'Xaaladda codsiga', fariin_cusub: 'Fariin cusub',
  kharash_sugaya: 'Kharash sugaya', ansixin_sugta: 'Ansixin sugta', tijaabo: 'Tijaabo', casuumaad: 'Casuumaad', furaha: 'Furo cusub',
  mutadawac_cusub: 'Mutadawac cusub', raac_xaqiiji: 'Xaqiijin raacid', olole_war: 'Warka ololaha', wadahadal_cusub: 'Wada-hadal cusub', akoon: 'Akoon', lacag_beddel: 'Lambarrada lacagta', toddobaad: 'Warbixin toddobaad',
};
const STATUS = { 'sugaya': ['Sugaya', 'warn'], 'la diray': ['La diray', 'ok'], 'khalad': ['Khalad', 'bad'], 'la dhaafay': ['La dhaafay', 'mute'] };

async function fn(body) {
  const { data, error } = await supabase.functions.invoke('ogeysiis', { body });
  if (error) {
    const status = error.context?.status;
    let msg = '';
    try { msg = (await error.context.json()).error; } catch { /* not JSON */ }
    if (status === 404) msg = 'Adeegga email-ka ("ogeysiis") weli laguma daabicin Supabase.';
    throw new Error(msg || 'Adeegga email-ka lama gaarin.');
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

function setupSteps(open) {
  return h('details', { class: 'guide', style: 'margin-top:8px', open: open || null },
    h('summary', { style: 'cursor:pointer;font-weight:600', text: 'Sida loo xiro email-ka (Gmail) — 5 daqiiqo' }),
    h('ol', {},
      h('li', {}, 'Gal akoonka Gmail-ka ururka → ', h('b', { text: 'Manage your Google Account → Security' }), ' → shid ', h('b', { text: '2-Step Verification' }), '.'),
      h('li', {}, 'Isla Security, raadi ', h('b', { text: 'App passwords' }), ' → magac u bixi “Fiqi Group” → koobi 16-ka xaraf.'),
      h('li', {}, 'Supabase → mashruuca → ', h('b', { text: 'Edge Functions → Secrets' }), ' → ku dar:',
        h('div', { class: 'olist', style: 'margin-top:6px' },
          h('div', { class: 'olist-row' }, h('code', { text: 'SMTP_USER' }), h('span', { text: 'cinwaanka Gmail-ka (tusaale fiqigroup2026@gmail.com)' })),
          h('div', { class: 'olist-row' }, h('code', { text: 'SMTP_PASS' }), h('span', { text: '16-ka xaraf ee App password (meel bannaan la’aan)' })),
          h('div', { class: 'olist-row' }, h('code', { text: 'SMTP_FROM' }), h('span', { text: 'ikhtiyaari: Fiqi Group <fiqigroup2026@gmail.com>' })))),
      h('li', { text: 'Ku soo laabo boggan oo riix “Dir email tijaabo ah”.' })),
    h('p', { class: 'hint', text: 'Furaha halkan ha ku qorin, WhatsApp-na ha ugu dirin. Faahfaahin: docs/EMAIL.md.' }));
}

function logTable(ctx) {
  const rows = store.outbox || [];
  if (!rows.length) return empty({ ic: 'mail', title: 'Weli email lama dirin', text: 'Marka codsi, fariin ama kharash yimaado, email kasta oo la diro ama la isku dayo halkan ayuu ka muuqanayaa.' });
  return h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' },
    h('thead', {}, h('tr', {}, ['Goorta', 'Nooca', 'Cinwaanka', 'Loo diray', 'Xaalad'].map((x) => h('th', { text: x })))),
    h('tbody', {}, rows.slice(0, 40).map((r) => h('tr', {},
      h('td', {}, h('b', { text: ago(r.created_at) }), h('span', { class: 'sub', text: soDate(r.created_at) })),
      h('td', { text: EVENT_LABEL[r.event] || r.event }),
      h('td', {}, h('span', { text: r.subject || '—' }), r.error ? h('span', { class: 'sub', style: 'color:var(--app-bad, #8f2f22)', text: r.error }) : null),
      h('td', { text: r.sent_to || '—' }),
      h('td', {}, tag(...(STATUS[r.status] || [r.status, 'mute'])), r.attempts > 1 ? h('span', { class: 'sub', text: `${r.attempts} isku day` }) : null))))));
}

export function emailSettings(ctx) {
  const s = store.settings || {};
  const flags = { codsi: true, codsade: true, fariin: true, kharash: true, ansixin: true, mutadawac: true, raacayaal: true, toddobaad: true, ...(s.notify || {}) };
  const failed = (store.outbox || []).filter((r) => r.status === 'khalad' || r.status === 'sugaya').length;

  /* ---- connection ---- */
  const box = h('div', { class: 'fc-b' }, h('div', { class: 'sk', style: 'width:60%' }), h('div', { class: 'sk', style: 'width:40%' }));
  const conn = h('div', { class: 'setcard' },
    h('div', { class: 'fc-h' }, h('h2', { text: 'Xiriirka email-ka' }),
      h('p', { text: 'Email-yada nidaamku si toos ah u diro: ogeysiisyada shaqaalaha, xaqiijinta codsadayaasha, casuumaadaha iyo xiriirka furaha.' })),
    box);
  (async () => {
    let st;
    try { st = await fn({ action: 'status' }); }
    catch (e) { box.replaceChildren(h('p', { class: 'err', text: e.message }), setupSteps(true)); return; }
    const test = btn('Dir email tijaabo ah', 'pri', async (e) => {
      const b = e.currentTarget; b.disabled = true;
      try { const r = await fn({ action: 'test' }); toast(`Waa la diray — eeg ${r.to}`); await ctx.refreshQuiet(); ctx.rerender(); }
      catch (err) { toast(err.message); b.disabled = false; }
    }, { icon: 'send' });
    box.replaceChildren(...[
      h('div', { class: 'olist' },
        h('div', { class: 'olist-row' }, h('span', { class: `tag t-${st.ready ? 'ok' : 'mute'}` }, st.ready ? icon('check', 13) : '—'),
          h('span', {}, st.ready ? ['Wuu xiran yahay — wuxuu ka dirayaa ', h('b', { text: st.from }), st.provider === 'resend' ? ' · Resend' : ' · SMTP'] : 'Weli lama xirin — RESEND_API_KEY kuma jiro sirta Edge Functions')),
        h('div', { class: 'olist-row' }, h('span', { class: `tag t-${st.hook ? 'ok' : 'mute'}` }, st.hook ? icon('check', 13) : '—'),
          h('span', { text: st.hook ? 'Kaydka xogta ayaa si toos ah u wacaya adeegga email-ka' : 'Isku xirka kaydka xogta lama helin' })),
        h('div', { class: 'olist-row' }, h('span', { class: 'tag t-mute' }, icon('lock', 13)), h('span', { text: `${st.provider === 'resend' ? 'Resend · domain-ka fiqigroup.org' : `Server: ${st.host}:${st.port}`} · furaha waxaa lagu hayaa Supabase oo keliya` }))),
      h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;margin-top:12px' }, st.ready ? test : null,
        st.ready && failed ? btn(`Isku day mar kale (${failed})`, 'sec', async (e) => {
          const b = e.currentTarget; b.disabled = true;
          try { const r = await fn({ action: 'flush' }); toast(`${r.tried} email ayaa la isku dayay`); await ctx.refreshQuiet(); ctx.rerender(); }
          catch (err) { toast(err.message); b.disabled = false; }
        }, { icon: 'refresh' }) : null),
      st.ready ? null : setupSteps(true)].filter(Boolean));
  })();

  /* ---- which emails ---- */
  const boxes = Object.fromEntries(EVENTS.map(([k]) => [k, h('input', { type: 'checkbox', checked: flags[k] !== false,
    style: 'width:18px;height:18px;margin:2px 0 0;accent-color:var(--app-pri, #2f5a4b);flex:none' })]));
  const extra = inp({ value: s.notify_extra || '', maxlength: 500, placeholder: 'tusaale guddoomiye@gmail.com, xisaabiye@gmail.com' });
  const saved = h('span', { class: 'saved' });
  const which = h('div', { class: 'setcard' },
    h('div', { class: 'fc-h' }, h('h2', { text: 'Email-yada la dirayo' }),
      h('p', { text: 'Dami wixii aydaan rabin. Shaqaaluhu waxay ku helayaan iimaylka ay ku soo galaan portalka.' })),
    h('div', { class: 'fc-b', style: 'display:grid;gap:12px' },
      EVENTS.map(([k, label, who]) => h('label', { style: 'display:flex;gap:12px;align-items:flex-start;cursor:pointer;padding:10px 12px;border:1px solid var(--app-line, #e2ebe6);border-radius:10px' },
        boxes[k], h('span', { style: 'display:grid;gap:2px;font-size:14px' }, h('b', { text: label }),
          h('span', { style: 'color:var(--app-mute, #6b7c75);font-size:13px;line-height:1.45', text: who })))),
      fld('Iimaylo dheeri ah oo helaya ogeysiisyada shaqaalaha', extra, 'Ikhtiyaari. Kala saar comma. Tusaale: qof guddi ah oo aan portalka isticmaalin.')),
    h('div', { class: 'fc-f' }, saved, btn('Kaydi', 'pri', async (e) => {
      const b = e.currentTarget;
      const bad = extra.value.split(/[,;\s]+/).filter(Boolean).filter((x) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x));
      if (bad.length) return toast(`Iimayl khaldan: ${bad.join(', ')}`);
      b.disabled = true;
      try {
        // Keep switches that live elsewhere (the app reminders in Nidaamka).
        const notify = { ...(store.settings?.notify || {}), ...Object.fromEntries(Object.entries(boxes).map(([k, el]) => [k, el.checked])) };
        await write(supabase.from('org_settings').update({ notify, notify_extra: extra.value.trim() || null, updated_at: new Date().toISOString(), updated_by: me.profile.id }).eq('id', 1));
        saved.replaceChildren(icon('check', 15), ' Waa la kaydiyay'); setTimeout(() => saved.replaceChildren(), 3000);
        await ctx.refreshQuiet();
      } catch (err) { toast(err.message); }
      finally { b.disabled = false; }
    })));

  /* ---- log ---- */
  const log = h('div', { class: 'setcard' },
    h('div', { class: 'fc-h' }, h('h2', { text: 'Diiwaanka email-ka' }),
      h('p', { text: 'Email kasta oo la diray ama la isku dayay. Cinwaannada waa la qariyay; nuxurka email-ka lama kaydiyo.' })),
    h('div', { class: 'fc-b' }, logTable(ctx)));

  return h('div', {}, conn, which, log);
}

/* ------------------------------------------------------------ Dejinta → Nidaamka */

const JOB_ROW = 'display:grid;grid-template-columns:minmax(120px,150px) 1fr;align-items:start';
const SOURCE = { site: 'Bogga', portal: 'Portalka', app: 'App-ka' };

/**
 * What runs on its own, and the errors people hit (public.client_errors): one row per
 * distinct error per day with how many times it happened. Head office administrators only.
 */
export function systemPane(ctx) {
  // The app reminders' switch (org_settings.notify.xasuusin, on unless turned off).
  const remindOn = store.settings?.notify?.xasuusin !== false;
  const remind = h('input', { type: 'checkbox', checked: remindOn, 'aria-label': 'Xasuusinta app-ka',
    on: { change: async (e) => {
      const el = e.currentTarget;
      el.disabled = true;
      try {
        const notify = { ...(store.settings?.notify || {}), xasuusin: el.checked };
        await write(supabase.from('org_settings').update({ notify, updated_at: new Date().toISOString(), updated_by: me.profile.id }).eq('id', 1));
        if (store.settings) store.settings.notify = notify;
        toast(el.checked ? 'Xasuusinta app-ka waa shidan tahay' : 'Xasuusinta app-ka waa la joojiyay');
        await ctx?.refreshQuiet?.();
      } catch (err) { el.checked = !el.checked; toast(err.message); }
      finally { el.disabled = false; }
    } } });
  const jobs = h('div', { class: 'setcard' },
    h('div', { class: 'fc-h' }, h('h2', { text: 'Shaqooyinka iskood u socda' }),
      h('p', { text: 'Database-ku wuxuu waqti go’an u qabtaa shaqooyinkan — qofna uma baahna inuu riixo.' })),
    h('div', { class: 'fc-b' }, h('div', { class: 'olist' },
      h('div', { class: 'olist-row', style: JOB_ROW }, h('b', { text: '10-kii daqiiqoba' }), h('span', { text: 'Email ama ogeysiis app oo aan gaarin ayaa mar kale la isku dayaa (ilaa 5 jeer).' })),
      h('div', { class: 'olist-row', style: JOB_ROW }, h('b', { text: 'Sabtida 08:00' }), h('span', { text: 'Warbixinta toddobaadka ayaa loo diraa maamulka xafiiska dhexe (Dejinta → Email si loo joojiyo).' })),
      h('div', { class: 'olist-row', style: JOB_ROW }, h('b', { text: 'Bisha 1-deeda 09:00' }), h('span', { text: 'Xubnaha app-ka haysta ee aan bishan bixin waxaa loo diraa xasuusin xubinnimo — hal mar bishii.' })),
      h('div', { class: 'olist-row', style: JOB_ROW }, h('b', { text: 'Maalin kasta 09:00' }), h('span', { text: 'Ballanqaad la sameeyay iyadoo la soo galay: hal xasuusin app ah marka waqtigiisu yimaado.' })),
      h('div', { class: 'olist-row', style: JOB_ROW }, h('b', { text: 'Maalin kasta' }), h('span', { text: 'Khaladaadka ka da’ weyn 60 maalmood waa la tirtiraa; diiwaanka xiriirka (rasiidyada la diray, xasuusinta) ka da’ weyn laba sano.' }))),
      h('label', { class: 'chk', style: 'margin-top:14px;display:flex;gap:10px;align-items:flex-start' }, remind,
        h('span', {}, h('b', { text: 'Xasuusinta app-ka (xubinnimada iyo ballanqaadka)' }),
          h('small', { style: 'display:block;color:var(--app-mute)', text: 'Marka la joojiyo, labada xasuusin ee kor ku xusan ma baxaan. Qof kasta wuxuu sidoo kale ka joojin karaa taleefankiisa.' })))));

  const rows = store.clientErrors || [];
  const list = rows.length
    ? h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' },
        h('thead', {}, h('tr', {}, ['Ugu dambeysay', 'Jeer', 'Meesha', 'Khaladka'].map((x) => h('th', { text: x })))),
        h('tbody', {}, rows.slice(0, 60).map((r) => h('tr', {},
          h('td', {}, h('b', { text: ago(r.last_at) }), h('span', { class: 'sub', text: soDate(r.day) })),
          h('td', { class: 'num', text: String(r.hits) }),
          h('td', {}, tag(SOURCE[r.source] || r.source, r.source === 'app' ? 'info' : 'mute'), h('span', { class: 'sub', text: [r.where_at, r.app_version].filter(Boolean).join(' · ') || '—' })),
          h('td', {}, h('span', { text: r.message }), r.detail ? h('details', {}, h('summary', { class: 'sub', style: 'cursor:pointer', text: 'Faahfaahin' }), h('pre', { style: 'white-space:pre-wrap;font-size:12px;margin:6px 0 0', text: r.detail })) : null))))))
    : empty({ ic: 'check', title: 'Khalad lama soo sheegin', text: 'Marka qof khalad kala kulmo bogga, portalka ama app-ka, halkan ayuu ka muuqanayaa — magac, iimayl iyo taleefan la’aan.' });
  const log = h('div', { class: 'setcard' },
    h('div', { class: 'fc-h' }, h('h2', { text: 'Khaladaadka dadku la kulmeen' }),
      h('p', { text: 'Bogga, portalka iyo app-ka ayaa si toos ah u soo sheega khaladaadka. Khalad kasta hal mar maalintii ayuu muuqdaa, iyo inta jeer ee dhacay. Iimaylada, lambarrada iyo furayaasha waa laga saaraa.' })),
    h('div', { class: 'fc-b' }, list));
  return h('div', {}, jobs, log);
}
