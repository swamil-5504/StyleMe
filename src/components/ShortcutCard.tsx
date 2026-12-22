import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { GarmentGlyph, type GarmentKind } from '@/components/illustrations/GarmentGlyph';
import { colors, radius, shadow, spacing } from '@/theme/tokens';

type Props = { title: string; caption: string; glyph: GarmentKind; onPress: () => void };

export function ShortcutCard({ title, caption, glyph, onPress }: Props) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
      <View style={styles.art}>
        <GarmentGlyph kind={glyph} size={56} />
      </View>
      <AppText variant="bodyStrong">{title}</AppText>
      <AppText variant="caption" color="textMuted">
        {caption}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    backgroundColor: colors.surfaceRaised,
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: spacing.xxs,
    ...shadow.card,
  },
  pressed: { opacity: 0.85 },
  art: {
    height: 96,
    borderRadius: radius.md,
    backgroundColor: colors.garmentBackdrop,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
});
