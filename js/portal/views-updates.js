/**
 * Fiqi Group portal — campaign updates and proof of completed work.
 *
 * Benchmarked on GoFundMe and LaunchGood, where organisers post progress
 * updates that donors read (and that bring them back), and on the site's own
 * promise in "Sida aan u xisaabtanno": when a project is finished we publish
 * photos, the date, the place and who checked it.
 *
 *   war       progress update — publish whenever it is ready
 *   dhammays  proof of completion — a SECOND person (guddi or maamule) must
 *             confirm it first; the database refuses to publish it otherwise,
 *             and editing it afterwards sends it back for confirmation.
 */
import { h, icon, btn, tag, fld, inp, ta, sel, empty, soDate, ago, toast, openDrawer, confirmStep, today } from './ui.js';
import { supabase, store, me, can, write, personName, campaignTitle, uploadFile, coverUrl, uploadClip, clipUrl } from './data.js';

export const KIND = { war: ['War', 'info'], dhammays: ['Caddayn: la dhammeeyay', 'ok'] };
const MAX_PHOTOS = 6;
const MAX_CLIPS = 3;

/** Proofs waiting for someone other than their author to confirm. */
export const proofsToConfirm = () => (store.updates || []).filter((u) =>
  u.kind === 'dhammays' && !u.confirmed_by && u.created_by !== me.profile?.id);

const canConfirm = (u) => u.kind === 'dhammays' && !u.confirmed_by && u.created_by !== me.profile.id && ['maamule', 'guddi'].includes(me.profile.role);

function stateTag(u) {
  if (u.is_published) return tag('Bogga dadweynaha', 'ok');
  if (u.kind === 'dhammays' && !u.confirmed_by) return tag('Sugaya xaqiijin', 'warn');
  return tag('Qabyo', 'mute');
}

/** One post, as staff see it. */
export function updateCard(u, ctx, { showCampaign = false } = {}) {
  const [kl, kk] = KIND[u.kind] || [u.kind, 'mute'];
  const photos = (u.photos || []).map((p) => h('a', { href: coverUrl(p), target: '_blank', rel: 'noopener' }, h('img', { src: coverUrl(p), alt: '', loading: 'lazy' })));
  const clips = (u.videos || []).map((p) => h('video', { src: clipUrl(p), controls: true, preload: 'metadata', playsinline: true }));
  return h('article', { class: 'upd' },
    h('div', { class: 'upd-h' },
      h('div', { class: 'upd-tags' }, tag(kl, kk), stateTag(u)),
      h('span', { class: 'upd-date', text: soDate(u.happened_on) })),
    h('h3', { text: u.title }),
    showCampaign ? h('p', { class: 'upd-sub', text: campaignTitle(u.campaign_id) }) : null,
    u.location ? h('p', { class: 'upd-sub' }, icon('globe', 13), ' ', u.location) : null,
    u.body ? h('div', { class: 'upd-body' }, u.body.split(/\n{2,}/).map((p) => h('p', { text: p.trim() }))) : null,
    photos.length ? h('div', { class: 'upd-photos' }, photos) : null,
    clips.length ? h('div', { class: 'upd-clips' }, clips) : null,
    replies(u, ctx),
    h('p', { class: 'upd-by' },
      `Waxaa qoray ${personName(u.created_by)} · ${ago(u.created_at)}`,
      u.confirmed_by ? ` · waxaa xaqiijiyay ${personName(u.confirmed_by)}` : ''),
    h('div', { class: 'upd-acts' },
      canConfirm(u) ? btn('Xaqiiji', 'ok', () => confirmProof(u, ctx), { sm: true, icon: 'check' }) : null,
      can.record() && !u.is_published && (u.kind === 'war' || u.confirmed_by)
        ? btn('Daabac', 'pri', () => setPublished(u, true, ctx), { sm: true, icon: 'globe' }) : null,
      can.record() && !u.is_published && followersOf(u.campaign_id)
        ? h('small', { class: 'upd-reach', text: `Marka la daabaco: ${followersOf(u.campaign_id)} qof oo raacaya ayaa email helaya` }) : null,
      can.record() && u.is_published ? btn('Ka qari', 'sec', () => setPublished(u, false, ctx), { sm: true }) : null,
      can.record() ? btn('', 'ghost', () => updateForm(u, ctx), { sm: true, icon: 'edit', title: 'Wax ka bedel' }) : null,
      can.admin() ? btn('', 'ghost', () => confirmStep({
        title: 'Tirtir warkan?', submit: 'Tirtir', text: `"${u.title}". Tirtiriddu waxay ku qoran tahay Dhaqdhaqaaqa.`,
        async onConfirm() { await write(supabase.from('campaign_updates').delete().eq('id', u.id)); toast('Waa la tirtiray'); await ctx.refresh(); },
      }), { sm: true, icon: 'trash', title: 'Tirtir' }) : null));
}

