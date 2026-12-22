import { router, Stack } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { FormMessage } from '@/components/FormMessage';
import { FormScreen } from '@/components/FormScreen';
import { PREFERENCE_SECTIONS } from '@/features/onboarding/sections';
import { useProfileDraft } from '@/features/onboarding/useProfileDraft';
import { useSaveProfile } from '@/features/profile/useProfile';
import { colors, spacing } from '@/theme/tokens';

/** Edit every onboarding answer on one page. */
export default function Preferences() {
  const { draft, setDraft, ready } = useProfileDraft();
  const save = useSaveProfile();

  return (
    <>
      <Stack.Screen options={{ title: 'Style preferences' }} />
      <FormScreen
        footer={
          <Button
            label="Save"
            loading={save.isPending}
            disabled={!ready}
            onPress={() => save.mutate(draft, { onSuccess: () => router.back() })}
          />
        }>
        <FormMessage tone="error" message={save.isError ? 'Could not save your preferences. Try again.' : null} />
        {PREFERENCE_SECTIONS.map((section) => (
          <View key={section.key} style={styles.section}>
            <AppText variant="heading">{section.title}</AppText>
            {section.render({ draft, update: setDraft })}
          </View>
        ))}
      </FormScreen>
    </>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: spacing.md,
    paddingBottom: spacing.xl,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
});
