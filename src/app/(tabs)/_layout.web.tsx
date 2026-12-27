import { TabList, Tabs, TabSlot, TabTrigger, type TabTriggerSlotProps } from 'expo-router/ui';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { colors, minTouchTarget, spacing } from '@/theme/tokens';

/**
 * Web has no system tab bar, so the browser preview uses headless tabs pinned to the bottom,
 * mirroring the iOS/Android layout (see _layout.tsx for the native tab bar).
 */
const tabs = [
  { name: 'home', href: '/home', label: 'Home' },
  { name: 'closet', href: '/closet', label: 'My Closet' },
  { name: 'stylist', href: '/stylist', label: 'AI Stylist' },
  { name: 'copy-look', href: '/copy-look', label: 'Copy Look' },
  { name: 'profile', href: '/profile', label: 'Profile' },
] as const;

export default function WebTabsLayout() {
  return (
    <Tabs style={styles.root}>
      <TabSlot style={styles.slot} />
      <TabList asChild>
        <View style={styles.bar}>
          {tabs.map((t) => (
            <TabTrigger key={t.name} name={t.name} href={t.href} asChild>
              <TabButton label={t.label} />
            </TabTrigger>
          ))}
        </View>
      </TabList>
    </Tabs>
  );
}

// expo-router types the slot ref as Ref<typeof View>; the runtime ref still reaches Pressable via props.
type TabButtonProps = Omit<TabTriggerSlotProps, 'ref'> & { label: string };

function TabButton({ label, isFocused, ...props }: TabButtonProps) {
  return (
    <Pressable {...props} accessibilityRole="tab" style={styles.tab}>
      <AppText variant="caption" color={isFocused ? 'text' : 'textMuted'} style={isFocused && styles.focused}>
        {label}
      </AppText>
      <View style={[styles.dot, isFocused && styles.dotActive]} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  slot: { flex: 1 },
  bar: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    backgroundColor: colors.background,
    paddingBottom: spacing.sm,
  },
  tab: { flex: 1, minHeight: minTouchTarget + 12, alignItems: 'center', justifyContent: 'center', gap: spacing.xs },
  focused: { fontWeight: '600' },
  dot: { width: 4, height: 4, borderRadius: 2, backgroundColor: 'transparent' },
  dotActive: { backgroundColor: colors.text },
});