/** Replies people wrote under a published post; staff hide or show them again. */
function replies(u, ctx) {
  const list = (store.comments || []).filter((c) => c.update_id === u.id);
  if (!list.length) return null;
  const set = (c, hidden) => async () => {
    try { await write(supabase.from('update_comments').update({ hidden }).eq('id', c.id)); toast(hidden ? 'Waa la qariyay' : 'Waa la muujiyay'); await ctx.refresh(); } catch (e) { toast(e.message); }
  };
  return h('details', { class: 'upd-replies' },
    h('summary', { text: `Jawaabaha · ${list.filter((c) => !c.hidden).length}${list.some((c) => c.hidden) ? ` (${list.filter((c) => c.hidden).length} la qariyay)` : ''}` }),
    list.map((c) => h('div', { class: 'todo', style: `align-items:flex-start${c.hidden ? ';opacity:.55' : ''}` },
      h('span', { style: 'flex:1;min-width:0' }, h('b', { text: c.name }), h('small', { text: `${c.body} · ${ago(c.created_at)}` })),
      can.staff() ? btn(c.hidden ? 'Muuji' : 'Qari', c.hidden ? 'sec' : 'ghost', set(c, !c.hidden), { sm: true }) : null)));
}

/** Confirmed, active followers of a campaign (including people following everything). */
export const followersOf = (campaignId) => new Set((store.followers || [])
  .filter((f) => f.confirmed_at && !f.stopped_at && (!f.campaign_id || f.campaign_id === campaignId)).map((f) => f.id)).size;

async function setPublished(u, on, ctx) {
  try {
    await write(supabase.from('campaign_updates').update({ is_published: on }).eq('id', u.id));
    const n = followersOf(u.campaign_id);
    toast(on ? (n ? `Waa la daabacay — ${n} qof oo raacaya ayaa email helaya` : 'Waa la daabacay — dadweynaha ayaa arkaya') : 'Bogga dadweynaha waa laga qariyay');
    await ctx.refresh();
  } catch (e) { toast(e.message); }
}

function confirmProof(u, ctx) {
  confirmStep({
    title: 'Xaqiiji shaqada la dhammeeyay?',
    submit: 'Waan xaqiijiyay',
    text: `Adiga ayaa magacaaga lagu qorayaa caddayntan: "${u.title}". Xaqiiji kaliya haddii aad aragtay sawirrada oo aad hubisay in shaqadu dhab tahay — goobta, taariikhda iyo waxa la sheegay.`,
    async onConfirm() {
      await write(supabase.from('campaign_updates').update({ confirmed_by: me.profile.id }).eq('id', u.id));
      toast('Waa la xaqiijiyay — hadda waa la daabici karaa');
      await ctx.refresh();
    },
  });
}

