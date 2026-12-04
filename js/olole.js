/**
 * Fiqi Group — public campaign page, reached as olole.html?olole=<slug>.
 *
 * Everything here comes from views the anon key may read: campaign_totals,
 * contributions_public, expenses_public and fund_totals. Phone numbers,
 * payment references and beneficiary records are not in any of them, so this
 * page cannot leak them even by accident.
 */
import { icon } from './icons.js';
import { supabase } from './supabase-client.js';
import { money, soDate } from './auth.js';
import { openGive } from './bixi.js';
import { current as visitorCountry } from './country.js';
import { openPoster } from './poster.js';
import { updatesFeed } from './updates-feed.js';
import { fundraiserBanner, fundraisersTab, supportTab, startFundraiser } from './olole-community.js';
import { LATER, busyHere, onLive } from './live.js';

const $ = (id) => document.getElementById(id);
const view = $('view');
const toast = (m) => (window.fxToast ? window.fxToast(m) : undefined);

const el = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (/^(aria|data)-/.test(k)) { if (v != null && v !== false) n.setAttribute(k, String(v)); } // attributes, not properties
    else n[k] = v;
  }
  for (const k of kids.flat()) if (k != null) n.append(k);
  return n;
};

const SVG = {
  pin: '<path d="M8 14s-5-3.4-5-7a5 5 0 0 1 10 0c0 3.6-5 7-5 7Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><circle cx="8" cy="6.8" r="1.9" stroke="currentColor" stroke-width="1.4"/>',
  cal: '<rect x="2.2" y="3.4" width="11.6" height="10.4" rx="2" stroke="currentColor" stroke-width="1.4"/><path d="M2.2 6.6h11.6M5.5 2v2.6M10.5 2v2.6" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>',
  user: '<circle cx="8" cy="5.8" r="2.6" stroke="currentColor" stroke-width="1.4"/><path d="M3.3 13.5c0-2.4 2.1-3.9 4.7-3.9s4.7 1.5 4.7 3.9" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>',
  check: '<circle cx="8" cy="8" r="6.4" stroke="currentColor" stroke-width="1.3"/><path d="m5.3 8.2 1.8 1.8 3.7-3.9" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>',
  wa: '<path d="M8 1.6a6.4 6.4 0 0 0-5.5 9.6l-.8 2.9 3-.8A6.4 6.4 0 1 0 8 1.6Z" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/>',
  arrow: '<path d="M3 8h9m0 0L8.8 4.8M12 8l-3.2 3.2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>',
  bell: '<path d="M4 11.2V7.2a4 4 0 0 1 8 0v4l1.2 1.6H2.8L4 11.2Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><path d="M6.8 14.4a1.3 1.3 0 0 0 2.4 0" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>',
};
const ico = (d, s = 15) => {
  const n = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  n.setAttribute('width', s); n.setAttribute('height', s);
  n.setAttribute('viewBox', '0 0 16 16'); n.setAttribute('fill', 'none');
  n.innerHTML = d;
  return n;
};

const STATUS = { furan: 'Furan', xiran: 'La xiray', qabyo: 'Qabyo' };

