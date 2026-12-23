# AI Stylist: one filter panel, looks from your closet and the web

The AI Stylist is a single experience: set filters once, get visual looks made of

- **Yours**: clothes from your closet (cost 0 €),
- **New**: real shop products (their real price + shipping), and/or
- **To find**: when no shop data is connected, a piece to look for (category + colour) with shop searches limited to
  the budget that is left. Never shown as a product and never given a made-up price.

Code: `src/features/discover/` (filters, generator, product classification, hooks, components),
screens `src/app/(tabs)/stylist.tsx`, `src/app/stylist-filters.tsx`, `src/app/look/[id].tsx`, `src/app/shop-setup.tsx`.

## Filters (`filters.ts`)

Occasion, style, pieces (tops, bottoms, dresses, shoes, jackets, accessories), colours (each look contains at least
one), season, maximum budget (10/20/50/100 € or any amount, or no limit), My wardrobe on/off, New clothes from the
internet on/off. "Style this item" on a closet item adds it as an anchor: every look contains it.

## Generation (`generate.ts`)

1. **Pool**: owned items in the chosen categories; products in the chosen categories that fit the budget on their own
   (cheapest first, 12 per group); or ideas when there is no live product data.
2. **Candidates**: outfits from owned items only; then the closet plus ONE new piece (each new piece gets its best
   outfit with what you own); then looks with several new pieces when web-only or when the closet is too small.
   All scored by the same deterministic closet engine (colour, compatibility, style, formality, season, plus the
   personal model from likes/dislikes).
3. **Rules**: total extra cost ≤ budget (owned = 0 €, shipping included when the shop states it); each idea's budget
   share must be at least 5 €; at most 2 ideas per look when you have a closet; at least 2 pieces; colour filter.
4. **Pick**: a varied set (shared pieces are penalised), alternating "Your closet + new", "From your closet" and
   "All new". **Regenerate** skips the looks already shown, with the same filters.

Replace: every piece of a look can be swapped for another piece of the same role from the same pool, within the
same budget, showing the score change.

## Budget

- Owned pieces: 0 €. Products: price + stated shipping, counted per item.
- A look whose total exceeds the budget is never shown.
- If a shop does not state shipping, the look shows "shipping not stated" and the total covers the item price only.
- If nothing fits, the screen says why (nothing selected, no pieces, nothing within budget, no outfit matches).

## Real product data

Products come only from the StyleMe server on the PC (keys never in the app):

| Provider | Needs | Status |
| --- | --- | --- |
| eBay Browse API (EBAY_DE, ships to DE, EUR) | Free developer account, Production keyset in `server/.env` | Implemented, parser tested; not yet tried with real keys |
| Tradedoubler Products API | Publisher account + site, programme approvals, PRODUCTS token, feed ids | Implemented to the documented format, parser tested; not tried with a real account |

Checked and rejected: public Shopify `/products.json` feeds of German fashion shops answered HTTP 429 to automated
requests, so they are not a reliable source; Zalando, About You, H&M and Amazon have no free public product API.

Saved looks keep a snapshot of each product (price, shipping, image, link, shop, time) in `outfit_extras`
(migration v4). Shop products are never added to the closet.
