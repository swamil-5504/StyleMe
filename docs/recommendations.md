# AI Stylist: outfit recommendations (v0.6)

Code: `src/ml/recommendations` (pure TypeScript, no UI or database imports, fully unit tested in
`tests/stylist.test.ts`). UI: `src/app/(tabs)/stylist.tsx`, `src/app/outfit/[signature].tsx`, `src/app/(tabs)/saved.tsx`,
Home "Today's outfit". Data: `src/database/repositories/outfitRepository.ts` (migration v3).

## The closet-only rule

The engine is given the user's `clothing_items` and nothing else, so it can only combine those. Saved outfits are
checked again in the repository: `saveOutfit` refuses any item id that is not in that user's closet. When a garment
is deleted, `outfit_items` cascades, and a trigger deletes every outfit that contained it. No saved outfit ever
refers to a missing item (tested).

## Generation

Roles come from the category group: top, bottom, dress, outerwear, shoes, accessory. The templates are
`top + bottom (+ shoes)` and `dress (+ shoes)`, each with optional outerwear and one optional accessory.

Beam search keeps the best 40 partial outfits at each step:
1. Every top × bottom pair, plus every dress.
2. Add shoes.
3. Add outerwear or not. Outerwear is required at ≤ 8 °C when owned.
4. Add an accessory only if it raises the score.

Hard filters (`bucketItems`) are skipped for a role if they would empty it:
- excluded items and "favourites only"
- "must include", which restricts that role to the chosen item
- formality more than 2.5 levels from the occasion's target
- coats at ≥ 24 °C, and shorts or sandals at ≤ 8 °C

## Scores (0–100, deterministic)

| Factor | Weight | Module |
|---|---:|---|
| Colour harmony | 30 % | `color.ts`: pairwise relations weighted by how much two pieces are seen together (top/bottom 1.0, bottom/shoes 0.7, …). Uses a table of classic pairs (navy+beige 95, black+white 93, …), neutrals (and denim blue) pairing easily, and LCh hue distance for saturated colours (monochrome, analogous < 30°, triadic 100–140°, complementary > 150°, muted vs. both saturated). Outfit-level penalties: more than two saturated colours, more than one bold pattern. |
| Clothing compatibility | 25 % | `compatibility.ts`: flexible rules for footwear, silhouette balance (oversized/slim), layering, texture pairs and mixed-season fabrics. Missing shoes cost 6 points. |
| Style consistency | 20 % | `style.ts`: pairwise aesthetic affinity (same 1, same family 0.65, unrelated 0.3, clashing 0); boosts for the user's preferred styles, penalty for disliked ones. |
| Formality | 15 % | `formality.ts`: distance of the mean formality from the occasion target (university 2, work 3.5, formal 4.6, sporty 1.2, …) and a penalty for mixing levels. |
| Season / weather | 10 % | `season.ts`: share of pieces tagged for the season (untagged = 0.85); heavy items at ≥ 24 °C and light items or no outerwear at ≤ 8 °C are penalised. |

The rule score is `Σ wᵢ·sᵢ / Σ wᵢ` (`score.ts`, weights configurable). Every factor returns its reasons and caveats.
The explanation shows the two strongest reasons, plus one caveat when the outfit scores below 75.

## Personal model

`personal.ts` is an L2-regularised logistic regression trained on the phone from `outfit_feedback`:
- Labels: like, save and wear count as 1; dislike and skip as 0; the latest label per outfit wins.
- Features: the five factor scores, neutral-only/accent palette, and one-hots for colours and aesthetics present.
- It is only used after 3 or more labelled outfits whose items still exist.
- Final score = `(1 − α)·rule + α·100·p(like)`, where `α = min(0.5, n/100)`, so personalisation grows with
  feedback and a new user gets the pure rule score.

Disliked outfits are never shown again.

## Variety

Maximal marginal relevance picks which outfits to show. Each pick loses 18 points × the share of items it has in
common with outfits already picked. Recently shown outfits lose 6 points unless liked. "Show different outfits"
skips what is on screen, falling back to everything when nothing else exists. The chosen set is displayed best first.

## Not in this version

- Weather from a forecast service: the engine supports `temperatureC`, but the app does not fetch weather yet.
- Image embeddings (FashionCLIP) as a style signal.
- The shopping, budget and try-on modes (issue #2).
