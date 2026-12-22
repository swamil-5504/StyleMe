import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { FormMessage } from '@/components/FormMessage';
import { FormScreen } from '@/components/FormScreen';
import { TextLink } from '@/components/TextLink';
import { ClothingForm } from '@/features/wardrobe/components/ClothingForm';
import { ClothingImage } from '@/features/wardrobe/components/ClothingImage';
import { EMPTY_DRAFT, validateDraft, type ClothingDraft, type DraftErrors } from '@/features/wardrobe/model';
import { useAddQueue } from '@/features/wardrobe/stores';
import { useAddClothing } from '@/features/wardrobe/useWardrobe';
import { ImageIngestError } from '@/services/images/types';
import { radius, spacing } from '@/theme/tokens';

/** Fill in details for each queued photo, one at a time, then save it to the closet. */
export default function NewClothing() {
  const { photos, index, advance, clear } = useAddQueue();
  const add = useAddClothing();
  const [draft, setDraft] = useState<ClothingDraft>(EMPTY_DRAFT);
  const [errors, setErrors] = useState<DraftErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [formKey, setFormKey] = useState(0);
  const photo = photos[index];
  const isLast = index >= photos.length - 1;

  function finish() {
    clear();
    router.back();
    router.navigate('/closet');
  }

  function next() {
    if (isLast) return finish();
    advance();
    setDraft(EMPTY_DRAFT);
    setErrors({});
    setFormError(null);
    setFormKey((k) => k + 1); // fresh form state (tags text) for the next photo
  }

  async function save() {
    const result = validateDraft(draft);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    setFormError(null);
    try {
      await add.mutateAsync({ photo, draft: result.value });
      next();
    } catch (e) {
      console.warn('[add] save failed', e);
      setFormError(
        e instanceof ImageIngestError ? e.message : 'Could not save this item. Your photo is kept; try again.',
      );
    }
  }

  if (!photo) {
    return (
      <FormScreen footer={<Button label="Back to closet" onPress={finish} />}>
        <EmptyState
          title="No photo selected"
          description="Choose a photo from your library or take one to add an item."
        />
      </FormScreen>
    );
  }

  const ratio = photo.width && photo.height ? photo.width / photo.height : 0.8;

  return (
    <>
      <Stack.Screen options={{ title: photos.length > 1 ? `Item ${index + 1} of ${photos.length}` : 'Add details' }} />
      <FormScreen
        footer={
          <>
            <Button
              label={add.isPending ? 'Saving photo…' : isLast ? 'Save to closet' : 'Save and continue'}
              loading={add.isPending}
              onPress={save}
            />
            {photos.length > 1 ? <TextLink label="Skip this photo" onPress={next} /> : null}
          </>
        }>
        <View style={styles.previewWrap}>
          <ClothingImage
            path={photo.uri}
            fit="contain"
            style={[styles.preview, { aspectRatio: Math.min(Math.max(ratio, 0.6), 1.4) }]}
            accessibilityLabel="Selected photo"
          />
          <AppText variant="caption" color="textMuted" align="center">
            Background removal and automatic tagging arrive in v0.4 and v0.5.
          </AppText>
        </View>
        <FormMessage tone="error" message={formError} />
        <ClothingForm key={formKey} draft={draft} onChange={setDraft} errors={errors} />
      </FormScreen>
    </>
  );
}

const styles = StyleSheet.create({
  previewWrap: { gap: spacing.sm },
  preview: { width: '100%', maxHeight: 420, borderRadius: radius.xl },
});
