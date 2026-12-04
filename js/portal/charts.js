/**
 * Fiqi Group portal — charts.
 *
 * Built to a fixed spec rather than by taste:
 *   - columns <= 24px wide, 4px rounded data-end, square at the baseline
 *   - 2px lines, area as a ~10% wash, end-dot r=4 with a 2px surface ring
 *   - gridlines 1px, solid, recessive; one axis only
 *   - value labels only on the extreme and the latest point, never on all
 *   - every mark has a hover/focus tooltip and every chart a table view
 *   - text is always ink, never the series colour
 *
 * The fund palette below was run through the data-viz validator (light mode,
 * white surface): all hard checks pass, worst adjacent colour-blind
 * separation ΔE 9.8. The gold sits under 3:1 against white, which obliges
 * visible labels — the segmented bar always ships a legend with amounts.
 * The order is fixed and follows the fund, never its size.
 */
import { h } from './ui.js';

export const FUND_COLOR = { Guud: '#24895f', Sadaqo: '#c2902f', Zakada: '#2c6fae', Gaar: '#b4552b' };
export const FUND_ORDER = ['Guud', 'Sadaqo', 'Zakada', 'Gaar'];
const SERIES = '#3f6b5c';      // single-series marks: the eucalyptus step
const GRID = '#e9ece7';
const INK = '#17201b';
const INK_2 = '#45514a';
const MUTE = '#6d7871';
const SURFACE = '#ffffff';

const SVGNS = 'http://www.w3.org/2000/svg';
const s = (tag, attrs = {}) => {
  const n = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  return n;
};

/* ------------------------------------------------------------ numbers */

/** Axis ticks: full under 10,000, compact at or above. One style per axis. */
function tickFmt(max) {
  if (max >= 10000) return (v) => (v === 0 ? '0' : v >= 1e6 ? `${+(v / 1e6).toFixed(1)}M` : `${+(v / 1e3).toFixed(v % 1000 ? 1 : 0)}K`);
  return (v) => Math.round(v).toLocaleString('en-US');
}

/** A clean step: 1, 2, 2.5 or 5 times a power of ten, giving 3-5 ticks. */
function niceTicks(max) {
  if (max <= 0) return [0, 1];
  const raw = max / 4;
  const p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * p).find((x) => max / x <= 5) || 10 * p;
  const ticks = [];
  for (let v = 0; v <= max + step * 0.001; v += step) ticks.push(+v.toFixed(6));
  if (ticks[ticks.length - 1] < max) ticks.push(ticks[ticks.length - 1] + step);
  return ticks;
}

