/**
 * Fiqi Group portal — Dejinta → Dalalka: each country's contact person,
 * phone / WhatsApp and ways to give, as the public site and the app show
 * them to visitors in that country. A country with nothing filled in shows
 * head office's details (Dejinta → Ururka / Lacag-bixinta) instead.
 *
 * Head office edits every country, adds countries and switches them on or
 * off. A branch administrator edits only their own country's contacts and
 * payment methods — the database enforces both (policy and trigger).
 */
import { h, icon, btn, tag, fld, inp, ta, sel, toast, openDrawer, group, ago } from './ui.js';
import { supabase, store, me, can, write, personName } from './data.js';
import { openPayChanges, requestPayChange } from './pay-changes.js';

/** In the country form: a change already waiting for a second administrator (decided in Sugaya). */
function waitingLine(code) {
  const r = openPayChanges(code)[0];
  return r ? h('p', { class: 'note', text: `Codsi beddel ayaa sugaya maamule labaad (${personName(r.requested_by)}, ${ago(r.created_at)}). Haddii aad hababka mar kale beddesho, codsigaas ayaa la beddelayaa. Waxaa laga go’aamiyaa Sugaya.` }) : null;
}

const KINDS = [['mobile', 'Lacag mobile (EVC, Zaad, M-Pesa…)'], ['bank', 'Bangi'], ['hawala', 'Xawaalad'], ['online', 'Online / kaar'], ['other', 'Kale']];

const filled = (c) => (c.payment_methods || []).length;

/** The section body inside Dejinta. */
export function countriesPane(ctx) {
  const hq = can.hqAdmin();
  const rows = store.countries.filter((c) => hq || c.code === me.profile.branch);
  const s = store.settings || {};

  const row = (c) => {
    const n = filled(c);
    const contact = c.whatsapp || c.phone;
    return h('button', { type: 'button', class: 'todo', style: 'width:100%;text-align:start;cursor:pointer;background:none;border:0;border-bottom:1px solid var(--app-line)', on: { click: () => editCountry(c, ctx) } },
      h('span', { class: 'todo-n', style: 'font-weight:800;letter-spacing:.04em', text: c.code }),
      h('span', { style: 'flex:1' },
        h('b', { text: c.name }),
        h('small', { text: [
          n ? `${n} hab lacag-bixin` : 'Hababka xafiiska dhexe ayaa muuqda',
          contact ? `xiriir ${contact}` : 'xiriirka xafiiska dhexe',
          c.contact_name || null,
        ].filter(Boolean).join(' · ') })),
      c.is_active ? (n ? tag('Diyaar', 'ok') : tag('Guud', 'mute')) : tag('Xiran', 'warn'),
      icon('arrow', 15));
  };

  return h('div', {},
    h('p', { class: 'note', style: 'margin-bottom:16px', text: 'Booqde kasta wuxuu arkaa hababka lacag-bixinta iyo lambarrada dalka uu joogo (goobta qalabkiisa ama dalka uu doorto). Dal aan wax loo gelin wuxuu muujinayaa xogta xafiiska dhexe. Lambar khaldan wuxuu lacagta dadka u diri karaa qof qalaad — tijaabi mid kasta adigoo lacag yar diraya ka hor intaadan kaydin.' }),
    h('div', { class: 'setcard' },
      h('div', { class: 'fc-h' },
        h('h2', { text: hq ? 'Dalalka' : 'Dalkaaga' }),
        h('p', { text: hq
          ? `${store.countries.filter((c) => c.is_active).length} dal oo firfircoon · ${store.countries.filter((c) => filled(c)).length} leh hababkooda. Xafiiska dhexe: ${s.phone || '—'}.`
          : 'Laantaadu waxay halkan ka dejisaa xiriirka iyo hababka lacag-bixinta ee dalkaaga.' })),
      h('div', { class: 'fc-b', style: 'padding-top:0' }, rows.length ? rows.map(row) : h('p', { class: 'u-muted', text: 'Dal lama helin.' })),
      hq ? h('div', { class: 'fc-f' }, btn('Ku dar dal', 'sec', () => addCountry(ctx), { icon: 'plus' })) : null));
}

