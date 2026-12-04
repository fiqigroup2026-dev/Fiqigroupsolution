/**
 * The tab bar shared by the public app and the staff workspace: white, a
 * thin line above, labels always shown. The chosen tab is simply darker and
 * bolder — like Instagram, WhatsApp and the phone's own apps. Red count
 * badges.
 */
import { Platform, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, type IconName } from './icon';
import { hair, tap, useTheme } from './kit';

export type TabDef = { name: string; title: string; icon: IconName; badge?: number };
/** The part of React Navigation's tab-bar props this bar uses. */
type BarProps = {
  state: { index: number; routes: { key: string; name: string }[] };
  emitter: { emit: (e: { type: 'tabPress'; target: string; canPreventDefault: true }) => { defaultPrevented?: boolean } };
  navigateToTab: (routeKey: string) => void;
};

export function PillTabBar({ state, emitter, navigateToTab, tabs }: BarProps & { tabs: TabDef[]; accent?: 'staff' }) {
  const t = useTheme();
  const ins = useSafeAreaInsets();
  return (
    <View style={{ backgroundColor: t.bg, borderTopWidth: hair, borderTopColor: t.line2, paddingBottom: Math.max(ins.bottom, Platform.OS === 'web' ? 8 : 6) }}>
      <View style={{ flexDirection: 'row', maxWidth: 640, width: '100%', alignSelf: 'center', paddingTop: 8 }} accessibilityRole="tablist">
        {state.routes.map((route, i) => {
          const def = tabs.find((x) => x.name === route.name);
          if (!def) return null;
          const focused = state.index === i;
          return (
            <Pressable key={route.key} accessibilityRole="tab" aria-selected={focused}
              accessibilityLabel={def.badge ? `${def.title}, ${def.badge} cusub` : def.title}
              onPress={() => {
                const e = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                if (!focused && !e?.defaultPrevented) { tap(); navigateToTab(route.key); }
              }}
              style={({ pressed }) => ({ flex: 1, alignItems: 'center', gap: 3, opacity: pressed ? 0.6 : 1 })}>
              <View>
                <Icon name={def.icon} size={24} color={focused ? t.ink : t.muted} width={focused ? 2.2 : 1.6} />
                {def.badge ? (
                  <View style={{ position: 'absolute', top: -5, left: 14, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 5, backgroundColor: t.badBright,
                    alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: t.bg }}>
                    <Text style={{ color: '#fff', fontSize: 10.5, fontWeight: '700' }}>{def.badge > 99 ? '99+' : def.badge}</Text>
                  </View>
                ) : null}
              </View>
              <Text numberOfLines={1} style={{ fontSize: 11, fontWeight: focused ? '700' : '500', color: focused ? t.ink : t.muted }}>{def.title}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
