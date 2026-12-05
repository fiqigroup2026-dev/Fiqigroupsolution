/**
 * Small, honest charts in the app's black-and-grey style:
 *   MonthBars   money in (black) and out (grey) per month, side by side
 *   HBars       one labelled bar per row, longest first
 *   Split       one bar cut into parts, with a legend
 *   Kpi         a figure over its label
 * Every chart also carries a text summary for screen readers.
 */
import { Text, View } from 'react-native';

import { moneyShort } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { useTheme } from '@/ui/kit';

export const GREYS = ['#0A0A0B', '#52525B', '#A1A1AA', '#D4D4D8', '#E4E4E7'];

/** Months as 'YYYY-MM', oldest first, ending this month. */
export function lastMonths(n: number) {
  const now = new Date();
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - (n - 1 - i), 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
}
const MON_SO = ['Jan', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Lul', 'Ogo', 'Sep', 'Okt', 'Nof', 'Dis'];
const MON_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const monthLabel = (ym: string) => tr(MON_SO[Number(ym.slice(5, 7)) - 1], MON_EN[Number(ym.slice(5, 7)) - 1]);

export function MonthBars({ months, a, b, height = 120, aLabel, bLabel }: { months: string[]; a: number[]; b?: number[]; height?: number; aLabel: string; bLabel?: string }) {
  const t = useTheme();
  const max = Math.max(1, ...a, ...(b || []));
  const summary = months.map((m, i) => `${monthLabel(m)}: ${moneyShort(a[i])}${b ? ` / ${moneyShort(b[i])}` : ''}`).join(', ');
  return (
    <View style={{ gap: 10 }} accessible accessibilityLabel={`${aLabel}${bLabel ? ` / ${bLabel}` : ''}. ${summary}`}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 4, height }}>
        {months.map((m, i) => (
          <View key={m} style={{ flex: 1, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 2, height }}>
            <View style={{ flex: 1, maxWidth: 12, height: Math.max(2, (a[i] / max) * height), borderRadius: 3, backgroundColor: t.ink }} />
            {b ? <View style={{ flex: 1, maxWidth: 12, height: Math.max(2, (b[i] / max) * height), borderRadius: 3, backgroundColor: t.faint }} /> : null}
          </View>
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap: 4 }}>
        {months.map((m, i) => (
          <Text key={m} style={{ flex: 1, textAlign: 'center', fontSize: 10.5, color: i === months.length - 1 ? t.ink : t.muted, fontWeight: i === months.length - 1 ? '700' : '400' }}>
            {i % 2 === months.length % 2 || i === months.length - 1 ? monthLabel(m) : ''}
          </Text>
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap: 16 }}>
        <Legend color={t.ink} label={aLabel} />
        {bLabel ? <Legend color={t.faint} label={bLabel} /> : null}
      </View>
    </View>
  );
}

export function Legend({ color, label }: { color: string; label: string }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: color }} />
      <Text style={{ fontSize: 12.5, color: t.ink2 }}>{label}</Text>
    </View>
  );
}

export function HBars({ rows, max: top }: { rows: { label: string; value: number; note?: string }[]; max?: number }) {
  const t = useTheme();
  const max = top || Math.max(1, ...rows.map((r) => r.value));
  return (
    <View style={{ gap: 12 }} accessible accessibilityLabel={rows.map((r) => `${r.label}: ${moneyShort(r.value)}`).join(', ')}>
      {rows.map((r, i) => (
        <View key={r.label + i} style={{ gap: 5 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
            <Text numberOfLines={1} style={{ flex: 1, fontSize: 14, color: t.ink }}>{r.label}</Text>
            <Text style={{ fontSize: 14, fontWeight: '600', color: t.ink, fontVariant: ['tabular-nums'] }}>{moneyShort(r.value)}{r.note ? <Text style={{ fontWeight: '400', color: t.muted }}> · {r.note}</Text> : null}</Text>
          </View>
          <View style={{ height: 8, borderRadius: 4, backgroundColor: t.surface2, overflow: 'hidden' }}>
            <View style={{ width: `${Math.max(1.5, (r.value / max) * 100)}%`, height: '100%', borderRadius: 4, backgroundColor: i === 0 ? t.ink : t.muted }} />
          </View>
        </View>
      ))}
    </View>
  );
}

export function Split({ parts }: { parts: { label: string; value: number }[] }) {
  const t = useTheme();
  const total = parts.reduce((s, p) => s + p.value, 0);
  if (!total) return null;
  return (
    <View style={{ gap: 12 }} accessible accessibilityLabel={parts.map((p) => `${p.label}: ${Math.round((p.value / total) * 100)}%`).join(', ')}>
      <View style={{ flexDirection: 'row', height: 14, borderRadius: 7, overflow: 'hidden', backgroundColor: t.surface2, gap: 2 }}>
        {parts.filter((p) => p.value > 0).map((p, i) => <View key={p.label} style={{ flex: p.value, backgroundColor: t.series[i % GREYS.length] }} />)}
      </View>
      <View style={{ gap: 8 }}>
        {parts.filter((p) => p.value > 0).map((p, i) => (
          <View key={p.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: t.series[i % GREYS.length] }} />
            <Text style={{ flex: 1, fontSize: 14, color: t.ink }}>{p.label}</Text>
            <Text style={{ fontSize: 14, color: t.muted, fontVariant: ['tabular-nums'] }}>{moneyShort(p.value)} · <Text style={{ fontWeight: '700', color: t.ink }}>{Math.round((p.value / total) * 100)}%</Text></Text>
          </View>
        ))}
      </View>
    </View>
  );
}

export function Kpi({ n, l, sub }: { n: string; l: string; sub?: string }) {
  const t = useTheme();
  return (
    <View style={{ flex: 1, minWidth: 140, gap: 2, padding: 14, borderRadius: 16, backgroundColor: t.surface2 }}>
      <Text style={{ fontSize: 13, color: t.muted }}>{l}</Text>
      <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: 24, fontWeight: '700', letterSpacing: -0.5, color: t.ink, fontVariant: ['tabular-nums'] }}>{n}</Text>
      {sub ? <Text style={{ fontSize: 12.5, color: t.muted }}>{sub}</Text> : null}
    </View>
  );
}
