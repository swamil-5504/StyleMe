import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Chip, ChipGroup } from '@/components/Chip';
import { TextLink } from '@/components/TextLink';
import { FORMALITY_LEVELS, ITEM_SEASONS, ITEM_STYLES, PATTERNS, WARDROBE_COLORS } from '@/features/wardrobe/catalog';
import { activeFilterCount, applyWardrobeQuery, type WardrobeSort } from '@/features/wardrobe/query';
import { useWardrobeFilters } from '@/features/wardrobe/stores';
import { useWardrobeItems } from '@/features/wardrobe/useWardrobe';
import { colors, spacing } from '@/theme/tokens';

const SORTS: { id: WardrobeSort; label: string }[] = [
  { id: 'recent', label: 'Recently added' },
  { id: 'category', label: 'Category' },
  { id: 'color', label: 'Colour' },
];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <AppText variant="overline" color="textMuted">
        {title}
      </AppText>
      {children}
    </View>
  );
}

export default function Filters() {
  const { filters, update, toggle, resetSheet } = useWardrobeFilters();
  const { data: items = [] } = useWardrobeItems();
  const matches = applyWardrobeQuery(items, filters).length;

  return (
    <SafeAreaView edges={['bottom']} style={styles.root}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <AppText variant="title">Filter & sort</AppText>
          {activeFilterCount(filters) > 0 ? <TextLink label="Reset" onPress={resetSheet} /> : null}
        </View>
        <Section title="Sort by">
          <ChipGroup>
            {SORTS.map((s) => (
              <Chip
                key={s.id}
                label={s.label}
                selected={filters.sort === s.id}
                onPress={() => update({ sort: s.id })}
              />
            ))}
          </ChipGroup>
        </Section>
        <Section title="Show">
          <ChipGroup>
            <Chip
              label="Favourites only"
              selected={filters.favoritesOnly}
              onPress={() => update({ favoritesOnly: !filters.favoritesOnly })}
            />
          </ChipGroup>
        </Section>
        <Section title="Colour">
          <ChipGroup>
            {WARDROBE_COLORS.map((c) => (
              <Chip
                key={c.id}
                label={c.label}
                swatch={c.hex}
                selected={filters.colors.includes(c.id)}
                onPress={() => toggle('colors', c.id)}
              />
            ))}
          </ChipGroup>
        </Section>
        <Section title="Season">
          <ChipGroup>
            {ITEM_SEASONS.map((s) => (
              <Chip
                key={s.id}
                label={s.label}
                selected={filters.seasons.includes(s.id)}
                onPress={() => toggle('seasons', s.id)}
              />
            ))}
          </ChipGroup>
        </Section>
        <Section title="Style">
          <ChipGroup>
            {ITEM_STYLES.map((s) => (
              <Chip
                key={s.id}
                label={s.label}
                selected={filters.styles.includes(s.id)}
                onPress={() => toggle('styles', s.id)}
              />
            ))}
          </ChipGroup>
        </Section>
        <Section title="Formality">
          <ChipGroup>
            {FORMALITY_LEVELS.map((f) => (
              <Chip
                key={f.value}
                label={f.label}
                selected={filters.formality.includes(f.value)}
                onPress={() => toggle('formality', f.value)}
              />
            ))}
          </ChipGroup>
        </Section>
        <Section title="Pattern">
          <ChipGroup>
            {PATTERNS.map((p) => (
              <Chip
                key={p.id}
                label={p.label}
                selected={filters.patterns.includes(p.id)}
                onPress={() => toggle('patterns', p.id)}
              />
            ))}
          </ChipGroup>
        </Section>
      </ScrollView>
      <View style={styles.footer}>
        <Button label={matches === 1 ? 'Show 1 item' : `Show ${matches} items`} onPress={() => router.back()} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.xl, gap: spacing.xl },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  section: { gap: spacing.md },
  footer: { paddingHorizontal: spacing.xl, paddingVertical: spacing.md },
});
