# Image processing & clothing intelligence (v0.4–v0.5)

## Why a PC server

Expo Go (the only way to run StyleMe on an iPhone without a paid Apple Developer account) cannot load custom native
ML runtimes such as Core ML or ONNX Runtime. Segmentation models therefore run in a small Python server on the
user's own PC (`server/`), reached over the local Wi-Fi. When a development build becomes possible (paid Apple
account), the same `ImageProcessor` steps can move on-device (Core ML / ONNX Runtime Mobile) behind the same client
interface, with no change to the app's screens or data.

Privacy: the phone sends photos only to the PC the user paired with (pairing is the explicit consent). The server
processes in memory and writes nothing to disk; every request needs the pairing code (`X-StyleMe-Token`), which the
app keeps in the iOS Keychain / Android Keystore.

## Pipeline (server/styleme_server)

1. **Ingest** (`imaging.load_image`): decode, apply EXIF orientation, cap at 2048 px, reject corrupt input.
   The app has already re-encoded HEIC to JPEG.
2. **Person check** (`ml.GarmentParser`, SegFormer-B2 ATR labels): if hair/face/arms/legs cover ≥ 1 % of the photo
   it is treated as a photo of someone wearing an outfit, whatever mode was chosen. For those photos a second,
   detailed pass runs on a crop around the person, keeping the aspect ratio, at up to 1024 px / 0.6 MP. Logits are
   upsampled before the softmax so label boundaries stay sharp.
3. **Background matte** (`ml.Segmenter`): IS-Net (fast) or BiRefNet (quality) salient-object segmentation.
4. **Garments**
   - Worn: per group (top, bottom, dress, shoes, hat, bag, scarf) take the parser's probabilities, sharpen them,
     intersect with the finer background matte for the outer outline, tighten the edge. A torso labelled partly
     "dress" and partly "top" is reconciled into one garment. Worn garments are not straightened.
   - Flat lay ("Outfit or several" mode, no person): the matte is split into separate pieces; two similar,
     side-by-side pieces (a pair of shoes) stay together.
   - Single: one garment.
5. **Refine** (`imaging.refine_alpha`, on the garment's bounding box only):
   - keep main regions (drops specks, keeps the second shoe), fill pinholes but not real openings, trim thin
     protrusions such as hanger hooks
   - smooth the outline with a signed-distance blur (removes stair-steps without changing the area)
   - **colour** guided filter (fast variant: coefficients at ≤ 640 px, applied at full resolution), so edges follow the
     fabric even where garment and background have the same brightness
   - smoothstep edge
   - worn garments: skin labels (face, arms, legs) are subtracted, so hands resting on a garment are removed
   - close-ups: when the parser sees a garment over ≥ 30 % of the photo but the salient matte covers < 40 % of it
     (e.g. it kept only a label), the garment region is used instead
   - colour decontamination of edge pixels
6. **Straighten** (`imaging.estimate_straightening`): search −20°…20° for the rotation that makes the silhouette most
   mirror-symmetric; apply only if symmetry ≥ 0.80 and improves by ≥ 0.03. Perspective is never warped: it cannot be
   estimated reliably from one garment mask, and warping would distort the garment.
7. **Clean up** (optional, "Clean up image" setting):
   - Single and flat-lay garments get the **studio finish** (`imaging.smooth_silhouette` + `imaging.studio_finish`):
     a clean outline without fuzz or stray fibres, lint and pilling removed, the soft shading of creases flattened
     with an edge-preserving filter (seams, prints and logos are protected, so creases are softened, not repainted),
     even lighting, slightly fresher colour with the hue kept, deeper faded blacks and light sharpening. No fabric is
     generated. The **Clean-up strength** setting (`finish`: `standard` or `strong`, parameters in
     `imaging.FINISH_LEVELS`) decides how hard it works; Strong is for very creased or frizzy clothes and leaves the
     weave texture smoother.
   - Worn garments and the wearer get only the light `imaging.enhance` (bilateral denoise, gentle CLAHE + unsharp
     mask on lightness, mean lightness restored), so skin and faces are never "ironed".
8. **Outputs** per garment: transparent PNG master (never flattened), 1024×1280 preview on #E9E9E9, 512×640
   thumbnail (resized from the preview), 64 px RGBA colour sample, and flags (`partial` = runs off the photo,
   `low_resolution`, coverage, `finish`, `view`).
   - The **master is always the garment alone** (it is what outfit boards lay side by side); the colour sample and
     tags are taken from it.
   - Single and flat-lay garments (`view: product`): the preview is the master on the backdrop with a soft contact
     shadow (premultiplied-alpha resize: no fringes).
   - Worn garments (`view: on_model`): the preview and thumbnail show the wearer, background removed, framed around
     the garment like an on-model shop photo (`imaging.frame_window`, `imaging.compose_framed`; small items such as
     shoes get more room). If the background matte covers < 70 % of the person the parser sees (it kept only a
     print, or nothing), the parser's person region is added to it; if the frame still misses the garment, that
     garment falls back to the product view, so no image is ever blank.
   - The 64 px **colour sample** has the room light's colour cast removed (`imaging.white_balance_gains`): the light's
     colour is estimated from the near-neutral background pixels around the garment (shades-of-grey, p = 6, in
     linear light), strongly coloured surfaces and clipped highlights are ignored, and gains are capped at -20 % /
     +25 %. No clear cast (or a pure-white studio backdrop) means no change. The stored images keep the colours as
     photographed; only the colour naming uses the corrected sample. `steps.white_balance` reports the gains.
9. **Tags** (`ml.Tagger`, Marqo-FashionSigLIP zero-shot by default; `--tagger fashion-clip` for FashionCLIP):
   category (restricted to the parser group in worn mode), pattern, material, sleeve, fit, style, each a softmax over
   averaged prompt variants (`labels.py`). Tagging uses the garment alone, never the on-model frame.
10. **Embedding**: the tagger's L2-normalised image embedding of the garment (768 values for FashionSigLIP) is
    returned as float16 base64 with its model key (`embedding: {model, dims, f16}`). The app stores it per item.

Accuracy is measured with `server/eval` (see [server/eval/README.md](../server/eval/README.md)) instead of by eye.

## On the phone (src/ml)

- `color/extractColors.ts`: CIELAB k-means (deterministic initialisation), CIEDE2000 matching to several reference
  shades per named colour, folding of shadow/highlight clusters into the fabric colour, multicolour detection and a
  confidence score. Uses the server's cut-out sample, or without a server a 64 px copy of the photo with the
  background estimated from its border.
- `classification/ruleClassifier.ts` (`ClothingClassifier`): turns tags + colours into catalogue values. Answers below
  a threshold are dropped or marked "Please check"; formality and seasons come from transparent category, style and
  material rules. The category confidence is stored as `classification_confidence`.
- `embeddings/personalTagger.ts`: **learns from the user's own wardrobe**. Every saved item (with the category,
  pattern and material the user confirmed or corrected, as they are now) is a labelled example. The 7 most similar
  saved items vote on a new garment's attributes; the vote is blended with the zero-shot tags, up to 70 % weight once
  60 labelled items exist. On 390 product photos this lifted category accuracy from 79 % to 84 % with 5 items per
  category and 89 % with 10, and was never worse than zero-shot.
