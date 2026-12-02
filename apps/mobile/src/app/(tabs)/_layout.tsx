import { Pressable, StyleSheet, View } from 'react-native';
import { Tabs } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/build/layouts/Tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { Heart, House, MessageCircle, Search, UserRound, type LucideIcon } from 'lucide-react-native';
import { colors, shadows, spacing } from '@/lib/theme';

const ICONS: Record<string, { icon: LucideIcon; label: string }> = {
  index: { icon: House, label: 'Home' },
  explore: { icon: Search, label: 'Explore' },
  saved: { icon: Heart, label: 'Saved' },
  messages: { icon: MessageCircle, label: 'Messages' },
  profile: { icon: UserRound, label: 'Profile' },
};

/** Floating pill tab bar from the design. */
function PillTabBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  return (
    <View pointerEvents="box-none" style={[styles.wrap, { bottom: Math.max(insets.bottom, spacing[3]) }]}>
      <View style={[styles.bar, shadows.lg]} accessibilityRole="tablist">
        {state.routes.map((route, index) => {
          const meta = ICONS[route.name];
          if (!meta) return null;
          const focused = state.index === index;
          const Icon = meta.icon;
          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityLabel={meta.label}
              accessibilityState={{ selected: focused }}
              onPress={() => {
                const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                if (!focused && !event.defaultPrevented) {
                  void Haptics.selectionAsync().catch(() => undefined);
                  navigateToTab(route.key);
                }
              }}
              style={[styles.item, focused ? styles.itemActive : styles.itemIdle]}
            >
              <Icon size={22} color={focused ? colors.onPrimary : colors.text} />
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.background } }}
      tabBar={(props) => <PillTabBar {...props} />}
    >
      <Tabs.Screen name="index" options={{ title: 'Home' }} />
      <Tabs.Screen name="explore" options={{ title: 'Explore' }} />
      <Tabs.Screen name="saved" options={{ title: 'Saved' }} />
      <Tabs.Screen name="messages" options={{ title: 'Messages' }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile' }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  bar: { flexDirection: 'row', gap: spacing[2], backgroundColor: colors.surface, padding: spacing[2], borderRadius: 999 },
  item: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  itemActive: { backgroundColor: colors.primary },
  itemIdle: { backgroundColor: colors.surfaceMuted },
});
