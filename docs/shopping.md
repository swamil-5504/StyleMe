# Check on web (AI Stylist)

The AI Stylist has two modes, switched at the top of the screen:

- **My wardrobe**: outfits built only from clothes you own (see `recommendations.md`).
- **Check on web**: real products from shops that deliver to Germany, within a price limit.

Nothing found on the web is ever added to the closet automatically.

## What it does

| Part | Source | Needs |
| --- | --- | --- |
| Search in shops | Opens the shop's own search for your query (German terms). For Google Shopping, eBay, Amazon and Vinted the link already applies the maximum price and sorts cheapest first. For Zalando, About You and H&M you set the price filter in the shop. | Nothing |
| Live prices | Real eBay.de listings (buy it now, ships to Germany, EUR) fetched by the PC server through the official eBay Browse API: image, price, shipping, total, seller, condition, time fetched. | Paired PC server + free eBay developer keys |
| Complete it with your closet | For live results in a chosen category: the best outfit that combines one affordable product with clothes you own, scored by the same engine. | Live prices |
| Worth adding to your closet | Which single piece (category + colour) would create the most new good outfits with what you own. Tap one to search for it. | Nothing |
| Find similar on the web | Button on every closet item; opens Check on web with its category and colour. | Nothing |

## Budget rules (`src/features/shopping/budget.ts`)

- Cost = item price + shipping.
- **Hide items with unknown shipping** (on by default): listings whose shipping cost is not stated are left out, so
  every shown total is exact. Turned off, they are shown at their item price and marked "shipping unknown".
- Nothing above the maximum price is ever shown. If nothing fits, the screen says so (and how many were hidden only
  because shipping was unknown).
- Results are sorted cheapest first; the first is marked "Cheapest".
- `newOutfitsOnBudget` (whole outfits from several product slots, total within budget) is implemented and tested,
  ready for a multi-slot search screen.

## Setting up live prices (free)

1. Create an account at https://developer.ebay.com and a **Production** keyset.
2. Copy `server/.env.example` to `server/.env` and fill in `EBAY_CLIENT_ID` (App ID) and `EBAY_CLIENT_SECRET`
   (Cert ID). The file is git-ignored; the keys stay on the PC and are never sent to the phone.
3. Restart `npm run server`. In the app: AI Stylist → Check on web → Check again.

Server endpoints (pairing code required): `GET /v1/shop/status`, `POST /v1/shop/search`
`{query, maxPrice, limit, condition}`.

## Why not other shops' prices?

Zalando, About You, H&M and Amazon do not offer a free public product API; their product data is only available
through affiliate networks that need an approved publisher account. Scraping their pages would break their terms
and fail often, so StyleMe links to their own search instead and never shows prices it did not get from an API.
