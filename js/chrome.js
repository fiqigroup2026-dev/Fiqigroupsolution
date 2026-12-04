/**
 * Fiqi Group — the site header and footer, defined once and injected into
 * every page. Put <div data-site-header></div> and <div data-site-footer></div>
 * in a page and this fills them.
 *
 * Two deliberate choices, both from how this audience actually browses:
 *
 *  - Six visible top-level groups instead of nine flat links. The old header
 *    put every section in one row, which wrapped mid-phrase on a laptop and
 *    was unusable on a phone.
 *  - The mobile button is labelled "Menu", not a bare icon. Unlabelled
 *    hamburger icons are measurably less discoverable, and that cost falls
 *    hardest on people who use the web rarely.
 *
 * Accountability sits at the same level as Support, so the proof is visible
 * beside the ask rather than buried underneath it.
 */

const ICON = {
  about: '<path d="M10 2.5 3 6v4.2c0 3.6 2.9 6.4 7 7.3 4.1-.9 7-3.7 7-7.3V6l-7-3.5Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>',
  work: '<path d="M3 7.5 10 3.5l7 4-7 4-7-4Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="m3 12.5 7 4 7-4" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>',
  money: '<rect x="2.5" y="5" width="15" height="10" rx="2" stroke="currentColor" stroke-width="1.5"/><circle cx="10" cy="10" r="2.2" stroke="currentColor" stroke-width="1.5"/>',
  news: '<rect x="2.5" y="4" width="15" height="12" rx="2" stroke="currentColor" stroke-width="1.5"/><path d="M5.5 7.5h6M5.5 10.5h9M5.5 13h7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>',
  heart: '<path d="M10 16.5s-6-3.8-6-8a3.4 3.4 0 0 1 6-2.2A3.4 3.4 0 0 1 16 8.5c0 4.2-6 8-6 8Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>',
  water: '<path d="M10 3s4.5 5 4.5 8a4.5 4.5 0 1 1-9 0C5.5 8 10 3 10 3Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>',
  people: '<circle cx="7.5" cy="7" r="2.6" stroke="currentColor" stroke-width="1.5"/><path d="M3 16c0-2.5 2-4.2 4.5-4.2S12 13.5 12 16" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><path d="M13.2 5.6a2.5 2.5 0 0 1 0 4.8M17 15.6c0-1.9-.7-3-2.2-3.8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>',
  chart: '<path d="M4 16V9M8.6 16V4.5M13.2 16v-5M17 16V7" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
  book: '<path d="M4 4.5h4.2c1 0 1.8.8 1.8 1.8V16c0-.8-.7-1.5-1.5-1.5H4v-10Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M16 4.5h-4.2c-1 0-1.8.8-1.8 1.8V16c0-.8.7-1.5 1.5-1.5H16v-10Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>',
  check: '<circle cx="10" cy="10" r="7.5" stroke="currentColor" stroke-width="1.5"/><path d="m6.6 10.2 2.3 2.3 4.5-4.6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
  hand: '<path d="M7 9V4.8a1.3 1.3 0 0 1 2.6 0V9m0-.5V3.8a1.3 1.3 0 0 1 2.6 0V9m0-.8V5.4a1.3 1.3 0 0 1 2.6 0V11c0 3.1-2 5.5-5 5.5s-4.6-1.7-5.4-4L3.6 11a1.3 1.3 0 0 1 2.2-1.3L7 11" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>',
  mail: '<rect x="2.5" y="4.5" width="15" height="11" rx="2" stroke="currentColor" stroke-width="1.5"/><path d="m3.5 6 6.5 5 6.5-5" stroke="currentColor" stroke-width="1.5"/>',
  shield: '<path d="M10 2.5 4 5v4.5c0 3.4 2.4 6.3 6 8 3.6-1.7 6-4.6 6-8V5l-6-2.5Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>',
};

const svg = (d) => `<svg width="17" height="17" viewBox="0 0 20 20" fill="none" aria-hidden="true">${d}</svg>`;

