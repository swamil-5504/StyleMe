# Changelog

## Unreleased (feature/copy-look)

### Added
- **Copy Look** tab, right of AI Stylist: current outfits worn by real people, found live in fashion magazines' public
  feeds by the PC server (`GET /v1/trends`). No looks or photos are built into the app; every photo is loaded from the
  magazine and shows a link to its article. Shows menswear or womenswear looks according to the
  profile.
- **Use my clothes**: the closest piece from the closet for every garment in the photo ("great match" / "close to
  it"), or else a piece that goes with the look; alternatives can be swapped in. The outfit can be saved.
- **Buy the look**: products the magazine lists with the photo, Google Lens on the photo, and shop searches per piece.
- The last looks stay available on the phone while the PC is off.

### Changed
- Deleting clothes is easier to find: a bin button in My Closet and on every item. The selection bar moved to the top,
  where the tab bar cannot cover it.
- Saved is no longer in the bottom bar (Android allows five tabs). Saved outfits are kept and open from Home >
  Shortcuts > Saved.

## Unreleased (feature/ai-stylist)

### Added
- My wardrobe is a swipe deck: one look at a time, swipe right (or the heart) to like, left (or ✕) for "not for
  me", tap for details, bookmark to save; likes and skips train the personal model. Fits one screen, no scrolling.
- Explore fashion shows "Coming soon" until real shop data is connected (no controls that do nothing).
- Model: outfit names from style and colour palette ("Streetwear in black & olive"); one piece no longer appears
  in every look (repeat penalty); favourite pieces come up more often; the current season is preselected.
- Wardrobe looks show colour, style and "fit together" scores instead of a cost that is always 0 €.
- AI Stylist with two tabs: **My wardrobe** (owned clothes only, instant occasion/season/style chips) and
  **Explore fashion** (filter panel with clothing All/Women/Men, budget, wardrobe/online switches, more filters in a
  sheet, **Generate outfits**).
- Lookbook board for every outfit: pieces in identical white tiles, body pieces in a wide column, layer/shoes/
  accessory beside them; tags (Yours / New / Sample) and price pills on the tiles; piece list with names, shop and
  price under each look.
- Sample catalogue (clearly labelled, illustrated, example prices) while no real product source is connected.
- Server: product feeds from affiliate networks (Awin, Adtraction, CJ, Impact, Daisycon) or any Google Merchant
  feed, cached on the PC and searched locally (`PRODUCT_FEED_URLS`).
- Unified filters and budget logic: a single filter sheet (occasion, style, pieces, colours, season, budget,
  My wardrobe on/off, New clothes from the internet on/off) and visual look cards.
- Looks mix owned clothes (0 €) with real shop products (price + shipping) or, without a shop connection, pieces to
  find with shop searches inside the remaining budget. Clear Yours / New / To find tags, item prices, total.
- Strict budget: no look above the maximum; unknown shipping is shown, never guessed.
- Look details: open product page, replace any piece within budget, like, not for me, save; saved looks keep product
  snapshots (migration v4, `outfit_extras`) and appear in Saved.
- Regenerate with the same filters; "Style this item" on closet items.
- Server: Tradedoubler Products API provider (optional), multi-provider search, product category/colour/brand fields.
- Shop connections screen with setup steps.

### Removed
- The separate "Check on web" panel (replaced by the unified stylist).

### Improved
- Background removal: detailed second pass on photos of a person, colour-guided edges, smoothed outlines, hands and
  skin removed from worn garments, close-up photos keep the whole garment.

## [0.6.0] - 2026-12-23

### Added
- AI Stylist (`src/ml/recommendations`): deterministic outfit engine using only owned items. It covers beam-search
  generation, five explainable factor scores (colour theory in CIELAB/LCh, compatibility, style, formality,
  season/temperature) with configurable 30/25/20/15/10 weights, diversity ranking and replacement alternatives.
- Personal taste model: on-device logistic regression trained on likes, dislikes and saves, blended in as feedback
  grows.
- Migration v3: `outfits`, `outfit_items` (cascade + trigger: deleting a garment removes outfits containing it) and
  `outfit_feedback`.
- Screens: AI Stylist tab (occasion and season filters, outfit cards with flat-lay composition, save/like/not for me,
  show different outfits), outfit detail (score breakdown with reasons, replace any piece with another owned item,
  favourite, remove), Saved tab (favourites filter), Home "Today's outfit".
- `docs/recommendations.md`.



### Fixed
- Photo processing pairing when the phone cannot reach the PC's port directly (e.g. Wi-Fi set to "Public" in Windows,
  iOS Local Network permission, tunnel mode): the app now falls back to the dev-server connection, which forwards to
  the processing server. Photos only go through a tunnel after the user agrees.
