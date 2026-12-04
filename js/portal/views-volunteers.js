/**
 * Fiqi Group portal — Mutadawiciinta (volunteers).
 *
 * People sign up on mutadawac.html with their skills, availability and
 * area. Here staff call them, record the outcome and see who can help with
 * what. The list is private: the public cannot read it.
 */
import { h, icon, btn, tag, fld, ta, sel, empty, seg, searchBox, soDate, ago, toast, openDrawer, group, today } from './ui.js';
import { supabase, store, me, write, personName, downloadCsv } from './data.js';
import { intlPhone } from './views-cases.js';

export const VOL_STATUS = {
  'cusub':          ['Cusub', 'info'],
  'la la xiriiray': ['La la xiriiray', 'warn'],
  'firfircoon':     ['Firfircoon', 'ok'],
  'joogsaday':      ['Joogsaday', 'mute'],
};
const F = { status: 'all', skill: '', q: '' };
export const newVolunteers = () => (store.volunteers || []).filter((v) => v.status === 'cusub');
const orgName = () => store.settings?.org_name || 'Fiqi Group';

function drawer(v, ctx) {
  const status = sel(Object.entries(VOL_STATUS).map(([k, [l]]) => [k, l]), v.status);
  const note = ta({ rows: 4, maxlength: 1000, value: v.staff_note || '', placeholder: 'Tusaale: Waan wacay 12 Nof — wuxuu diyaar u yahay qaybinta raashinka Sabtiyada' });
  const wa = `https://wa.me/${intlPhone(v.phone, v.country)}?text=${encodeURIComponent(`Asc ${v.full_name}, waxaa ku soo wacaya ${orgName()} — mahadsanid inaad isu diiwaan gelisay mutadawac.`)}`;
  openDrawer({
    title: v.full_name, sub: `Isdiiwaan geliyay ${soDate(v.created_at)} · ${ago(v.created_at)}`, icon: 'people', submit: 'Kaydi',
    body: h('div', { style: 'display:grid;gap:18px' },
      group('Mutadawaca', null,
        h('dl', { class: 'case-dl' },
          h('dt', { text: 'Taleefan' }), h('dd', {}, h('a', { href: `tel:+${intlPhone(v.phone, v.country)}`, text: v.phone })),
          v.email ? h('dt', { text: 'Iimayl' }) : null, v.email ? h('dd', {}, h('a', { href: `mailto:${v.email}`, text: v.email })) : null,
          h('dt', { text: 'Goobta' }), h('dd', { text: v.area || '—' }),
          h('dt', { text: 'Xirfadaha' }), h('dd', {}, (v.skills || []).map((s) => tag(s, 'mute'))),
          h('dt', { text: 'Waqtiga' }), h('dd', { text: (v.availability || []).join(', ') || '—' }),
          v.note ? h('dt', { text: 'Qoraalkiisa' }) : null, v.note ? h('dd', { class: 'case-text', text: v.note }) : null,
          v.handled_by ? h('dt', { text: 'Waxaa la hadlay' }) : null, v.handled_by ? h('dd', { text: personName(v.handled_by) }) : null),
        h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' },
          h('a', { class: 'b b-pri b-sm', href: `tel:+${intlPhone(v.phone, v.country)}` }, icon('phone', 14), 'Wac'),
          h('a', { class: 'b b-sec b-sm', href: wa, target: '_blank', rel: 'noopener' }, icon('send', 14), 'WhatsApp'))),
      group('Natiijada', 'Qor waxa laga wada hadlay si qof kasta oo guddiga ka mid ah u ogaado',
        fld('Xaaladda', status), fld('Qoraalka shaqaalaha', note))),
    async onSubmit() {
      await write(supabase.from('volunteers').update({ status: status.value, staff_note: note.value.trim() || null, handled_by: me.profile.id }).eq('id', v.id));
      toast('Waa la kaydiyay');
      await ctx.refresh();
    },
  });
}

