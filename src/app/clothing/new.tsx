import { useQuery } from '@tanstack/react-query';
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { FormMessage } from '@/components/FormMessage';
import { FormScreen } from '@/components/FormScreen';
import { Icon } from '@/components/Icon';
import { TextLink } from '@/components/TextLink';
import { ClothingForm } from '@/features/wardrobe/components/ClothingForm';
import { ClothingImage } from '@/features/wardrobe/components/ClothingImage';
import { validateDraft, type ClothingDraft, type DraftErrors } from '@/features/wardrobe/model';
import {
  KIND_LABEL,
  analysePhoto,
  similarMessage,
  type AnalysisStage,
  type Candidate,
  type PhotoAnalysis,
} from '@/features/wardrobe/photoAnalysis';
import { useAddQueue } from '@/features/wardrobe/stores';
import { draftFromClassification } from '@/features/wardrobe/suggest';
import { loadWardrobeKnowledge, useAddClothing } from '@/features/wardrobe/useWardrobe';
import { ImageIngestError } from '@/services/images/types';
import { useProcessingConfig } from '@/services/processing/settingsStore';
import { useSessionStore } from '@/store/sessionStore';
import { colors, radius, spacing } from '@/theme/tokens';

const STAGE_TEXT: Record<AnalysisStage, string> = {
  reading: 'Reading photo…',
  processing: 'Removing the background on your PC…',
  tagging: 'Detecting category and colours…',
};

/** Per-photo review state, tied to the analysis it belongs to (a new analysis starts fresh). */
type Review = {
  analysis: PhotoAnalysis;
  /** Pieces ticked on the "we found N pieces" screen. */
  picking: string[];
  /** Pieces confirmed for review; null while the user is still choosing. */
  selected: string[] | null;
  position: number;
  drafts: Record<string, ClothingDraft>;
};

function defaultSelection(candidates: Candidate[]): string[] {
  const main = candidates.filter((c) => !c.notes.some((n) => n.startsWith('Only partly')));
  return (main.length ? main : candidates).map((c) => c.key);
}

