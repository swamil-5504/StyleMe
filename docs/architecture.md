# StyleMe architecture

## Principles

- **Local-first**: SQLite and the device filesystem are the source of truth; cloud sync is optional.
- **Closet-only recommendations**: every outfit references existing `clothing_items.id` values.
- **UI is thin**: business logic (image processing, classification, recommendations, persistence) lives in
  `src/features`, `src/ml`, `src/database` behind interfaces, never inside screens.
- **One codebase**: platform files (`*.ios.ts`, `*.android.ts`, `*.web.ts`) only where native APIs differ.

## Layers

| Layer | Location | Responsibility |
|---|---|---|
| Routes | `src/app` | Expo Router screens and layouts |
| Components | `src/components` | Reusable presentational components |
| Theme | `src/theme` | Design tokens |
| State | `src/store` | Zustand stores (session, UI state); TanStack Query for async data |
| Services | `src/services` | Storage, sync, auth adapters |
| Database (v0.3) | `src/database` | Schema, migrations, repositories |
| ML (v0.4+) | `src/ml` | Segmentation, classification, embeddings, recommendations |

## Interfaces (introduced in the phase that needs them)

`AuthenticationProvider` (v0.2), `WardrobeRepository` (v0.3), `ImageProcessor` (v0.4),
`ClothingClassifier` (v0.5), `OutfitRecommendationEngine` (v0.6), `CloudSyncProvider` (v0.7).

## Navigation (v0.1)

```
/            entry gate → /welcome (no session) or /home
/welcome     onboarding entry (guest mode)
(tabs)       /home · /closet · /stylist · /saved · /profile   (native tab bar)
```

## Session

`useSessionStore` (Zustand + persist) stores the session mode in `expo-sqlite/kv-store` on native and
`localStorage` on web. `useSessionHydrated()` gates the first redirect so the splash screen stays up until the
stored session has been read.

## Background removal: constraint and options

Without a paid Apple Developer account the app runs in Expo Go, which cannot load custom native ML runtimes.
Candidate approaches for v0.4:

1. **Local processing service** (free): a small Python service on the user's PC running an open-source
   segmentation model; the phone sends photos over the local network only. Works with Expo Go.
2. **On-device native** (needs a development build, so a paid Apple account): Apple Vision
   `VNGenerateForegroundInstanceMaskRequest` on iOS, U²-Net / ONNX Runtime on Android.

Model notes: RMBG-1.4 is licensed for non-commercial use only; BiRefNet is MIT but heavy for phones; U²-Net is
Apache-2.0 with a 4.7 MB `u2netp` variant.

## Release roadmap

0.1 Foundation · 0.2 Authentication & onboarding · 0.3 Digital closet · 0.4 Image processing ·
0.5 Clothing intelligence · 0.6 AI Stylist · 0.7 MVP.
