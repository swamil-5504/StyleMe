import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { IconButton } from '@/components/IconButton';
import { OutfitComposition } from '@/features/stylist/components/OutfitComposition';
import { ScoreBadge } from '@/features/stylist/components/ScoreBadge';
import type { Recommendation } from '@/ml/recommendations/types';
import { colors, radius, shadow, spacing } from '@/theme/tokens';

type Props = {
  outfit: Recommendation;
  saved: boolean;
  liked: boolean;
  onOpen: () => void;
  onSave: () => void;
  onLike: () => void;
  onDislike: () => void;
  meta?: string;
};

/** A recommended outfit: flat-lay composition, score, why it works, and quick feedback actions. */
export function OutfitCard({ outfit, saved, liked, onOpen, onSave, onLike, onDislike, meta }: Props) {
  const f = outfit.scores.factors;
  return (
    <View style={styles.card}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${outfit.title}. Open details`}
        onPress={onOpen}
        style={({ pressed }) => pressed && styles.pressed}>
        <OutfitComposition pieces={outfit.pieces} aspectRatio={1.05} />
        <View style={styles.badge}>
          <ScoreBadge score={outfit.scores.overall} />
        </View>
        <View style={styles.body}>
          {meta ? (
            <AppText variant="overline" color="textMuted">
              {meta}
            </AppText>
          ) : null}
          <AppText variant="heading">{outfit.title}</AppText>
          <AppText variant="caption" color="textMuted">
            Colour {Math.round(f.color.score)} · Style {Math.round(f.style.score)} · Fit{' '}
            {Math.round(f.compatibility.score)}
          </AppText>
          <AppText variant="body" style={styles.explanation}>
            {outfit.explanation}
          </AppText>
          <AppText variant="caption" color="textMuted" numberOfLines={2}>
            {outfit.pieces.map((p) => p.item.name).join(' · ')}
          </AppText>
        </View>
      </Pressable>
      <View style={styles.actions}>
        <IconButton
          icon={saved ? 'bookmark-fill' : 'bookmark'}
          label={saved ? 'Saved' : 'Save outfit'}
          onPress={onSave}
        />
        <IconButton
          icon={liked ? 'heart-fill' : 'heart'}
          label={liked ? 'Liked' : 'Like'}
          onPress={onLike}
          color={liked ? colors.accent : undefined}
        />
        <IconButton icon="thumb-down" label="Not for me" onPress={onDislike} />
        <View style={styles.spacer} />
        <IconButton icon="forward" label="Details" onPress={onOpen} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surfaceRaised,
    borderRadius: radius.xl,
    padding: spacing.md,
    gap: spacing.sm,
    ...shadow.card,
  },
  pressed: { opacity: 0.9 },
  badge: { position: 'absolute', top: spacing.md, left: spacing.md },
  body: { gap: spacing.xs, paddingHorizontal: spacing.xs, paddingTop: spacing.md },
  explanation: { marginVertical: spacing.xs },
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  spacer: { flex: 1 },
});
