/**
 * /o/<slug> — a short campaign link with its own link preview.
 *
 * WhatsApp, Facebook, X and Telegram do not run JavaScript: they read the
 * <meta property="og:*"> tags of the HTML they receive. The campaign page is
 * static, so every campaign would share the same generic preview. This
 * function serves the very same olole.html, but with the campaign's title,
 * summary, cover photo and progress written into those tags — what GoFundMe
 * does for its /f/<slug> links.
 *
 * /o/<slug>?f=<page> is a personal fundraiser on that campaign: the preview
 * then shows the person's own title ("Amina: for my birthday…") and progress.
 *
 * Reads only campaign_totals through the public anon key, which can already
 * read it (published campaigns only). Nothing private is involved.
 */
const SUPABASE_URL = 'https://bqcvittywmifvpbhztnw.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJxY3ZpdHR5d21pZnZwYmh6dG53Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTUwNzIxMDksImV4cCI6MjExMDY0ODEwOX0.insnPA9682Vql9xlOeT18TNGUAt44J6XaqiovfeJB_M';   // public by design, same as js/config.js

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n, cur) => {
  const v = Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 0 });
  return cur === 'SOS' ? `${v} SOS` : `$${v}`;
};

function setMeta(html, attr, key, value) {
  const re = new RegExp(`<meta ${attr}="${key.replace(/[:]/g, '\\:')}" content="[^"]*">`);
  const tag = `<meta ${attr}="${key}" content="${esc(value)}">`;
  return re.test(html) ? html.replace(re, tag) : html.replace('</head>', `${tag}\n</head>`);
}

export default async function handler(req, res) {
  const slug = String(req.query.slug || '').toLowerCase();
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  const origin = `https://${host}`;

  let html;
  try {
    html = await (await fetch(`${origin}/olole.html`)).text();
  } catch {
    res.statusCode = 302;
    res.setHeader('Location', `/olole.html?olole=${encodeURIComponent(slug)}`);
    return res.end();
  }

  // Relative asset paths must resolve from the site root, not from /o/.
  html = html.replace('<head>', '<head>\n<base href="/">');

  let c = null;
  if (/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) {
    try {
      const r = await fetch(`${SUPABASE_URL}/rest/v1/campaign_totals?slug=eq.${slug}&select=title,summary,cover_url,total_raised,goal_amount,currency,status,contributor_count`, {
        headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` },
      });
      if (r.ok) c = (await r.json())[0] || null;
    } catch { /* fall back to the generic preview */ }
  }

  // A personal fundraiser on this campaign (?f=<page>): its own title and progress.
  const fslug = String(req.query.f || '').toLowerCase();
  let fr = null;
  if (c && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(fslug)) {
    try {
      const r = await fetch(`${SUPABASE_URL}/rest/v1/fundraisers_public?campaign_slug=eq.${slug}&slug=eq.${fslug}&select=display_name,title,story,goal,raised,givers`, {
        headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` },
      });
      if (r.ok) fr = (await r.json())[0] || null;
    } catch { /* the campaign's preview is fine */ }
  }

  if (c && fr) {
    const progress = fr.goal ? `${money(fr.raised, c.currency)} laga ururiyay ${money(fr.goal, c.currency)}` : `${money(fr.raised, c.currency)} ayaa la ururiyay`;
    const title = `${fr.title} — ${fr.display_name}`;
    const desc = `${fr.display_name} ayaa u ururinaya “${c.title}”: ${progress}${fr.givers ? ` · ${fr.givers} qof` : ''}. ${fr.story || 'Ku biir — lacagtu si toos ah ayay mashruuca u gaartaa.'}`.slice(0, 300);
    const image = /^https:\/\//.test(c.cover_url || '') ? c.cover_url : `${origin}/assets/img/og.jpg`;
    const url = `${origin}/o/${slug}?f=${fslug}`;
    html = html.replace(/<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`);
    html = setMeta(html, 'name', 'description', desc);
    html = setMeta(html, 'property', 'og:title', title);
    html = setMeta(html, 'property', 'og:description', desc);
    html = setMeta(html, 'property', 'og:image', image);
    html = setMeta(html, 'property', 'og:url', url);
    html = setMeta(html, 'name', 'twitter:title', title);
    html = setMeta(html, 'name', 'twitter:description', desc);
    html = setMeta(html, 'name', 'twitter:image', image);
    html = html.replace('</head>', `<link rel="canonical" href="${esc(url)}">\n</head>`);
  } else if (c) {
    const raised = money(c.total_raised, c.currency);
    const progress = c.goal_amount
      ? `${raised} laga ururiyay ${money(c.goal_amount, c.currency)}`
      : `${raised} ayaa la ururiyay`;
    const givers = c.contributor_count ? ` · ${c.contributor_count} bixiye` : '';
    const title = `${c.title} — Fiqi Group`;
    const desc = `${progress}${givers}. ${c.summary || 'Ka qayb qaado — lacag kasta waa la xisaabtamaa.'}`.slice(0, 300);
    const image = /^https:\/\//.test(c.cover_url || '') ? c.cover_url : `${origin}/assets/img/og.jpg`;
    const url = `${origin}/o/${slug}`;

    html = html.replace(/<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`);
    html = setMeta(html, 'name', 'description', desc);
    html = setMeta(html, 'property', 'og:title', title);
    html = setMeta(html, 'property', 'og:description', desc);
    html = setMeta(html, 'property', 'og:image', image);
    html = setMeta(html, 'property', 'og:url', url);
    html = setMeta(html, 'property', 'og:image:alt', c.title);
    html = setMeta(html, 'name', 'twitter:title', title);
    html = setMeta(html, 'name', 'twitter:description', desc);
    html = setMeta(html, 'name', 'twitter:image', image);
    if (image !== `${origin}/assets/img/og.jpg`) {
      // Cover photos have their own size; drop the fixed 1200x630 hints.
      html = html.replace(/<meta property="og:image:(width|height)" content="[^"]*">\n?/g, '');
    }
    html = html.replace('</head>', `<link rel="canonical" href="${esc(url)}">\n</head>`);
  }

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  // Fresh enough for a moving total, cheap enough for a busy share.
  res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
  res.statusCode = 200;
  res.end(html);
}
