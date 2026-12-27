import { ruleClassifier } from '@/ml/classification/ruleClassifier';
import type { Classification } from '@/ml/classification/types';
import { extractColors, type ColorAnalysis } from '@/ml/color/extractColors';
import { decodeEmbedding, type EncodedEmbedding } from '@/ml/embeddings/embedding';
import { personalizeTags, type LabelledExample } from '@/ml/embeddings/personalTagger';
import { findSimilarOwned, type OwnedItem, type SimilarItem } from '@/ml/embeddings/similarItems';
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
  /** The garment's image embedding from the server, stored with the item when it is saved. */
  embedding: EncodedEmbedding | null;
  /** Clothes the user already owns that look like this one (same category and colour, very similar image). */
  similar: SimilarItem[];
};

/** What the app knows about the user's wardrobe that helps with a new photo (decoded embeddings of saved items). */
export type WardrobeKnowledge = { examples: LabelledExample[]; owned: OwnedItem[] };

export const NO_KNOWLEDGE: WardrobeKnowledge = { examples: [], owned: [] };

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

/** "Looks similar to “Black tee” in your closet." (one, two, or "and N more"). */
export function similarMessage(names: string[]): string {
  const quoted = names.map((n) => `“${n}”`);
  const list =
    quoted.length === 1
      ? quoted[0]
      : quoted.length === 2
        ? `${quoted[0]} and ${quoted[1]}`
        : `${quoted[0]}, ${quoted[1]} and ${quoted.length - 2} more`;
  return `Looks similar to ${list} in your closet. You can still save it if it is a different piece.`;
}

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

/**
 * Turns a server garment into a reviewable candidate. The tagger's answers are adjusted by what the user's saved
 * items look like (learning from their corrections), and similar owned clothes are looked up. Exported for tests.
 */
export function candidateFromGarment(
  g: ProcessedGarment,
  index: number,
  knowledge: WardrobeKnowledge = NO_KNOWLEDGE,
): Candidate {
  const embedding = decodeEmbedding(g.embedding);
  const tags = personalizeTags(g.tags, embedding, knowledge.examples);
  const classification = ruleClassifier.classify({ tags, colors: garmentColors(g) });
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
    classification,
    notes: notesFor(g),
    embedding: embedding ? (g.embedding ?? null) : null,
    similar: findSimilarOwned(embedding, classification, knowledge.owned),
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
    embedding: null,
    similar: [],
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
  knowledge: WardrobeKnowledge = NO_KNOWLEDGE,
): Promise<PhotoAnalysis> {
  onStage?.('reading');
  const photo = await preparePhoto(picked);
  return analysePrepared(photo, config, mode, onStage, knowledge);
}

export async function analysePrepared(
  photo: PreparedPhoto,
  config: ProcessingConfig | null,
  mode: ProcessingMode,
  onStage?: (stage: AnalysisStage) => void,
  knowledge: WardrobeKnowledge = NO_KNOWLEDGE,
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
          candidates: response.garments.map((g, i) => candidateFromGarment(g, i, knowledge)),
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
