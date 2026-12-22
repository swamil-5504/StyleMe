import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Platform, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Swatch } from '@/components/Chip';
import { EmptyState } from '@/components/EmptyState';
import { FormMessage } from '@/components/FormMessage';
import { IconButton } from '@/components/IconButton';
import { ListRow, ListSection } from '@/components/ListRow';
import { labelFor } from '@/features/profile/preferences';
import {
  CATEGORY_GROUPS,
  ITEM_FITS,
  ITEM_SEASONS,
  ITEM_STYLES,
  MATERIALS,
  PATTERNS,
  SLEEVE_LENGTHS,
  WARDROBE_COLORS,
  categoryFor,
  colorFor,
  formalityLabel,
} from '@/features/wardrobe/catalog';
import { ClothingImage } from '@/features/wardrobe/components/ClothingImage';
import { pickFromLibrary } from '@/features/wardrobe/photoSources';
import { useAddQueue } from '@/features/wardrobe/stores';
import {
  useClothingItem,
  useDeleteClothing,
  useReplaceClothingImage,
  useSetFavorite,
} from '@/features/wardrobe/useWardrobe';
import { ImageIngestError } from '@/services/images/types';
import { colors, radius, spacing } from '@/theme/tokens';
import { chooseOption, confirmDestructive } from '@/utils/dialogs';

const join = (ids: string[], catalogue: readonly { id: string; label: string }[]) =>
  ids.map((id) => labelFor(catalogue, id)).join(', ');

export default function ClothingDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: item, isLoading } = useClothingItem(id);
  const favorite = useSetFavorite();
  const remove = useDeleteClothing();
  const replace = useReplaceClothingImage();
  const setReplaceTarget = useAddQueue((s) => s.setReplaceTarget);
  const { height: screenHeight } = useWindowDimensions();
  const [error, setError] = useState<string | null>(null);

  if (!item) {
    return (
      <View style={styles.root}>
        <Stack.Screen options={{ title: '' }} />
        {isLoading ? null : (
          <EmptyState
            title="Item not found"
            description="It may have been deleted."
            action={<Button label="Back to closet" onPress={() => router.back()} />}
          />
        )}
      </View>
    );
  }

  const category = categoryFor(item.category);
  const ratio = item.imageWidth && item.imageHeight ? item.imageWidth / item.imageHeight : 0.8;
  const color = colorFor(item.primaryColor);

  async function replaceFromLibrary() {
    setError(null);
    try {
      const photos = await pickFromLibrary(false);
      if (photos?.[0]) await replace.mutateAsync({ id: item!.id, photo: photos[0] });
    } catch (e) {
      setError(e instanceof ImageIngestError ? e.message : 'Could not replace the photo.');
    }
  }

  function replacePhoto() {
    chooseOption('Replace photo', [
      ...(Platform.OS === 'web'
        ? []
        : [
            {
              label: 'Take a photo',
              onPress: () => {
                setReplaceTarget(item!.id);
                router.push('/clothing/camera');
              },
            },
          ]),
      { label: 'Choose from library', onPress: () => void replaceFromLibrary() },
    ]);
  }

  return (
    <View style={styles.root}>
      <Stack.Screen
        options={{
          title: '',
          headerRight: () => (
            <IconButton
              icon={item.isFavorite ? 'heart-fill' : 'heart'}
              label={item.isFavorite ? 'Remove from favourites' : 'Add to favourites'}
              color={item.isFavorite ? colors.accent : colors.text}
              onPress={() => favorite.mutate({ ids: [item.id], favorite: !item.isFavorite })}
            />
          ),
        }}
      />
      <ScrollView contentContainerStyle={styles.content} contentInsetAdjustmentBehavior="automatic">
        <ClothingImage
          path={item.originalImagePath}
          fit="contain"
          accessibilityLabel={item.name}
          style={[styles.hero, { aspectRatio: Math.min(Math.max(ratio, 0.6), 1.4), maxHeight: screenHeight * 0.55 }]}
        />

        <View style={styles.heading}>
          <AppText variant="overline" color="textMuted">
            {[category ? labelFor(CATEGORY_GROUPS, category.group) : null, category?.label, item.subcategory]
              .filter(Boolean)
              .join(' · ')}
          </AppText>
          <AppText variant="title">{item.name}</AppText>
          {color ? (
            <View style={styles.colorRow}>
              <Swatch color={color.hex} size={14} />
              <AppText variant="body" color="textMuted">
                {[color.label, ...item.secondaryColors.map((c) => labelFor(WARDROBE_COLORS, c))].join(' · ')}
              </AppText>
            </View>
          ) : null}
        </View>

        <FormMessage tone="error" message={error} />
        {replace.isPending ? <FormMessage tone="info" message="Saving the new photo…" /> : null}

        <ListSection title="Details">
          <ListRow label="Pattern" value={item.pattern ? labelFor(PATTERNS, item.pattern) : '—'} />
          <ListRow label="Material" value={item.material ? labelFor(MATERIALS, item.material) : '—'} />
          <ListRow label="Fit" value={item.fit ? labelFor(ITEM_FITS, item.fit) : '—'} />
          {item.sleeveLength ? <ListRow label="Sleeves" value={labelFor(SLEEVE_LENGTHS, item.sleeveLength)} /> : null}
          <ListRow label="Formality" value={formalityLabel(item.formality) ?? '—'} />
          <ListRow label="Seasons" value={item.seasons.length ? join(item.seasons, ITEM_SEASONS) : '—'} />
          <ListRow label="Style" value={item.styleTags.length ? join(item.styleTags, ITEM_STYLES) : '—'} />
          <ListRow label="Tags" value={item.tags.length ? item.tags.join(', ') : '—'} />
          <ListRow label="Added" value={new Date(item.createdAt).toLocaleDateString()} last />
        </ListSection>

        <View style={styles.actions}>
          <Button
            label="Edit details"
            onPress={() => router.push({ pathname: '/clothing/[id]/edit', params: { id: item.id } })}
          />
          <Button label="Replace photo" variant="secondary" loading={replace.isPending} onPress={replacePhoto} />
          <Button
            label="Delete item"
            variant="ghost"
            loading={remove.isPending}
            onPress={() =>
              confirmDestructive(
                'Delete this item?',
                `"${item.name}" and its photo will be removed from your closet.`,
                'Delete',
                () =>
                  remove.mutate([item.id], {
                    onSuccess: () => router.back(),
                    onError: () => setError('Could not delete the item.'),
                  }),
              )
            }
          />
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.xl, gap: spacing.xl, paddingBottom: spacing.xxxl },
  hero: { width: '100%', borderRadius: radius.xl, alignSelf: 'center' },
  heading: { gap: spacing.xs },
  colorRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.xs },
  actions: { gap: spacing.sm },
});