/** White or near-black text inside a fill, by the fill's luminance. */
/** Ink or white, whichever reads better on this colour; `ok` when it reaches 4.5:1. */
function contrastOn(hex) {
  const lum = (x) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(x.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const L = lum(hex);
  const white = 1.05 / (L + 0.05), ink = (L + 0.05) / (lum(INK) + 0.05);
  return white >= ink ? { color: '#ffffff', ok: white >= 4.5 } : { color: INK, ok: ink >= 4.5 };
}
const textOn = (hex) => contrastOn(hex).color;

/* ------------------------------------------------------------- tooltip */

function tooltipFor(host) {
  const tip = h('div', { class: 'viz-tip', role: 'status', 'aria-live': 'polite', hidden: true });
  host.append(tip);
  return {
    show(x, y, lines) {
      tip.replaceChildren(...lines.map((l, i) => h(i ? 'span' : 'b', { text: l })));
      tip.hidden = false;
      const w = tip.offsetWidth;
      const max = host.clientWidth - w - 4;
      tip.style.left = `${Math.max(4, Math.min(max, x - w / 2))}px`;
      tip.style.top = `${Math.max(0, y - tip.offsetHeight - 10)}px`;
    },
    hide() { tip.hidden = true; },
  };
}

/** Every chart ships its numbers as a table too. */
function tableView(caption, head, rows) {
  return h('details', { class: 'viz-table' },
    h('summary', { text: 'Eeg tirooyinka (jadwal)' }),
    h('table', {},
      h('caption', { text: caption }),
      h('thead', {}, h('tr', {}, head.map((x) => h('th', { text: x })))),
      h('tbody', {}, rows.map((r) => h('tr', {}, r.map((x) => h('td', { text: x })))))));
}

/** Draw once laid out, and again whenever the card changes width. */
function responsive(host, draw) {
  let last = 0;
  const ro = new ResizeObserver(() => {
    const w = Math.floor(host.clientWidth);
    if (w && w !== last) { last = w; draw(w); }
  });
  ro.observe(host);
}

/* ======================================================= column chart == */

/**
 * columns({ title, data: [{ label, value, sub }], money, height })
 * One series, so no legend: the panel title names it.
 */
export function columns({ title, data, money, height = 220, empty }) {
  const wrap = h('div', { class: 'viz' });
  if (!data.length || data.every((d) => !d.value)) {
    wrap.append(h('div', { class: 'viz-empty', text: empty || 'Weli xog ma jirto.' }));
    return wrap;
  }
  const host = h('div', { class: 'viz-host', style: `height:${height}px` });
  wrap.append(host, tableView(title, ['Muddada', 'Qiimaha'], data.map((d) => [d.label, money(d.value)])));
  const tip = tooltipFor(host);

  responsive(host, (W) => {
    host.querySelector('svg')?.remove();
    const pad = { t: 22, r: 6, b: 26, l: 46 };
    const H = height;
    const iw = W - pad.l - pad.r;
    const ih = H - pad.t - pad.b;
    const max = Math.max(...data.map((d) => d.value));
    const ticks = niceTicks(max);
    const top = ticks[ticks.length - 1];
    const fmt = tickFmt(top);
    const y = (v) => pad.t + ih - (v / top) * ih;
    const band = iw / data.length;
    const bw = Math.min(24, band * 0.62);

    const svg = s('svg', { width: W, height: H, role: 'img', 'aria-label': title });
    for (const t of ticks) {
      svg.append(s('line', { x1: pad.l, x2: W - pad.r, y1: y(t), y2: y(t), stroke: GRID, 'stroke-width': 1, 'shape-rendering': 'crispEdges' }));
      const lab = s('text', { x: pad.l - 8, y: y(t) + 4, 'text-anchor': 'end', fill: MUTE, 'font-size': 11 });
      lab.textContent = fmt(t);
      svg.append(lab);
    }

    const iMax = data.findIndex((d) => d.value === max);
    const iLast = data.length - 1;
    const every = Math.ceil(data.length / Math.max(1, Math.floor(iw / 46)));

    data.forEach((d, i) => {
      const cx = pad.l + band * i + band / 2;
      const x0 = cx - bw / 2;
      const yv = y(d.value);
      const hgt = pad.t + ih - yv;
      const g = s('g', { tabindex: 0, role: 'img', 'aria-label': `${d.label}: ${money(d.value)}`, class: 'viz-mark' });
      // hit target: the whole band, taller than the mark
      g.append(s('rect', { x: pad.l + band * i, y: pad.t, width: band, height: ih, fill: 'transparent' }));
      if (hgt > 0.5) {
        const r = Math.min(4, bw / 2, hgt);
        g.append(s('path', {
          d: `M${x0},${pad.t + ih} V${yv + r} Q${x0},${yv} ${x0 + r},${yv} H${x0 + bw - r} Q${x0 + bw},${yv} ${x0 + bw},${yv + r} V${pad.t + ih} Z`,
          fill: SERIES,
        }));
      }
      if ((i === iMax || i === iLast) && d.value) {
        const v = s('text', { x: cx, y: yv - 7, 'text-anchor': 'middle', fill: INK, 'font-size': 11.5, 'font-weight': 600 });
        v.textContent = fmt(d.value);
        g.append(v);
      }
      if (i % every === 0 || i === iLast) {
        const xl = s('text', { x: cx, y: H - 8, 'text-anchor': 'middle', fill: MUTE, 'font-size': 11 });
        xl.textContent = d.label;
        svg.append(xl);
      }
      const on = () => tip.show(cx, yv, [d.label, money(d.value), d.sub].filter(Boolean));
      g.addEventListener('mouseenter', on);
      g.addEventListener('focus', on);
      g.addEventListener('mouseleave', () => tip.hide());
      g.addEventListener('blur', () => tip.hide());
      svg.append(g);
    });
    svg.append(s('line', { x1: pad.l, x2: W - pad.r, y1: pad.t + ih, y2: pad.t + ih, stroke: '#d9ddd6', 'stroke-width': 1, 'shape-rendering': 'crispEdges' }));
    host.prepend(svg);
  });
  return wrap;
}

/* ==================================================== segmented bar == */

/**
 * segmented({ parts: [{ name, value, color }], money, thin })
 * One whole split into parts. Tall: 28px, share printed inside where it
 * fits. Thin: 8px, no text, for use beside a list that already gives amounts.
 */
export function segmented({ title, parts, money, thin = false, empty }) {
  const live = parts.filter((p) => p.value > 0);
  const total = live.reduce((t, p) => t + p.value, 0);
  const wrap = h('div', { class: 'viz' });
  if (!total) { wrap.append(h('div', { class: 'viz-empty', text: empty || 'Weli xog ma jirto.' })); return wrap; }

  const host = h('div', { class: 'viz-host' });
  const bar = h('div', { class: thin ? 'seg-bar seg-thin' : 'seg-bar', role: 'img', 'aria-label': `${title}: ${live.map((p) => `${p.name} ${money(p.value)} (${Math.round(p.value / total * 100)}%)`).join(', ')}` });
  const tip = tooltipFor(host);
  for (const p of live) {
    const share = p.value / total;
    const block = h('div', {
      class: 'seg-part', tabindex: 0,
      style: `flex:${share} 1 0;background:${p.color};color:${textOn(p.color)}`,
      'aria-label': `${p.name}: ${money(p.value)}, ${Math.round(share * 100)}%`,
    });
    if (!thin) block.append(h('span', { class: contrastOn(p.color).ok ? null : 'chip', text: `${Math.round(share * 100)}%` }));
    const on = () => {
      const r = block.getBoundingClientRect();
      const hr = host.getBoundingClientRect();
      tip.show(r.left - hr.left + r.width / 2, r.top - hr.top, [p.name, money(p.value), `${Math.round(share * 100)}% wadarta`]);
    };
    block.addEventListener('mouseenter', on);
    block.addEventListener('focus', on);
    block.addEventListener('mouseleave', () => tip.hide());
    block.addEventListener('blur', () => tip.hide());
    bar.append(block);
  }
  host.append(bar);

  // A share that doesn't fit its block is not printed; it stays in the
  // tooltip, the legend amount and the table view. Measured, not guessed.
  if (!thin) {
    requestAnimationFrame(() => requestAnimationFrame(() => {
      for (const b of bar.children) {
        const t = b.firstChild;
        if (t && t.offsetWidth + 16 > b.clientWidth) t.hidden = true;
      }
    }));
  }

  const legend = h('ul', { class: 'viz-legend' }, live.map((p) =>
    h('li', {}, h('i', { style: `background:${p.color}` }), h('span', { text: p.name }), h('b', { text: money(p.value) }))));
  wrap.append(host, legend, tableView(title, ['Qaybta', 'Qiimaha', 'Boqolley'],
    live.map((p) => [p.name, money(p.value), `${(p.value / total * 100).toFixed(1)}%`])));
  return wrap;
}

/* ========================================================= area chart == */

/**
 * area({ title, points: [{ date, value }], goal, money, height })
 * Cumulative money over time, one series, with the goal as a labelled
 * reference line. Crosshair + tooltip on hover.
 */
export function area({ title, points, goal, money, height = 240, empty }) {
  const wrap = h('div', { class: 'viz' });
  if (points.length < 1 || points.every((p) => !p.value)) {
    wrap.append(h('div', { class: 'viz-empty', text: empty || 'Weli xog ma jirto.' }));
    return wrap;
  }
  const host = h('div', { class: 'viz-host', style: `height:${height}px` });
  wrap.append(host, tableView(title, ['Taariikh', 'Wadarta'], points.map((p) => [p.label, money(p.value)])));
  const tip = tooltipFor(host);

  responsive(host, (W) => {
    host.querySelector('svg')?.remove();
    const pad = { t: 24, r: 64, b: 26, l: 50 };
    const H = height;
    const iw = W - pad.l - pad.r;
    const ih = H - pad.t - pad.b;
    const maxV = Math.max(goal || 0, ...points.map((p) => p.value));
    const ticks = niceTicks(maxV * 1.05);
    const top = ticks[ticks.length - 1];
    const fmt = tickFmt(top);
    const t0 = points[0].t;
    const t1 = points[points.length - 1].t;
    const span = Math.max(1, t1 - t0);
    const x = (t) => pad.l + ((t - t0) / span) * iw;
    const y = (v) => pad.t + ih - (v / top) * ih;

    const svg = s('svg', { width: W, height: H, role: 'img', 'aria-label': title });
    for (const t of ticks) {
      svg.append(s('line', { x1: pad.l, x2: pad.l + iw, y1: y(t), y2: y(t), stroke: GRID, 'stroke-width': 1, 'shape-rendering': 'crispEdges' }));
      const lab = s('text', { x: pad.l - 8, y: y(t) + 4, 'text-anchor': 'end', fill: MUTE, 'font-size': 11 });
      lab.textContent = fmt(t);
      svg.append(lab);
    }
    if (goal) {
      svg.append(s('line', { x1: pad.l, x2: pad.l + iw, y1: y(goal), y2: y(goal), stroke: INK_2, 'stroke-width': 1, opacity: 0.55, 'shape-rendering': 'crispEdges' }));
      const gl = s('text', { x: pad.l + iw + 6, y: y(goal) + 4, fill: INK_2, 'font-size': 11, 'font-weight': 600 });
      gl.textContent = `Yool ${fmt(goal)}`;
      svg.append(gl);
    }

    // step-after line: the total only changes when money arrives
    let d = `M${x(points[0].t)},${y(points[0].value)}`;
    for (let i = 1; i < points.length; i++) d += ` H${x(points[i].t)} V${y(points[i].value)}`;
    const base = pad.t + ih;
    svg.append(s('path', { d: `${d} V${base} H${x(points[0].t)} Z`, fill: SERIES, opacity: 0.1 }));
    svg.append(s('path', { d, fill: 'none', stroke: SERIES, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));

    const last = points[points.length - 1];
    svg.append(s('circle', { cx: x(last.t), cy: y(last.value), r: 4, fill: SERIES, stroke: SURFACE, 'stroke-width': 2 }));
    const endLab = s('text', { x: x(last.t) + 8, y: y(last.value) + 4, fill: INK, 'font-size': 12, 'font-weight': 600 });
    endLab.textContent = fmt(last.value);
    if (!goal || Math.abs(y(goal) - y(last.value)) > 14) svg.append(endLab);

    // first and last dates on the x axis
    for (const [p, anchor] of [[points[0], 'start'], [last, 'end']]) {
      const xl = s('text', { x: x(p.t), y: H - 8, 'text-anchor': anchor, fill: MUTE, 'font-size': 11 });
      xl.textContent = p.label;
      svg.append(xl);
    }

    // crosshair + tooltip
    const cross = s('line', { y1: pad.t, y2: base, stroke: INK_2, 'stroke-width': 1, opacity: 0, 'shape-rendering': 'crispEdges' });
    const dot = s('circle', { r: 4, fill: SERIES, stroke: SURFACE, 'stroke-width': 2, opacity: 0 });
    svg.append(cross, dot);
    const hit = s('rect', { x: pad.l, y: pad.t, width: iw, height: ih, fill: 'transparent', tabindex: 0, role: 'img', 'aria-label': `${title}. Isticmaal falaarta si aad u dhex marto.` });
    svg.append(hit);
    let idx = points.length - 1;
    const showAt = (i) => {
      idx = Math.max(0, Math.min(points.length - 1, i));
      const p = points[idx];
      cross.setAttribute('x1', x(p.t)); cross.setAttribute('x2', x(p.t)); cross.setAttribute('opacity', 0.35);
      dot.setAttribute('cx', x(p.t)); dot.setAttribute('cy', y(p.value)); dot.setAttribute('opacity', 1);
      tip.show(x(p.t), y(p.value), [p.label, money(p.value), p.sub].filter(Boolean));
    };
    const hide = () => { cross.setAttribute('opacity', 0); dot.setAttribute('opacity', 0); tip.hide(); };
    hit.addEventListener('mousemove', (e) => {
      const r = svg.getBoundingClientRect();
      const tx = t0 + ((e.clientX - r.left - pad.l) / iw) * span;
      let best = 0;
      points.forEach((p, i) => { if (Math.abs(p.t - tx) < Math.abs(points[best].t - tx)) best = i; });
      showAt(best);
    });
    hit.addEventListener('mouseleave', hide);
    hit.addEventListener('focus', () => showAt(idx));
    hit.addEventListener('blur', hide);
    hit.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft') { e.preventDefault(); showAt(idx - 1); }
      if (e.key === 'ArrowRight') { e.preventDefault(); showAt(idx + 1); }
    });
    host.prepend(svg);
  });
  return wrap;
}

