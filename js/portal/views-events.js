/**
 * Fiqi Group portal — Munaasabadaha (community events).
 *
 * Staff publish meetings, trainings, celebrations, du'a gatherings and
 * volunteer days. The app shows them to people in that country (and tells
 * phones that keep "new campaigns" notifications on); people say "I'm
 * coming" there and get a reminder from the app. Here: what is coming, how
 * many are coming, and the first names those who RSVP'd chose to give.
 */
import { h, btn, tag, fld, inp, ta, sel, empty, seg, soDate, toast, openDrawer, group, confirmStep, chk } from './ui.js';
import { supabase, store, me, can, write, uploadFile, coverUrl, countryName } from './data.js';
import { countryField } from './branch.js';
import { photoField } from './views-money.js';

export const EVENT_KIND = {
  kulan: 'Kulan bulsho', tababar: 'Tababar', xaflad: 'Xaflad', duco: 'Duco / dhakhso', mutadawac: 'Maalin mutadawac', kale: 'Kale',
};
const F = { show: 'soo socda' };

const endOf = (e) => new Date(e.ends_at || new Date(new Date(e.starts_at).getTime() + 3 * 3600e3));
export const upcomingEvents = () => (store.events || []).filter((e) => endOf(e) >= new Date());
const going = (e) => (store.rsvps || []).filter((r) => r.event_id === e.id);