/** "3 maalmood ka hor" — relative time, the way a live feed reads. */
function ago(iso) {
  if (!iso) return '';
  const secs = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (secs < 90) return 'Hadda';
  const mins = Math.round(secs / 60);
  if (mins < 60) return `${mins} daqiiqo ka hor`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs} saac ka hor`;
  const days = Math.round(hrs / 24);
  if (days < 30) return `${days} maalmood ka hor`;
  const months = Math.round(days / 30);
  if (months < 12) return `${months} bil ka hor`;
  return `${Math.round(months / 12)} sano ka hor`;
}

const initials = (name) =>
  (name || '?').split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

/* ------------------------------------------------------------------ render */

/** "Every gift doubled" — the live state of a sponsor's matching promise. */
/** "xuska Cali" / "sharafta Hodan" / "qurbaanka Faadumo": a gift given in someone's name. */
const dedLine = (g) => g.dedication_name ? `${({ xus: 'xuska', sharaf: 'sharafta', qurbaan: 'qurbaanka' })[g.dedication_kind] || 'sharafta'} ${g.dedication_name}` : null;

/** What a gift of each size does — set per campaign by staff. */
function impactList(c, pay, community) {
  const rows = Array.isArray(c.impact) ? c.impact.filter((x) => Number(x.amount) > 0 && x.label) : [];
  if (!rows.length) return null;
  const give = (amount) => pay.enabled
    ? openGive({ ...c, zakat_eligible: pay.zakat }, { note: pay.note, online: pay.online, card: pay.card, preferCard: pay.preferCard, cardNote: pay.cardNote, amount, fundraiser: community.active?.slug, onPaid: () => { pay.dirty = true; } })
    : (location.href = 'taageer.html');
  return el('div', { className: 'cmp-impact' },
    el('p', { className: 'cmp-recent-h', textContent: 'Waxa tabarucaagu qabto' }),
    rows.slice(0, 6).map((x) => el('button', { type: 'button', className: 'cmp-impact-row', onclick: () => give(Number(x.amount)) },
      el('b', { textContent: money(Number(x.amount), c.currency) }),
      el('span', { textContent: x.label }),
      ico(SVG.arrow || '<path d="M4 10h11m0 0-4-4m4 4-4 4"/>', 15))));
}

/** "La soco": email when the campaign posts progress. Double opt-in. */
function followBox(c) {
  const input = el('input', { type: 'email', inputMode: 'email', autocomplete: 'email', placeholder: 'Iimaylkaaga', maxLength: 254, required: true, 'aria-label': 'Iimaylkaaga' });
  const btn = el('button', { type: 'submit', className: 'cmp-follow-btn', textContent: 'La soco' });
  const msg = el('p', { className: 'cmp-follow-msg', 'aria-live': 'polite' });
  const form = el('form', { className: 'cmp-follow', noValidate: true },
    el('div', { className: 'cmp-follow-h' }, ico(SVG.bell || '<path d="M5 14V9a5 5 0 0 1 10 0v5l1.5 2h-13L5 14z"/><path d="M8.5 18a1.6 1.6 0 0 0 3 0"/>', 18),
      el('span', {}, el('b', { textContent: 'La soco ololahan' }), el('small', { textContent: 'Email marka ceel la qodo, cunto la qaybiyo ama lacag la isticmaalo. Ma jiro spam.' }))),
    el('div', { className: 'cmp-follow-row' }, input, btn), msg);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = input.value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) { msg.textContent = 'Geli iimayl sax ah.'; input.focus(); return; }
    btn.disabled = true;
    const { data, error } = await supabase.rpc('follow', { p_email: v, p_campaign_slug: c.slug });
    btn.disabled = false;
    if (error) { msg.textContent = ['22023', '54000'].includes(error.code) ? error.message : 'Lama diri karin. Isku day mar kale.'; return; }
    form.classList.add('is-done');
    msg.textContent = data === 'horay' ? 'Horeba waad raacaysay ololahan — mahadsanid.' : `Email xaqiijin ah ayaa loo diray ${v}. Riix badhanka ku jira si aad u bilowdo.`;
    input.value = '';
  });
  return form;
}

function matchBanner(m, c) {
  const left = Math.max(0, Number(m.remaining));
  const pctUsed = Math.min(100, (Number(m.used) / Number(m.cap)) * 100);
  return el('div', { className: 'cmp-match' + (left <= 0 ? ' is-done' : '') },
    el('p', { className: 'cmp-match-h' }, el('span', { textContent: '×2' }),
      document.createTextNode(left > 0 ? 'Tabaruc kasta waa la labanlaabayaa' : 'Isku-dhigga waa la dhammaystiray')),
    el('p', { className: 'cmp-match-t' },
      el('b', { textContent: m.sponsor }),
      document.createTextNode(left > 0
        ? ` ayaa ballan qaaday inuu labanlaabo tabarucyada ilaa ${money(m.cap, m.currency)}. ${money(left, m.currency)} ayaa hadhay${m.ends_on ? ` · ilaa ${soDate(m.ends_on)}` : ''}.`
        : ` wuxuu labanlaabay ${money(m.cap, m.currency)}. Mahadsanid!`)),
    el('div', { className: 'cmp-match-bar' }, el('i', { style: `width:${Math.max(2, pctUsed)}%` })));
}

function render(c, gifts, spends, funds, pay, updates, org, match, community = { fundraisers: [], support: [], active: null }) {
  const raised = Number(c.total_raised || 0);
  const goal = Number(c.goal_amount || 0);
  const spent = Number(c.total_spent || 0);
  const pct = c.percent_funded != null ? Number(c.percent_funded) : (goal ? Math.min(100, raised / goal * 100) : 0);
  const closed = c.status === 'xiran';
  // The short link carries its own WhatsApp/Facebook preview (api/share.js).
  const shareUrl = `${location.origin}/o/${encodeURIComponent(c.slug)}${community.active ? `?f=${encodeURIComponent(community.active.slug)}` : ''}`;

  document.title = `${c.title} — Fiqi Group`;

  /* cover ---------------------------------------------------------------- */
  const cover = el('div', { className: 'cmp-cover' });
  if (c.cover_url) {
    cover.append(el('img', { src: c.cover_url, alt: '', loading: 'eager' }));
  } else {
    cover.append(el('div', { className: 'cmp-cover-empty' }));
  }

  /* money card ----------------------------------------------------------- */
  const moneyCard = el('div', { className: 'cmp-money' },
    el('div', { className: 'cmp-raised', textContent: money(raised, c.currency) }),
    el('div', { className: 'cmp-goal' },
      goal
        ? [document.createTextNode('laga ururiyay yoolka '), el('b', { textContent: money(goal, c.currency) })]
        : [document.createTextNode('la ururiyay')]),
    goal ? el('div', { className: 'cmp-bar' }, el('i', { style: `width:${Math.max(1.5, pct)}%` }),
      [25, 50, 75].map((m) => el('b', { className: 'cmp-tick' + (pct >= m ? ' is-hit' : ''), style: `left:${m}%`, title: `${m}%` }))) : null,
    goal && pct >= 25 && !closed ? el('p', { className: 'cmp-mile', textContent: pct >= 100 ? 'Yoolka waa la gaaray — mahadsanid!' : pct >= 75 ? 'Saddex-meelood laba ka badan ayaa la gaaray — wax yar ayaa hadhay' : pct >= 50 ? 'Kala badh ayaa la gaaray' : 'Rubuc ayaa la gaaray — bilow wanaagsan' }) : null,
    match ? matchBanner(match, c) : null,
    goal ? el('div', { style: 'display:flex;justify-content:space-between;font-size:13.5px;color:var(--muted);margin-top:9px' },
      el('span', { textContent: `${Math.round(pct)}% la gaaray` }),
      el('span', { textContent: `${money(Math.max(0, goal - raised), c.currency)} ka maqan` })) : null,

    el('div', { className: 'cmp-facts' },
      el('div', {}, el('b', { textContent: String(c.contributor_count || 0) }), el('span', { textContent: 'Tabaruc' })),
      el('div', {}, el('b', { textContent: money(spent, c.currency) }), el('span', { textContent: 'La bixiyay' })),
      el('div', {},
        el('b', { textContent: c.days_left != null ? String(c.days_left) : (closed ? '0' : '∞') }),
        el('span', { textContent: c.days_left === 0 && c.ends_on && c.ends_on < new Date().toISOString().slice(0, 10) ? 'Muddadu way dhammaatay' : c.days_left != null ? 'Maalmo hadhay' : (closed ? 'La xiray' : 'Muddo furan') }))),

    gifts.length ? el('div', { className: 'cmp-recent' },
      el('p', { className: 'cmp-recent-h', textContent: 'Ugu dambeeyay' }),
      gifts.slice(0, 3).map((g) => el('div', { className: 'cmp-recent-row' },
        el('span', { className: 'feed-av' + (g.is_anonymous ? ' feed-av-anon' : ''), textContent: g.is_anonymous ? '?' : initials(g.display_name) }),
        el('span', {}, el('b', { textContent: g.display_name }), el('small', { textContent: [dedLine(g), ago(g.created_at)].filter(Boolean).join(' · ') })),
        el('b', { className: 'cmp-recent-amt', textContent: money(g.amount, g.currency) })))) : null,

    closed ? null : impactList(c, pay, community),

    closed
      ? el('div', { className: 'cmp-closed' },
          el('b', { textContent: 'Ololahan waa la xiray. ' }),
          document.createTextNode(c.closed_note || 'Mahadsanid cid kasta oo ka qayb qaadatay.'))
      : el('div', { className: 'cmp-actions' },
          pay.enabled
            ? el('button', {
                className: 'cmp-btn cmp-give', type: 'button',
                onclick: () => openGive({ ...c, zakat_eligible: pay.zakat }, { note: pay.note, online: pay.online, card: pay.card, preferCard: pay.preferCard, cardNote: pay.cardNote, fundraiser: community.active?.slug, onPaid: () => { pay.dirty = true; } }),
              }, document.createTextNode('Bixi hadda'),
              el('small', { className: 'cmp-give-sub', textContent: 'EVC Plus · Zaad · Sahal' }))
            : el('a', { className: 'cmp-btn cmp-give', href: 'taageer.html' },
                document.createTextNode('Deeq bixi')),
          pay.enabled
            ? el('a', { className: 'cmp-alt', href: 'taageer.html', textContent: 'Habab kale: xawaalad, bangi, gacan ku siin' })
            : null,
          el('a', {
            className: 'cmp-btn cmp-share',
            href: `https://wa.me/?text=${encodeURIComponent(`${c.title} — ${money(raised, c.currency)} ayaa la ururiyay. Ka qayb qaado: ${shareUrl}`)}`,
            target: '_blank', rel: 'noopener',
          }, ico(SVG.wa, 17), document.createTextNode('Ku wadaag WhatsApp')),
          el('button', {
            className: 'cmp-btn cmp-copy', type: 'button',
            onclick: async (e) => {
              try {
                await navigator.clipboard.writeText(shareUrl);
                toast('Xiriirka waa la koobiyeeyay');
                e.currentTarget.replaceChildren(icon('check', 16), document.createTextNode(' La koobiyeeyay'));
                setTimeout(() => { e.currentTarget.textContent = 'Koobi xiriirka'; }, 2200);
              } catch {
                toast('Koobiga ma suurtoobin — ka koobi barka cinwaanka');
              }
            },
          }, document.createTextNode('Koobi xiriirka')),
          el('button', {
            className: 'cmp-btn cmp-copy', type: 'button',
            onclick: () => openPoster({ c, raised, goal, url: shareUrl, org }),
          }, document.createTextNode('Boodh lagu dhejiyo (QR)'))),

    el('p', { style: 'font-size:12.5px;color:var(--muted);margin-top:16px;line-height:1.6',
      textContent: 'Kharash kasta waxaa ansixiya xubin guddi oo aan ahayn qofka diiwaan geliyay.' }));

  /* fund split ----------------------------------------------------------- */
  const myFunds = funds.filter((f) => f.campaign_id === c.campaign_id);
  const fundCard = myFunds.length
    ? el('div', { className: 'cmp-money', style: 'padding:22px' },
        el('h3', { style: 'font-size:15px;margin-bottom:14px', textContent: 'Sanduuqyada' }),
        el('div', { className: 'fundbar' }, myFunds.map((f) => {
          const r = Number(f.raised || 0);
          const s = Number(f.spent || 0);
          const w = r ? Math.min(100, s / r * 100) : 0;
          return el('div', { className: 'fundbar-row' + (f.fund === 'Zakada' ? ' fundbar-zakat' : '') },
            el('div', { className: 'fundbar-top' },
              el('span', { textContent: f.fund }),
              el('b', { textContent: `${money(s, c.currency)} / ${money(r, c.currency)}` })),
            el('div', { className: 'fundbar-track' }, el('i', { style: `width:${w}%` })));
        })),
        el('p', { style: 'font-size:12.5px;color:var(--muted);margin-top:14px;line-height:1.6',
          textContent: 'Zakadu waa sanduuq gooni ah — lagama amaahan karo lacagta guud.' }))
    : null;

  /* tabs ----------------------------------------------------------------- */
  const panels = {};
  const tabs = el('div', { className: 'cmp-tabs', role: 'tablist' });

  const addTab = (key, label, count, node) => {
    const b = el('button', { type: 'button', role: 'tab' }, document.createTextNode(label));
    if (count != null) b.append(el('span', { className: 'n', textContent: String(count) }));
    b.addEventListener('click', () => {
      activeTab = key;
      for (const [k, v] of Object.entries(panels)) {
        v.panel.hidden = k !== key;
        v.btn.setAttribute('aria-selected', String(k === key));
      }
    });
    const panel = el('div', { className: 'cmp-panel', role: 'tabpanel', hidden: true }, node);
    panels[key] = { btn: b, panel };
    tabs.append(b);
    return panel;
  };

  // story
  const story = el('div', { className: 'prose' },
    c.description
      ? c.description.split(/\n{2,}/).map((p) => el('p', { textContent: p.trim() }))
      : el('p', { className: 'p-muted', textContent: c.summary || 'Faahfaahin dheeraad ah weli lama qorin.' }));

  // contributors
  const giftsNode = gifts.length
    ? el('div', { className: 'feed' }, gifts.map((g) =>
        el('div', { className: 'feed-row' },
          el('div', { className: 'feed-av' + (g.is_anonymous ? ' feed-av-anon' : ''), textContent: g.is_anonymous ? '?' : initials(g.display_name) }),
          el('div', {},
            el('div', { className: 'feed-name', textContent: g.display_name }),
            el('div', { className: 'feed-sub', textContent: [dedLine(g), ago(g.created_at), g.fund !== 'Guud' ? g.fund : null].filter(Boolean).join(' · ') })),
          el('div', { className: 'feed-amt', textContent: money(g.amount, g.currency) }))))
    : el('div', { className: 'feed-empty', textContent: 'Weli tabaruc lama diiwaan gelin. Noqo kii ugu horreeyay.' });

  // expenses
  const spendNode = spends.length
    ? el('div', { className: 'feed' }, spends.map((s) =>
        el('div', { className: 'feed-row feed-exp' },
          el('div', {},
            el('div', { className: 'feed-name', textContent: s.title }),
            el('div', { className: 'feed-sub', textContent: [soDate(s.spent_on), s.payee, s.fund === 'Zakada' ? `Zakat: ${s.zakat_category}` : null].filter(Boolean).join(' · ') }),
            s.description ? el('div', { className: 'feed-sub', textContent: s.description }) : null,
            s.approved_by_name
              ? el('span', { className: 'feed-appr' }, ico(SVG.check, 13), document.createTextNode(`Ansixiyay ${s.approved_by_name}`))
              : null),
          el('div', { className: 'feed-amt', style: 'color:var(--ink)', textContent: money(s.amount, s.currency) }))))
    : el('div', { className: 'feed-empty', textContent: 'Weli kharash la ansixiyay lama diiwaan gelin.' });

  addTab('story', 'Faahfaahin', null, story);
  if (updates.length) addTab('news', 'Wararka', updates.length, updatesFeed(updates));
  addTab('gifts', 'Bixiyayaasha', gifts.length, giftsNode);
  if (c.status === 'furan' || community.fundraisers.length) addTab('people', 'Ururiyayaasha', community.fundraisers.length, fundraisersTab(community.fundraisers, c, () => startFundraiser(c)));
  addTab('support', 'Erayada taageerada', community.support.length, supportTab(community.support, c, community.active?.slug));
  addTab('spend', 'Meesha lacagtu tagtay', spends.length, spendNode);

  /* assemble ------------------------------------------------------------- */
  const main = el('div', { className: 'cmp-main' },
    community.active ? fundraiserBanner(community.active, c) : null,
    el('div', { className: 'cmp-kicker' },
      el('span', { className: 'cmp-cat', textContent: c.category }),
      el('span', { className: 'p-pill ' + (closed ? 'pill-mute' : 'pill-ok'), textContent: STATUS[c.status] || c.status })),
    el('h1', { className: 'cmp-title', textContent: c.title }),
    el('div', { className: 'cmp-meta' },
      c.location ? el('span', {}, ico(SVG.pin), document.createTextNode(c.location)) : null,
      c.organiser ? el('span', {}, ico(SVG.user), document.createTextNode(c.organiser)) : null,
      c.starts_on ? el('span', {}, ico(SVG.cal), document.createTextNode(`Laga bilaabay ${soDate(c.starts_on)}`)) : null),
    c.summary ? el('p', { className: 'lede', style: 'margin-top:18px', textContent: c.summary }) : null,
    tabs,
    ...Object.values(panels).map((p) => p.panel));

  const side = el('aside', { className: 'cmp-side' }, moneyCard, followBox(c), fundCard);

  view.replaceChildren(cover,
    el('div', { className: 'wrap' }, el('div', { className: 'cmp-grid' }, main, side)));

  (panels[activeTab] || panels.story).btn.click(); // a live refresh keeps the tab you were on
}