/** The list inside a campaign's detail page. */
export function updatesPane(c, ctx) {
  const list = (store.updates || []).filter((u) => u.campaign_id === c.id)
    .sort((a, b) => String(b.happened_on).localeCompare(String(a.happened_on)) || String(b.created_at).localeCompare(String(a.created_at)));
  const add = can.record() ? [
    btn('Qor war', 'pri', () => updateForm(null, ctx, { campaign_id: c.id, kind: 'war' }), { icon: 'plus' }),
    btn('Caddayn: la dhammeeyay', 'sec', () => updateForm(null, ctx, { campaign_id: c.id, kind: 'dhammays' }), { icon: 'check' }),
  ] : [];
  if (!list.length) {
    return empty({
      ic: 'flag', title: 'Weli war lama qorin',
      text: 'Bixiyayaashu waxay rabaan inay arkaan horumarka. War gaaban oo sawir leh toddobaadkiiba hal mar ayaa ku filan — "Qalabkii wuu yimid", "Qodista waa la bilaabay". Marka shaqada la dhammeeyo, qor caddayn: xubin kale ayaa xaqiijinaysa ka hor intaan la daabicin.',
      actions: add,
    });
  }
  return h('div', {},
    add.length ? h('div', { class: 'row', style: 'margin-bottom:14px;gap:8px;display:flex;flex-wrap:wrap' }, add) : null,
    h('div', { class: 'upd-list' }, list.map((u) => updateCard(u, ctx))));
}