- Clearer timeout messages; the server logs every request (no image data) to `server/logs/requests.log`.

## [0.5.0] - 2026-12-23

### Added
- `server/`: local Python processing server (background removal, garment extraction from outfit photos, flat-lay
  splitting, straightening, edge refinement, enhancement, catalogue previews, FashionCLIP tags), token-protected
  HTTP API, `npm run server` launcher, unit tests.
- App: photo-processing pairing screen (QR scan or manual), processing client, photo analysis with on-device fallback,
  piece picker, cut-out/original toggle, reprocess action, auto-filled forms with "Please check" hints.
- `src/ml`: CIELAB/CIEDE2000 colour extraction and the rule-based `ClothingClassifier`.
- Repository: processing job status per image change, classification confidence.

### Changed
- Closet thumbnails and item detail use the processed preview when available; the original photo is always kept.


## [0.3.0] - 2026-12-23

### Added
- Database migration v2: `clothing_items` (attributes, image paths, favourite, constraints, indexes) and
  `processing_jobs`; `WardrobeRepository` with every query scoped to the signed-in user.
- Image ingest service: validates the photo, applies EXIF orientation, re-encodes as JPEG (max 2048 px) and makes a
  512 px thumbnail, stored under the app's documents folder; files are removed when items are deleted.
- Add clothing: camera screen and multi-select photo library (up to 10), per-photo details form with a required
  category and optional colours, pattern, material, fit, sleeves, formality, seasons, style, detail and tags.
- Closet: 2-column grid, search, category tabs, filter sheet, sort, favourites, multi-select bulk favourite/delete,
  empty state; item detail, edit, replace photo, delete.
- Home: recently added items and wardrobe statistics (pieces, tops, bottoms, shoes, most common colours).

### Changed
- Delete on-device data now also removes clothing photos.

### Fixed
- Dev server crash ("EINVAL: invalid argument, readlink") caused by OneDrive cloud placeholders; see README.


## [0.2.0] - 2026-12-23

### Added
- SQLite database with transactional, versioned migrations (v1: `users`, `user_preferences`) and a profile
  repository; tests run the real SQL against in-memory SQLite.
- `AuthenticationProvider` with a Supabase implementation (sign up with email confirmation, sign in, sign out,
  6-digit-code password recovery) that is enabled only when Supabase keys are configured; guest-only otherwise.
- Session store v2: guest/account modes, resumable guest profile, per-user onboarding state, cloud-session watcher.
- Onboarding (6 skippable steps): name, aesthetics (and "not for me"), colours, clothing/fit/outfit types,
  occasions/seasons, optional sizes.
- Screens: sign up, sign in, forgot password, onboarding, style preferences editor, settings
  (sign out / leave guest mode, delete on-device data); profile tab shows name and style.
- Personalised home greeting. Components: TextField, Chip, FormScreen, FormMessage, TextLink, ListRow.

### Changed
- Persisted 0.1 guest sessions (no user id) restart at Welcome once.

## [0.1.1] - 2026-12-22

### Fixed
- Web preview: bottom tab bar via headless tabs (`(tabs)/_layout.web.tsx`), so headers are no longer covered.
- Profile: last settings row divider no longer overflows the rounded card.
- Welcome: garment mosaic fills tall screens instead of leaving an empty gap.
- Reduced extra bottom padding; iOS native tabs already inset the first ScrollView.

### Added
- `npm run start:tunnel` (ngrok tunnel) and `@expo/ngrok` dev dependency.
- Docs: physical iPhones need Expo CLI and Expo Go signed in to the same free Expo account.

## [0.1.0] - 2026-12-22

### Added
- Expo SDK 58 project (TypeScript strict, Expo Router with routes in `src/app`).
- StyleMe design tokens (`src/theme/tokens.ts`) and components: AppText, Button (with haptics), Screen,
  ScreenHeader, EmptyState, ShortcutCard, GarmentGlyph illustrations.
- Hanger app icon, splash and Android adaptive icons (`scripts/generate-icons.py`).
- Welcome screen with guest mode; session persisted with `expo-sqlite/kv-store`.
- Native tab navigation: Home, My Closet, AI Stylist, Saved, Profile.
- EAS build profiles (development, development-simulator, preview, production) and npm scripts.
- Jest + React Native Testing Library, ESLint + Prettier.
- Documentation: README, architecture, iOS setup, Android setup.
