import { ruleClassifier } from '@/ml/classification/ruleClassifier';
import type { Classification } from '@/ml/classification/types';
import { extractColors, type ColorAnalysis } from '@/ml/color/extractColors';
import { photoColorSample, preparePhoto } from '@/services/images/imageStore';
import type { PickedPhoto, PreparedPhoto, ProcessedImages } from '@/services/images/types';
import { processPhoto } from '@/services/processing/client';
import {
  ProcessingError,
  type GarmentKind,
  type ProcessedGarment,
  type ProcessingConfig,
  type ProcessingMode,
} from '@/services/processing/types';
import { base64ToBytes } from '@/utils/base64';

export type AnalysisStage = 'reading' | 'processing' | 'tagging';

/** One garment found in a photo, ready to be reviewed and saved as an item. */
export type Candidate = {
  key: string;
  kind: GarmentKind | 'original';
  /** Displayable image (data URL or file URI). */
  previewUri: string;
  processed: ProcessedImages | null;
  classification: Classification;
  /** Things the user should know before saving ("only partly in the photo"). */
  notes: string[];
};

export type PhotoAnalysis = {
  photo: PreparedPhoto;
  candidates: Candidate[];
  /** "server" when the PC processed it; "device" when only on-phone analysis ran. */
  processedBy: 'server' | 'device';
  /** Why server processing did not happen, when it was attempted. */
  error: ProcessingError | null;
  serverMode: 'single' | 'worn' | 'flatlay' | null;
};

export const KIND_LABEL: Record<Candidate['kind'], string> = {
  original: 'Photo',
  item: 'Garment',
  top: 'Top',
  bottom: 'Bottoms',
  dress: 'Dress',
  shoes: 'Shoes',
  hat: 'Hat',
  bag: 'Bag',
  scarf: 'Scarf',
};

function garmentColors(g: ProcessedGarment): ColorAnalysis {
  return extractColors({
    width: g.sample.width,
    height: g.sample.height,
    data: base64ToBytes(g.sample.rgba),
    hasAlpha: true,
  });
}

function notesFor(g: ProcessedGarment): string[] {
  const notes: string[] = [];
  if (g.steps.partial) notes.push('Only partly in the photo: parts that were not visible are not recreated.');
  if (g.steps.low_resolution) notes.push('Small in the photo, so the image is soft. A closer photo looks sharper.');
  if (g.steps.coverage < 0.03 && g.kind === 'item')
    notes.push('Only a small area was kept. Check that it is the garment.');
  return notes;
}

/** Turns a server garment into a reviewable candidate. Exported for tests. */
export function candidateFromGarment(g: ProcessedGarment, index: number): Candidate {
  return {
    key: `${g.kind}-${index}`,
    kind: g.kind,
    previewUri: `data:image/jpeg;base64,${g.preview.jpeg}`,
    processed: {
      masterPng: g.master.png,
      previewJpeg: g.preview.jpeg,
      thumbnailJpeg: g.thumbnail.jpeg,
      width: g.preview.width,
      height: g.preview.height,
    },
    classification: ruleClassifier.classify({ tags: g.tags, colors: garmentColors(g) }),
    notes: notesFor(g),
  };
}

async function originalCandidate(photo: PreparedPhoto): Promise<Candidate> {
  let colors: ColorAnalysis | null = null;
  try {
    colors = extractColors(await photoColorSample(photo.uri));
  } catch (error) {
    console.warn('[analysis] colour sample failed', error);
  }
  return {
    key: 'original-0',
    kind: 'original',
    previewUri: photo.uri,
    processed: null,
    classification: ruleClassifier.classify({ colors }),
    notes: [],
  };
}

/**
 * Reads the photo, sends it to the paired PC for background removal / garment extraction / tagging when one is
 * configured, and always falls back to the original photo with on-device colour detection.
 */
export async function analysePhoto(
  picked: PickedPhoto,
  config: ProcessingConfig | null,
  mode: ProcessingMode,
  onStage?: (stage: AnalysisStage) => void,
): Promise<PhotoAnalysis> {
  onStage?.('reading');
  const photo = await preparePhoto(picked);
  return analysePrepared(photo, config, mode, onStage);
}

export async function analysePrepared(
  photo: PreparedPhoto,
  config: ProcessingConfig | null,
  mode: ProcessingMode,
  onStage?: (stage: AnalysisStage) => void,
): Promise<PhotoAnalysis> {
  let error: ProcessingError | null = null;
  if (config) {
    onStage?.('processing');
    try {
      const response = await processPhoto(config, photo.base64, mode);
      onStage?.('tagging');
      if (response.garments.length > 0) {
        return {
          photo,
          candidates: response.garments.map(candidateFromGarment),
          processedBy: 'server',
          error: null,
          serverMode: response.mode,
        };
      }
      error = new ProcessingError('failed', 'No garment was found in this photo.');
    } catch (e) {
      error = e instanceof ProcessingError ? e : new ProcessingError('failed', 'Processing failed.');
    }
  }
  onStage?.('tagging');
  return { photo, candidates: [await originalCandidate(photo)], processedBy: 'device', error, serverMode: null };
}