/** Write or edit a post. */
export function updateForm(u, ctx, preset = {}) {
  const edit = !!u;
  const v = (k, d = '') => (edit && u[k] != null ? u[k] : preset[k] ?? d);
  const camp = sel(store.campaigns.map((c) => [c.id, c.title]), v('campaign_id', store.campaigns[0]?.id));
  const kind = sel([['war', 'War — horumar'], ['dhammays', 'Caddayn — shaqada waa la dhammeeyay']], v('kind', 'war'));
  const title = inp({ value: v('title'), maxlength: 140, placeholder: 'Tusaale: Ceelka Buurtinle biyo ayuu bixiyay' });
  const when = inp({ type: 'date', value: v('happened_on', today()), max: today() });
  const place = inp({ value: v('location'), maxlength: 160, placeholder: 'Tuulada / degmada' });
  const body = ta({ value: v('body'), maxlength: 4000, rows: 6, placeholder: 'Maxaa dhacay? Yaa ka faa’iidaystay? Maxaa xiga?' });
  const kept = [...(edit ? u.photos || [] : [])];
  const keptBox = h('div', { class: 'upd-photos upd-photos-edit' });
  const drawKept = () => keptBox.replaceChildren(...kept.map((p, i) => h('span', { class: 'upd-kept' },
    h('img', { src: coverUrl(p), alt: '' }),
    h('button', { type: 'button', 'aria-label': 'Ka saar sawirka', on: { click: () => { kept.splice(i, 1); drawKept(); } } }, icon('close', 14)))));
  drawKept();
  const files = h('input', { type: 'file', accept: 'image/*', multiple: true, class: 'inp', style: 'padding:9px' });
  const keptClips = [...(edit ? u.videos || [] : [])];
  const clipBox = h('div', { class: 'upd-clips upd-clips-edit' });
  const drawClips = () => clipBox.replaceChildren(...keptClips.map((p, i) => h('span', { class: 'upd-kept' },
    h('video', { src: clipUrl(p), preload: 'metadata', muted: true }),
    h('button', { type: 'button', 'aria-label': 'Ka saar muuqaalka', on: { click: () => { keptClips.splice(i, 1); drawClips(); } } }, icon('close', 14)))));
  drawClips();
  const clipFiles = h('input', { type: 'file', accept: 'video/*', multiple: true, class: 'inp', style: 'padding:9px' });
  const progress = h('p', { class: 'note', hidden: true });
  const warn = h('p', { class: 'note', hidden: true });
  const syncKind = () => {
    const proof = kind.value === 'dhammays';
    warn.hidden = !proof;
    warn.textContent = 'Caddayntu ma muuqanayso ilaa xubin kale oo guddiga ah (ama maamule) xaqiijiso. Ku dar ugu yaraan hal sawir ama muuqaal cad, taariikhda iyo goobta.';
  };
  kind.addEventListener('change', syncKind);
  syncKind();

  openDrawer({
    title: edit ? 'Wax ka bedel warka' : (preset.kind === 'dhammays' ? 'Caddayn: shaqada la dhammeeyay' : 'War cusub'), icon: 'flag',
    sub: edit && u.confirmed_by ? 'Fiiro: bedelidda qoraalka ama sawirrada waxay meesha ka saaraysaa xaqiijinta.' : 'Waxaa la kaydinayaa qabyo ahaan — adigaa go’aaminaya marka la daabaco.',
    submit: 'Kaydi',
    body: h('div', { style: 'display:grid;gap:15px' },
      h('div', { class: 'two' }, fld('Ololaha', camp), fld('Nooca', kind)),
      warn,
      fld('Cinwaanka', title),
      h('div', { class: 'two' }, fld('Taariikhda ay dhacday', when), fld('Goobta', place)),
      fld('Qoraalka', body, 'Gaaban oo cad. Ha ku qorin magacyada ka faa’iidaystayaasha.'),
      fld(`Sawirro (ugu badnaan ${MAX_PHOTOS})`, h('div', { style: 'display:grid;gap:8px' }, keptBox, files),
        'Sawirrada waa la yareeyaa ka hor dirista. Ha soo galin wejiyada carruurta ama dad aan oggolaan.'),
      fld(`Muuqaallo gaagaaban (ugu badnaan ${MAX_CLIPS})`, h('div', { style: 'display:grid;gap:8px' }, clipBox, clipFiles),
        'Muuqaal kasta ugu badnaan 50 MB (qiyaastii 1½ daqiiqo). Gaaban ayaa la daawadaa — 20–60 ilbiriqsi ayaa ugu fiican.'),
      progress),
    async onSubmit() {
      const t = title.value.trim();
      if (t.length < 3) throw new Error('Geli cinwaan (ugu yaraan 3 xaraf).');
      const add = [...(files.files || [])];
      if (kept.length + add.length > MAX_PHOTOS) throw new Error(`Ugu badnaan ${MAX_PHOTOS} sawir.`);
      const addClips = [...(clipFiles.files || [])];
      if (keptClips.length + addClips.length > MAX_CLIPS) throw new Error(`Ugu badnaan ${MAX_CLIPS} muuqaal.`);
      if (kind.value === 'dhammays' && !kept.length && !add.length && !keptClips.length && !addClips.length) throw new Error('Caddayntu waxay u baahan tahay ugu yaraan hal sawir ama muuqaal.');
      const uploaded = [];
      for (const f of add) uploaded.push(await uploadFile('olole-sawirro', f, `wararka/${camp.value}`));
      const clips = [];
      for (const [i, f] of addClips.entries()) {
        progress.hidden = false;
        progress.textContent = `Muuqaalka ${i + 1} / ${addClips.length} ayaa la dirayaa… (${Math.round(f.size / 1048576)} MB)`;
        clips.push(await uploadClip(f, `wararka/${camp.value}`));
      }
      progress.hidden = true;
      const row = {
        campaign_id: camp.value, kind: kind.value, title: t, body: body.value.trim() || null,
        happened_on: when.value || today(), location: place.value.trim() || null, photos: [...kept, ...uploaded], videos: [...keptClips, ...clips],
      };
      if (edit) await write(supabase.from('campaign_updates').update(row).eq('id', u.id));
      else await write(supabase.from('campaign_updates').insert(row));
      toast(edit ? 'Waa la kaydiyay' : (kind.value === 'dhammays' ? 'Waa la kaydiyay — hadda xubin kale ha xaqiijiso' : 'Waa la kaydiyay — riix "Daabac" marka diyaar tahay'));
      await ctx.refresh();
    },
  });
}