/** The whole site map, in one place. */
const NAV = [
  {
    label: 'Ku saabsan',
    items: [
      { href: 'annaga.html', icon: 'about', title: 'Annaga', blurb: 'Yaan nahay iyo waxa aan u taagan nahay' },
      { href: 'annaga.html#habkayaga', icon: 'book', title: 'Habkayaga', blurb: 'Sida aan khilaafaadka u xallinno' },
      { href: 'annaga.html#caaqilada', icon: 'people', title: 'Caaqilada & Guddiga', blurb: 'Hoggaanka iyo cidda go’aanka gaarta' },
      { href: 'annaga.html#saamaynta', icon: 'chart', title: 'Saamaynta', blurb: 'Waxa aan gaarnay, taariikh iyo goob leh' },
    ],
  },
  {
    label: 'Shaqadayada',
    items: [
      { href: 'caawimaad.html', icon: 'hand', title: 'Codso caawimaad', blurb: 'Caafimaad, aas, cunto, hoy — noo sheeg' },
      { href: 'barnaamijyada.html', icon: 'work', title: 'Barnaamijyada', blurb: 'Afarta barnaamij ee aan wadno' },
      { href: 'barnaamijyada.html#nabad', icon: 'shield', title: 'Nabad & Wadatashi', blurb: 'Xallinta khilaafaadka beelaha' },
      { href: 'barnaamijyada.html#dhallinyaro', icon: 'people', title: 'Dhallinyarada & Haweenka', blurb: 'Tabobar iyo xuquuq' },
      { href: 'diiwaanka-ceelasha.html', icon: 'water', title: 'Diiwaanka Ceelasha', blurb: 'Ceelal, berkado iyo ilo biyood' },
    ],
  },
  {
    label: 'Xisaabtanka',
    items: [
      { href: 'horumarka.html', icon: 'chart', title: 'Horumarka', blurb: 'Waxa la qabtay, socda iyo soo socda — khariidad iyo jadwal' },
      { href: 'ololeyaasha.html', icon: 'money', title: 'Lacagta & Ololeyaasha', blurb: 'Inta la ururiyay iyo meesha loo geliyay' },
      { href: 'xisaabtanka.html', icon: 'check', title: 'Sida aan u xisaabtanno', blurb: 'Yaa ansixiya, sidee zakada loo kala saaro' },
      { href: 'xisaabtanka.html#shaqada', icon: 'chart', title: 'Shaqada la dhammeeyay', blurb: 'Caddayn sawir iyo taariikh leh' },
    ],
  },
  {
    label: 'Wargelin',
    items: [
      { href: 'wararka.html', icon: 'news', title: 'Wararka', blurb: 'Waxa ugu dambeeyay ee dhacay' },
      { href: 'munaasabado.html', icon: 'people', title: 'Munaasabadaha', blurb: 'Kulamo, tababarro iyo xaflado — sheeg inaad imanayso' },
      { href: 'wararka.html#ogeysiis', icon: 'book', title: 'Ogeysiisyo', blurb: 'Kulamo, munaasabado iyo digniino' },
      { href: 'casuumadda-caaqillada.html', icon: 'mail', title: 'Casuumadda Caaqillada', blurb: 'U dir casuumad kulan' },
    ],
  },
  {
    label: 'Taageer',
    items: [
      { href: 'taageer.html', icon: 'heart', title: 'Deeq bixin', blurb: 'Sida lacag loo diro iyo meesha ay tagto' },
      { href: 'taageer.html#zakada', icon: 'shield', title: 'Zakada', blurb: 'Sanduuq gooni ah oo la kala saaray' },
      { href: 'mutadawac.html', icon: 'hand', title: 'Mutadawac noqo', blurb: 'Waqtigaaga iyo xirfadaada' },
    ],
  },
  { label: 'Nala soo xiriir', href: 'nala-soo-xiriir.html' },
];

const here = location.pathname.split('/').pop() || 'index.html';
const isCurrent = (href) => href.split('#')[0] === here;

/* ------------------------------------------------------------------ header */

