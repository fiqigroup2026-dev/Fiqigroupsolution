/**
 * Fiqi Group — the community side of a campaign page.
 *
 *   Personal fundraisers ("Ururiyayaasha"): someone rallies their own
 *   network for a campaign — the way diaspora giving actually spreads.
 *   Their page is /o/<campaign>?f=<name>; gifts made from it count towards
 *   their total. Pages appear only after staff approve them.
 *
 *   Words of support ("Erayada taageerada"): short messages from the
 *   community, shown after a person has read them.
 *
 * Both are submitted through database functions that validate and throttle;
 * the public cannot write to the tables directly.
 */
import { icon } from './icons.js';
import { supabase } from './supabase-client.js';
import { money, soDate } from './auth.js';
import { current, phonePlaceholder } from './country.js';

const el = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (/^(aria|data)-/.test(k)) { if (v != null && v !== false) n.setAttribute(k, String(v)); } // attributes, not properties
    else n[k] = v;
  }
  for (const k of kids.flat()) if (k != null) n.append(k);
  return n;
};
const initials = (name) => (name || '?').split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
function ago(iso) {
  const d = Math.max(0, (Date.now() - new Date(iso).getTime()) / 864e5);
  if (d < 1) return 'Maanta';
  if (d < 30) return `${Math.round(d)} maalmood ka hor`;
  return soDate(iso);
}

/** "Cabdi ayaa u ururinaya ololahan" — shown at the top of a personal page. */
export function fundraiserBanner(f, c) {
  const pct = f.goal ? Math.min(100, (Number(f.raised) / Number(f.goal)) * 100) : null;
  return el('section', { className: 'fr-banner' },
    el('div', { className: 'fr-av', textContent: initials(f.display_name) }),
    el('div', { className: 'fr-b' },
      el('p', { className: 'fr-k', textContent: 'Bog shakhsi ah' }),
      el('h2', { textContent: f.title }),
      el('p', { className: 'fr-who' }, el('b', { textContent: f.display_name }), document.createTextNode(` ayaa u ururinaya “${c.title}”`)),
      f.story ? el('p', { className: 'fr-story', textContent: f.story }) : null,
      el('div', { className: 'fr-prog' },
        pct != null ? el('div', { className: 'fr-bar' }, el('i', { style: `width:${Math.max(2, pct)}%` })) : null,
        el('p', {}, el('b', { textContent: money(f.raised, c.currency) }),
          document.createTextNode(f.goal ? ` laga ururiyay yoolka ${money(f.goal, c.currency)}` : ' ayaa la ururiyay'),
          document.createTextNode(` · ${f.givers} bixiye`)))));
}

/** The leaderboard tab. */
export function fundraisersTab(list, c, onStart) {
  const sorted = [...list].sort((a, b) => Number(b.raised) - Number(a.raised));
  const top = sorted[0] ? Number(sorted[0].raised) || 1 : 1;
  const start = el('div', { className: 'fr-start' },
    el('div', {}, el('b', { textContent: 'U ururi ololahan shabakaddaada' }),
      el('p', { textContent: 'Samee bog adiga kuu gaar ah oo u dir qoyskaaga iyo saaxiibbadaa. Lacag kasta oo bogaaga laga bixiyo waxay gashaa ololahan, adigana waa lagu tiriyaa.' })),
    el('button', { type: 'button', className: 'cmp-btn cmp-give', onclick: onStart, textContent: 'Bilow bog shakhsi' }));
  if (!sorted.length) return el('div', {}, start, el('div', { className: 'feed-empty', textContent: 'Weli bog shakhsi ah lama abuurin. Noqo kii ugu horreeyay.' }));
  return el('div', {}, start,
    el('ol', { className: 'fr-list' }, sorted.map((f, i) => el('li', {},
      el('span', { className: 'fr-rank', textContent: String(i + 1) }),
      el('a', { className: 'fr-row', href: `/o/${encodeURIComponent(c.slug)}?f=${encodeURIComponent(f.slug)}` },
        el('span', { className: 'fr-name' }, el('b', { textContent: f.display_name }), el('small', { textContent: f.title })),
        el('span', { className: 'fr-amt' }, el('b', { textContent: money(f.raised, c.currency) }), el('small', { textContent: f.goal ? `yool ${money(f.goal, c.currency)}` : `${f.givers} bixiye` })),
        el('span', { className: 'fr-track', 'aria-hidden': 'true' }, el('i', { style: `width:${Math.max(2, (Number(f.raised) / top) * 100)}%` })))))));
}