/** One payment-method row in the editor. */
function methodRow(m = {}, onRemove) {
  const kind = sel(KINDS, m.kind || 'mobile');
  const name = inp({ value: m.name || '', maxlength: 60, placeholder: 'Tusaale: M-Pesa, EVC Plus, Barclays' });
  const details = ta({ value: m.details || '', maxlength: 400, rows: 2, placeholder: 'Lambarka / akoonka iyo magaca lagu qaadanayo' });
  const note = inp({ value: m.note || '', maxlength: 200, placeholder: 'Ikhtiyaari: tusaale “Paybill 123456, akoonka: FIQI”' });
  const node = h('div', { class: 'setcard', style: 'padding:14px;margin:0;display:grid;gap:10px' },
    h('div', { class: 'two' }, fld('Nooca', kind), fld('Magaca', name)),
    fld('Faahfaahinta', details), fld('Qoraal gaaban', note),
    h('div', {}, btn('Ka saar', 'bad', () => { node.remove(); onRemove?.(); }, { sm: true, icon: 'trash' })));
  return { node, value: () => ({ kind: kind.value, name: name.value.trim(), details: details.value.trim(), note: note.value.trim() || undefined }) };
}

function editCountry(c, ctx) {
  const hq = can.hqAdmin();
  const x = {
    contact_name: inp({ value: c.contact_name || '', maxlength: 120, placeholder: 'Qofka laga la xiriiro dalkan' }),
    phone: inp({ type: 'tel', value: c.phone || '', maxlength: 40, placeholder: `+${c.dial_code} …` }),
    whatsapp: inp({ type: 'tel', value: c.whatsapp || '', maxlength: 40, placeholder: `+${c.dial_code} …` }),
    email: inp({ type: 'email', value: c.email || '', maxlength: 160 }),
    address: inp({ value: c.address || '', maxlength: 300, placeholder: 'Magaalada / xafiiska' }),
    payment_note: ta({ value: c.payment_note || '', maxlength: 500, rows: 2, placeholder: 'Tusaale: Marka aad dirto, noogu soo dir WhatsApp tixraaca' }),
  };
  const head = hq ? {
    name: inp({ value: c.name, maxlength: 60 }),
    name_en: inp({ value: c.name_en, maxlength: 60 }),
    dial_code: inp({ value: c.dial_code, maxlength: 4, inputmode: 'numeric' }),
    sort: inp({ type: 'number', value: c.sort, min: '0', max: '999' }),
    is_active: h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: c.is_active }), h('span', {}, h('b', { text: 'Waa firfircoon yahay' }), h('small', { text: 'Dal xiran kama muuqdo liiska dadweynaha; xogtiisu way haraysaa.' }))),
  } : null;

  const list = h('div', { style: 'display:grid;gap:10px' });
  const rows = [];
  const add = (m) => {
    if (rows.length >= 12) return toast('Ugu badnaan 12 hab.');
    const r = methodRow(m, () => rows.splice(rows.indexOf(r), 1));
    rows.push(r); list.append(r.node);
  };
  (c.payment_methods || []).forEach(add);

  openDrawer({
    title: c.name, sub: hq ? `${c.name_en} · +${c.dial_code}` : 'Xiriirka iyo hababka lacag-bixinta ee laantaada', icon: 'globe', size: 'lg',
    submit: 'Kaydi',
    body: h('div', { style: 'display:grid;gap:18px' },
      head ? group('Dalka', null,
        h('div', { class: 'two' }, fld('Magaca (Soomaali)', head.name), fld('Magaca (English)', head.name_en)),
        h('div', { class: 'two' }, fld('Lambarka dalka', head.dial_code, 'Tusaale 254 — la’aanta +'), fld('Kala horraynta', head.sort, 'Yar = kor')),
        head.is_active) : null,
      group('Xiriirka', 'Waxay ku muuqdaan footer-ka, bogga caawimaadda iyo app-ka. Madhan = xafiiska dhexe.',
        fld('Qofka xiriirka', x.contact_name),
        h('div', { class: 'two' }, fld('Taleefan', x.phone), fld('WhatsApp', x.whatsapp)),
        h('div', { class: 'two' }, fld('Iimayl', x.email), fld('Cinwaanka', x.address))),
      group('Hababka lacag-bixinta', 'Waxa ka muuqda bogga “Taageer” ee dalkan. Haddii aadan midna gelin, kuwa xafiiska dhexe ayaa muuqda. Isbeddel kasta wuxuu u baahan yahay ansixinta maamule labaad; ilaa markaas dadweynuhu waxay arkaan kuwa hadda jira.',
        waitingLine(c.code),
        list, h('div', {}, btn('Ku dar hab', 'sec', () => add({}), { sm: true, icon: 'plus' })),
        fld('Qoraal ku saabsan lacag-bixinta', x.payment_note))),
    async onSubmit() {
      const methods = rows.map((r) => r.value()).filter((m) => m.name || m.details);
      for (const m of methods) {
        if (!m.name || !m.details) throw new Error('Hab kasta wuxuu u baahan yahay magac iyo faahfaahin (lambarka ama akoonka).');
      }
      const email = x.email.value.trim();
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Iimaylku sax ma aha.');
      const patch = Object.fromEntries(Object.entries(x).map(([k, el]) => [k, el.value.trim() || null]));
      const newMethods = methods.map((m) => Object.fromEntries(Object.entries(m).filter(([, v]) => v != null && v !== '')));
      if (head) {
        if (head.name.value.trim().length < 2 || head.name_en.value.trim().length < 2) throw new Error('Geli magaca dalka labada luqadood.');
        if (!/^[0-9]{1,4}$/.test(head.dial_code.value.trim())) throw new Error('Lambarka dalku waa 1–4 lambar (tusaale 254).');
        Object.assign(patch, { name: head.name.value.trim(), name_en: head.name_en.value.trim(), dial_code: head.dial_code.value.trim(),
          sort: Number(head.sort.value || 100), is_active: head.is_active.querySelector('input').checked });
      }
      await write(supabase.from('countries').update(patch).eq('code', c.code));
      // the payment methods go to a second administrator (the database says if nothing changed)
      if ((await requestPayChange(c.code, { payment_methods: newMethods })) === 'same') toast(`${c.name}: waa la kaydiyay`);
      await ctx.refresh();
    },
  });
}