export function volunteers(ctx) {
  const all = store.volunteers || [];
  const sub = 'Dadka isu diiwaan geliyay inay waqtigooda iyo xirfaddooda ku caawiyaan bulshada. Xog qarsoodi ah.';
  const pageLink = h('a', { class: 'b b-sec', href: 'mutadawac.html', target: '_blank', rel: 'noopener' }, icon('ext', 15), 'Bogga isdiiwaan gelinta');
  if (!all.length) {
    return { title: 'Mutadawiciinta', sub, actions: [pageLink],
      body: empty({ ic: 'people', title: 'Weli mutadawac ma jiro', text: 'Marka qof iska diiwaan geliyo bogga “Noqo mutadawac”, halkan ayuu ka muuqanayaa — xirfadihiisa, waqtiga uu diyaar yahay iyo goobta. Wadaag bogga si dad badan u ogaadaan.',
        actions: [h('a', { class: 'b b-pri', href: `https://wa.me/?text=${encodeURIComponent(`Ku biir mutadawiciinta ${orgName()}: ${location.origin}/mutadawac.html`)}`, target: '_blank', rel: 'noopener' }, icon('send', 15), 'Ku wadaag WhatsApp')] }) };
  }

  const skills = [...new Set(all.flatMap((v) => v.skills || []))].sort();
  const q = F.q.trim().toLowerCase();
  const list = all.filter((v) => (F.status === 'all' || v.status === F.status) && (!F.skill || (v.skills || []).includes(F.skill))
    && (!q || [v.full_name, v.phone, v.email, v.area, v.note, ...(v.skills || [])].some((x) => String(x || '').toLowerCase().includes(q))));
  const kpi = (k, val, s, warn) => h('div', { class: 'kpi' + (warn ? ' kpi-warn' : '') }, h('div', { class: 'kpi-k' }, h('i'), k), h('div', { class: 'kpi-v', text: val }), h('div', { class: 'kpi-s', text: s }));
  const active = all.filter((v) => v.status === 'firfircoon');
  const top = skills.map((s) => [s, all.filter((v) => (v.skills || []).includes(s) && v.status !== 'joogsaday').length]).sort((a, b) => b[1] - a[1]);
  const skillSel = sel([['', 'Dhammaan xirfadaha'], ...skills.map((s) => [s, s])], F.skill, { class: 'sel', style: 'min-width:180px' });
  skillSel.addEventListener('change', () => { F.skill = skillSel.value; ctx.rerender(); });

  return {
    title: 'Mutadawiciinta', sub,
    actions: [btn('CSV', 'sec', () => downloadCsv(`mutadawiciinta-${today()}.csv`, ['Magaca', 'Taleefan', 'Iimayl', 'Goobta', 'Xirfadaha', 'Waqtiga', 'Xaaladda', 'La diiwaan geliyay'],
      list.map((v) => [v.full_name, v.phone, v.email, v.area, (v.skills || []).join('; '), (v.availability || []).join('; '), VOL_STATUS[v.status]?.[0] || v.status, v.created_at])), { icon: 'download' }), pageLink],
    body: h('div', {},
      h('div', { class: 'kpis', style: 'margin-bottom:18px' },
        kpi('Cusub', String(newVolunteers().length), newVolunteers().length ? 'Sugaya wicitaan' : 'Dhammaan waa lala xiriiray', newVolunteers().length > 0),
        kpi('Firfircoon', String(active.length), 'Diyaar u ah hawl'),
        kpi('Wadarta', String(all.length), `${all.filter((v) => v.status === 'joogsaday').length} joogsaday`),
        kpi('Xirfadda ugu badan', top[0] ? top[0][0] : '—', top[0] ? `${top[0][1]} qof` : '')),
      h('div', { class: 'bar' },
        searchBox('Magac, goob, xirfad…', (e) => { F.q = e.target.value; ctx.rerenderSoft(); }),
        seg([['all', 'Dhammaan', all.length], ...Object.entries(VOL_STATUS).map(([k, [l]]) => [k, l, all.filter((v) => v.status === k).length])], F.status, (v) => { F.status = v; ctx.rerender(); }),
        skillSel),
      list.length ? h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' },
        h('thead', {}, h('tr', {}, ['Magaca', 'Xirfadaha', 'Waqtiga', 'Goobta', 'Xaaladda', ''].map((x) => h('th', { text: x })))),
        h('tbody', {}, list.map((v) => h('tr', {},
          h('td', {}, h('b', { text: v.full_name }), h('span', { class: 'sub', text: `${v.phone} · ${ago(v.created_at)}` })),
          h('td', {}, (v.skills || []).slice(0, 3).map((s) => tag(s, 'mute')), (v.skills || []).length > 3 ? h('span', { class: 'sub', text: `+${v.skills.length - 3}` }) : null),
          h('td', { text: (v.availability || []).join(', ') || '—' }),
          h('td', { text: v.area || '—' }),
          h('td', {}, tag(...(VOL_STATUS[v.status] || [v.status, 'mute']))),
          h('td', { class: 'acts' }, btn('Fur', 'sec', () => drawer(v, ctx), { sm: true })))))))
        : empty({ ic: 'search', title: 'Waxba lama helin', text: 'Bedel shaandhaynta.' })),
  };
}