function header() {
  const groups = NAV.map((g, i) => {
    if (!g.items) {
      return `<div class="sh-item"><a class="sh-link" href="${g.href}"${isCurrent(g.href) ? ' aria-current="page"' : ''}>${g.label}</a></div>`;
    }
    const active = g.items.some((it) => isCurrent(it.href));
    const links = g.items.map((it) => `
      <a href="${it.href}"${isCurrent(it.href) ? ' aria-current="page"' : ''}>
        <span class="mi">${svg(ICON[it.icon])}</span>
        <span><b>${it.title}</b><small>${it.blurb}</small></span>
      </a>`).join('');
    return `
      <div class="sh-item${active ? ' is-active' : ''}" data-group="${i}">
        <button class="sh-link" type="button" aria-expanded="false" aria-haspopup="true">
          ${g.label}
          <svg width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="m2.5 4.5 3.5 3.5 3.5-3.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </button>
        <div class="sh-menu">${links}</div>
      </div>`;
  }).join('');

  const drawer = NAV.map((g, i) => {
    if (!g.items) {
      return `<a class="sh-d-solo" href="${g.href}"${isCurrent(g.href) ? ' aria-current="page"' : ''}>${g.label}</a>`;
    }
    const links = g.items.map((it) => `
      <a href="${it.href}"${isCurrent(it.href) ? ' aria-current="page"' : ''}>
        <span class="mi">${svg(ICON[it.icon])}</span>${it.title}
      </a>`).join('');
    return `
      <div class="sh-d-group" data-dgroup="${i}">
        <button type="button" aria-expanded="false">
          ${g.label}
          <svg width="14" height="14" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="m2.5 4.5 3.5 3.5 3.5-3.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </button>
        <div class="sh-d-sub" hidden>${links}</div>
      </div>`;
  }).join('');

  return `
  <header class="sh" id="siteHeader">
    <div class="sh-in">
      <a class="sh-brand" href="index.html" aria-label="Fiqi Group">
        <img src="assets/img/mark-wide-240.webp" alt="" width="65" height="40">
        <span><b>Fiqi <em>Group</em></b><span>Garasho Dhaqan iyo Guri Nabaddeed</span></span>
      </a>
      <nav class="sh-nav" aria-label="Habaynta guud">${groups}</nav>
      <div class="sh-act">
        <button class="sh-country" type="button" data-country-btn hidden></button>
        <a class="sh-btn sh-ghost" href="soo-gal.html">Soo gal</a>
        <a class="sh-btn sh-cta" href="taageer.html">Deeq bixi</a>
      </div>
      <a class="sh-btn sh-cta sh-give-m" href="taageer.html">Deeq bixi</a>
      <button class="sh-burger" id="shBurger" type="button" aria-expanded="false" aria-controls="shDrawer">
        <span></span>
        <b id="shBurgerLabel">Liiska</b>
      </button>
    </div>
  </header>
  <div class="sh-drawer" id="shDrawer" hidden>
    ${drawer}
    <button class="sh-d-solo sh-d-country" type="button" data-country-btn="long" hidden></button>
    <div class="sh-d-act">
      <a class="sh-btn sh-cta" href="taageer.html">Deeq bixi</a>
      <a class="sh-btn sh-ghost" href="soo-gal.html">Soo gal portalka</a>
    </div>
  </div>`;
}

/* ------------------------------------------------------------------ footer */