function addCountry(ctx) {
  const code = inp({ maxlength: 2, placeholder: 'Tusaale: ZA', style: 'text-transform:uppercase' });
  const name = inp({ maxlength: 60, placeholder: 'Koonfur Afrika' });
  const nameEn = inp({ maxlength: 60, placeholder: 'South Africa' });
  const dial = inp({ maxlength: 4, inputmode: 'numeric', placeholder: '27' });
  openDrawer({
    title: 'Ku dar dal', icon: 'plus', submit: 'Ku dar',
    body: h('div', { style: 'display:grid;gap:15px' },
      h('div', { class: 'two' }, fld('Koodka dalka (ISO, 2 xaraf)', code), fld('Lambarka dalka', dial)),
      h('div', { class: 'two' }, fld('Magaca (Soomaali)', name), fld('Magaca (English)', nameEn)),
      h('p', { class: 'note note-plain', text: 'Goobta GPS-ku waxay si toos ah u garanaysaa dalalka ku jira liiska hore. Dal cusub, booqdayaashu way dooran karaan; si GPS-ku u garto, maamulaha farsamada ha cusboonaysiiyo sawirka dalalka (scripts/build-country-shapes.mjs).' })),
    async onSubmit() {
      const c = code.value.trim().toUpperCase();
      if (!/^[A-Z]{2}$/.test(c)) throw new Error('Koodku waa laba xaraf (tusaale ZA).');
      if (store.countries.some((x) => x.code === c)) throw new Error('Dalkan horay ayuu u jiray.');
      if (name.value.trim().length < 2 || nameEn.value.trim().length < 2) throw new Error('Geli magaca dalka labada luqadood.');
      if (!/^[0-9]{1,4}$/.test(dial.value.trim())) throw new Error('Lambarka dalku waa 1–4 lambar.');
      await write(supabase.from('countries').insert({ code: c, name: name.value.trim(), name_en: nameEn.value.trim(), dial_code: dial.value.trim(), sort: 100 }));
      toast('Dalka waa lagu daray');
      await ctx.refresh();
    },
  });
}
