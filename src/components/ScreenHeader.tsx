import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { spacing } from '@/theme/tokens';

type Props = { overline?: string; title: string; subtitle?: string };

export function ScreenHeader({ overline, title, subtitle }: Props) {
  return (
    <View style={styles.root}>
      {overline ? (
        <AppText variant="overline" color="textMuted">
          {overline}
        </AppText>
      ) : null}
      <AppText variant="title" accessibilityRole="header">
        {title}
      </AppText>
      {subtitle ? (
        <AppText variant="body" color="textMuted">
          {subtitle}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: spacing.xs, marginBottom: spacing.xl },
});