/* -------------------------------------------------------------------- load */

let activeTab = 'story';
let newest = null; // the newest gift on screen

/** A gift that arrived while the page was open: shown for a few seconds. */
function justGave(g) {
  const card = view.querySelector('.cmp-money');
  if (!card) return;
  const pill = el('div', { className: 'cmp-live', role: 'status' },
    el('span', { className: 'cmp-live-dot', 'aria-hidden': 'true' }),
    document.createTextNode(`${g.display_name} ayaa hadda bixiyay ${money(g.amount, g.currency)}`));
  card.prepend(pill);
  setTimeout(() => pill.remove(), 9000);
}

function fail(message) {
  view.replaceChildren(el('div', { className: 'wrap', style: 'padding-block:90px;text-align:center' },
    el('h1', { style: 'font-size:28px;margin-bottom:12px', textContent: 'Ololahan lama helin' }),
    el('p', { className: 'p-muted', style: 'font-size:16px', textContent: message }),
    el('p', { style: 'margin-top:24px' },
      el('a', { className: 'sh-btn sh-cta', href: 'ololeyaasha.html', textContent: 'Eeg dhammaan ololeyaasha' }))));
}

// After a successful online gift, refresh the totals once the dialog closes.
// (dialog "close" does not bubble, hence capture.)
let current = null;
document.addEventListener('close', () => {
  if (current?.dirty) { current.dirty = false; load(true); }
}, true);