/** Words of support, with the form to add one. */
export function supportTab(list, c, fundraiserSlug) {
  const name = el('input', { maxLength: 80, placeholder: 'Magacaaga', autocomplete: 'name' });
  const msg = el('textarea', { maxLength: 500, rows: 3, placeholder: 'Eray dhiirrigelin ah ama duco…' });
  const anon = el('input', { type: 'checkbox' });
  const out = el('p', { className: 'sp-out', role: 'status' });
  const go = el('button', { type: 'submit', className: 'cmp-btn cmp-copy', textContent: 'Dir' });
  const form = el('form', { className: 'sp-form', noValidate: true },
    el('div', { className: 'sp-row' }, name, el('label', { className: 'sp-anon' }, anon, el('span', { textContent: 'Qarsoodi' }))),
    msg, el('div', { className: 'sp-row' }, out, go));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (name.value.trim().length < 2 || msg.value.trim().length < 2) { out.textContent = 'Geli magacaaga iyo erayga.'; return; }
    go.disabled = true;
    const { error } = await supabase.rpc('submit_support', { p_campaign_slug: c.slug, p_fundraiser_slug: fundraiserSlug || null, p_name: name.value, p_message: msg.value, p_anonymous: anon.checked });
    go.disabled = false;
    if (error) { out.textContent = (error.message || '').includes('badan') ? error.message : 'Lama diri karin. Isku day mar kale.'; return; }
    form.replaceChildren(el('p', { className: 'sp-thanks', textContent: 'Mahadsanid! Erayaagaaga waa la helay — wuu muuqan doonaa marka la akhriyo.' }));
  });
  return el('div', {},
    form,
    list.length
      ? el('div', { className: 'sp-list' }, list.map((s) => el('figure', { className: 'sp' },
          el('blockquote', { textContent: s.message }),
          el('figcaption', {}, el('span', { className: 'feed-av' + (s.name === 'Qof qarsoodi ah' ? ' feed-av-anon' : ''), textContent: s.name === 'Qof qarsoodi ah' ? '?' : initials(s.name) }),
            el('b', { textContent: s.name }), el('small', { textContent: ago(s.created_at) })))))
      : el('div', { className: 'feed-empty', textContent: 'Weli eray taageero ah ma jiro. Noqo qofka ugu horreeya.' }));
}

/** Dialog: start a personal fundraiser page for this campaign. */
export function startFundraiser(c) {
  const dlg = el('dialog', { className: 'gv', 'aria-label': 'Bilow bog shakhsi' });
  const f = (label, input, hint) => el('label', { className: 'gv-field' }, el('span', { textContent: label }), input, hint ? el('small', { className: 'gv-hint', textContent: hint }) : null);
  const name = el('input', { maxLength: 80, autocomplete: 'name', placeholder: 'Tusaale: Cabdi Xasan' });
  const title = el('input', { maxLength: 120, placeholder: 'Tusaale: Cabdi wuxuu u ururinayaa ceelka tuuladiisa' });
  const story = el('textarea', { maxLength: 1500, rows: 4, placeholder: 'Maxaad u xiisaynaysaa ololahan? Dadka u sheeg sababta.' });
  story.style.cssText = 'font:inherit;font-size:16px;padding:12px;border:1px solid var(--line-2);border-radius:var(--r-md);resize:vertical';
  const goal = el('input', { type: 'number', min: 1, inputMode: 'decimal', placeholder: '500' });
  const phone = el('input', { type: 'tel', inputMode: 'tel', placeholder: phonePlaceholder(current()) });
  const err = el('p', { className: 'gv-err', role: 'alert' });
  const go = el('button', { type: 'submit', className: 'gv-pay', textContent: 'Codso bogga' });
  const body = el('div', { className: 'gv-body' });
  const form = el('form', { className: 'gv-form', noValidate: true },
    el('p', { className: 'gv-kick', textContent: 'Bog shakhsi' }),
    el('h2', { textContent: c.title }),
    f('Magacaaga (wuu muuqanayaa)', name),
    f('Cinwaanka boggaaga', title),
    f('Sheekadaada', story, 'Ikhtiyaari — laakiin sheeko gaaban ayaa dadka dhaqaajisa'),
    el('div', { className: 'gv-grid' }, f('Yoolkaaga (USD)', goal, 'Ikhtiyaari'), f('Taleefankaaga', phone, 'Qarsoodi — kooxda ayaa kula soo xiriiri karta')),
    err, go,
    el('p', { className: 'gv-fine', textContent: 'Boggaagu wuxuu muuqanayaa marka kooxdu ansixiso. Lacagta waxay si toos ah u gashaa ololaha — adigu ma qaadid lacag.' }));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.textContent = '';
    if (name.value.trim().length < 2) { err.textContent = 'Geli magacaaga.'; return; }
    if (title.value.trim().length < 3) { err.textContent = 'Geli cinwaan.'; return; }
    if (phone.value.replace(/\D/g, '').length < 7) { err.textContent = 'Geli taleefankaaga.'; return; }
    go.disabled = true; go.textContent = 'Waa la dirayaa…';
    const { data: slug, error } = await supabase.rpc('submit_fundraiser', {
      p_campaign_slug: c.slug, p_display_name: name.value, p_title: title.value, p_story: story.value,
      p_goal: goal.value ? Number(goal.value) : null, p_phone: phone.value,
    });
    if (error) { go.disabled = false; go.textContent = 'Codso bogga'; err.textContent = (error.message || '').includes('badan') || (error.message || '').includes('xiran') ? error.message : 'Lama diri karin. Hubi xogta oo isku day mar kale.'; return; }
    const link = `${location.origin}/o/${encodeURIComponent(c.slug)}?f=${encodeURIComponent(slug)}`;
    body.replaceChildren(el('div', { className: 'gv-done' },
      el('div', { className: 'gv-tick', 'aria-hidden': 'true' }, icon('check', 30)),
      el('h2', { textContent: 'Codsigaaga waa la helay' }),
      el('p', { textContent: 'Kooxda ayaa eegaysa boggaaga. Marka la ansixiyo, xiriirkan ayaad wadaagi kartaa:' }),
      el('p', { className: 'gv-fine', style: 'word-break:break-all;font-family:"IBM Plex Mono",monospace', textContent: link }),
      el('button', { type: 'button', className: 'gv-pay', textContent: 'Xir', onclick: () => dlg.close() })));
  });
  body.append(form);
  dlg.append(el('button', { type: 'button', className: 'gv-x', 'aria-label': 'Xir', onclick: () => dlg.close() }, icon('close', 18)), body);
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
  name.focus();
}
