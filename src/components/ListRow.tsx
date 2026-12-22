import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { colors, minTouchTarget, radius, spacing } from '@/theme/tokens';

type RowProps = {
  label: string;
  value?: string;
  onPress?: () => void;
  destructive?: boolean;
  last?: boolean;
};

export function ListRow({ label, value, onPress, destructive, last }: RowProps) {
  const content = (
    <>
      <AppText variant="body" color={destructive ? 'danger' : 'text'}>
        {label}
      </AppText>
      <View style={styles.trailing}>
        {value ? (
          <AppText variant="body" color="textMuted" numberOfLines={1} style={styles.value}>
            {value}
          </AppText>
        ) : null}
        {onPress && !destructive ? (
          <AppText variant="body" color="textSubtle">
            ›
          </AppText>
        ) : null}
      </View>
    </>
  );
  const style = [styles.row, !last && styles.divider];
  if (!onPress) return <View style={style}>{content}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [...style, pressed && styles.pressed]}>
      {content}
    </Pressable>
  );
}

export function ListSection({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      {title ? (
        <AppText variant="overline" color="textMuted" style={styles.title}>
          {title}
        </AppText>
      ) : null}
      <View style={styles.card}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm },
  title: { marginLeft: spacing.xs },
  card: {
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceRaised,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    minHeight: minTouchTarget + 6,
    paddingHorizontal: spacing.lg,
  },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  pressed: { backgroundColor: colors.surface },
  trailing: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexShrink: 1 },
  value: { flexShrink: 1 },
});
