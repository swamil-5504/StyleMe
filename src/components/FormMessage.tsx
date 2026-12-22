import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { colors, radius, spacing } from '@/theme/tokens';

type Props = { tone: 'error' | 'success' | 'info'; message: string | null | undefined };

/** Inline banner for form-level errors and confirmations. Renders nothing without a message. */
export function FormMessage({ tone, message }: Props) {
  if (!message) return null;
  return (
    <View
      accessibilityLiveRegion="polite"
      accessibilityRole={tone === 'error' ? 'alert' : undefined}
      style={[styles.box, tone === 'error' ? styles.error : tone === 'success' ? styles.success : styles.info]}>
      <AppText variant="caption" color={tone === 'error' ? 'danger' : tone === 'success' ? 'success' : 'text'}>
        {message}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: radius.md, padding: spacing.md },
  error: { backgroundColor: '#F9E7E5' },
  success: { backgroundColor: '#E5F0E8' },
  info: { backgroundColor: colors.surface },
});
