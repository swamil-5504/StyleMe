import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { IconButton } from '@/components/IconButton';
import type { Look } from '@/features/discover/generate';
import { costLine, LookPreview, PieceList } from '@/features/discover/components/LookPieces';
import { ScoreBadge } from '@/features/stylist/components/ScoreBadge';
import { colors, radius, shadow, spacing } from '@/theme/tokens';

type Props = {
  look: Look;
  saved: boolean;
  liked: boolean;
  onOpen: () => void;
  onSave: () => void;
  onLike: () => void;
  onDislike: () => void;
};

const KIND_LABEL: Record<Look['kind'], string> = {
  owned: 'From your closet',
  mixed: 'Your closet + new',
  new: 'All new',
};

/** A generated look: large preview first, then each piece (yours / new / to find) with its price, then the cost. */
export function LookCard({ look, saved, liked, onOpen, onSave, onLike, onDislike }: Props) {
  const cost = costLine(look);
  return (
    <View style={styles.card}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${look.recommendation.title}. ${KIND_LABEL[look.kind]}. ${cost.headline}. Open details`}
        onPress={onOpen}
        style={({ pressed }) => pressed && styles.pressed}>
        <LookPreview look={look} aspectRatio={0.86} />
        <View style={styles.badge}>
          <ScoreBadge score={look.recommendation.scores.overall} />
        </View>
      </Pressable>
      <View style={styles.body}>
        <View style={styles.titleBlock}>
          <View style={[styles.kind, look.kind !== 'owned' && styles.kindNew]}>
            <AppText variant="caption" color={look.kind === 'owned' ? 'text' : 'onAccent'} style={styles.kindText}>
              {KIND_LABEL[look.kind]}
            </AppText>
          </View>
          <AppText variant="title" numberOfLines={1}>
            {look.recommendation.title}
          </AppText>
          <AppText variant="caption" color="textMuted" numberOfLines={2}>
            {look.recommendation.explanation}
          </AppText>
        </View>
        <PieceList look={look} />
        <View style={styles.costRow}>
          <View style={styles.flex}>
            <AppText variant="overline" color="textMuted">
              {look.kind === 'owned' ? 'Cost' : 'To buy'}
            </AppText>
            <AppText variant="title">{cost.headline}</AppText>
          </View>
          {cost.detail ? (
            <AppText variant="caption" color="textMuted" align="right" style={styles.costDetail}>
              {cost.detail}
            </AppText>
          ) : null}
        </View>
      </View>
      <View style={styles.actions}>
        <IconButton
          icon={saved ? 'bookmark-fill' : 'bookmark'}
          label={saved ? 'Saved' : 'Save look'}
          onPress={onSave}
        />
        <IconButton
          icon={liked ? 'heart-fill' : 'heart'}
          label={liked ? 'Liked' : 'Like'}
          onPress={onLike}
          color={liked ? colors.accent : undefined}
        />
        <IconButton icon="thumb-down" label="Not for me" onPress={onDislike} />
        <View style={styles.flex} />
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
    gap: spacing.md,
    ...shadow.card,
  },
  pressed: { opacity: 0.9 },
  badge: { position: 'absolute', top: spacing.md, left: spacing.md },
  kind: {
    alignSelf: 'flex-start',
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
  },
  kindNew: { backgroundColor: colors.accent },
  kindText: { fontWeight: '600' },
  body: { gap: spacing.lg, paddingHorizontal: spacing.xs },
  titleBlock: { gap: spacing.xs },
  costRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  costDetail: { flex: 1.2 },
  flex: { flex: 1 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
});
