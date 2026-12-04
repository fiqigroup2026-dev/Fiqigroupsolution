/**
 * Fiqi Group portal — Codbixin iyo ogeysiisyo (the community's voice).
 *
 *   Codbixinta    ask the community a question with 2–6 choices; the app
 *                 shows it in the feed, one vote per phone, changeable until
 *                 it closes. Results are live here and in the app.
 *   Ogeysiisyada  announcements people send from the app — a death and the
 *                 funeral, a wedding, a birth, an achievement. Nothing shows
 *                 until someone here approves it; the sender's phone is only
 *                 for checking.
 */
import { h, btn, tag, fld, inp, ta, empty, seg, soDate, ago, toast, openDrawer, confirmStep, chk } from './ui.js';
import { supabase, store, me, can, write, countryName } from './data.js';
import { countryField } from './branch.js';

export const NOTICE_KIND = { geeri: 'Geeri', aroos: 'Aroos', dhalasho: 'Dhalasho', guul: 'Guul', ogeysiis: 'Ogeysiis' };
const F = { tab: 'codbixin', notices: 'sugaya' };

export const pendingNotices = () => (store.notices || []).filter((n) => n.status === 'sugaya');
const countsOf = (p) => (store.pollResults || []).find((r) => r.id === p.id) || { counts: p.options.map(() => 0), total: 0 };
const closed = (p) => p.closes_at && new Date(p.closes_at) <= new Date();
const local = (iso) => { if (!iso) return ''; const d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };

export function community(ctx) {
  const canPoll = ['maamule', 'guddi'].includes(me.profile?.role);
  const add = canPoll && F.tab === 'codbixin' ? btn('Codbixin cusub', 'pri', () => pollForm(null, ctx), { icon: 'plus' }) : null;
  return {
    title: 'Codbixin iyo ogeysiisyo',
    sub: 'Codka bulshada: su’aalo ay ka codeeyaan app-ka, iyo ogeysiisyada ay soo diraan (geeri, aroos, dhalasho, guul) — kuwaas oo la ansixiyo ka hor intaan la muujin.',
    actions: [add].filter(Boolean),
    body: h('div', {},
      h('div', { class: 'bar' }, seg([['codbixin', 'Codbixinta', (store.polls || []).length], ['ogeysiis', 'Ogeysiisyada', pendingNotices().length]], F.tab, (v) => { F.tab = v; ctx.rerender(); })),
      F.tab === 'codbixin' ? polls(ctx, canPoll) : notices(ctx)),
  };
}

/* ---------------------------------------------------------------- polls */

