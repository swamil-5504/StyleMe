import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Switch, TextInput, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { Chip, ChipGroup } from '@/components/Chip';
import { BUDGET_OPTIONS, useDiscoverFilters, type Gender } from '@/features/discover/filters';
import { euro } from '@/features/shopping/components/ProductCard';
import { colors, radius, spacing } from '@/theme/tokens';

const isPreset = (b: number | null) => b === null || (BUDGET_OPTIONS as readonly number[]).includes(b);

/** No limit / 10 / 20 / 50 / 100 € / any amount. Edits the Explore draft filters. */
export function BudgetPicker() {
  const budget = useDiscoverFilters((s) => s.filters.budget);
  const setFilters = useDiscoverFilters((s) => s.setFilters);
  // Text while the field is being edited; otherwise it shows the budget when it is not one of the presets.
  const [editing, setEditing] = useState<string | null>(null);
  const custom = editing ?? (isPreset(budget) ? '' : String(budget));
  const pick = (b: number | null) => {
    setEditing(null);
    setFilters({ budget: b });
  };
  return (
    <ChipGroup>
      {BUDGET_OPTIONS.map((b) => (
        <Chip key={b} label={euro(b)} selected={budget === b && !custom} onPress={() => pick(b)} />
      ))}
      <Chip label="No limit" selected={budget === null} onPress={() => pick(null)} />
      <View style={[styles.custom, custom ? styles.customActive : null]}>
        <TextInput
          value={custom}
          onChangeText={(t) => {
            const clean = t.replace(/[^0-9]/g, '').slice(0, 4);
            setEditing(clean);
            if (clean && Number(clean) > 0) setFilters({ budget: Number(clean) });
          }}
          onBlur={() => setEditing(null)}
          placeholder="Other"
          placeholderTextColor={colors.textSubtle}
          keyboardType="number-pad"
          accessibilityLabel="Other budget in euros"
          style={styles.customInput}
        />
        <AppText variant="caption">€</AppText>
      </View>
    </ChipGroup>
  );
}

const GENDERS: { id: Gender | null; label: string }[] = [
  { id: null, label: 'All' },
  { id: 'women', label: 'Women' },
  { id: 'men', label: 'Men' },
];

/** Segmented "All / Women / Men" for online products. */
export function GenderPicker() {
  const gender = useDiscoverFilters((s) => s.filters.gender);
  const setFilters = useDiscoverFilters((s) => s.setFilters);
  return (
    <View style={styles.segment} accessibilityRole="radiogroup">
      {GENDERS.map((g) => {
        const on = gender === g.id;
        return (
          <Pressable
            key={g.label}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            onPress={() => setFilters({ gender: g.id })}
            style={[styles.segmentItem, on && styles.segmentOn]}>
            <AppText variant="caption" color={on ? 'onInk' : 'text'} style={styles.segmentText}>
              {g.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

export function SwitchRow({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint?: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <View style={styles.switchRow}>
      <View style={styles.flex}>
        <AppText variant="bodyStrong">{label}</AppText>
        {hint ? (
          <AppText variant="caption" color="textMuted">
            {hint}
          </AppText>
        ) : null}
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

/** "Include my wardrobe items" / "Include new online products". */
export function SourceSwitches() {
  const filters = useDiscoverFilters((s) => s.filters);
  const setFilters = useDiscoverFilters((s) => s.setFilters);
  return (
    <View>
      <SwitchRow
        label="Include my wardrobe items"
        hint="Clothes you own count as 0 €"
        value={filters.useWardrobe}
        onChange={(useWardrobe) => setFilters({ useWardrobe })}
      />
      <View style={styles.divider} />
      <SwitchRow
        label="Include new online products"
        hint="Shops that deliver to Germany"
        value={filters.useWeb}
        onChange={(useWeb) => setFilters({ useWeb })}
      />
    </View>
  );
}

const styles = StyleSheet.create({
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
  segment: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    alignSelf: 'flex-start',
  },
  segmentItem: { paddingHorizontal: spacing.lg, minHeight: 34, justifyContent: 'center', borderRadius: radius.pill },
  segmentOn: { backgroundColor: colors.ink },
  segmentText: { fontWeight: '600' },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
});
