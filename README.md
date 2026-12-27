# StyleMe

AI-powered digital wardrobe and personal stylist. Photograph the clothes you own; StyleMe builds a clean digital
closet and recommends outfits **only from items you actually own**.

Current release: **v0.6.0: AI Stylist** (see [RELEASES.md](RELEASES.md) and
[BUILD_STATUS.md](BUILD_STATUS.md)). Next: shopping, budget outfits and virtual try-on (issue #2).

## Work done so far

| Version | Phase | What you can do | Status |
|---|---|---|---|
| 0.1 | Foundation | Splash, welcome, five-tab navigation, design system, app icon | Done, tested on iPhone (Expo Go) |
| 0.2 | Accounts & onboarding | Guest mode (on-device), optional email accounts (Supabase), 6-step style onboarding, preferences, settings, delete data | Done; email accounts untested against a live Supabase project |
| 0.3 | Digital closet | Add clothes from camera or library (up to 10 at once), SQLite wardrobe, grid, search, category tabs, filters, sort, favourites, bulk select, item detail/edit/replace/delete, home stats | Done; camera/library still to be confirmed on a physical iPhone |
| 0.4 | Image processing | Background removal, hanger/speck clean-up, straightening, edge refinement, light clean-up, standard #E9E9E9 catalogue previews, transparent masters; **outfit photos of you are split into top, bottoms, shoes, bag** | Done (runs on the free StyleMe server on your PC) |
| 0.5 | Clothing intelligence | Automatic category, colours (CIELAB clustering), pattern, material, sleeves, fit, style, formality and seasons, with "Please check" on uncertain fields; everything editable | Done |
| 0.6 | AI Stylist | Outfits only from your own closet: occasion/season filters, colour theory, explainable scores, replace any piece, saved outfits, likes/dislikes that train a personal model, today's outfit | Done |
| Next | Copy Look | Current looks from fashion magazines, recreated with your own clothes or bought (needs the PC server), see [docs/copy-look.md](docs/copy-look.md) | In review (issue #8) |
| 0.7 | MVP polish | Regression tests, performance, final verification | Planned |

How it fits together:

```
iPhone (Expo Go)                                   Your PC (optional, free)
┌──────────────────────────────────┐   Wi-Fi only  ┌─────────────────────────────────────────┐
│ StyleMe app                      │ ───────────▶  │ StyleMe processing server (Python)      │
│  • SQLite wardrobe & profile     │  photo (JPEG) │  • IS-Net / BiRefNet background removal │
│  • photos in app storage         │ ◀───────────  │  • SegFormer garment extraction         │
│  • colour detection (CIELAB)     │  cut-outs +   │  • FashionCLIP tagging                   │
│  • rule-based classification     │  tags         │  • straighten, refine, grey preview      │
└──────────────────────────────────┘               └─────────────────────────────────────────┘
```

Without the PC server the app still works: photos are stored as taken and colours are detected on the phone.
Photos are only sent to the PC you pair with; nothing goes to any outside service.

## Stack

Expo SDK 58 · React Native 0.88 · React 19.3 · TypeScript 6 (strict) · Expo Router (native tabs) · Reanimated 4 ·
Zustand · TanStack Query · expo-sqlite · react-native-svg · Jest (jest-expo) + React Native Testing Library ·
ESLint (eslint-config-expo) + Prettier.

## Setup on Windows

1. Install Node.js 22 LTS (see `.nvmrc`; Node 24 also works for development) and Git.
2. Clone and install:
   ```bash
   git clone https://github.com/swamil-5504/StyleMe.git
   cd StyleMe
   npm install
   ```
3. Install **Expo Go** from the App Store on your iPhone.

## Run on your iPhone (no Mac, no paid Apple account)

```bash
npm start            # PC and iPhone on the same Wi-Fi
npm run start:tunnel     # any network (ngrok tunnel)
```

First sign in to the **same free Expo account** on both sides: `npx expo login` on the PC and the account icon in
Expo Go on the iPhone (required for physical iPhones). Then scan the QR code with the iPhone Camera app; it opens in
Expo Go. Code changes reload live.
See [docs/ios-setup.md](docs/ios-setup.md) for what each Apple account tier allows.

## Photo processing server (background removal, outfit splitting, auto-tagging)

Runs on your Windows PC; needs Python 3.11+ (python.org). From the project folder:

```bash
npm run server                       # first run creates server/.venv and downloads ~1.1 GB of free models
npm run server -- --quality quality  # default to BiRefNet (best edges, ~10 s/photo on CPU)
npm run server -- --new-code         # issue a new pairing code
```

It prints an address, a pairing code and a QR code. On the iPhone: **Profile → Settings → Photo processing →
Scan pairing code** (or type the address and code). StyleMe first tries the PC directly over Wi-Fi. If that is blocked
(Windows Firewall on a "Public" network, iOS Local Network permission, guest Wi-Fi), it connects through the dev
server that already serves the app: Metro forwards `/styleme-processing/*` to the processing server (see
`metro.config.js`). With `npm start` that stays on your Wi-Fi; with `--tunnel` the app asks first, because photos
would then pass through the tunnel service (ngrok). Every request still needs the pairing code.

If pairing fails: check the server window says **Models ready**, then look at `server/logs/requests.log`. A line
starting `<-` means the photo reached the PC.

Models and licences (details in [docs/ml-pipeline.md](docs/ml-pipeline.md)):

| Model | Used for | Licence |
|---|---|---|
| IS-Net general (DIS) | Fast background removal (~1 s) | Apache-2.0 |
| BiRefNet (Swin-T) | High-quality background removal (~10 s on CPU) | MIT |
| SegFormer-B2 clothes (ATR labels) | Splitting a photo of you into garments | Model card "other"; ATR research data: personal/non-commercial use |
| FashionCLIP | Zero-shot category/pattern/material/style tags | MIT |

Server tests: `server\.venv\Scripts\python -m unittest discover -s server\tests -t server`.

## Optional: email accounts

Guest mode needs no setup. To enable sign-up/sign-in, create a free Supabase project and put its URL and
publishable key in `.env.local` (see `.env.example` and [docs/supabase-setup.md](docs/supabase-setup.md)).

## Troubleshooting: project inside OneDrive

If `npx expo start` fails with `EINVAL: invalid argument, readlink …`, OneDrive has turned some folders into cloud
placeholders that Node mistakes for broken links. The reliable fix is to keep the project outside OneDrive, e.g.
`git clone https://github.com/swamil-5504/StyleMe C:\dev\StyleMe`, then `npm install` there. Quick fix in place:
delete the folder named in the error and restore it (`git checkout -- <folder>` for source folders, or delete
`node_modules` and run `npm install`).

Typed routes are generated into `.expo/types` the first time you run `npm start`; run it once after cloning
before `npm run typecheck`.

## Scripts

| Command | What it does | Requirements |
|---|---|---|
| `npm start` | Metro dev server for Expo Go | Expo login on PC + Expo Go (iPhone) |
| `npm run start:tunnel` | Expo Go via ngrok tunnel (`expo start --tunnel ngrok --go`) | Expo login on PC + Expo Go (iPhone) |
| `npm run web` | Browser preview | none |
| `npm run server` | Local photo-processing server | Python 3.11+ on the PC |
| `npm run typecheck` | `tsc --noEmit` | none |
| `npm run lint` | ESLint | none |
| `npm test` | Jest unit/component tests | none |
| `npm run check` | typecheck + lint + tests | none |
| `npm run ios:dev` | Dev server for a development build | an installed dev build |
| `npm run ios:build` | EAS development build for a device | Expo account + **paid** Apple Developer Program |
| `npm run ios:build:simulator` | EAS build for the iOS Simulator | Expo account; Simulator needs a Mac |
| `npm run ios:preview` | EAS internal (Ad Hoc) build | Expo account + **paid** Apple account + registered UDID |
| `npm run ios:update` | EAS Update (OTA JS update) | Expo account + `expo-updates` (added in a later phase) |
| `npm run ios:submit` | Submit to TestFlight / App Store | **paid** Apple account |
| `npm run android:preview` | Installable Android APK via EAS | Expo account (free) |

## Project layout

```
src/app/          Expo Router screens (every file is a route)
src/components/   Reusable UI components
src/theme/        Design tokens (colours, type, spacing)
src/store/        Zustand stores
src/features/     Feature logic (auth, profile, onboarding, wardrobe)
src/ml/           Colour science, classification (pure TypeScript, unit tested)
src/database/     SQLite connection, migrations, repositories
src/services/     Platform services (image storage, processing client, secure storage)
server/           Python processing server (models, pipeline, HTTP API, tests)
src/utils/        Pure helpers
tests/            Jest tests
docs/             Architecture and setup documentation
scripts/          Asset generation scripts
```

## Documentation

- [docs/architecture.md](docs/architecture.md): architecture, layers, roadmap
- [docs/database.md](docs/database.md): SQLite schema, migrations, repositories
- [docs/recommendations.md](docs/recommendations.md): outfit engine, scoring formula, personal model
- [docs/ml-pipeline.md](docs/ml-pipeline.md): image processing and classification pipeline, models, licences
- [docs/supabase-setup.md](docs/supabase-setup.md): optional email accounts
- [docs/ios-setup.md](docs/ios-setup.md): installing on iPhone, Apple account options
- [docs/android-setup.md](docs/android-setup.md): Android builds
- [CHANGELOG.md](CHANGELOG.md), [RELEASES.md](RELEASES.md), [BUILD_STATUS.md](BUILD_STATUS.md)