/* ======================================================= paired columns == */

/**
 * paired({ title, data: [{ label, a, b }], names: [aName, bName], money })
 * Two series side by side per period (money in vs money out; new vs
 * returning donors). Two series, so a legend is always shown; the pair's
 * colours were validated together (Guud green + Sadaqo gold: CVD ΔE 9.8,
 * normal ΔE 19.7). The gold is under 3:1 on white, so this chart always
 * ships the legend, the tooltip and the table view. 2px surface gap
 * between the two bars of a pair.
 */
export const PAIR_COLOR = ['#24895f', '#c2902f'];

export function paired({ title, data, names, money, height = 240, empty, fmtValue }) {
  const wrap = h('div', { class: 'viz' });
  const val = fmtValue || money;
  if (!data.length || data.every((d) => !d.a && !d.b)) {
    wrap.append(h('div', { class: 'viz-empty', text: empty || 'Weli xog ma jirto.' }));
    return wrap;
  }
  const legend = h('div', { class: 'viz-keys', 'aria-hidden': 'true' },
    names.map((n, i) => h('span', {}, h('i', { style: `background:${PAIR_COLOR[i]}` }), n)));
  const host = h('div', { class: 'viz-host', style: `height:${height}px` });
  wrap.append(legend, host, tableView(title, ['Muddada', ...names], data.map((d) => [d.label, val(d.a), val(d.b)])));
  const tip = tooltipFor(host);

  responsive(host, (W) => {
    host.querySelector('svg')?.remove();
    const pad = { t: 18, r: 6, b: 26, l: 46 };
    const H = height;
    const iw = W - pad.l - pad.r;
    const ih = H - pad.t - pad.b;
    const max = Math.max(...data.map((d) => Math.max(d.a, d.b)));
    const ticks = niceTicks(max);
    const top = ticks[ticks.length - 1];
    const fmt = tickFmt(top);
    const y = (v) => pad.t + ih - (v / top) * ih;
    const band = iw / data.length;
    const bw = Math.min(18, (band * 0.7 - 2) / 2);

    const svg = s('svg', { width: W, height: H, role: 'img', 'aria-label': `${title}: ${names.join(' iyo ')}` });
    for (const t of ticks) {
      svg.append(s('line', { x1: pad.l, x2: W - pad.r, y1: y(t), y2: y(t), stroke: GRID, 'stroke-width': 1, 'shape-rendering': 'crispEdges' }));
      const lab = s('text', { x: pad.l - 8, y: y(t) + 4, 'text-anchor': 'end', fill: MUTE, 'font-size': 11 });
      lab.textContent = fmt(t);
      svg.append(lab);
    }
    const every = Math.ceil(data.length / Math.max(1, Math.floor(iw / 46)));
    const bar = (x0, v, color) => {
      const yv = y(v);
      const hgt = pad.t + ih - yv;
      if (hgt <= 0.5) return null;
      const r = Math.min(4, bw / 2, hgt);
      return s('path', { d: `M${x0},${pad.t + ih} V${yv + r} Q${x0},${yv} ${x0 + r},${yv} H${x0 + bw - r} Q${x0 + bw},${yv} ${x0 + bw},${yv + r} V${pad.t + ih} Z`, fill: color });
    };
    data.forEach((d, i) => {
      const cx = pad.l + band * i + band / 2;
      const g = s('g', { tabindex: 0, role: 'img', class: 'viz-mark', 'aria-label': `${d.label}: ${names[0]} ${val(d.a)}, ${names[1]} ${val(d.b)}` });
      g.append(s('rect', { x: pad.l + band * i, y: pad.t, width: band, height: ih, fill: 'transparent' }));
      const a = bar(cx - bw - 1, d.a, PAIR_COLOR[0]);
      const b = bar(cx + 1, d.b, PAIR_COLOR[1]);
      if (a) g.append(a);
      if (b) g.append(b);
      if (i % every === 0 || i === data.length - 1) {
        const xl = s('text', { x: cx, y: H - 8, 'text-anchor': 'middle', fill: MUTE, 'font-size': 11 });
        xl.textContent = d.label;
        svg.append(xl);
      }
      const on = () => tip.show(cx, y(Math.max(d.a, d.b)), [d.label, `${names[0]}: ${val(d.a)}`, `${names[1]}: ${val(d.b)}`, d.sub].filter(Boolean));
      g.addEventListener('mouseenter', on);
      g.addEventListener('focus', on);
      g.addEventListener('mouseleave', () => tip.hide());
      g.addEventListener('blur', () => tip.hide());
      svg.append(g);
    });
    svg.append(s('line', { x1: pad.l, x2: W - pad.r, y1: pad.t + ih, y2: pad.t + ih, stroke: '#d9ddd6', 'stroke-width': 1, 'shape-rendering': 'crispEdges' }));
    host.prepend(svg);
  });
  return wrap;
}