/** "Sabti 6 Dis 2026, 16:00" in the portal user's time zone. */
const when = (iso) => {
  const d = new Date(iso);
  const days = ['Axad', 'Isniin', 'Talaado', 'Arbaco', 'Khamiis', 'Jimce', 'Sabti'];
  return `${days[d.getDay()]} ${soDate(iso.slice(0, 10))}, ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
/** A datetime-local input value from an ISO time. */
const local = (iso) => { if (!iso) return ''; const d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };

export function events(ctx) {
  const all = [...(store.events || [])].sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const now = new Date();
  const list = F.show === 'soo socda' ? all.filter((e) => endOf(e) >= now) : all.filter((e) => endOf(e) < now).reverse();
  const add = can.staff() ? btn('Munaasabad cusub', 'pri', () => eventForm(null, ctx), { icon: 'plus' }) : null;
  return {
    title: 'Munaasabadaha',
    sub: 'Kulamo, tababarro, xaflado iyo maalmo mutadawac — app-ka ayaa u muujiya dadka dalkaas, waxayna sheegi karaan inay imanayaan.',
    actions: [add].filter(Boolean),
    body: h('div', {},
      h('div', { class: 'bar' }, seg([['soo socda', 'Kuwa soo socda', all.filter((e) => endOf(e) >= now).length], ['hore', 'Kuwii hore', all.filter((e) => endOf(e) < now).length]], F.show, (v) => { F.show = v; ctx.rerender(); })),
      list.length ? h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' },
        h('thead', {}, h('tr', {}, ['Munaasabadda', 'Goorta', 'Imanaya', 'Xaalad', ''].map((x) => h('th', { text: x })))),
        h('tbody', {}, list.map((e) => h('tr', {},
          h('td', {}, h('b', { text: e.title }), h('span', { class: 'sub', text: [EVENT_KIND[e.kind], e.location, can.hq() && !me.view ? countryName(e.country) : null].filter(Boolean).join(' · ') })),
          h('td', { text: when(e.starts_at) }),
          h('td', { class: 'num', text: `${going(e).length}${e.capacity ? ` / ${e.capacity}` : ''}` }),
          h('td', {}, e.is_published ? tag('La daabacay', 'ok') : tag('Qabyo', 'warn')),
          h('td', { class: 'acts' }, btn('Fur', 'sec', () => eventDrawer(e, ctx), { sm: true })))))))
        : empty({ ic: 'clock', title: F.show === 'soo socda' ? 'Munaasabad soo socota ma jirto' : 'Weli munaasabad hore ma jirto',
          text: 'Samee munaasabad — kulan bulsho, tababar, xaflad ama maalin mutadawac. Marka la daabaco, app-ka ayaa u sheegaya dadka dalkaas.',
          actions: [add].filter(Boolean) })),
  };
}

function eventDrawer(e, ctx) {
  const people = going(e);
  openDrawer({
    title: e.title, sub: `${EVENT_KIND[e.kind]} · ${when(e.starts_at)}`, icon: 'clock', hideSubmit: true, cancel: 'Xir', size: 'lg',
    body: h('div', { style: 'display:grid;gap:18px' },
      h('div', { class: 'case-head' }, e.is_published ? tag('La daabacay', 'ok') : tag('Qabyo — dadweynuhu ma arkaan', 'warn'), tag(countryName(e.country), 'info')),
      group('Faahfaahin', null,
        h('dl', { class: 'case-dl' },
          h('dt', { text: 'Goorta' }), h('dd', { text: `${when(e.starts_at)}${e.ends_at ? ` – ${when(e.ends_at).split(', ')[1]}` : ''}` }),
          h('dt', { text: 'Goobta' }), h('dd', { text: e.location || '—' }),
          e.online_url ? h('dt', { text: 'Online' }) : null, e.online_url ? h('dd', {}, h('a', { href: e.online_url, target: '_blank', rel: 'noopener', text: e.online_url })) : null,
          h('dt', { text: 'Imanaya' }), h('dd', { text: `${people.length}${e.capacity ? ` ee ${e.capacity} boos` : ''}` })),
        e.description ? h('p', { class: 'case-text', text: e.description }) : null),
      group(`Dadka imanaya (${people.length})`, 'Magaca hore ee ay doorteen inay bixiyaan — inta kale waa qarsoodi',
        people.length ? h('p', { text: people.map((r) => r.name || 'Qof').join(', ') }) : h('p', { class: 'note note-plain', text: 'Weli qofna ma sheegin inuu imanayo.' })),
      h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' },
        btn('Wax ka bedel', 'pri', () => eventForm(e, ctx), { icon: 'edit' }),
        btn(e.is_published ? 'Ka qari dadweynaha' : 'Daabac', 'sec', async () => {
          try { await write(supabase.from('events').update({ is_published: !e.is_published }).eq('id', e.id)); toast(e.is_published ? 'Waa la qariyay' : 'Waa la daabacay — app-ka ayaa u sheegaya dadka'); await ctx.refresh(); }
          catch (err) { toast(err.message); }
        }),
        can.admin() ? btn('Tirtir', 'bad', () => confirmStep({ title: 'Tirtir munaasabaddan?', submit: 'Tirtir',
          text: 'Munaasabadda iyo liiska dadka imanaya waa la tirtirayaa.',
          async onConfirm() { await write(supabase.from('events').delete().eq('id', e.id)); toast('Waa la tirtiray'); await ctx.refresh(); } }), { icon: 'trash' }) : null)),
  });
}

export function eventForm(e, ctx) {
  const edit = !!e;
  const v = (k, d = '') => (edit && e[k] != null ? e[k] : d);
  const title = inp({ value: v('title'), maxlength: 140, placeholder: 'Tusaale: Kulanka bulshada Eastleigh' });
  const kind = sel(Object.entries(EVENT_KIND), v('kind', 'kulan'));
  const starts = inp({ type: 'datetime-local', value: local(v('starts_at', null)) });
  const ends = inp({ type: 'datetime-local', value: local(v('ends_at', null)) });
  const loc = inp({ value: v('location'), maxlength: 200, placeholder: 'Masjidka, hoolka, magaalada' });
  const online = inp({ type: 'url', value: v('online_url'), maxlength: 500, placeholder: 'https://… (Zoom, Meet — ikhtiyaari)' });
  const cap = inp({ type: 'number', min: '1', step: '1', value: v('capacity'), placeholder: 'Madhan = xad la’aan' });
  const camp = sel([['', '— Ma laha —'], ...store.campaigns.map((c) => [c.id, c.title])], v('campaign_id'));
  const desc = ta({ value: v('description'), maxlength: 4000, rows: 5, placeholder: 'Ujeeddada, cidda lagu martiqaaday, waxa la keeno' });
  const cover = photoField('Sawirka', 'Ikhtiyaari — sawir goobta ama munaasabad hore.', { accept: 'image/*', current: v('cover_url') });
  const country = countryField(v('country', null));
  const pub = chk('Daabac', 'Waxaa arkaya dadka dalkaas app-ka, ogeysiisna waa loo dirayaa kuwa doortay.', v('is_published', false));
  openDrawer({
    title: edit ? 'Wax ka bedel munaasabadda' : 'Munaasabad cusub', icon: 'clock', size: 'lg', submit: edit ? 'Kaydi' : 'Samee',
    body: h('div', { style: 'display:grid;gap:18px' },
      group('Munaasabadda', null, fld('Magaca', title), h('div', { class: 'two' }, fld('Nooca', kind), fld('Ololaha la xiriira', camp)), country.node),
      group('Goorta iyo goobta', 'Waqtiga taleefankaaga / kombiyuutarkaaga ayaa la isticmaalayaa',
        h('div', { class: 'two' }, fld('Bilaabanaya', starts), fld('Dhammaanaya', ends, 'Ikhtiyaari')),
        h('div', { class: 'two' }, fld('Goobta', loc), fld('Xiriirka online', online)),
        fld('Boosaska', cap, 'Marka ay buuxsamaan, qof cusub ma sheegi karo inuu imanayo')),
      group('Sharaxaad', null, fld('Faahfaahin', desc), cover),
      group('Daabacaadda', null, pub)),
    async onSubmit() {
      if (title.value.trim().length < 3) throw new Error('Geli magaca munaasabadda.');
      if (!starts.value) throw new Error('Dooro goorta ay bilaabanayso.');
      const s = new Date(starts.value);
      const en = ends.value ? new Date(ends.value) : null;
      if (en && en <= s) throw new Error('Dhammaadku waa inuu ka dambeeyaa bilowga.');
      if (online.value.trim() && !/^https:\/\//.test(online.value.trim())) throw new Error('Xiriirka online wuxuu ku bilaabmaa https://');
      const row = {
        title: title.value.trim(), kind: kind.value, starts_at: s.toISOString(), ends_at: en ? en.toISOString() : null,
        location: loc.value.trim() || null, online_url: online.value.trim() || null, capacity: cap.value ? Number(cap.value) : null,
        campaign_id: camp.value || null, description: desc.value.trim() || null, is_published: pub.input.checked,
      };
      if (can.hq()) row.country = country.value();
      if (cover.file()) row.cover_url = coverUrl(await uploadFile('olole-sawirro', cover.file(), 'munaasabad'));
      if (edit) await write(supabase.from('events').update(row).eq('id', e.id));
      else await write(supabase.from('events').insert(row));
      toast(edit ? 'Waa la kaydiyay' : row.is_published ? 'Waa la daabacay — app-ka ayaa u sheegaya dadka' : 'Waa la keydiyay (qabyo)');
      await ctx.refresh();
    },
  });
}
