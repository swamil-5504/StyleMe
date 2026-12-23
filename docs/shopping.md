# AI Stylist: My wardrobe and Explore fashion

The AI Stylist has two tabs:

- **My wardrobe**: outfits made only from owned clothes. Occasion, season and style chips apply at once;
  "Style this item" on a closet item builds every look around it. Regenerate, replace, like, save.
- **Explore fashion**: a filter panel (clothing All/Women/Men, maximum to spend, include wardrobe items, include
  new online products, plus occasion/style/pieces/colours/season in a sheet). Looks appear after **Generate
  outfits**.

Looks are shown as a lookbook board (`boardLayout` in `OutfitComposition.tsx`): body pieces in a wide column, layer,
accessory and shoes in a narrow one, each in an identical white tile, so cut-outs and shop photos form one set.

Explore looks are made of

- **Yours**: clothes from your closet (cost 0 €),
- **New**: real shop products (their real price + shipping), and/or
- **Sample**: until a real source is connected, a clearly labelled sample catalogue
  (`src/features/discover/sampleCatalog.ts`): illustrated pieces with example prices, no shop and no link. The
  screen says "Showing the sample catalogue … not real products", every piece is tagged "Sample", and its detail
  offers real shop searches up to that price instead of a product page.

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
| Product feeds: Awin, Adtraction, CJ, Impact, Daisycon, any Google Merchant feed (`server/styleme_server/feeds.py`) | Free publisher account, approval by each shop, the feed download URL in `PRODUCT_FEED_URLS` | Implemented, parser tested on Awin CSV, gzip and Google XML formats; not tried with a real account |
| eBay Browse API (EBAY_DE, ships to DE, EUR) | Free developer account, Production keyset in `server/.env` | Implemented, parser tested; not yet tried with real keys |
| Tradedoubler Products API | Publisher account + site, programme approvals, PRODUCTS token, feed ids | Implemented to the documented format, parser tested; not tried with a real account |

Checked and rejected: public Shopify `/products.json` feeds of German fashion shops answered HTTP 429 to automated
requests, so they are not a reliable source; Zalando, About You, H&M and Amazon have no free public product API.

Saved looks keep a snapshot of each product (price, shipping, image, link, shop, time) in `outfit_extras`
(migration v4). Shop products are never added to the closet.

## Sources compared

| Source | Images | Price freshness | Germany | Access | Cost |
| --- | --- | --- | --- | --- | --- |
| Awin feeds | Shop photos | Daily feed | Many German fashion shops | Publisher sign-up + per-shop approval; feed link from Create-a-Feed | Free |
| Adtraction feeds | Shop photos | Daily XML | Some DE shops | Publisher sign-up + approval; API v3 | Free |
| CJ product search | Shop photos | Daily | Some | Publisher, must join advertisers first (403 otherwise) | Free |
| Impact catalogs | Shop photos | Daily | Some | Partner account, API access enabled | Free |
| eBay Browse API | Listing photos | Live | eBay.de | Free developer keys | Free |
| Tradedoubler | Shop photos | Daily | Some | Publisher + site + approvals + token | Free |
| Public shop JSON (Shopify) | — | — | — | Answers HTTP 429 to automated requests | Not usable |

No source is scraped. All of the networks need the shops' approval, which StyleMe cannot skip.
