import { router } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { EmptyState } from '@/components/EmptyState';
import { Icon } from '@/components/Icon';
import { IconButton } from '@/components/IconButton';
import { GarmentGlyph } from '@/components/illustrations/GarmentGlyph';
import { SearchField } from '@/components/SearchField';
import { CATEGORY_GROUPS } from '@/features/wardrobe/catalog';
import { ClothingCard } from '@/features/wardrobe/components/ClothingCard';
import type { ClothingItem } from '@/features/wardrobe/model';
import { DEFAULT_FILTERS, activeFilterCount, applyWardrobeQuery } from '@/features/wardrobe/query';
import { useWardrobeFilters } from '@/features/wardrobe/stores';
import { useDeleteClothing, useSetFavorite, useWardrobeItems } from '@/features/wardrobe/useWardrobe';
import { colors, minTouchTarget, radius, spacing } from '@/theme/tokens';
import { confirmDestructive } from '@/utils/dialogs';

const GAP = spacing.md;
const SORT_LABEL = { recent: 'Recent', category: 'Category', color: 'Colour' } as const;

export default function Closet() {
  const { data: items = [], isLoading, isError, refetch } = useWardrobeItems();
  const { filters, update } = useWardrobeFilters();
  const favorite = useSetFavorite();
  const remove = useDeleteClothing();
  const { width } = useWindowDimensions();
  const [selected, setSelected] = useState<Set<string> | null>(null);

  const visible = useMemo(() => applyWardrobeQuery(items, filters), [items, filters]);
  const cardWidth = (Math.min(width, 800) - spacing.xl * 2 - GAP) / 2;
  const selecting = selected !== null;
  const filterCount = activeFilterCount(filters);

  const toggleSelected = useCallback((item: ClothingItem) => {
    setSelected((prev) => {
      const next = new Set(prev ?? []);
      if (next.has(item.id)) next.delete(item.id);
      else next.add(item.id);
      return next;
    });
  }, []);

  const onPress = useCallback(
    (item: ClothingItem) => {
      if (selecting) toggleSelected(item);
      else router.push({ pathname: '/clothing/[id]', params: { id: item.id } });
    },
    [selecting, toggleSelected],
  );
  const onLongPress = useCallback((item: ClothingItem) => setSelected((prev) => prev ?? new Set([item.id])), []);
  const onToggleFavorite = useCallback(
    (item: ClothingItem) => favorite.mutate({ ids: [item.id], favorite: !item.isFavorite }),
    [favorite],
  );

  const selectedIds = [...(selected ?? [])];
  const allSelectedFavorite =
    selectedIds.length > 0 && selectedIds.every((id) => items.find((i) => i.id === id)?.isFavorite);

  const header = (
    <View style={styles.header}>
      <View style={styles.titleRow}>
        <View>
          <AppText variant="overline" color="textMuted">
            {items.length === 1 ? '1 piece' : `${items.length} pieces`}
          </AppText>
          <AppText variant="title" accessibilityRole="header">
            My Closet
          </AppText>
        </View>
        <View style={styles.titleActions}>
          {items.length > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityHint={selecting ? undefined : 'Choose clothes to delete or favourite'}
              onPress={() => setSelected(selecting ? null : new Set())}
              hitSlop={8}
              style={styles.textButton}>
              <AppText variant="bodyStrong">{selecting ? 'Done' : 'Select'}</AppText>
            </Pressable>
          ) : null}
          {items.length > 0 && !selecting ? (
            <IconButton icon="trash" label="Delete clothes" onPress={() => setSelected(new Set())} />
          ) : null}
          <IconButton icon="plus" label="Add clothing" variant="filled" onPress={() => router.push('/clothing/add')} />
        </View>
      </View>

      {items.length > 0 ? (
        <>
          <SearchField
            value={filters.search}
            onChangeText={(search) => update({ search })}
            placeholder="Search your closet"
          />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.groups}>
            <Chip label="All" selected={filters.group === 'all'} onPress={() => update({ group: 'all' })} />
            {CATEGORY_GROUPS.map((g) => (
              <Chip
                key={g.id}
                label={g.label}
                selected={filters.group === g.id}
                onPress={() => update({ group: g.id })}
              />
            ))}
          </ScrollView>
          <View style={styles.toolbar}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Filter and sort, ${filterCount} filters active`}
              onPress={() => router.push('/clothing/filters')}
              style={styles.toolbarButton}>
              <Icon name="sliders" size={18} />
              <AppText variant="bodyStrong">{filterCount ? `Filters · ${filterCount}` : 'Filters'}</AppText>
            </Pressable>
            <AppText variant="caption" color="textMuted">
              Sorted by {SORT_LABEL[filters.sort].toLowerCase()}
            </AppText>
          </View>
        </>
      ) : null}
    </View>
  );

  const empty = isLoading ? undefined : isError ? (
    <EmptyState
      title="Couldn't load your closet"
      description="Something went wrong reading this device's storage."
      action={<Button label="Try again" onPress={() => void refetch()} />}
    />
  ) : items.length === 0 ? (
    <EmptyState
      illustration={<GarmentGlyph kind="jacket" size={104} />}
      title="Start your closet"
      description="Photograph a piece you own: lay it flat or hang it up, in good light. Add a top, a bottom and shoes and the stylist can start putting outfits together."
      action={<Button label="Add your first piece" onPress={() => router.push('/clothing/add')} />}
    />
  ) : (
    <EmptyState
      title="Nothing matches"
      description="Try a different search or clear some filters."
      action={
        <Button
          label="Clear search & filters"
          variant="secondary"
          onPress={() => update({ ...DEFAULT_FILTERS, sort: filters.sort })}
        />
      }
    />
  );

  return (
    <SafeAreaView edges={['top']} style={styles.root}>
      {/* Above the list, not at the bottom: the phone's tab bar would cover it there. */}
      {selecting ? (
        <View style={styles.selectionBar}>
          <AppText variant="bodyStrong" style={styles.selectionCount}>
            {selectedIds.length ? `${selectedIds.length} selected` : 'Tap clothes to select'}
          </AppText>
          <Pressable
            accessibilityRole="button"
            disabled={selectedIds.length === 0}
            onPress={() =>
              favorite.mutate(
                { ids: selectedIds, favorite: !allSelectedFavorite },
                { onSuccess: () => setSelected(null) },
              )
            }
            style={[styles.barButton, selectedIds.length === 0 && styles.disabled]}>
            <Icon name={allSelectedFavorite ? 'heart-fill' : 'heart'} size={20} color={colors.onInk} />
            <AppText variant="caption" color="onInk">
              {allSelectedFavorite ? 'Unfavourite' : 'Favourite'}
            </AppText>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            disabled={selectedIds.length === 0}
            onPress={() =>
              confirmDestructive(
                `Delete ${selectedIds.length} ${selectedIds.length === 1 ? 'item' : 'items'}?`,
                'They and their photos will be removed from your closet.',
                'Delete',
                () => remove.mutate(selectedIds, { onSuccess: () => setSelected(null) }),
              )
            }
            style={[styles.barButton, selectedIds.length === 0 && styles.disabled]}>
            <Icon name="trash" size={20} color={colors.onInk} />
            <AppText variant="caption" color="onInk">
              Delete
            </AppText>
          </Pressable>
        </View>
      ) : null}
      <FlatList
        data={visible}
        keyExtractor={(i) => i.id}
        numColumns={2}
        columnWrapperStyle={styles.column}
        contentContainerStyle={styles.list}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        renderItem={({ item }) => (
          <ClothingCard
            item={item}
            width={cardWidth}
            selecting={selecting}
            selected={!!selected?.has(item.id)}
            onPress={onPress}
            onLongPress={onLongPress}
            onToggleFavorite={onToggleFavorite}
          />
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  list: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xxxl * 2, gap: spacing.xl },
  column: { gap: GAP },
  header: { gap: spacing.md, paddingTop: spacing.lg },
  titleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  titleActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  textButton: { minHeight: minTouchTarget, justifyContent: 'center', paddingHorizontal: spacing.sm },
  groups: { gap: spacing.sm, paddingRight: spacing.xl },
  toolbar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  toolbarButton: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: minTouchTarget },
  selectionBar: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.ink,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  selectionCount: { flex: 1, color: colors.onInk },
  barButton: { alignItems: 'center', minWidth: 72, minHeight: minTouchTarget, justifyContent: 'center', gap: 2 },
  disabled: { opacity: 0.4 },
});
