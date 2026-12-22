import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { Swatch } from '@/components/Chip';
import { Icon } from '@/components/Icon';
import { categoryFor, colorFor } from '@/features/wardrobe/catalog';
import { ClothingImage } from '@/features/wardrobe/components/ClothingImage';
import type { ClothingItem } from '@/features/wardrobe/model';
import { colors, radius, spacing } from '@/theme/tokens';

type Props = {
  item: ClothingItem;
  width: number;
  selecting: boolean;
  selected: boolean;
  onPress: (item: ClothingItem) => void;
  onLongPress: (item: ClothingItem) => void;
  onToggleFavorite: (item: ClothingItem) => void;
};

export const ClothingCard = memo(function ClothingCard({
  item,
  width,
  selecting,
  selected,
  onPress,
  onLongPress,
  onToggleFavorite,
}: Props) {
  const color = colorFor(item.primaryColor);
  return (
    <Pressable
      accessibilityRole={selecting ? 'checkbox' : 'button'}
      accessibilityState={selecting ? { checked: selected } : undefined}
      accessibilityLabel={`${item.name}, ${categoryFor(item.category)?.label ?? ''}${item.isFavorite ? ', favourite' : ''}`}
      onPress={() => onPress(item)}
      onLongPress={() => onLongPress(item)}
      delayLongPress={300}
      style={({ pressed }) => [{ width }, pressed && styles.pressed]}>
      <View>
        <ClothingImage
          path={item.thumbnailPath ?? item.originalImagePath}
          style={[styles.image, { height: width * 1.25 }]}
        />
        {selecting ? (
          <View style={[styles.check, selected && styles.checkOn]}>
            {selected ? <Icon name="check" size={16} color={colors.onInk} /> : null}
          </View>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              item.isFavorite ? `Remove ${item.name} from favourites` : `Add ${item.name} to favourites`
            }
            hitSlop={8}
            onPress={() => onToggleFavorite(item)}
            style={styles.heart}>
            <Icon
              name={item.isFavorite ? 'heart-fill' : 'heart'}
              size={18}
              color={item.isFavorite ? colors.accent : colors.text}
            />
          </Pressable>
        )}
        {selected ? <View pointerEvents="none" style={styles.selectedOverlay} /> : null}
      </View>
      <View style={styles.meta}>
        <AppText variant="bodyStrong" numberOfLines={1} style={styles.name}>
          {item.name}
        </AppText>
        <View style={styles.row}>
          {color ? <Swatch color={color.hex} size={10} /> : null}
          <AppText variant="caption" color="textMuted" numberOfLines={1}>
            {categoryFor(item.category)?.label ?? 'Item'}
          </AppText>
        </View>
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  pressed: { opacity: 0.85 },
  image: { borderRadius: radius.lg },
  heart: {
    position: 'absolute',
    top: spacing.sm,
    right: spacing.sm,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(250,249,246,0.9)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  check: {
    position: 'absolute',
    top: spacing.sm,
    right: spacing.sm,
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1.5,
    borderColor: colors.surfaceRaised,
    backgroundColor: 'rgba(34,34,34,0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  selectedOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: radius.lg,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  meta: { paddingTop: spacing.sm, paddingHorizontal: spacing.xxs, gap: 2 },
  name: { fontSize: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs + 2 },
});
