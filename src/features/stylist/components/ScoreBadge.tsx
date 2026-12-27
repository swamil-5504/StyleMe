import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { colors, radius, spacing } from '@/theme/tokens';

/** The overall score as a compact pill: "88 / 100". */
export function ScoreBadge({ score, label = 'Match' }: { score: number; label?: string }) {
  return (
    <View style={styles.badge} accessibilityLabel={`${label} ${Math.round(score)} out of 100`}>
      <AppText variant="heading" color="onInk">
        {Math.round(score)}
      </AppText>
      <AppText variant="overline" color="onInk" style={styles.label}>
        {label}
      </AppText>
    </View>
  );
}

/** One factor score as a labelled bar. */
export function ScoreBar({ label, score }: { label: string; score: number }) {
  return (
    <View style={styles.bar} accessibilityLabel={`${label} ${Math.round(score)} out of 100`}>
      <View style={styles.barHeader}>
        <AppText variant="caption">{label}</AppText>
        <AppText variant="caption" color="textMuted">
          {Math.round(score)}
        </AppText>
      </View>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${Math.max(2, Math.min(100, score))}%` }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: spacing.xs,
    backgroundColor: colors.ink,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    alignSelf: 'flex-start',
  },
  label: { opacity: 0.75 },
  bar: { gap: spacing.xs },
  barHeader: { flexDirection: 'row', justifyContent: 'space-between' },
  track: { height: 6, borderRadius: radius.pill, backgroundColor: colors.surface, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius.pill, backgroundColor: colors.accent },
});