function polls(ctx, canPoll) {
  const list = [...(store.polls || [])].sort((a, b) => b.created_at.localeCompare(a.created_at));
  if (!list.length) {
    return empty({ ic: 'chart', title: 'Weli codbixin lama samayn',
      text: 'Weydii bulshada: "Mashruucee xiga?", "Maalintee ku habboon kulanka?". Codbixintu waxay ka muuqanaysaa app-ka; qof kastaa hal cod ayuu leeyahay.',
      actions: canPoll ? [btn('Codbixin cusub', 'pri', () => pollForm(null, ctx), { icon: 'plus' })] : [] });
  }
  return h('div', { class: 'grid', style: 'display:grid;gap:14px' }, list.map((p) => {
    const r = countsOf(p);
    const max = Math.max(1, ...r.counts);
    return h('article', { class: 'panel' },
      h('div', { class: 'panel-h' }, h('div', {},
        h('h2', { text: p.question }),
        h('p', {}, p.is_published ? (closed(p) ? tag('La xiray', 'mute') : tag('Furan', 'ok')) : tag('Qabyo', 'warn'),
          ` ${r.total} cod · ${p.closes_at ? `xiraya ${soDate(p.closes_at.slice(0, 10))}` : 'muddo la’aan'}${can.hq() && !me.view ? ` · ${countryName(p.country)}` : ''}`))),
      h('div', { class: 'panel-b', style: 'display:grid;gap:8px' },
        p.note ? h('p', { class: 'note note-plain', text: p.note }) : null,
        p.options.map((o, i) => {
          const n = r.counts[i] || 0;
          const pct = r.total ? Math.round((n / r.total) * 100) : 0;
          return h('div', { style: 'display:grid;gap:4px' },
            h('div', { style: 'display:flex;justify-content:space-between;gap:10px' }, h('b', { text: o }), h('span', { class: 'num', text: `${n} · ${pct}%` })),
            h('div', { style: 'height:8px;border-radius:4px;background:#ececf0;overflow:hidden' },
              h('div', { style: `height:100%;width:${(n / max) * 100}%;background:${n === max && n ? '#0a0a0b' : '#9a9aa3'};border-radius:4px` })));
        }),
        canPoll ? h('div', { class: 'row', style: 'display:flex;gap:6px;flex-wrap:wrap;margin-top:6px' },
          !p.is_published ? btn('Daabac', 'pri', () => setPoll(p, { is_published: true }, 'Waa la daabacay — app-ka ayay ka muuqanaysaa', ctx), { sm: true, icon: 'globe' }) : null,
          p.is_published && !closed(p) ? btn('Xir hadda', 'sec', () => setPoll(p, { closes_at: new Date().toISOString() }, 'Codbixinta waa la xiray', ctx), { sm: true }) : null,
          p.is_published ? btn('Ka qari', 'ghost', () => setPoll(p, { is_published: false }, 'App-ka waa laga qariyay', ctx), { sm: true }) : null,
          btn('', 'ghost', () => pollForm(p, ctx), { sm: true, icon: 'edit', title: 'Wax ka bedel' }),
          can.admin() ? btn('', 'ghost', () => confirmStep({ title: 'Tirtir codbixintan?', submit: 'Tirtir', text: `"${p.question}" iyo ${r.total} cod.`,
            async onConfirm() { await write(supabase.from('polls').delete().eq('id', p.id)); toast('Waa la tirtiray'); await ctx.refresh(); } }), { sm: true, icon: 'trash', title: 'Tirtir' }) : null) : null));
  }));
}

async function setPoll(p, patch, msg, ctx) {
  try { await write(supabase.from('polls').update(patch).eq('id', p.id)); toast(msg); await ctx.refresh(); } catch (e) { toast(e.message); }
}

function pollForm(p, ctx) {
  const edit = !!p;
  const voted = edit && countsOf(p).total > 0;
  const question = inp({ value: p?.question || '', maxlength: 200, placeholder: 'Tusaale: Mashruucee ayaan xiga ku bilownaa?' });
  const note = ta({ value: p?.note || '', maxlength: 500, rows: 3, placeholder: 'Macluumaad dheeraad ah (ikhtiyaari)' });
  const opts = (p?.options || ['', '']).map((o) => inp({ value: o, maxlength: 80, disabled: voted }));
  const box = h('div', { style: 'display:grid;gap:8px' }, opts);
  const more = btn('Ku dar doorasho', 'ghost', () => { if (opts.length >= 6) return; const x = inp({ maxlength: 80 }); opts.push(x); box.append(x); x.focus(); }, { sm: true, icon: 'plus' });
  const closes = inp({ type: 'datetime-local', value: local(p?.closes_at) });
  const country = countryField(p?.country ?? null);
  const pub = chk('Daabac', 'Waxay ka muuqanaysaa app-ka dadka dalkaas (ama dhammaan, haddii xafiiska dhexe).', p?.is_published ?? false);
  openDrawer({
    title: edit ? 'Wax ka bedel codbixinta' : 'Codbixin cusub', icon: 'chart', submit: 'Kaydi',
    sub: voted ? 'Dad ayaa codeeyay — doorashooyinka lama beddeli karo, su’aasha iyo waqtiga waa la beddeli karaa.' : 'Su’aal cad oo gaaban, 2–6 doorasho.',
    body: h('div', { style: 'display:grid;gap:14px' },
      fld('Su’aasha', question), fld('Faahfaahin', note),
      fld('Doorashooyinka', h('div', { style: 'display:grid;gap:8px' }, box, voted ? null : more)),
      fld('Waqtiga la xirayo', closes, 'Ikhtiyaari — ka tag madhan haddii aadan rabin muddo.'),
      country.node, pub),
    async onSubmit() {
      const q = question.value.trim();
      const options = opts.map((o) => o.value.trim()).filter(Boolean);
      if (q.length < 5) throw new Error('Su’aashu waa inay ka badnaataa 5 xaraf.');
      if (options.length < 2) throw new Error('Geli ugu yaraan laba doorasho.');
      const row = { question: q, note: note.value.trim() || null, closes_at: closes.value ? new Date(closes.value).toISOString() : null, country: country.value(), is_published: pub.input.checked };
      if (!voted) row.options = options;
      if (edit) await write(supabase.from('polls').update(row).eq('id', p.id));
      else await write(supabase.from('polls').insert({ ...row, options }));
      toast(row.is_published ? 'Waa la kaydiyay — app-ka ayay ka muuqanaysaa' : 'Waa la kaydiyay qabyo ahaan');
      await ctx.refresh();
    },
  });
}