function footer() {
  const year = new Date().getFullYear();
  return `
  <footer class="sf">
    <div class="sf-in">
      <div class="sf-top">
        <div class="sf-brand-cell">
          <a class="sf-brand" href="index.html">
            <img src="assets/img/mark-wide-240.webp" alt="" width="68" height="42">
            <span><b>Fiqi <em>Group</em></b><span>Garasho Dhaqan iyo Guri Nabaddeed</span></span>
          </a>
          <p class="sf-blurb">
            Urur dhaqan oo bulshada uga shaqeeya nabadda, xallinta khilaafaadka iyo
            horumarinta bulshooyinka &mdash; annagoo ku salaynayna xikmadda hiddaha
            iyo wada-tashiga.
          </p>
          <div class="sf-social">
            <a href="#" aria-label="Facebook" data-org-href="facebook_url" hidden><svg width="18" height="18" viewBox="0 0 20 20" fill="currentColor"><path d="M11.5 18v-7h2.3l.35-2.7H11.5V6.6c0-.78.22-1.3 1.33-1.3h1.42V2.9c-.25-.03-1.1-.1-2.08-.1-2.06 0-3.47 1.26-3.47 3.57v2.04H6.4V11h2.3v7h2.8z"/></svg></a>
            <a href="#" aria-label="X" data-org-href="x_url" hidden><svg width="16" height="16" viewBox="0 0 20 20" fill="currentColor"><path d="M15.3 2h2.8l-6.1 7 7.2 9.5h-5.6l-4.4-5.8L4 18.5H1.2l6.5-7.5L.8 2h5.8l4 5.3L15.3 2zm-1 14.8h1.55L5.3 3.6H3.65l10.65 13.2z"/></svg></a>
            <a href="https://wa.me/252907796952" aria-label="WhatsApp" data-org-wa="whatsapp"><svg width="18" height="18" viewBox="0 0 20 20" fill="currentColor"><path d="M10 2a8 8 0 00-6.9 12l-1 3.6 3.7-1A8 8 0 1010 2zm0 1.5a6.5 6.5 0 015.5 10l.2.3-.6 2.1-2.2-.6-.3.2A6.5 6.5 0 1110 3.5zm-2.9 3c-.15 0-.4.06-.6.3-.2.24-.78.76-.78 1.86s.8 2.16.92 2.3c.12.16 1.56 2.5 3.86 3.4 1.9.76 2.3.6 2.7.56.4-.04 1.3-.53 1.5-1.05.18-.5.18-.95.13-1.04-.06-.1-.22-.16-.46-.28-.24-.12-1.4-.7-1.6-.78-.22-.08-.38-.12-.54.12-.16.24-.62.78-.76.94-.14.16-.28.18-.52.06-.24-.12-1-.37-1.9-1.18-.7-.62-1.18-1.4-1.32-1.64-.14-.24-.01-.36.1-.48.1-.1.24-.28.36-.42.12-.14.16-.24.24-.4.08-.16.04-.3-.02-.42-.06-.12-.54-1.3-.74-1.78-.18-.44-.36-.38-.5-.4h-.42z"/></svg></a>
          </div>
        </div>

        <div class="sf-col">
          <h2>Ururka</h2>
          <a href="annaga.html">Annaga</a>
          <a href="annaga.html#habkayaga">Habkayaga</a>
          <a href="annaga.html#caaqilada">Caaqilada &amp; Guddiga</a>
          <a href="annaga.html#saamaynta">Saamaynta</a>
          <a href="wararka.html">Wararka</a>
        </div>

        <div class="sf-col">
          <h2>Shaqada</h2>
          <a href="barnaamijyada.html">Barnaamijyada</a>
          <a href="barnaamijyada.html#nabad">Nabad &amp; Wadatashi</a>
          <a href="diiwaanka-ceelasha.html">Diiwaanka Ceelasha</a>
          <a href="ololeyaasha.html">Lacagta &amp; Ololeyaasha</a>
          <a href="xisaabtanka.html">Sida aan u xisaabtanno</a>
          <a href="caawimaad.html">Codso caawimaad</a>
        </div>

        <div class="sf-col">
          <h2>Nala soo xiriir</h2>
          <div class="sf-contact">
            <div>${svg('<path d="M10 17.5s-5.5-4.2-5.5-9a5.5 5.5 0 0 1 11 0c0 4.8-5.5 9-5.5 9Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><circle cx="10" cy="8.4" r="2.1" stroke="currentColor" stroke-width="1.5"/>')}<span data-org-text="address">Buurtinle, Gobolka Nugaal, Soomaaliya</span></div>
            <div data-org-row="contact_name" hidden>${svg(ICON.people)}<span data-org-text="contact_name"></span></div>
            <div>${svg('<path d="M4.5 4.5h2.6l1.3 3.4-1.7 1.3a10 10 0 0 0 4.6 4.6l1.3-1.7 3.4 1.3v2.6a.9.9 0 0 1-.9.9A13 13 0 0 1 3.6 5.4a.9.9 0 0 1 .9-.9Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>')}<a href="tel:+252907796952" data-org-tel="phone">+252 90 779 6952</a></div>
            <div data-org-row="email" hidden>${svg(ICON.mail)}<a href="#" data-org-mail="email"></a></div>
          </div>
          <a class="sh-btn sh-cta" href="taageer.html" style="margin-top:20px">Deeq bixi</a>
        </div>
      </div>

      <form class="sf-news" action="raac.html" method="get">
        <div class="sf-news-t">
          <b>Hel warka ololayaasha</b>
          <span>Email kooban marka ceel la qodo, gargaar la qaybiyo ama warbixin la daabaco. Ma jiro spam — mar kasta waad joojin kartaa.</span>
        </div>
        <div class="sf-news-f">
          <label class="sr-only" for="sfNewsEmail">Iimaylkaaga</label>
          <input id="sfNewsEmail" type="email" name="email" inputmode="email" autocomplete="email" placeholder="Iimaylkaaga" required maxlength="254">
          <button type="submit">La soco</button>
        </div>
      </form>

      <div class="sf-bottom">
        <span>&copy; ${year} Fiqi Group. Dhammaan xuquuqaha way xifdisan yihiin.</span>
        <nav aria-label="Qaanuunno">
          <a href="siyaasadda.html">Asturnaanta</a>
          <a href="siyaasadda.html#ilaalinta">Ilaalinta caruurta</a>
          <a href="siyaasadda.html#cabasho">Cabasho gudbi</a>
          <a href="soo-gal.html">Soo gal</a>
        </nav>
      </div>
    </div>
  </footer>`;
}

