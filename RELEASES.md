# Releases

| Version | Phase | Status | Install |
|---|---|---|---|
| 0.1.0 | Foundation | Completed (Expo Go) | `npm start`, then scan with Expo Go; no signed iOS binary (no paid Apple account) |
| 0.2.0 | Authentication | Completed (Expo Go) | `npx expo start --tunnel`, scan with Expo Go; no signed iOS binary (no paid Apple account) |
| 0.3.0 | Digital Closet | Completed (Expo Go) | `npx expo start --tunnel`, scan with Expo Go; no signed iOS binary (no paid Apple account) |
| 0.4.0 | Image Processing | Completed in 0.5.0 (Expo Go + PC server) | released together with 0.5 |
| 0.5.0 | Clothing Intelligence | Completed (Expo Go + PC server) | `npx expo start --tunnel` + `npm run server`; no signed iOS binary (no paid Apple account) |
| 0.6.0 | AI Stylist | Completed (Expo Go) | `npx expo start`; no signed iOS binary (no paid Apple account) |
| 0.7.0 | Complete MVP | Pending | — |

## 0.6.0 — AI Stylist (2026-12-23)

- Build number: none (Expo Go).
- Features: closet-only outfit engine with five explainable scores, personal taste model, outfit detail with
  replacements, saved outfits, today's outfit. See docs/recommendations.md.
- Tests: typecheck, lint, Jest (engine: owned items only, deterministic, formula, filters, temperature, dress outfits,
  colour theory, learning from likes, disliked outfits hidden, deleted items ignored; repository: save once, refuse
  items not owned, cascade on delete, feedback). Flow checked in a 390x844 browser preview with 7 real garments
  processed by the local server: stylist list, occasion filter, save, detail, replace, saved tab, home.
- Not verified yet: on a physical iPhone.
- Download URL: none. Install path: Expo Go.

## 0.5.0 — Image processing & clothing intelligence (phases 0.4 + 0.5, 2026-12-23)

- Build number: none (Expo Go; EAS iOS device builds need an Apple Developer Program membership).
- Features: local processing server (`npm run server`) with IS-Net/BiRefNet background removal, SegFormer
  extraction of each garment from photos of a person, flat-lay splitting, hanger/speck trimming, symmetry-based
  straightening, edge refinement and decontamination, colour-safe enhancement, #E9E9E9 previews and transparent
  masters; QR/manual pairing stored in the Keychain; "One garment / Outfit or several" upload choice; piece picker;
  cut-out/original toggle; reprocess ("Remove background") for items saved without processing; CIELAB colour
  extraction on the phone; FashionCLIP tags mapped to category, pattern, material, sleeves, fit, style, formality and
  seasons with "Please check" flags; confidence stored per item.
- Tests: typecheck, lint, 83 Jest tests (colour science incl. CIEDE2000 reference data, classifier, pairing,
  repository) and 15 Python unit tests for the image operations, all passing; server checked live (auth 401 without
  code, health, outfit photo → jacket + jeans in 2.6 s); full flow driven in a 390x844 browser preview against the
  real server: pair → outfit photo → 3 pieces found → 2 saved with cut-outs → closet → detail → original toggle.
- Not verified yet: on a physical iPhone (camera, Expo Go reaching the PC over Wi-Fi, QR pairing scan).
- Known issues: see docs/ml-pipeline.md (layered tops merge, occluded parts not recreated, close-up photos, denim
  sometimes "navy").
- Download URL: none. Install path: Expo Go (docs/ios-setup.md) + processing server on the PC.

## 0.3.0 — Digital closet (2026-12-23)

- Build number: none (Expo Go; EAS iOS device builds need an Apple Developer Program membership).
- Features: add clothing from the camera (framing guide, front/back switch, permission handling) or the photo
  library (up to 10 photos at once, one details step per photo, skip); photos are orientation-corrected,
  re-encoded as JPEG capped at 2048 px, with a 512 px thumbnail, stored in the app's documents folder;
  SQLite schema v2 (`clothing_items`, `processing_jobs`); 2-column closet grid with search, category tabs,
  filters (colour, season, style, formality, pattern, favourites) and sort (recent, category, colour);
  item detail with edit, favourite, replace photo and delete; multi-select bulk favourite and delete;
  home dashboard with recently added items and wardrobe statistics.
- Tests: typecheck, lint, 62 Jest tests passing (including wardrobe repository, migration v1→v2, draft
  validation, search/filter/sort and image sizing); `expo-doctor` 20/20; iOS bundle export succeeds; Expo Go
  compatible; closet flow driven end to end in an iPhone-sized (390x844) browser preview with three photos:
  multi-upload → details → grid → search → category tab → filter → detail → edit → favourite → bulk delete → home.
- Not verified yet: camera and photo library on a physical iPhone (the browser preview uses a file input);
  HEIC photos (converted by the native image manipulator; not exercised off-device).
- Known issues: the photo is stored as taken: background removal is v0.4, automatic tagging is v0.5.
- Download URL: none. Install path: Expo Go (docs/ios-setup.md).

## 0.2.0 — Authentication & onboarding (2026-12-23)

- Build number: none (Expo Go; EAS iOS device builds need an Apple Developer Program membership).
- Features: SQLite with migrations; guest mode with a resumable on-device profile; optional Supabase email accounts
  (sign up, sign in, sign out, code-based password reset); 6-step skippable onboarding; style preferences editor;
  settings with sign out / leave guest mode / delete on-device data; personalised home greeting.
- Tests: typecheck, lint, 37 Jest tests (including real-SQL repository and migration tests) passing;
  `expo-doctor` 20/20; iOS bundle export succeeds; guest flow driven end to end in an iPhone-sized (390x844)
  browser preview: onboarding → home → profile → preferences → leave and resume guest → delete data.
- Not verified yet: email accounts against a real Supabase project (needs your project keys; see
  docs/supabase-setup.md); physical iPhone run of 0.2.
- Known issues: existing 0.1 guest sessions return to Welcome once (they had no user id).
- Download URL: none. Install path: Expo Go (docs/ios-setup.md).

## 0.1.0 — Foundation (2026-12-22)

- Build number: none (no EAS iOS build; requires an Apple Developer Program membership).
- Features: design tokens and components, splash screen and app icon, welcome screen, persisted guest session,
  five-tab native navigation (Home, My Closet, AI Stylist, Saved, Profile), honest empty states, EAS profiles,
  npm scripts, docs.
- Tests: `npm run check`: typecheck, lint, 9 Jest tests passing; `expo-doctor` 20/20; iOS bundle export succeeds.
- Known issues: none open (web tab-bar overlap fixed after release; see CHANGELOG Unreleased).
- Download URL: none. Install path: Expo Go (see docs/ios-setup.md).