- `embeddings/similarItems.ts`: **"Looks similar to … in your closet"** when a new garment has the same category and
  main colour as an owned item and a cosine similarity ≥ 0.92. Shown on the add screen; saving is never blocked.
- Embeddings live in the `item_embeddings` table (migration 5), one per item, deleted with the item and replaced (or
  removed) when its photo is replaced. Vectors from different models are never compared. Everything stays on the
  phone; nothing is sent anywhere.

## Model choice

| Candidate | Result | Decision |
|---|---|---|
| BiRefNet general (Swin-T, MIT) | Best edges; ~10 s per photo on a Ryzen 7 CPU; DirectML GPU run failed on this model | Optional "Best edges" |
| IS-Net general (Apache-2.0) | Close quality on garments, ~0.9 s | Default |
| U²-Net (Apache-2.0) | Older, softer edges than IS-Net | Not used |
| RMBG-1.4 | CC BY-NC licence (non-commercial) | Excluded |
| SegFormer-B2 clothes | Separates upper clothes, pants, skirt, dress, shoes, bag, hat, scarf on people | Used for outfit photos; licence restricts to personal use |
| Marqo-FashionSigLIP (Apache-2.0) | 78.5 % category top-1, 99.2 % top-3 on 390 product photos; ~170 ms | Used for tags and embeddings (default) |
| FashionCLIP (MIT) | 77.2 % top-1, 97.4 % top-3 on the same photos; ~70 ms | Optional (`--tagger fashion-clip`) |
| Marqo-FashionSigLIP int8 | Same accuracy, not faster on a laptop CPU | Not used |

Evaluation set: freely licensed Wikimedia Commons photos (product tee, tee worn, shirt on a hanger, two full-body
outfit photos, close-up jeans). Known failure: when a garment fills the entire frame (close-up), the salient model
can keep only a detail such as a label; the app shows the result and the original before saving.

## Known limitations

- Upper-body layers (a jacket over a tee) come out as one "top": the parser has a single upper-clothes label.
- Parts of a worn garment hidden by arms, hair or a bag are not recreated.
- Small garments in large scenes are soft (flagged "low resolution").
- Mid-blue denim with deep folds can be named "navy"; the colour is editable. Colour casts from room light are now
  removed before naming, which helps most under warm bulbs.
- All models are free to download and use. All are permissively licensed (MIT / Apache-2.0) **except the SegFormer
  clothes parser**, whose training data (ATR) limits it to personal, non-commercial use. Replacing it (for example
  with an open-vocabulary detector plus SAM 2, both Apache-2.0) is the planned next step; it would also split layered
  tops into separate garments.
