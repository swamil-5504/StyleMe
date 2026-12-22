import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { colors, radius, spacing } from '@/theme/tokens';

type Props = {
  illustration?: ReactNode;
  title: string;
  description: string;
  /** Shown when the feature behind this screen ships in a later release. */
  availability?: string;
  action?: ReactNode;
};

export function EmptyState({ illustration, title, description, availability, action }: Props) {
  return (
    <View style={styles.root}>
      {illustration ? <View style={styles.art}>{illustration}</View> : null}
      <AppText variant="title" align="center">
        {title}
      </AppText>
      <AppText variant="body" color="textMuted" align="center" style={styles.description}>
        {description}
      </AppText>
      {availability ? (
        <View style={styles.badge}>
          <AppText variant="overline" color="accent">
            {availability}
          </AppText>
        </View>
      ) : null}
      {action ? <View style={styles.action}>{action}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { alignItems: 'center', paddingVertical: spacing.xxl, gap: spacing.md },
  art: {
    width: 168,
    height: 168,
    borderRadius: radius.xl,
    backgroundColor: colors.garmentBackdrop,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  description: { maxWidth: 300 },
  badge: {
    backgroundColor: colors.accentSoft,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderRadius: radius.pill,
    marginTop: spacing.xs,
  },
  action: { alignSelf: 'stretch', marginTop: spacing.lg },
});
