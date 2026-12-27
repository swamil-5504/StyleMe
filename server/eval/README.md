# Evaluating the vision models

`python -m eval.run` scores the tagger (and, with masks, the background segmenter) on a folder of labelled
photos, so a model change is decided by numbers rather than by eye. Photos are never committed: keep your set
anywhere on disk.

## Data format

```
my-eval/
  labels.csv            file,category[,pattern][,mask]
  white-tee.jpg
  white-tee.mask.png    optional; white = garment, black = background
```

- `category`: catalogue ids from `styleme_server/labels.py` (`tshirt`, `shirt`, `polo`, `hoodie`, `sweater`, `jeans`,
  `trousers`, `shorts`, `skirt`, `dress`, `jacket`, `coat`, `sneakers`, `formal-shoes`, `boots`, `sandals`,
  `accessory`).
- `pattern`: pattern ids from the same file (`solid`, `striped`, `checked`, ...). Empty cells are skipped.
- `mask`: path to a black-and-white mask, for segmentation scores.

The most useful set is **your own clothes, photographed the way you use the app** (on the bed, on a hanger, worn):
30–100 photos already give stable numbers.

## Running

From `server/`:

```
python -m eval.run --data D:/my-eval                                  # default tagger
python -m eval.run --data D:/my-eval --tagger siglip,fashion-clip     # compare taggers
python -m eval.run --data D:/my-eval --segmenter fast,quality         # needs the mask column
python -m eval.run --data D:/my-eval --json results.json              # keep the numbers
```

Reported per tagger: category top-1 / top-3 accuracy, the most common confusions, pattern accuracy, mean confidence
when right vs. wrong, and time per photo. Per segmenter: mean IoU and boundary F-score (edges within 3 px; this is
what "clean cut-out" means, and IoU alone hides it).

## Results so far (Dec 2026)

Sample: 390 product photos, 30 per category over 13 categories, drawn at random from a public product-photo
dataset (small 60×80 px images on white; used locally only, not redistributed). Ryzen laptop CPU.

| Tagger | Licence | Category top-1 | Top-3 | Time / photo |
|---|---|---|---|---|
| Marqo-FashionSigLIP (default) | Apache-2.0 | **78.5 %** | **99.2 %** | 166 ms |
| FashionCLIP | MIT | 77.2 % | 97.4 % | 70 ms |
| Marqo-FashionSigLIP, int8 vision | Apache-2.0 | 78.5 % | 98.7 % | 178 ms (not faster on this CPU; not used) |

Most remaining errors are boundary cases between neighbouring categories (heeled sandals vs. formal shoes, hooded
sweatshirts vs. sweaters), which a better zero-shot model cannot settle. Learning from the user's own items can,
so the app does that (`src/ml/embeddings/personalTagger.ts`). Simulated on the same embeddings (20 random draws):

| User's saved items per category | Category top-1 |
|---|---|
| 0 (zero-shot only) | 79.0 % |
| 1 | 79.6 % |
| 3 | 81.1 % |
| 5 | 84.4 % |
| 10 | 88.6 % |

"Similar to something you own" (`src/ml/embeddings/similarItems.ts`): with cosine ≥ 0.92, 92 % of re-shots of the
same garment (new crop, angle, light) are matched; a different product matched for 18 % of items, which is why the
app also requires the same category and main colour and words the notice as "looks similar", not "duplicate".
