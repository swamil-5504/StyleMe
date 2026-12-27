import { router } from 'expo-router';
import { type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Chip, ChipGroup } from '@/components/Chip';
import { TextLink } from '@/components/TextLink';
import { BudgetPicker, GenderPicker, SourceSwitches } from '@/features/discover/components/FilterControls';
import { activeFilterCount, useDiscoverFilters } from '@/features/discover/filters';
import { AESTHETICS, OCCASIONS, SEASONS } from '@/features/profile/preferences';
import { CATEGORY_GROUPS, WARDROBE_COLORS, type CategoryGroupId } from '@/features/wardrobe/catalog';
import { colors, radius, spacing } from '@/theme/tokens';

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <AppText variant="overline" color="textMuted">
        {title}
      </AppText>
      {hint ? (
        <AppText variant="caption" color="textMuted">
          {hint}
        </AppText>
      ) : null}
      {children}
    </View>
  );
}

const SHOWN_GROUPS: CategoryGroupId[] = ['tops', 'bottoms', 'dresses', 'shoes', 'outerwear', 'accessories'];

/** All Explore filters. Changes apply when "Generate outfits" is pressed. */
export default function StylistFilters() {
  const filters = useDiscoverFilters((s) => s.filters);
  const setFilters = useDiscoverFilters((s) => s.setFilters);
  const reset = useDiscoverFilters((s) => s.reset);
  const generate = useDiscoverFilters((s) => s.generate);
  const toggle = <T,>(list: readonly T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const one = (current: string | null, id: string) => (current === id ? null : id);
  const groupLabel = (id: CategoryGroupId) =>
    id === 'outerwear' ? 'Jackets' : (CATEGORY_GROUPS.find((g) => g.id === id)?.label ?? id);

  return (
    <SafeAreaView edges={['bottom']} style={styles.root}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <AppText variant="title">Filters</AppText>
          {activeFilterCount(filters) > 0 ? <TextLink label="Reset" onPress={reset} /> : null}
        </View>

        <View style={styles.switches}>
          <SourceSwitches />
        </View>

        <Section title="Clothing" hint="For new online products.">
          <GenderPicker />
        </Section>

        <Section title="Maximum budget" hint="Only new pieces count, shipping included. Your own clothes cost 0 €.">
          <BudgetPicker />
        </Section>

        <Section title="Occasion">
          <ChipGroup>
            {OCCASIONS.map((o) => (
              <Chip
                key={o.id}
                label={o.label}
                selected={filters.occasion === o.id}
                onPress={() => setFilters({ occasion: one(filters.occasion, o.id) })}
              />
            ))}
          </ChipGroup>
        </Section>

        <Section title="Style">
          <ChipGroup>
            {AESTHETICS.map((a) => (
              <Chip
                key={a.id}
                label={a.label}
                selected={filters.style === a.id}
                onPress={() => setFilters({ style: one(filters.style, a.id) })}
              />
            ))}
          </ChipGroup>
        </Section>

        <Section title="Pieces in the outfit" hint="An outfit needs a top and bottoms, or a dress.">
          <ChipGroup>
            {SHOWN_GROUPS.map((g) => (
              <Chip
                key={g}
                label={groupLabel(g)}
                selected={filters.groups.includes(g)}
                onPress={() => setFilters({ groups: toggle(filters.groups, g) })}
              />
            ))}
          </ChipGroup>
        </Section>

        <Section title="Colours" hint="Every look includes at least one of these.">
          <ChipGroup>
            {WARDROBE_COLORS.map((c) => (
              <Chip
                key={c.id}
                label={c.label}
                swatch={c.hex}
                selected={filters.colors.includes(c.id)}
                onPress={() => setFilters({ colors: toggle(filters.colors, c.id) })}
              />
            ))}
          </ChipGroup>
        </Section>

        <Section title="Season">
          <ChipGroup>
            {SEASONS.map((s) => (
              <Chip
                key={s.id}
                label={s.label}
                selected={filters.season === s.id}
                onPress={() => setFilters({ season: one(filters.season, s.id) })}
              />
            ))}
          </ChipGroup>
        </Section>
      </ScrollView>
      <View style={styles.footer}>
        <Button
          label="Generate outfits"
          onPress={() => {
            generate();
            useDiscoverFilters.getState().setTab('explore');
            router.back();
          }}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.xl, gap: spacing.xl },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  section: { gap: spacing.md },
  switches: {
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceRaised,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    paddingHorizontal: spacing.lg,
  },
  footer: { paddingHorizontal: spacing.xl, paddingVertical: spacing.md },
});
