import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { Chip, ChipGroup } from '@/components/Chip';
import { TextField } from '@/components/TextField';
import {
  CATEGORIES,
  CATEGORY_GROUPS,
  FORMALITY_LEVELS,
  ITEM_FITS,
  ITEM_SEASONS,
  ITEM_STYLES,
  MATERIALS,
  PATTERNS,
  SLEEVE_LENGTHS,
  SLEEVED_GROUPS,
  WARDROBE_COLORS,
  categoryFor,
} from '@/features/wardrobe/catalog';
import {
  MAX_NAME_LENGTH,
  parseTags,
  suggestedName,
  type ClothingDraft,
  type DraftErrors,
} from '@/features/wardrobe/model';
import type { Option } from '@/features/profile/preferences';
import { colors, radius, spacing } from '@/theme/tokens';

type Props = {
  draft: ClothingDraft;
  onChange: (next: ClothingDraft) => void;
  errors?: DraftErrors;
  /** Fields filled in automatically with low confidence, shown with a "Please check" hint. */
  check?: readonly string[];
};

type ListField = 'secondaryColors' | 'seasons' | 'styleTags';
type SingleField = 'pattern' | 'material' | 'fit' | 'sleeveLength';

function Section({
  title,
  hint,
  flag,
  children,
}: {
  title: string;
  hint?: string;
  flag?: boolean;
  children: ReactNode;
}) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHead}>
        <AppText variant="overline" color="textMuted">
          {title}
        </AppText>
        {flag ? (
          <AppText
            variant="caption"
            color="accent"
            accessibilityLabel={`${title} was detected with low confidence, please check`}>
            Please check
          </AppText>
        ) : hint ? (
          <AppText variant="caption" color="textSubtle">
            {hint}
          </AppText>
        ) : null}
      </View>
      {children}
    </View>
  );
}

/** Editor for every user-editable clothing attribute. Only the category is required. */
export function ClothingForm({ draft, onChange, errors, check = [] }: Props) {
  const flagged = (field: string) => check.includes(field);
  const [tagText, setTagText] = useState(draft.tags.join(', '));
  const set = (patch: Partial<ClothingDraft>) => onChange({ ...draft, ...patch });
  const toggleList = (field: ListField, id: string) =>
    set({ [field]: draft[field].includes(id) ? draft[field].filter((x) => x !== id) : [...draft[field], id] });
  const single = (field: SingleField, options: readonly Option[]) => (
    <ChipGroup>
      {options.map((o) => (
        <Chip
          key={o.id}
          label={o.label}
          selected={draft[field] === o.id}
          onPress={() => set({ [field]: draft[field] === o.id ? null : o.id })}
        />
      ))}
    </ChipGroup>
  );
  const group = categoryFor(draft.category)?.group;

  return (
    <View style={styles.root}>
      <Section title="Category" hint="Required" flag={flagged('category')}>
        {CATEGORY_GROUPS.map((g) => (
          <View key={g.id} style={styles.categoryGroup}>
            <AppText variant="caption" color="textMuted">
              {g.label}
            </AppText>
            <ChipGroup>
              {CATEGORIES.filter((c) => c.group === g.id).map((c) => (
                <Chip
                  key={c.id}
                  label={c.label}
                  selected={draft.category === c.id}
                  onPress={() => set({ category: c.id })}
                />
              ))}
            </ChipGroup>
          </View>
        ))}
        {errors?.category ? (
          <AppText variant="caption" color="danger" accessibilityLiveRegion="polite">
            {errors.category}
          </AppText>
        ) : null}
      </Section>

      <TextField
        label="Name"
        value={draft.name}
        onChangeText={(name) => set({ name })}
        maxLength={MAX_NAME_LENGTH}
        placeholder={draft.category ? suggestedName(draft.category, draft.primaryColor) : 'e.g. Navy oxford shirt'}
        hint="Leave blank to use the suggestion."
      />

      <Section title="Main colour" flag={flagged('primaryColor')}>
        <ChipGroup>
          {WARDROBE_COLORS.map((c) => (
            <Chip
              key={c.id}
              label={c.label}
              swatch={c.hex}
              selected={draft.primaryColor === c.id}
              onPress={() =>
                set({
                  primaryColor: draft.primaryColor === c.id ? null : c.id,
                  secondaryColors: draft.secondaryColors.filter((x) => x !== c.id),
                })
              }
            />
          ))}
        </ChipGroup>
      </Section>

      <Section title="Other colours">
        <ChipGroup>
          {WARDROBE_COLORS.filter((c) => c.id !== draft.primaryColor).map((c) => (
            <Chip
              key={c.id}
              label={c.label}
              swatch={c.hex}
              selected={draft.secondaryColors.includes(c.id)}
              onPress={() => toggleList('secondaryColors', c.id)}
            />
          ))}
        </ChipGroup>
      </Section>

      <Section title="Pattern" flag={flagged('pattern')}>
        {single('pattern', PATTERNS)}
      </Section>
      <Section title="Material" flag={flagged('material')}>
        {single('material', MATERIALS)}
      </Section>
      <Section title="Fit" flag={flagged('fit')}>
        {single('fit', ITEM_FITS)}
      </Section>
      {group && SLEEVED_GROUPS.includes(group) ? (
        <Section title="Sleeve length" flag={flagged('sleeveLength')}>
          {single('sleeveLength', SLEEVE_LENGTHS)}
        </Section>
      ) : null}

      <Section title="Formality">
        <View style={styles.segmented}>
          {FORMALITY_LEVELS.map((f) => {
            const on = draft.formality === f.value;
            return (
              <Pressable
                key={f.value}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                accessibilityLabel={f.label}
                onPress={() => set({ formality: on ? null : f.value })}
                style={[styles.segment, on && styles.segmentOn]}>
                <AppText variant="caption" color={on ? 'onInk' : 'text'} align="center" style={styles.segmentText}>
                  {f.label}
                </AppText>
              </Pressable>
            );
          })}
        </View>
      </Section>

      <Section title="Seasons">
        <ChipGroup>
          {ITEM_SEASONS.map((s) => (
            <Chip
              key={s.id}
              label={s.label}
              selected={draft.seasons.includes(s.id)}
              onPress={() => toggleList('seasons', s.id)}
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
              selected={draft.styleTags.includes(s.id)}
              onPress={() => toggleList('styleTags', s.id)}
            />
          ))}
        </ChipGroup>
      </Section>

      <TextField
        label="Detail (optional)"
        value={draft.subcategory}
        onChangeText={(subcategory) => set({ subcategory })}
        maxLength={40}
        placeholder="e.g. Oxford, chelsea, crew neck"
      />
      <TextField
        label="Tags (optional)"
        value={tagText}
        onChangeText={(t) => {
          setTagText(t);
          set({ tags: parseTags(t) });
        }}
        placeholder="e.g. gift, linen, travel"
        hint="Separate tags with commas."
        autoCapitalize="none"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: spacing.xl },
  section: { gap: spacing.md },
  sectionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  categoryGroup: { gap: spacing.sm },
  segmented: {
    flexDirection: 'row',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceRaised,
    overflow: 'hidden',
  },
  segment: { flex: 1, minHeight: 48, justifyContent: 'center', paddingHorizontal: 2 },
  segmentOn: { backgroundColor: colors.ink },
  segmentText: { fontSize: 11, lineHeight: 14 },
});
