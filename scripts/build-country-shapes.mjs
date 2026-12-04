/**
 * Builds the small country outlines the site and the app use to turn a GPS
 * position into a country — on the device, so the position never leaves it.
 *
 *   node scripts/build-country-shapes.mjs <ne_10m_admin_0_countries.geojson> <ne_50m_admin_0_countries.geojson>
 *
 * Source: Natural Earth admin-0 countries (public domain),
 * https://github.com/nvkelso/natural-earth-vector/tree/master/geojson
 *
 * Writes assets/geo/countries.json (website) and mobile/assets/geo/countries.json (app).
 *
 * Detail where it matters: the Horn of Africa from the 1:10m data (border
 * towns such as Dolow, Mandera and Wajaale), the other served countries from
 * 1:50m, and every other country as a rough outline, only so that a position
 * there is "another country" rather than the nearest served one. Somaliland
 * is counted as Somalia. Re-run after adding a country to SERVED (and to
 * public.countries).
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

/** Natural Earth ADM0_A3 → our ISO code. */
const SERVED = {
  SOM: 'SO', SOL: 'SO', DJI: 'DJ', ETH: 'ET', KEN: 'KE', UGA: 'UG',
  ARE: 'AE', SAU: 'SA', QAT: 'QA', TUR: 'TR',
  GBR: 'GB', SWE: 'SE', NOR: 'NO', DNK: 'DK', FIN: 'FI', NLD: 'NL', DEU: 'DE',
  USA: 'US', CAN: 'CA', AUS: 'AU',
};
const FINE = new Set(['SOM', 'SOL', 'DJI', 'ETH', 'KEN']);   // from 1:10m
const TOL = { fine: 0, served: 0.02, other: 0.12 };          // degrees (as drawn, ~2 km, ~13 km)
const DEC = { fine: 4, served: 2, other: 1 };                // decimals kept (~10 m, ~1 km, ~11 km)
const MIN_AREA = { fine: 0, served: 0.05, other: 0.25 };     // drop small islands (deg², ~500 km² at the equator)

const [, , in10, in50] = process.argv;
if (!in10 || !in50) {
  console.error('usage: node scripts/build-country-shapes.mjs <ne_10m.geojson> <ne_50m.geojson>');
  process.exit(1);
}
const ne10 = JSON.parse(readFileSync(in10, 'utf8'));
const ne50 = JSON.parse(readFileSync(in50, 'utf8'));

/** Douglas–Peucker on one ring of [lon, lat]. */
function simplify(ring, tol) {
  if (ring.length <= 4) return ring;
  const keep = new Uint8Array(ring.length);
  keep[0] = keep[ring.length - 1] = 1;
  const stack = [[0, ring.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = ring[a]; const [bx, by] = ring[b];
    const dx = bx - ax; const dy = by - ay; const len = Math.hypot(dx, dy);
    let best = -1; let far = 0;
    for (let i = a + 1; i < b; i++) {
      // A closed ring starts and ends on the same point: measure from that point.
      const d = len < 1e-12
        ? Math.hypot(ring[i][0] - ax, ring[i][1] - ay)
        : Math.abs(dy * ring[i][0] - dx * ring[i][1] + bx * ay - by * ax) / len;
      if (d > far) { far = d; best = i; }
    }
    if (far > tol && best > 0) { keep[best] = 1; stack.push([a, best], [best, b]); }
  }
  return ring.filter((_, i) => keep[i]);
}

const area = (r) => { let s = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += (r[j][0] + r[i][0]) * (r[j][1] - r[i][1]); return Math.abs(s / 2); };

/** One polygon (outer ring + holes) → flat rings of quantised numbers, or null if it vanishes. */
function pack(poly, level) {
  const f = 10 ** DEC[level];
  const rings = [];
  for (let k = 0; k < poly.length; k++) {
    if (k === 0 && area(poly[0]) < MIN_AREA[level]) return null;
    const s = simplify(poly[k], TOL[level]);
    const flat = [];
    let px = null; let py = null;
    for (const [x, y] of s) {
      const qx = Math.round(x * f) / f; const qy = Math.round(y * f) / f;
      if (qx === px && qy === py) continue;
      flat.push(qx, qy); px = qx; py = qy;
    }
    if (flat.length >= 8) rings.push(flat);
    else if (k === 0) return null;
  }
  return rings.length ? rings : null;
}

const polysOf = (g) => (g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []);
const bboxOf = (polys) => {
  let x0 = 180, y0 = 90, x1 = -180, y1 = -90;
  for (const p of polys) for (let i = 0; i < p[0].length; i += 2) {
    x0 = Math.min(x0, p[0][i]); x1 = Math.max(x1, p[0][i]); y0 = Math.min(y0, p[0][i + 1]); y1 = Math.max(y1, p[0][i + 1]);
  }
  return [x0, y0, x1, y1];
};

const out = { v: 1, source: 'Natural Earth admin-0 countries, public domain (naturalearthdata.com)', served: {}, other: [] };
const add = (code, polys) => {
  const c = (out.served[code] ||= { bbox: null, polys: [] });
  c.polys.push(...polys);
};

for (const f of ne10.features) {
  const a = f.properties.ADM0_A3;
  if (!FINE.has(a)) continue;
  add(SERVED[a], polysOf(f.geometry).map((p) => pack(p, 'fine')).filter(Boolean));
}
for (const f of ne50.features) {
  const a = f.properties.ADM0_A3;
  if (FINE.has(a)) continue;
  if (SERVED[a]) add(SERVED[a], polysOf(f.geometry).map((p) => pack(p, 'served')).filter(Boolean));
  else if (a !== 'ATA') out.other.push(...polysOf(f.geometry).map((p) => pack(p, 'other')).filter(Boolean));
}
for (const c of Object.values(out.served)) c.bbox = bboxOf(c.polys);

const missing = [...new Set(Object.values(SERVED))].filter((c) => !out.served[c]?.polys.length);
if (missing.length) { console.error('missing countries:', missing.join(', ')); process.exit(1); }

const json = JSON.stringify(out);
for (const rel of ['assets/geo/countries.json', 'mobile/assets/geo/countries.json']) {
  const p = join(ROOT, rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, json);
}
const pts = (polys) => polys.reduce((s, p) => s + p.reduce((t, r) => t + r.length / 2, 0), 0);
console.log(`wrote ${(json.length / 1024).toFixed(0)} KB:`,
  Object.entries(out.served).map(([k, v]) => `${k} ${pts(v.polys)}`).join(', '), `| other ${pts(out.other)} points`);
