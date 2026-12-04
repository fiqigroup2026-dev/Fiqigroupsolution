/**
 * GPS position → country code, worked out on the phone from the outlines in
 * assets/geo/countries.json (built by scripts/build-country-shapes.mjs at the
 * repository root). The position never leaves the phone. The website has the
 * same logic in js/geo.js — keep the two in step.
 *
 * Returns a served country's code ('SO', 'KE', …), or null for anywhere else.
 */
type Ring = number[];          // flat [lon, lat, lon, lat, …]
type Polygon = Ring[];         // outer ring + holes
export type Shapes = {
  v: number;
  served: Record<string, { bbox: [number, number, number, number]; polys: Polygon[] }>;
  other: Polygon[];
};

/** Even–odd ray casting over every ring of one polygon (holes included). */
function inPolygon(rings: Polygon, x: number, y: number) {
  let inside = false;
  for (const r of rings) {
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
      const xi = r[i], yi = r[i + 1], xj = r[j], yj = r[j + 1];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

const inBox = (b: number[], x: number, y: number, pad = 0) => x >= b[0] - pad && x <= b[2] + pad && y >= b[1] - pad && y <= b[3] + pad;

/** Kilometres between two points (equirectangular — plenty for "near the coast"). */
function km(x1: number, y1: number, x2: number, y2: number) {
  const k = Math.cos(((y1 + y2) / 2) * Math.PI / 180);
  return Math.hypot((x2 - x1) * k, y2 - y1) * 111.32;
}

function nearest(polys: Polygon[], x: number, y: number) {
  let best = Infinity;
  for (const p of polys) for (const r of p) for (let i = 0; i < r.length; i += 2) {
    const d = km(x, y, r[i], r[i + 1]);
    if (d < best) best = d;
  }
  return best;
}

export function countryAt(shapes: Shapes, lat: number, lon: number): string | null {
  const x = lon, y = lat;
  // 1. Inside a served country (detailed outlines win over rough ones).
  for (const [code, c] of Object.entries(shapes.served)) {
    if (inBox(c.bbox, x, y) && c.polys.some((p) => inPolygon(p, x, y))) return code;
  }
  // 2. Inside any other country.
  if (shapes.other.some((p) => inPolygon(p, x, y))) return null;
  // 3. On the coast or a small island the outlines skip: the nearest country within 30 km.
  let code: string | null = null;
  let best = 30;
  for (const [k, c] of Object.entries(shapes.served)) {
    if (!inBox(c.bbox, x, y, 0.5)) continue;
    const d = nearest(c.polys, x, y);
    if (d < best) { best = d; code = k; }
  }
  if (code && nearest(shapes.other, x, y) < best) return null;
  return code;
}