/** Add flow for each queued photo: analyse → (choose pieces) → review details → save. */
export default function NewClothing() {
  const { photos, index, mode, advance, clear } = useAddQueue();
  const config = useProcessingConfig();
  const userId = useSessionStore((s) => s.userId);
  const add = useAddClothing();
  const [stage, setStage] = useState<AnalysisStage>('reading');
  const [review, setReview] = useState<Review | null>(null);
  const [errors, setErrors] = useState<DraftErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [showOriginal, setShowOriginal] = useState(false);
  const photo = photos[index];
  const isLastPhoto = index >= photos.length - 1;

  const analysisQuery = useQuery({
    queryKey: ['photo-analysis', index, photo?.uri, mode, config?.url, config?.quality],
    enabled: !!photo,
    retry: false,
    staleTime: Infinity,
    gcTime: 0,
    queryFn: async () => analysePhoto(photo, config, mode, setStage, await loadWardrobeKnowledge(userId)),
  });
  const analysis = analysisQuery.data ?? null;
  const current: Review | null =
    analysis && review?.analysis === analysis
      ? review
      : analysis
        ? {
            analysis,
            picking: defaultSelection(analysis.candidates),
            selected: analysis.candidates.length > 1 ? null : analysis.candidates.map((c) => c.key),
            position: 0,
            drafts: {},
          }
        : null;

  function finish() {
    clear();
    router.back();
    router.navigate('/closet');
  }

  function nextPhoto() {
    if (isLastPhoto) return finish();
    advance();
    setReview(null);
    setErrors({});
    setFormError(null);
    setShowOriginal(false);
    setStage('reading');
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

  const photoTitle = photos.length > 1 ? `Photo ${index + 1} of ${photos.length}` : 'Add clothing';

  // 1. Analysing
  if (!current) {
    const failed = analysisQuery.isError;
    const message =
      analysisQuery.error instanceof ImageIngestError ? analysisQuery.error.message : 'This photo could not be read.';
    return (
      <FormScreen
        footer={
          failed ? (
            <>
              <Button label="Try again" onPress={() => void analysisQuery.refetch()} />
              <TextLink label={isLastPhoto ? 'Close' : 'Skip this photo'} onPress={nextPhoto} />
            </>
          ) : undefined
        }>
        <Stack.Screen options={{ title: photoTitle }} />
        <ClothingImage path={photo.uri} fit="contain" style={styles.preview} accessibilityLabel="Selected photo" />
        {failed ? (
          <FormMessage tone="error" message={message} />
        ) : (
          <View style={styles.progress} accessibilityLiveRegion="polite">
            <ActivityIndicator color={colors.text} />
            <AppText variant="body" color="textMuted">
              {STAGE_TEXT[stage]}
            </AppText>
          </View>
        )}
      </FormScreen>
    );
  }

  const { candidates } = current.analysis;

  // 2. Choose which garments to keep when a photo contains several
  if (current.selected === null) {
    const picked = new Set(current.picking);
    const toggle = (key: string) =>
      setReview({
        ...current,
        picking: picked.has(key) ? current.picking.filter((k) => k !== key) : [...current.picking, key],
      });
    const keys = candidates.map((c) => c.key).filter((k) => picked.has(k));
    return (
      <FormScreen
        footer={
          <>
            <Button
              label={keys.length === 1 ? 'Add 1 piece' : `Add ${keys.length} pieces`}
              disabled={keys.length === 0}
              onPress={() => setReview({ ...current, selected: keys, position: 0, drafts: {} })}
            />
            <TextLink label={isLastPhoto ? 'Cancel' : 'Skip this photo'} onPress={nextPhoto} />
          </>
        }>
        <Stack.Screen options={{ title: photoTitle }} />
        <AppText variant="title">{`We found ${candidates.length} pieces`}</AppText>
        <AppText variant="body" color="textMuted">
          {current.analysis.serverMode === 'worn'
            ? 'Each piece you are wearing was cut out separately. Choose the ones to add to your closet.'
            : 'Each garment was cut out separately. Choose the ones to add to your closet.'}
        </AppText>
        <View style={styles.grid}>
          {candidates.map((c) => {
            const on = picked.has(c.key);
            return (
              <Pressable
                key={c.key}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                accessibilityLabel={KIND_LABEL[c.kind]}
                onPress={() => toggle(c.key)}
                style={[styles.choice, on && styles.choiceOn]}>
                <ClothingImage path={c.previewUri} style={styles.choiceImage} />
                <View style={styles.choiceRow}>
                  <AppText variant="bodyStrong" style={styles.flex}>
                    {KIND_LABEL[c.kind]}
                  </AppText>
                  <View style={[styles.check, on && styles.checkOn]}>
                    {on ? <Icon name="check" size={14} color={colors.onInk} /> : null}
                  </View>
                </View>
                {c.notes.length ? (
                  <AppText variant="caption" color="textMuted" numberOfLines={3}>
                    {c.notes[0]}
                  </AppText>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      </FormScreen>
    );
  }

  // 3. Review one piece at a time
  const queue = candidates.filter((c) => current.selected?.includes(c.key));
  const candidate = queue[current.position];
  if (!candidate) {
    nextPhotoLater(nextPhoto);
    return null;
  }
  const draft = current.drafts[candidate.key] ?? draftFromClassification(candidate.classification);
  const isLastPiece = current.position >= queue.length - 1;
  const setDraft = (next: ClothingDraft) =>
    setReview({ ...current, drafts: { ...current.drafts, [candidate.key]: next } });

  function nextPiece() {
    setErrors({});
    setFormError(null);
    setShowOriginal(false);
    if (isLastPiece) return nextPhoto();
    setReview({ ...current!, position: current!.position + 1 });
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
      await add.mutateAsync({ analysis: current!.analysis, candidate, draft: result.value });
      nextPiece();
    } catch (e) {
      console.warn('[add] save failed', e);
      setFormError(e instanceof ImageIngestError ? e.message : 'Could not save this item. Try again.');
    }
  }

  const processed = !!candidate.processed;
  const analysisError = current.analysis.error;
  const pieceTitle =
    queue.length > 1 ? ` · ${KIND_LABEL[candidate.kind]} (${current.position + 1}/${queue.length})` : '';
  const last = isLastPhoto && isLastPiece;
  const imageUri = showOriginal ? current.analysis.photo.uri : candidate.previewUri;
  const checks = candidate.classification.check;

  return (
    <>
      <Stack.Screen
        options={{ title: `${photos.length > 1 ? `Photo ${index + 1}/${photos.length}` : 'Add details'}${pieceTitle}` }}
      />
      <FormScreen
        footer={
          <>
            <Button
              label={add.isPending ? 'Saving…' : last ? 'Save to closet' : 'Save and continue'}
              loading={add.isPending}
              onPress={save}
            />
            {photos.length > 1 || queue.length > 1 ? <TextLink label="Skip this piece" onPress={nextPiece} /> : null}
          </>
        }>
        <View style={styles.previewWrap}>
          <ClothingImage
            path={imageUri}
            fit="contain"
            style={styles.preview}
            accessibilityLabel={showOriginal ? 'Original photo' : 'Processed garment'}
          />
          {processed ? (
            <View style={styles.segmented}>
              {(['Cut-out', 'Original'] as const).map((label, i) => {
                const on = showOriginal === (i === 1);
                return (
                  <Pressable
                    key={label}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    onPress={() => setShowOriginal(i === 1)}
                    style={[styles.segment, on && styles.segmentOn]}>
                    <AppText variant="caption" color={on ? 'onInk' : 'text'}>
                      {label}
                    </AppText>
                  </Pressable>
                );
              })}
            </View>
          ) : null}
          {candidate.notes.map((n) => (
            <AppText key={n} variant="caption" color="textMuted" align="center">
              {n}
            </AppText>
          ))}
        </View>

        {processed ? null : analysisError ? (
          <View style={styles.notice}>
            <AppText variant="caption" color="textMuted">
              {`Saved as photographed. ${analysisError.message}`}
            </AppText>
            <TextLink label="Try processing again" onPress={() => void analysisQuery.refetch()} />
          </View>
        ) : (
          <View style={styles.notice}>
            <AppText variant="caption" color="textMuted">
              Background removal and automatic category detection run on the StyleMe server on your PC. Without it, only
              colours are detected on this phone.
            </AppText>
            <TextLink label="Set up photo processing" onPress={() => router.push('/processing')} />
          </View>
        )}

        {checks.length > 0 || candidate.classification.category ? (
          <FormMessage
            tone="info"
            message={
              checks.length
                ? 'Filled in automatically. Fields marked "Please check" were hard to tell from the photo.'
                : 'Filled in automatically. Change anything that is not right.'
            }
          />
        ) : null}
        {candidate.similar.length > 0 ? (
          <FormMessage tone="info" message={similarMessage(candidate.similar.map((s) => s.name))} />
        ) : null}
        <FormMessage tone="error" message={formError} />
        <ClothingForm key={candidate.key} draft={draft} onChange={setDraft} errors={errors} check={checks} />
      </FormScreen>
    </>
  );
}

/** Advances after render (used when the review queue is exhausted, e.g. everything was skipped). */
function nextPhotoLater(fn: () => void) {
  setTimeout(fn, 0);
}

const styles = StyleSheet.create({
  previewWrap: { gap: spacing.sm, alignItems: 'center' },
  preview: { width: '100%', aspectRatio: 0.8, maxHeight: 440, borderRadius: radius.xl },
  progress: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, justifyContent: 'center' },
  segmented: {
    flexDirection: 'row',
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    padding: 3,
  },
  segment: { paddingHorizontal: spacing.lg, paddingVertical: spacing.xs + 2, borderRadius: radius.pill },
  segmentOn: { backgroundColor: colors.ink },
  notice: { gap: spacing.xs, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.surface },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  choice: {
    width: '47%',
    gap: spacing.xs,
    padding: spacing.sm,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surfaceRaised,
  },
  choiceOn: { borderColor: colors.ink },
  choiceImage: { width: '100%', aspectRatio: 0.8, borderRadius: radius.md },
  choiceRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  flex: { flex: 1 },
  check: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkOn: { backgroundColor: colors.ink, borderColor: colors.ink },
});
