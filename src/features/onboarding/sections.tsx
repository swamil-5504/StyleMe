import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { Chip, ChipGroup } from '@/components/Chip';
import { TextField } from '@/components/TextField';
import {
  AESTHETICS,
  CLOTHING_PREFERENCES,
  COLORS,
  FITS,
  MAX_DISPLAY_NAME_LENGTH,
  OCCASIONS,
  OUTFIT_TYPES,
  SEASONS,
  SIZE_FIELDS,
  type Option,
} from '@/features/profile/preferences';
import type { ProfileDraft } from '@/features/profile/useProfile';
import { spacing } from '@/theme/tokens';

export type SectionProps = { draft: ProfileDraft; update: (fn: (d: ProfileDraft) => ProfileDraft) => void };

export type PreferenceSection = {
  key: string;
  title: string;
  subtitle: string;
  render: (p: SectionProps) => ReactNode;
};

function toggle(list: string[], id: string): string[] {
  return list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
}

type ListKey =
  | 'preferredStyles'
  | 'dislikedStyles'
  | 'preferredColors'
  | 'clothingPreferences'
  | 'favoriteOutfitTypes'
  | 'preferredOccasions'
  | 'preferredSeasons';

function MultiSelect({
  options,
  field,
  draft,
  update,
  tone,
}: SectionProps & { options: readonly Option[]; field: ListKey; tone?: 'choose' | 'avoid' }) {
  return (
    <ChipGroup>
      {options.map((o) => (
        <Chip
          key={o.id}
          label={o.label}
          tone={tone}
          swatch={'hex' in o ? (o as { hex: string }).hex : undefined}
          selected={draft.preferences[field].includes(o.id)}
          onPress={() =>
            update((d) => {
              const next = { ...d.preferences, [field]: toggle(d.preferences[field], o.id) };
              // Liking a style removes it from "not for me" and vice versa.
              if (field === 'preferredStyles') next.dislikedStyles = next.dislikedStyles.filter((s) => s !== o.id);
              if (field === 'dislikedStyles') next.preferredStyles = next.preferredStyles.filter((s) => s !== o.id);
              return { ...d, preferences: next };
            })
          }
        />
      ))}
    </ChipGroup>
  );
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={styles.group}>
      <AppText variant="overline" color="textMuted">
        {label}
      </AppText>
      {children}
    </View>
  );
}

export const PREFERENCE_SECTIONS: PreferenceSection[] = [
  {
    key: 'name',
    title: 'What should we call you?',
    subtitle: 'Used for your greeting. You can leave it blank.',
    render: ({ draft, update }) => (
      <TextField
        label="Name"
        value={draft.displayName}
        onChangeText={(displayName) => update((d) => ({ ...d, displayName }))}
        maxLength={MAX_DISPLAY_NAME_LENGTH}
        autoComplete="given-name"
        textContentType="givenName"
        placeholder="Your name"
      />
    ),
  },
  {
    key: 'aesthetics',
    title: 'Which aesthetics feel like you?',
    subtitle: 'Pick as many as you like. The stylist leans towards these.',
    render: (p) => (
      <>
        <MultiSelect {...p} options={AESTHETICS} field="preferredStyles" />
        <Group label="Not for me">
          <MultiSelect {...p} options={AESTHETICS} field="dislikedStyles" tone="avoid" />
        </Group>
      </>
    ),
  },
  {
    key: 'colors',
    title: 'Favourite colours',
    subtitle: 'Colours you enjoy wearing.',
    render: (p) => <MultiSelect {...p} options={COLORS} field="preferredColors" />,
  },
  {
    key: 'fit',
    title: 'How you like to dress',
    subtitle: 'Helps match silhouettes and outfit styles.',
    render: (p) => (
      <>
        <Group label="Clothing">
          <MultiSelect {...p} options={CLOTHING_PREFERENCES} field="clothingPreferences" />
        </Group>
        <Group label="Preferred fit">
          <ChipGroup>
            {FITS.map((f) => (
              <Chip
                key={f.id}
                label={f.label}
                selected={p.draft.preferences.preferredFit === f.id}
                onPress={() =>
                  p.update((d) => ({
                    ...d,
                    preferences: { ...d.preferences, preferredFit: d.preferences.preferredFit === f.id ? null : f.id },
                  }))
                }
              />
            ))}
          </ChipGroup>
        </Group>
        <Group label="Favourite outfits">
          <MultiSelect {...p} options={OUTFIT_TYPES} field="favoriteOutfitTypes" />
        </Group>
      </>
    ),
  },
  {
    key: 'occasions',
    title: 'Where you dress for',
    subtitle: 'Occasions and seasons you want suggestions for.',
    render: (p) => (
      <>
        <Group label="Occasions">
          <MultiSelect {...p} options={OCCASIONS} field="preferredOccasions" />
        </Group>
        <Group label="Seasons">
          <MultiSelect {...p} options={SEASONS} field="preferredSeasons" />
        </Group>
      </>
    ),
  },
  {
    key: 'sizes',
    title: 'Sizes',
    subtitle: 'Optional, and only stored on this device.',
    render: ({ draft, update }) => (
      <>
        {SIZE_FIELDS.map((f) => (
          <TextField
            key={f.id}
            label={f.label}
            placeholder={f.placeholder}
            value={draft.preferences.sizes[f.id] ?? ''}
            maxLength={16}
            onChangeText={(v) =>
              update((d) => ({ ...d, preferences: { ...d.preferences, sizes: { ...d.preferences.sizes, [f.id]: v } } }))
            }
          />
        ))}
      </>
    ),
  },
];

const styles = StyleSheet.create({
  group: { gap: spacing.md, marginTop: spacing.lg },
});
