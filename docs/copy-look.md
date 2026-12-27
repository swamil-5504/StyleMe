# Copy Look

Shows current outfits from fashion magazines and helps to recreate them with the closet or by buying the pieces.
Nothing about the looks is built into the app or the repository.

## Finding looks (PC server, `server/styleme_server/trends.py`)

1. Read the magazines' public RSS feeds (`FEEDS`), at most every `TRENDS_REFRESH_HOURS` (default 12).
2. Keep articles about clothes from the last 60 days. Beauty, children, swimwear and similar topics are left out.
3. A quick pass of the garment parser drops photos that do not show one dressed person with most of the outfit
   visible. The rest get the detailed pass, and FashionCLIP tags every garment.
4. Store the photo's address, the article link, the garments and the products listed under the photo in
   `server/trends/looks.json` (git-ignored). Photos are never stored, and each one is analysed only once.

`GET /v1/trends` (pairing code required) answers at once with the looks found so far and `refreshing: true` while more
are on the way. A full first search takes about 4 minutes on a CPU; the first looks appear much sooner.

## In the app (`src/features/copylook`)

- `trends.ts` names each piece. Its colour comes from the same code as closet items, so the two can be compared. A
  garment type the model is unsure about is named generally ("Black shoes").
- `match.ts` scores closet items on garment type (weighted by how sure the model is, 40 %), colour (including second
  colours, 35 %), pattern, material and formality. Clearly different colours never match, and only the same garment
  type can be a "great match".
- When nothing matches, the closet item of the same kind that goes best with the rest of the look is offered as
  "different, but goes with this look". It does not count towards "You have X of Y pieces".
- Missing pieces are saved with the outfit as pieces to find.

## Limits

- A photo does not say which brand is worn. The magazine's products are its own picks, often similar rather than
  identical; Google Lens finds the original or the closest item. Lens opens in the browser and receives the photo's
  public address, nothing about the user.
- Menswear / womenswear follows the user's profile. A look belongs to the group its text names, otherwise to the
  magazine's readers; the person in the photo is never classified.
- The photos belong to the magazines. They are shown with credit and a link; get permission or use a licensed source
  before releasing the app publicly.
