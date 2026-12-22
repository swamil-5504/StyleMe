import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { colors, radius, spacing } from '@/theme/tokens';

type Props = {
  label: string;
  selected: boolean;
  onPress: () => void;
  swatch?: string;
  /** 'avoid' marks a selected chip as excluded (red outline, struck through) instead of chosen. */
  tone?: 'choose' | 'avoid';
};

export function Chip({ label, selected, onPress, swatch, tone = 'choose' }: Props) {
  const avoid = tone === 'avoid';
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={avoid ? `Avoid ${label}` : label}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [
        styles.chip,
        selected && (avoid ? styles.avoided : styles.selected),
        pressed && styles.pressed,
      ]}>
      {swatch ? (
        <View style={[styles.swatch, selected && !avoid && styles.swatchOnInk, { backgroundColor: swatch }]} />
      ) : null}
      <AppText
        variant="caption"
        color={selected ? (avoid ? 'danger' : 'onInk') : 'text'}
        style={[styles.label, selected && avoid && styles.struck]}>
        {label}
      </AppText>
    </Pressable>
  );
}

export function ChipGroup({ children }: { children: React.ReactNode }) {
  return <View style={styles.group}>{children}</View>;
}

const styles = StyleSheet.create({
  group: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 40,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceRaised,
  },
  selected: { backgroundColor: colors.ink, borderColor: colors.ink },
  avoided: { backgroundColor: colors.surface, borderColor: colors.danger },
  struck: { textDecorationLine: 'line-through' },
  swatchOnInk: { borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.7)' },
  pressed: { opacity: 0.8 },
  label: { fontWeight: '500' },
  swatch: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(0,0,0,0.25)',
  },
});