/* ------------------------------------------------------------- behaviour */

function mount() {
  const h = document.querySelector('[data-site-header]');
  const f = document.querySelector('[data-site-footer]');
  if (h) h.outerHTML = header();
  if (f) f.outerHTML = footer();
  document.body.classList.add('has-chrome');

  // Offline support for weak connections (see sw.js). Production only.
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
  }

  const bar = document.getElementById('siteHeader');
  if (bar) {
    const onScroll = () => bar.classList.toggle('is-stuck', window.scrollY > 6);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
  }

  // Desktop dropdowns: click to open, so it works on touch laptops too.
  const items = [...document.querySelectorAll('.sh-item[data-group]')];
  const closeAll = (except) => items.forEach((it) => {
    if (it === except) return;
    it.classList.remove('is-open');
    it.querySelector('.sh-link')?.setAttribute('aria-expanded', 'false');
  });

  for (const it of items) {
    const btn = it.querySelector('.sh-link');
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const open = it.classList.toggle('is-open');
      btn.setAttribute('aria-expanded', String(open));
      closeAll(it);
    });
    it.addEventListener('mouseenter', () => { if (matchMedia('(hover: hover)').matches) { closeAll(it); it.classList.add('is-open'); btn.setAttribute('aria-expanded', 'true'); } });
    it.addEventListener('mouseleave', () => { if (matchMedia('(hover: hover)').matches) { it.classList.remove('is-open'); btn.setAttribute('aria-expanded', 'false'); } });
  }
  document.addEventListener('click', () => closeAll());
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeAll(); closeDrawer(); } });

  // Mobile drawer
  const burger = document.getElementById('shBurger');
  const drawer = document.getElementById('shDrawer');

  function openDrawer() {
    drawer.hidden = false;
    burger.setAttribute('aria-expanded', 'true');
    document.getElementById('shBurgerLabel').textContent = 'Xir';
    document.body.classList.add('nav-open');
  }
  function closeDrawer() {
    if (!drawer || drawer.hidden) return;
    drawer.hidden = true;
    burger.setAttribute('aria-expanded', 'false');
    const lb = document.getElementById('shBurgerLabel'); if (lb) lb.textContent = 'Liiska';
    document.body.classList.remove('nav-open');
  }
  burger?.addEventListener('click', () => (drawer.hidden ? openDrawer() : closeDrawer()));

  for (const g of document.querySelectorAll('.sh-d-group')) {
    const btn = g.querySelector('button');
    const sub = g.querySelector('.sh-d-sub');
    btn.addEventListener('click', () => {
      const open = g.classList.toggle('is-open');
      sub.hidden = !open;
      btn.setAttribute('aria-expanded', String(open));
    });
    // Open the group that contains the current page.
    if (sub.querySelector('[aria-current="page"]')) btn.click();
  }

  // A resize past the breakpoint should not leave the drawer stuck open.
  matchMedia('(min-width: 1081px)').addEventListener('change', (e) => { if (e.matches) closeDrawer(); });
}

function loadOrg() {
  // Footer contact details and social links come from the settings an
  // administrator edits in the portal, not from this file.
  const m = document.createElement('script');
  m.type = 'module';
  m.src = 'js/org.js';
  document.body.append(m);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { mount(); loadOrg(); });
else { mount(); loadOrg(); }
