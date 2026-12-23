import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Platform, ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Chip, ChipGroup } from '@/components/Chip';
import { TextLink } from '@/components/TextLink';
import { activeFilterCount, BUDGET_OPTIONS, useDiscoverFilters } from '@/features/discover/filters';
import { AESTHETICS, OCCASIONS, SEASONS } from '@/features/profile/preferences';
import { euro } from '@/features/shopping/components/ProductCard';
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

function SwitchRow({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <View style={styles.switchRow}>
      <View style={styles.flex}>
        <AppText variant="bodyStrong">{label}</AppText>
        <AppText variant="caption" color="textMuted">
          {hint}
        </AppText>
      </View>
      <Switch
        accessibilityLabel={label}
        value={value}
        onValueChange={onChange}
        trackColor={{ true: colors.ink, false: colors.border }}
        thumbColor={colors.surfaceRaised}
        {...(Platform.OS === 'web' ? ({ activeThumbColor: colors.surfaceRaised } as object) : {})}
      />
    </View>
  );
}

const SHOWN_GROUPS: CategoryGroupId[] = ['tops', 'bottoms', 'dresses', 'shoes', 'outerwear', 'accessories'];

/** One filter sheet for every look: owned clothes, new clothes from the web, or both. */
export default function StylistFilters() {
  const filters = useDiscoverFilters((s) => s.filters);
  const setFilters = useDiscoverFilters((s) => s.setFilters);
  const reset = useDiscoverFilters((s) => s.reset);
  const [custom, setCustom] = useState(
    filters.budget !== null && !(BUDGET_OPTIONS as readonly number[]).includes(filters.budget)
      ? String(filters.budget)
      : '',
  );
  const toggle = <T,>(list: readonly T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const one = (current: string | null, id: string) => (current === id ? null : id);
  const groupLabel = (id: CategoryGroupId) =>
    id === 'outerwear' ? 'Jackets' : (CATEGORY_GROUPS.find((g) => g.id === id)?.label ?? id);

  return (
    <SafeAreaView edges={['bottom']} style={styles.root}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <AppText variant="title">Filters</AppText>
          {activeFilterCount(filters) > 0 ? (
            <TextLink
              label="Reset"
              onPress={() => {
                setCustom('');
                reset();
              }}
            />
          ) : null}
        </View>

        <View style={styles.switches}>
          <SwitchRow
            label="My wardrobe"
            hint="Use clothes I already own (0 €)"
            value={filters.useWardrobe}
            onChange={(useWardrobe) => setFilters({ useWardrobe })}
          />
          <View style={styles.divider} />
          <SwitchRow
            label="New clothes from the internet"
            hint="Add pieces from shops that deliver to Germany"
            value={filters.useWeb}
            onChange={(useWeb) => setFilters({ useWeb })}
          />
        </View>

        <Section title="Maximum budget" hint="Only new pieces count, shipping included. Your own clothes cost 0 €.">
          <ChipGroup>
            <Chip
              label="No limit"
              selected={filters.budget === null}
              onPress={() => {
                setCustom('');
                setFilters({ budget: null });
              }}
            />
            {BUDGET_OPTIONS.map((b) => (
              <Chip
                key={b}
                label={euro(b)}
                selected={filters.budget === b && !custom}
                onPress={() => {
                  setCustom('');
                  setFilters({ budget: b });
                }}
              />
            ))}
            <View style={[styles.custom, custom ? styles.customActive : null]}>
              <TextInput
                value={custom}
                onChangeText={(t) => {
                  const clean = t.replace(/[^0-9]/g, '').slice(0, 4);
                  setCustom(clean);
                  if (clean) setFilters({ budget: Number(clean) });
                }}
                placeholder="Other"
                placeholderTextColor={colors.textSubtle}
                keyboardType="number-pad"
                accessibilityLabel="Other budget in euros"
                style={styles.customInput}
              />
              <AppText variant="caption">€</AppText>
            </View>
          </ChipGroup>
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
        <Button label="Show looks" onPress={() => router.back()} />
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
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
  flex: { flex: 1 },
  custom: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    backgroundColor: colors.surfaceRaised,
    minHeight: 36,
  },
  customActive: { borderColor: colors.ink, borderWidth: 1 },
  customInput: { minWidth: 44, paddingVertical: spacing.xs, color: colors.text, fontSize: 13 },
  footer: { paddingHorizontal: spacing.xl, paddingVertical: spacing.md },
});