/* -------------------------------------------------------------- notices */

function notices(ctx) {
  const all = store.notices || [];
  const list = all.filter((n) => (F.notices === 'sugaya' ? n.status === 'sugaya' : n.status !== 'sugaya'));
  const set = (n, status, msg) => async () => {
    try { await write(supabase.from('notices').update({ status }).eq('id', n.id)); toast(msg); await ctx.refresh(); } catch (e) { toast(e.message); }
  };
  return h('div', {},
    h('div', { class: 'bar' }, seg([['sugaya', 'Sugaya', pendingNotices().length], ['hore', 'Kuwii la go’aamiyay', all.length - pendingNotices().length]], F.notices, (v) => { F.notices = v; ctx.rerender(); })),
    list.length ? h('div', { style: 'display:grid;gap:10px' }, list.map((n) => h('article', { class: 'todo', style: 'align-items:flex-start' },
      h('span', { class: 'todo-n', text: NOTICE_KIND[n.kind] || n.kind }),
      h('span', { style: 'flex:1;min-width:0;display:grid;gap:3px' },
        h('b', { text: n.title }),
        n.body ? h('small', { text: n.body }) : null,
        h('small', { text: `${n.name} · ${n.contact} · ${ago(n.created_at)}${can.hq() && !me.view ? ` · ${countryName(n.country)}` : ''}` })),
      h('span', { style: 'display:flex;gap:6px;flex-wrap:wrap' },
        n.status === 'sugaya' ? [
          btn('Ansixi', 'ok', set(n, 'la ansixiyay', 'Waa la muujiyay — app-ka ayuu ka muuqanayaa'), { sm: true, icon: 'check' }),
          btn('Diid', 'bad', set(n, 'la diiday', 'Waa la diiday'), { sm: true, icon: 'x' }),
        ] : [
          n.status === 'la ansixiyay' ? tag('La muujiyay', 'ok') : tag('La diiday', 'mute'),
          n.status === 'la ansixiyay' ? btn('Ka qari', 'ghost', set(n, 'la diiday', 'Waa laga qariyay'), { sm: true }) : null,
        ]))))
      : empty({ ic: 'inbox', title: F.notices === 'sugaya' ? 'Ogeysiis sugaya ma jiro' : 'Weli wax lama go’aamin',
        text: 'Dadku waxay app-ka ka soo diraan ogeysiisyo — geeri iyo aas, aroos, dhalasho, guul. Hubi (wac lambarka haddii loo baahdo) ka hor intaadan ansixin.' }));
}
