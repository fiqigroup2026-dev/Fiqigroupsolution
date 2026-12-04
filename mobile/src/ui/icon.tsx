/**
 * Line icons in the text colour — the same drawings as the website and the
 * portal (20×20 grid, 1.7 stroke). No filled or multi-colour icons.
 */
import { memo } from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

const P: Record<string, string> = {
  home: '<path d="M3.5 9 10 3.8 16.5 9"/><path d="M5 8v8.5h10V8"/><path d="M8.5 16.5v-4.5h3v4.5"/>',
  grid: '<rect x="3" y="3" width="6" height="6" rx="1.5"/><rect x="11" y="3" width="6" height="6" rx="1.5"/><rect x="3" y="11" width="6" height="6" rx="1.5"/><rect x="11" y="11" width="6" height="6" rx="1.5"/>',
  pulse: '<path d="M2.5 10h3l2-5 3 10 2-5h5"/>',
  flag: '<path d="M4.5 17V3.5M4.5 4h9l-1.8 3.2L13.5 10.5h-9"/>',
  heart: '<path d="M10 16.5s-6-3.8-6-8a3.4 3.4 0 0 1 6-2.2A3.4 3.4 0 0 1 16 8.5c0 4.2-6 8-6 8Z"/>',
  receipt: '<path d="M5 2.8h10v14.4l-2-1.3-1.7 1.3L10 15.9l-1.3 1.3L7 15.9l-2 1.3V2.8Z"/><path d="M7.5 6.5h5M7.5 9.5h5M7.5 12.5h3"/>',
  wallet: '<rect x="2.5" y="5" width="15" height="11" rx="2"/><path d="M2.5 8.5h15M13 12h2"/>',
  report: '<path d="M5 3h7.5L16 6.5V17H5V3Z"/><path d="M12 3v3.5h4M7.5 10.5h5M7.5 13.5h3.5"/>',
  people: '<circle cx="7.5" cy="7" r="2.7"/><path d="M2.8 16.5c0-2.6 2.1-4.4 4.7-4.4s4.7 1.8 4.7 4.4M13.5 4.5a2.7 2.7 0 0 1 0 5.2M17.2 16.3c0-2-.8-3.3-2.4-4"/>',
  water: '<path d="M10 2.8s5 5.5 5 9.1a5 5 0 1 1-10 0c0-3.6 5-9.1 5-9.1Z"/>',
  inbox: '<path d="M2.8 11 5 4h10l2.2 7v5H2.8v-5Z"/><path d="M2.8 11h4.4l1.3 2h3l1.3-2h4.4"/>',
  user: '<circle cx="10" cy="6.7" r="3"/><path d="M4 17c0-3.1 2.7-5.2 6-5.2s6 2.1 6 5.2"/>',
  gear: '<circle cx="10" cy="10" r="2.6"/><path d="M10 2.5v2M10 15.5v2M2.5 10h2M15.5 10h2M4.7 4.7l1.4 1.4M13.9 13.9l1.4 1.4M4.7 15.3l1.4-1.4M13.9 6.1l1.4-1.4"/>',
  help: '<circle cx="10" cy="10" r="7.3"/><path d="M7.9 7.8a2.1 2.1 0 1 1 3 1.9c-.6.3-.9.8-.9 1.4v.5M10 13.9v.2"/>',
  globe: '<circle cx="10" cy="10" r="7.3"/><path d="M2.7 10h14.6M10 2.7c3.8 4.4 3.8 10.2 0 14.6-3.8-4.4-3.8-10.2 0-14.6Z"/>',
  plus: '<path d="M10 4v12M4 10h12"/>',
  search: '<circle cx="8.7" cy="8.7" r="5.2"/><path d="m16.5 16.5-3.9-3.9"/>',
  close: '<path d="m5 5 10 10M15 5 5 15"/>',
  edit: '<path d="M12.6 3.7 16.3 7.4 7.2 16.5H3.5v-3.7l9.1-9.1Z"/>',
  check: '<path d="m4.5 10.3 3.6 3.6 7.4-7.6"/>',
  checkCircle: '<circle cx="10" cy="10" r="7.4"/><path d="m6.8 10.2 2.2 2.2 4.3-4.5"/>',
  x: '<path d="m5.5 5.5 9 9M14.5 5.5l-9 9"/>',
  link: '<path d="M8.5 11.5a3.2 3.2 0 0 0 4.6 0l2.5-2.5a3.2 3.2 0 0 0-4.6-4.6l-1 1"/><path d="M11.5 8.5a3.2 3.2 0 0 0-4.6 0L4.4 11a3.2 3.2 0 0 0 4.6 4.6l1-1"/>',
  ext: '<path d="M11 3.5h5.5V9M16.5 3.5 9 11M14 12.5v3.5a1 1 0 0 1-1 1H4.5a1 1 0 0 1-1-1V7.5a1 1 0 0 1 1-1H8"/>',
  chevron: '<path d="m7.5 4.5 5.5 5.5-5.5 5.5"/>',
  back: '<path d="m12.5 4.5-5.5 5.5 5.5 5.5"/>',
  arrow: '<path d="M4 10h11m0 0-4-4m4 4-4 4"/>',
  download: '<path d="M10 3v10m0 0-4-4m4 4 4-4M3.5 16.5h13"/>',
  send: '<path d="M17 3 3 9l6 2 2 6 6-14Z"/>',
  share: '<path d="M10 12.5V3m0 0L6.5 6.5M10 3l3.5 3.5"/><path d="M6 9.5H5a1.5 1.5 0 0 0-1.5 1.5v4.5A1.5 1.5 0 0 0 5 17h10a1.5 1.5 0 0 0 1.5-1.5V11A1.5 1.5 0 0 0 15 9.5h-1"/>',
  copy: '<rect x="7" y="7" width="9.5" height="9.5" rx="1.8"/><path d="M13 7V5a1.5 1.5 0 0 0-1.5-1.5h-6.5A1.5 1.5 0 0 0 3.5 5v6.5A1.5 1.5 0 0 0 5 13h2"/>',
  lock: '<rect x="4" y="9" width="12" height="8" rx="1.8"/><path d="M6.8 9V6.5a3.2 3.2 0 0 1 6.4 0V9"/>',
  shield: '<path d="M10 2.8 4 5v4.6c0 3.7 2.6 6.4 6 7.6 3.4-1.2 6-3.9 6-7.6V5l-6-2.2Z"/><path d="m7.4 10 1.8 1.8 3.5-3.6"/>',
  clock: '<circle cx="10" cy="10" r="7.3"/><path d="M10 6v4.3l2.8 1.7"/>',
  calendar: '<rect x="3" y="4.5" width="14" height="12.5" rx="2"/><path d="M3 8.5h14M7 2.8v3.2M13 2.8v3.2"/>',
  bank: '<path d="M3 8.2 10 4l7 4.2"/><path d="M4.5 8.5v6.5M8 8.5v6.5M12 8.5v6.5M15.5 8.5v6.5M3 16.5h14"/>',
  alert: '<path d="M10 3.2 17.6 16.4H2.4L10 3.2z"/><path d="M10 8.2v3.6M10 14.1v.1"/>',
  chart: '<path d="M3.5 16.5h13"/><path d="M6 13.5V9.5M10 13.5V5.5M14 13.5V8"/>',
  phone: '<path d="M4.5 4.5h2.6l1.3 3.4-1.7 1.3a10 10 0 0 0 4.6 4.6l1.3-1.7 3.4 1.3v2.6a.9.9 0 0 1-.9.9A13 13 0 0 1 3.6 5.4a.9.9 0 0 1 .9-.9Z"/>',
  phoneOff: '<path d="M3 11.6c3.9-3.5 10.1-3.5 14 0l-1.6 2.3-3-1.1v-2a8.6 8.6 0 0 0-4.8 0v2l-3 1.1L3 11.6Z"/>',
  video: '<rect x="2.5" y="5.5" width="10.5" height="9" rx="2"/><path d="m13 9 4.5-2.5v7L13 11"/>',
  videoOff: '<rect x="2.5" y="5.5" width="10.5" height="9" rx="2"/><path d="m13 9 4.5-2.5v7L13 11M3 3l14 14"/>',
  mic: '<rect x="7.5" y="2.8" width="5" height="9" rx="2.5"/><path d="M4.8 9.5a5.2 5.2 0 0 0 10.4 0M10 14.7v2.5"/>',
  micOff: '<rect x="7.5" y="2.8" width="5" height="9" rx="2.5"/><path d="M4.8 9.5a5.2 5.2 0 0 0 10.4 0M10 14.7v2.5M3 3l14 14"/>',
  flip: '<path d="M4 7.5a6.5 6.5 0 0 1 11.3-2.2M16 12.5a6.5 6.5 0 0 1-11.3 2.2"/><path d="M15.5 2.5v3h-3M4.5 17.5v-3h3"/>',
  ticks: '<path d="m2.5 10.5 3 3 6.5-7M9 13.2l.3.3 6.5-7"/>',
  trash: '<path d="M3.5 5.5h13M8 5.5V3.8h4v1.7M5.2 5.5l.8 11h8l.8-11M8.5 8.5v5.5M11.5 8.5v5.5"/>',
  more: '<circle cx="10" cy="4.5" r=".6"/><circle cx="10" cy="10" r=".6"/><circle cx="10" cy="15.5" r=".6"/>',
  chatPlus: '<path d="M4 4.5h12a1.5 1.5 0 0 1 1.5 1.5v7a1.5 1.5 0 0 1-1.5 1.5H9l-4 3v-3H4A1.5 1.5 0 0 1 2.5 13V6A1.5 1.5 0 0 1 4 4.5Z"/><path d="M10 7v5M7.5 9.5h5"/>',
  arrowIn: '<path d="M15 5 5 15M5 8v7h7"/>',
  arrowOut: '<path d="M5 15 15 5M8 5h7v7"/>',
  mobile: '<rect x="5.5" y="2.5" width="9" height="15" rx="2"/><path d="M9 15h2"/>',
  mail: '<rect x="2.5" y="4.5" width="15" height="11" rx="2"/><path d="m3.5 6 6.5 5 6.5-5"/>',
  refresh: '<path d="M16 10a6 6 0 1 1-1.8-4.3"/><path d="M16.5 3.5v3.3h-3.3"/>',
  hand: '<path d="M6.5 10.5V5a1.2 1.2 0 0 1 2.4 0v4.5M8.9 9V3.8a1.2 1.2 0 0 1 2.4 0V9M11.3 9V4.6a1.2 1.2 0 0 1 2.4 0v5.6M13.7 7.4a1.2 1.2 0 0 1 2.4 0v4.1a5.5 5.5 0 0 1-5.5 5.5h-.4a5 5 0 0 1-4.1-2.1L3.8 11.7a1.2 1.2 0 0 1 1.9-1.4l.8 1"/>',
  pin: '<path d="M10 17.5s-5.5-4.2-5.5-9a5.5 5.5 0 0 1 11 0c0 4.8-5.5 9-5.5 9Z"/><circle cx="10" cy="8.4" r="2.1"/>',
  bell: '<path d="M5 13.8V9a5 5 0 0 1 10 0v4.8l1.4 1.7H3.6L5 13.8Z"/><path d="M8.4 17.5a1.7 1.7 0 0 0 3.2 0"/>',
  calc: '<rect x="4" y="2.8" width="12" height="14.4" rx="2"/><path d="M6.8 6h6.4M7 10h.1M10 10h.1M13 10h.1M7 13.3h.1M10 13.3h.1M13 13.3h.1"/>',
  sparkle: '<path d="M10 3v3M10 14v3M3 10h3M14 10h3M5.2 5.2l2 2M12.8 12.8l2 2M5.2 14.8l2-2M12.8 7.2l2-2"/>',
  chat: '<path d="M4 4.5h12a1.5 1.5 0 0 1 1.5 1.5v7a1.5 1.5 0 0 1-1.5 1.5H9l-4 3v-3H4A1.5 1.5 0 0 1 2.5 13V6A1.5 1.5 0 0 1 4 4.5Z"/><path d="M6.5 8.5h7M6.5 11h4.5"/>',
  team: '<circle cx="6.5" cy="7" r="2.3"/><circle cx="13.5" cy="7" r="2.3"/><path d="M2.5 15.5c0-2.2 1.8-3.8 4-3.8s4 1.6 4 3.8M9.5 15.5c0-2.2 1.8-3.8 4-3.8s4 1.6 4 3.8"/>',
  bookmark: '<path d="M5.5 3h9v14l-4.5-3.2L5.5 17V3Z"/>',
  logout: '<path d="M8 3.5H5A1.5 1.5 0 0 0 3.5 5v10A1.5 1.5 0 0 0 5 16.5h3"/><path d="M12.5 13.5 16 10l-3.5-3.5M16 10H8"/>',
  doc: '<path d="M5.5 2.8h6.2l3.3 3.3v11.1H5.5V2.8Z"/><path d="M11.5 2.8v3.4h3.4"/>',
  play: '<path d="M6.5 4.2v11.6l9-5.8-9-5.8Z"/>',
  image: '<rect x="2.8" y="3.8" width="14.4" height="12.4" rx="2"/><circle cx="7.2" cy="8" r="1.4"/><path d="m3.2 14.6 4.2-4 3 2.8 2.4-2.2 4 3.6"/>',
  film: '<rect x="2.8" y="4.5" width="10.2" height="11" rx="2"/><path d="m13 8.6 4.2-2.4v7.6L13 11.4"/>',
  wa: '<path d="M10 2.8a7.2 7.2 0 0 0-6.2 10.8L3 17l3.5-.9A7.2 7.2 0 1 0 10 2.8Z"/><path d="M7.6 7.4c0 2.6 2.3 5 5 5l.9-1.3-1.6-.8-.8.8c-.9-.4-1.6-1.1-2-2l.8-.8-.8-1.6-1.5.7Z"/>',
};

type Shape = { t: 'path' | 'rect' | 'circle'; a: Record<string, string> };
const parsed: Record<string, Shape[]> = {};
function shapes(name: string): Shape[] {
  if (parsed[name]) return parsed[name];
  const src = P[name] || '';
  const out: Shape[] = [];
  for (const m of src.matchAll(/<(path|rect|circle)([^>]*)\/>/g)) {
    const a: Record<string, string> = {};
    for (const x of m[2].matchAll(/([\w-]+)="([^"]*)"/g)) a[x[1]] = x[2];
    out.push({ t: m[1] as Shape['t'], a });
  }
  return (parsed[name] = out);
}

export type IconName = keyof typeof P;

export const Icon = memo(function Icon({ name, size = 20, color = '#000', width = 1.7 }: { name: IconName; size?: number; color?: string; width?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round">
      {shapes(name).map((s, i) =>
        s.t === 'path' ? <Path key={i} d={s.a.d} />
          : s.t === 'rect' ? <Rect key={i} x={s.a.x} y={s.a.y} width={s.a.width} height={s.a.height} rx={s.a.rx} />
            : <Circle key={i} cx={s.a.cx} cy={s.a.cy} r={s.a.r} />)}
    </Svg>
  );
});
