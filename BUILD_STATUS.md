# Build status

Last updated: 2026-12-22

| Check | Result |
|---|---|
| `tsc --noEmit` | Pass |
| `expo lint` | Pass |
| Jest | 9/9 passing (3 suites) |
| `expo-doctor` | 20/20 checks passed |
| `expo export --platform ios` | Bundles successfully (Hermes bytecode) |
| `expo export --platform web` | Builds; Welcome and Home screens checked in a browser |
| EAS iOS device build | Not run: needs an Apple Developer Program membership |
| EAS Android APK | Not run yet (needs `eas login`) |
| Expo Go compatibility (`agent-cli status`) | Compatible |
| ngrok tunnel + iOS dev bundle via Metro | Tunnel ready; manifest SDK 58.0.0; iOS bundle HTTP 200 |
| iPhone-size layout (390x844, web preview) | Welcome, Home, Profile checked; bottom tab bar, no overlap |
| Physical iPhone (Expo Go) | Not yet verified by the user |
