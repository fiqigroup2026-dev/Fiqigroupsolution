/**
 * GPS → country on real places: border towns, coasts, islands, neighbours we
 * don't serve. Run after rebuilding the outlines:  npm run test:geo
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
const root = process.argv[2] || fileURLToPath(new URL('..', import.meta.url)).replace(/[\/]$/, '');
const { countryAt } = await import(pathToFileURL(root + '/js/geo.js'));
const shapes = JSON.parse(readFileSync(root + '/assets/geo/countries.json', 'utf8'));
const C = [
  ['Muqdisho', 2.0469, 45.3182, 'SO'], ['Hargeysa', 9.5600, 44.0650, 'SO'], ['Garoowe', 8.4054, 48.4845, 'SO'],
  ['Buurtinle', 7.85, 48.73, 'SO'], ['Boosaaso (coast)', 11.2842, 49.1816, 'SO'], ['Kismaayo (coast)', -0.3582, 42.5454, 'SO'],
  ['Berbera (coast)', 10.4396, 45.0143, 'SO'], ['Dolow SO', 4.1633, 42.0786, 'SO'], ['Bulo Hawo SO', 3.85, 41.87, 'SO'],
  ['Mandera KE', 3.9373, 41.8569, 'KE'], ['Tog Wajaale SO', 9.6, 43.34, 'SO'], ['Jigjiga ET', 9.35, 42.8, 'ET'],
  ['Dire Dawa ET', 9.6009, 41.8501, 'ET'], ['Addis Ababa', 9.03, 38.74, 'ET'], ['Djibouti city', 11.5721, 43.1456, 'DJ'],
  ['Nairobi', -1.2921, 36.8219, 'KE'], ['Eastleigh', -1.2741, 36.8509, 'KE'], ['Mombasa (island)', -4.0435, 39.6682, 'KE'],
  ['Garissa', -0.4532, 39.6461, 'KE'], ['Dadaab', 0.0533, 40.3086, 'KE'], ['Kampala', 0.3476, 32.5825, 'UG'],
  ['Dubai', 25.2048, 55.2708, 'AE'], ['Abu Dhabi', 24.4539, 54.3773, 'AE'], ['Riyadh', 24.7136, 46.6753, 'SA'], ['Jeddah', 21.4858, 39.1925, 'SA'],
  ['Doha', 25.2854, 51.531, 'QA'], ['Istanbul', 41.0082, 28.9784, 'TR'], ['Ankara', 39.93, 32.85, 'TR'],
  ['London', 51.5074, -0.1278, 'GB'], ['Bristol', 51.4545, -2.5879, 'GB'], ['Cardiff', 51.4816, -3.1791, 'GB'], ['Leicester', 52.6369, -1.1398, 'GB'],
  ['Stockholm', 59.3293, 18.0686, 'SE'], ['Göteborg', 57.7089, 11.9746, 'SE'], ['Oslo', 59.9139, 10.7522, 'NO'], ['Bergen', 60.39, 5.32, 'NO'],
  ['Copenhagen', 55.6761, 12.5683, 'DK'], ['Aarhus', 56.1629, 10.2039, 'DK'], ['Helsinki', 60.1699, 24.9384, 'FI'],
  ['Amsterdam', 52.3676, 4.9041, 'NL'], ['Rotterdam', 51.9244, 4.4777, 'NL'], ['Berlin', 52.52, 13.405, 'DE'], ['Frankfurt', 50.1109, 8.6821, 'DE'],
  ['Minneapolis', 44.9778, -93.265, 'US'], ['Columbus', 39.9612, -82.9988, 'US'], ['Seattle', 47.6062, -122.3321, 'US'], ['Detroit', 42.3314, -83.0458, 'US'],
  ['San Diego', 32.7157, -117.1611, 'US'], ['Toronto', 43.6532, -79.3832, 'CA'], ['Ottawa', 45.4215, -75.6972, 'CA'], ['Edmonton', 53.5461, -113.4938, 'CA'],
  ['Windsor CA', 42.3149, -83.0364, 'CA'], ['Vancouver', 49.2827, -123.1207, 'CA'], ['Melbourne', -37.8136, 144.9631, 'AU'], ['Sydney', -33.8688, 151.2093, 'AU'],
  ['Dar es Salaam TZ', -6.7924, 39.2083, null], ['Arusha TZ', -3.3869, 36.683, null], ['Asmara ER', 15.3229, 38.9251, null],
  ['Aden YE', 12.7855, 45.0187, null], ['Cairo EG', 30.0444, 31.2357, null], ['Brussels BE', 50.8503, 4.3517, null],
  ['Paris FR', 48.8566, 2.3522, null], ['Dublin IE', 53.3498, -6.2603, null], ['Muscat OM', 23.588, 58.3829, null],
  ['Kuwait KW', 29.3759, 47.9774, null], ['Juba SS', 4.8594, 31.5713, null], ['Mid-Indian Ocean', -10, 70, null],
  ['Gulf of Aden sea', 12.5, 47.5, null], ['Bern CH', 46.948, 7.4474, null], ['Tijuana MX', 32.5149, -117.0382, null],
];
let bad = 0;
for (const [n, lat, lon, want] of C) { const got = countryAt(shapes, lat, lon); if (got !== want) { bad++; console.log('WRONG', n, 'got', got, 'want', want); } }
let t = Date.now(); for (let i = 0; i < 200; i++) countryAt(shapes, -1.29, 36.82); const tin = (Date.now() - t) / 200;
t = Date.now(); for (let i = 0; i < 50; i++) countryAt(shapes, 12.5, 47.5); const tsea = (Date.now() - t) / 50;
console.log(`${C.length - bad}/${C.length} places right; ${tin.toFixed(2)} ms inland, ${tsea.toFixed(2)} ms at sea`);
process.exit(bad ? 1 : 0);