/* ================================================== ranked bar list == */

/**
 * hbars({ title, data: [{ label, value, sub }], money, max })
 * A ranked list: label, a thin single-hue bar, and the value as text.
 * Rows are already labelled, so values are printed for every row here — it
 * is a table with a bar, not a plot of points.
 */
export function hbars({ title, data, money, empty, limit = 8 }) {
  const wrap = h('div', { class: 'viz' });
  const rows = data.filter((d) => d.value > 0).sort((a, b) => b.value - a.value).slice(0, limit);
  if (!rows.length) { wrap.append(h('div', { class: 'viz-empty', text: empty || 'Weli xog ma jirto.' })); return wrap; }
  const max = rows[0].value;
  const total = data.reduce((t, d) => t + Math.max(0, d.value), 0);
  wrap.append(h('ol', { class: 'hb', 'aria-label': title }, rows.map((d) =>
    h('li', { class: 'hb-row', tabindex: 0, title: `${d.label}: ${money(d.value)}${total ? ` (${Math.round((d.value / total) * 100)}%)` : ''}` },
      h('span', { class: 'hb-l' }, h('b', { text: d.label }), d.sub ? h('small', { text: d.sub }) : null),
      h('span', { class: 'hb-v', text: money(d.value) }),
      h('span', { class: 'hb-track', 'aria-hidden': 'true' }, h('i', { style: `width:${Math.max(1.5, (d.value / max) * 100)}%` })),
      h('span', { class: 'hb-p', text: total ? `${Math.round((d.value / total) * 100)}%` : '' })))),
    tableView(title, ['', 'Qiimaha', 'Saamiga'], rows.map((d) => [d.label, money(d.value), total ? `${((d.value / total) * 100).toFixed(1)}%` : '—'])));
  return wrap;
}
