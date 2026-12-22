import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { FormMessage } from '@/components/FormMessage';
import { FormScreen } from '@/components/FormScreen';
import { completeOnboarding } from '@/features/auth/session';
import { PREFERENCE_SECTIONS } from '@/features/onboarding/sections';
import { useProfileDraft } from '@/features/onboarding/useProfileDraft';
import { useSaveProfile } from '@/features/profile/useProfile';
import { colors, minTouchTarget, radius, spacing } from '@/theme/tokens';

export default function Onboarding() {
  const { draft, setDraft, ready } = useProfileDraft();
  const save = useSaveProfile();
  const [step, setStep] = useState(0);
  const section = PREFERENCE_SECTIONS[step];
  const isLast = step === PREFERENCE_SECTIONS.length - 1;

  async function finish() {
    try {
      await save.mutateAsync(draft); // skipping still keeps anything already entered
      completeOnboarding();
      router.replace('/home');
    } catch (e) {
      console.warn('[onboarding] save failed', e);
    }
  }

  return (
    <View style={styles.root}>
      <SafeAreaView edges={['top']} style={styles.topBar}>
        <View style={styles.topRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back"
            disabled={step === 0}
            onPress={() => setStep((s) => Math.max(0, s - 1))}
            style={[styles.topButton, step === 0 && styles.hidden]}>
            <AppText variant="bodyStrong">Back</AppText>
          </Pressable>
          <AppText variant="overline" color="textMuted">
            {step + 1} of {PREFERENCE_SECTIONS.length}
          </AppText>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Skip setup"
            disabled={save.isPending}
            onPress={finish}
            style={styles.topButton}>
            <AppText variant="bodyStrong" color="textMuted" align="right">
              Skip
            </AppText>
          </Pressable>
        </View>
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${((step + 1) / PREFERENCE_SECTIONS.length) * 100}%` }]} />
        </View>
      </SafeAreaView>

      <FormScreen
        footer={
          <Button
            label={isLast ? 'Finish' : 'Continue'}
            loading={save.isPending}
            disabled={!ready}
            onPress={() => (isLast ? finish() : setStep((s) => s + 1))}
          />
        }>
        <Animated.View key={section.key} entering={FadeIn.duration(250)} style={styles.section}>
          <View style={styles.heading}>
            <AppText variant="title" accessibilityRole="header">
              {section.title}
            </AppText>
            <AppText variant="body" color="textMuted">
              {section.subtitle}
            </AppText>
          </View>
          <FormMessage tone="error" message={save.isError ? 'Could not save your preferences. Try again.' : null} />
          {section.render({ draft, update: setDraft })}
        </Animated.View>
      </FormScreen>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  topBar: { paddingHorizontal: spacing.xl, backgroundColor: colors.background },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  topButton: { minWidth: 64, minHeight: minTouchTarget, justifyContent: 'center' },
  hidden: { opacity: 0 },
  track: { height: 3, borderRadius: radius.pill, backgroundColor: colors.surface, overflow: 'hidden' },
  fill: { height: 3, backgroundColor: colors.text },
  section: { gap: spacing.lg },
  heading: { gap: spacing.xs, marginTop: spacing.md },
});