async function load(quiet) {
  // Short link /o/<slug> (shared) or the original ?olole=<slug>.
  const slug = new URLSearchParams(location.search).get('olole') || (location.pathname.match(/\/o\/([a-z0-9-]+)\/?$/) || [])[1];
  if (!slug) { fail('Xiriirku ma sheegin olole.'); return; }

  try {
    const { data: c, error } = await supabase
      .from('campaign_totals').select('*').eq('slug', slug).maybeSingle();
    if (error) throw error;
    if (!c) { fail('Waxaa laga yaabaa in aan weli la daabicin ama la tirtiray.'); return; }

    const [gifts, spends, funds, settings, updates, extra, matchRow, frs, sup] = await Promise.all([
      supabase.from('contributions_public').select('*')
        .eq('campaign_id', c.campaign_id).order('created_at', { ascending: false }).limit(300),
      supabase.from('expenses_public').select('*')
        .eq('campaign_id', c.campaign_id).order('spent_on', { ascending: false }).limit(300),
      supabase.from('fund_totals').select('*').eq('campaign_id', c.campaign_id),
      supabase.from('org_settings').select('org_name, phone, evc_number, zaad_number, sahal_number, edahab_number, online_payments_enabled, online_payment_note, card_payments_enabled, card_payment_note').eq('id', 1).maybeSingle(),
      supabase.from('campaign_updates_public').select('*').eq('campaign_id', c.campaign_id)
        .order('happened_on', { ascending: false }).order('created_at', { ascending: false }).limit(100),
      supabase.from('campaigns').select('zakat_eligible').eq('id', c.campaign_id).maybeSingle(),
      supabase.from('campaign_matches_public').select('*').eq('campaign_id', c.campaign_id).maybeSingle(),
      supabase.from('fundraisers_public').select('*').eq('campaign_id', c.campaign_id).limit(200),
      supabase.from('support_public').select('*').eq('campaign_id', c.campaign_id).order('created_at', { ascending: false }).limit(60),
    ]);

    const online = Boolean(settings.data?.online_payments_enabled);
    const card = Boolean(settings.data?.card_payments_enabled);
    const pay = {
      enabled: online || card,
      online, card,
      // outside Somalia, the card comes first
      preferCard: card && Boolean(visitorCountry() && visitorCountry() !== 'SO'),
      cardNote: settings.data?.card_payment_note || '',
      note: settings.data?.online_payment_note || '',
      dirty: false,
      zakat: Boolean(extra.data?.zakat_eligible),
    };
    current = pay;

    const fq = new URLSearchParams(location.search).get('f');
    const community = { fundraisers: frs.data || [], support: sup.data || [], active: (frs.data || []).find((x) => x.slug === fq) || null };
    const top = (gifts.data || [])[0];
    const fresh = quiet && top && newest && top.created_at > newest ? top : null;
    if (top && (!newest || top.created_at > newest)) newest = top.created_at;
    const y = window.scrollY;
    render(c, gifts.data || [], spends.data || [], funds.data || [], pay, updates.data || [], settings.data || {}, matchRow.data || null, community);
    if (quiet && Math.abs(window.scrollY - y) > 1) window.scrollTo(0, y); // a refresh never moves the page
    if (fresh) justGave(fresh);

    // Deep link from the zakat calculator or a shared "give" link:
    //   olole.html?olole=<slug>&bixi=1&lacag=50&sanduuq=Zakada
    const q = new URLSearchParams(location.search);
    if (!quiet && q.get('bixi') === '1' && pay.enabled && c.status === 'furan') {
      const fund = ['Guud', 'Sadaqo', 'Zakada'].includes(q.get('sanduuq')) ? q.get('sanduuq') : undefined;
      openGive({ ...c, zakat_eligible: pay.zakat }, { note: pay.note, online: pay.online, card: pay.card, preferCard: pay.preferCard, cardNote: pay.cardNote, amount: Number(q.get('lacag')) || undefined, fund, fundraiser: q.get('f') || undefined, onPaid: () => { pay.dirty = true; } });
    }
  } catch (error) {
    console.error('[fiqi] campaign load failed:', error);
    if (!quiet) fail('Xogta lama soo dejin karin hadda. Fadlan cusboonaysii boggan.');
  }
}

load();

// A gift recorded, the project edited, news posted: the page catches up by
// itself, but waits while the visitor is giving, typing or watching a clip.
onLive(['campaigns', 'money', 'updates', 'community', 'settings'], () => (busyHere(view) ? LATER : load(true)));
