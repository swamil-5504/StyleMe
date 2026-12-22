# Build status

Last updated: 2026-12-23 (v0.3.0)

| Check | Result |
|---|---|
| `tsc --noEmit` | Pass |
| `expo lint` | Pass |
| Jest | 62/62 passing (10 suites) |
| `expo-doctor` | 20/20 checks passed |
| `expo export --platform ios` | Bundles successfully (Hermes bytecode) |
| `expo export --platform web` | Builds; closet flow (3-photo upload, search, filters, detail, edit, favourite, bulk delete) driven at 390x844 via Chrome DevTools Protocol, console clean |
| EAS iOS device build | Not run: needs an Apple Developer Program membership |
| EAS Android APK | Not run yet (needs `eas login`) |
| Expo Go compatibility (`agent-cli status`) | Compatible |
| ngrok tunnel + iOS dev bundle via Metro | Tunnel ready; manifest SDK 58.0.0; iOS bundle HTTP 200 |
| iPhone-size layout (390x844, web preview) | Welcome, Home, Profile checked; bottom tab bar, no overlap |
| Physical iPhone (Expo Go) | v0.1 and v0.2 verified by the user; v0.3 pending (camera and photo library) |
| Supabase email auth (live project) | Not run: needs project keys (docs/supabase-setup.md) |
