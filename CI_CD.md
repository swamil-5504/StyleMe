# CI/CD

The goal: **no change may reach `main` if it breaks StyleMe's existing core functionality.** Every PR runs the
same mandatory checks that `main` must keep passing. `main` only accepts PRs, and only after an approval from
someone other than the last pusher.

Tracking issue: #3. Branch protection settings: [BRANCH_PROTECTION.md](BRANCH_PROTECTION.md).

## Workflows

| Workflow              | Trigger                                        | What it does                                                                                                                               |
| --------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `pr-validation.yml`   | PR to `main`: opened, new commits, reopened    | Runs every check in `checks.yml`. **`PR gate`** is green only if all of them passed.                                                       |
| `main-validation.yml` | push to `main` (merged PRs), manual            | Repeats every check on `main`. **`Main is healthy`** turns red if `main` broke.                                                            |
| `checks.yml`          | called by the two above                        | The mandatory checks themselves (table below).                                                                                             |
| `security.yml`        | PR, push to `main`, Mondays 06:00 UTC, manual  | Dependency review, dependency change review, npm audit, secret scan (gitleaks), CodeQL.                                                    |
| `release.yml`         | after a **successful** Main validation, manual | Creates a **draft** GitHub release for a new version. Can optionally start an EAS preview build. Never publishes or submits to the stores. |

### Mandatory checks (`checks.yml`)

| Job                           | Catches                                                                                                                                                                         |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Install & lockfile            | `npm ci` (lockfile in sync with package.json), lockfile-lint (npm registry only, HTTPS, integrity hashes), `expo install --check` (versions match the SDK)                      |
| Typecheck & lint              | `tsc --noEmit`; ESLint with zero warnings allowed                                                                                                                               |
| Unit & integration tests      | every Jest test outside `tests/regression`. Repositories run against a real in-memory SQLite                                                                                    |
| Regression tests (core app)   | `tests/regression/**`, see below. Also fails if the suite shrinks                                                                                                               |
| Expo config & doctor          | `expo config` resolves; `eas.json` has the development, preview and production profiles; `expo-doctor` (20 checks)                                                              |
| Production bundle export      | `expo export --platform all`: the production JS bundles for iOS, Android and web build. Uploaded as an artifact                                                                 |
| Native config (ios / android) | `expo prebuild` generates both native projects from `app.json` and the config plugins, with the right bundle ids. No Mac needed                                                 |
| Android build (debug APK)     | Gradle compiles every native module into an unsigned debug APK (uploaded as an artifact)                                                                                        |
| Processing server tests       | the Python unit tests in `server/tests`                                                                                                                                         |
| ML models load & infer        | downloads the **real** ONNX models (cached), loads them in onnxruntime and runs inference. Checks output shapes, value ranges and that bad input is rejected. Nothing is mocked |

iOS native compilation happens in EAS (cloud). GitHub validates iOS through prebuild plus the iOS JS bundle,
so no Mac or Xcode is needed.

### What runs on a PR

**Always**, on every PR (each about 30–60 s, all in parallel): Install & lockfile, Typecheck & lint, Unit &
integration tests, Regression tests (core app), Expo config & doctor, and the security workflow.

**Only when relevant files change**. Otherwise the job shows as **skipped**, which does not block the merge:

| Job                                                      | Runs when the PR changes                                                                                                           |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Production bundle export                                 | `src/**`, `assets/**`, `package.json`, the lockfile, `app.json`, `metro.config.js`, `babel.config.js`, `tsconfig.json`             |
| Native config (ios / android), Android build (debug APK) | `package.json`, the lockfile, `app.json`, `eas.json`, `metro.config.js`, `plugins/**`, `assets/**`                                 |
| Processing server tests, ML models load & infer          | `server/**`                                                                                                                        |
| AI Stylist checks (stylist tests must exist and pass)    | `src/features/stylist/**`, `src/ml/recommendations/**`, the stylist tab, `src/app/outfit/**`, the outfit repository, stylist tests |

**On `main`**, every merge runs the core checks plus the area checks for what it changed, without a second
Android build. A manual run of _Main validation_ runs everything.

### Platform policy: Android-first

- **iOS is off by default.** The iOS prebuild and the iOS bundle export run only on a manual run of _Main validation_
  with **Include iOS** ticked (Actions → Main validation → Run workflow). Builds that need native compilation
  happen in EAS, which stays opt-in.
- **JS/TS, UI and styling PRs never build natively.** They get lint, typecheck, tests, regression and Expo checks.
- **Android Gradle build**: only on PRs that change native files. It does **not** run again when the PR merges
  into `main`: "require branch up to date" means the PR already built the same code. A manual run of _Main
  validation_ builds everything.
- **EAS cloud builds** (release.yml) are opt-in, Android by default; iOS only when chosen by hand.

All Jest tests, stylist tests included, still run on **every** PR in _Unit & integration tests_. They are fast,
and a change elsewhere (for example to the wardrobe) can break the stylist.

Speed: jobs start in parallel and restore `node_modules` from a cache keyed on `package-lock.json`. Only the
lockfile job runs a real `npm ci`. Gradle and the ONNX models are cached too.

## Regression suite (`tests/regression/`)

| File                             | Protects                                                                                                                                                                                                                                                                                                                                                                                               |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `app.regression.test.tsx`        | Renders the **real** `src/app` routes (expo-router testing library) on a real in-memory SQLite: startup → Welcome; signed-out users can't open app routes; Continue as guest creates the guest and opens onboarding; the guest session survives a restart; all five tabs open; Home renders; the Profile shows the guest; Leave guest mode returns to Welcome and keeps the guest's data for next time |
| `persistence.regression.test.ts` | Shipped migrations are frozen by SHA-256; versions stay contiguous; new migrations may not `DROP` or `RENAME`; v1 and v2 databases from older releases upgrade without losing users, preferences, wardrobe items or jobs; the persisted session key and version stay readable                                                                                                                          |
| `theme.regression.test.tsx`      | The design tokens (palette, spacing, radii, type scale, touch targets), `app.json` splash and background colours, and the core components using the tokens                                                                                                                                                                                                                                             |

**If a regression test fails, the change broke something users rely on. Fix the change.** Edit a regression
test only for an intended behaviour change, and say so in the PR description. Examples: a token
changed on purpose, or a new shipped migration added to `SHIPPED_MIGRATIONS`. Reviewers should reject
PRs that delete or weaken these tests to get green.

Mutation-checked: renaming the Welcome button or editing migration v1 makes 12 of these tests fail.

## AI Stylist, shopping and virtual try-on

The AI Stylist (#2) lands in its own PR. CI refuses that code unless `tests/**/*stylist*.test.ts(x)` exist.
Those tests must cover:

- [ ] Wardrobe mode recommends only items that exist in the user's wardrobe
- [ ] Shopping recommendations use only verified product data (no invented products, prices or links)
- [ ] The total never exceeds the selected budget; prices and totals add up correctly (watch for rounding)
- [ ] Missing product fields are handled safely
- [ ] Invalid or malformed AI responses do not crash, and show an error state
- [ ] An empty wardrobe shows an empty state
- [ ] Failed model or API requests show a graceful error
- [ ] Recommendations never create or modify wardrobe items (check that the `clothing_items` rows are unchanged)
- [ ] A virtual try-on failure leaves the rest of the stylist working
- [ ] If an on-device or server model is used: test model loading, input and output shapes, inference errors and
      availability against the real model. A passing test with a mocked model proves nothing about the model

External AI and shopping APIs **must be mocked** in CI. Never put API keys in the repository or in workflows.

## Running the checks locally (Windows PowerShell)

```powershell
npm ci                      # clean install from the lockfile
npm run typecheck
npm run lint
npm run test:unit           # unit + integration
npm run test:regression     # core-functionality regression suite
npm run test:ci             # all Jest tests
npm run doctor              # expo-doctor
npm run export:check        # production bundles into dist/ (git-ignored)
npm run verify              # all of the above in one go

# Processing server (from the repo root; uses the server's Python venv if activated)
npm run server:test
# Real-model smoke test (downloads ~1.1 GB on first run into server/models)
cd server; $env:STYLEME_MODEL_SMOKE = "1"; python -m unittest tests.test_models_smoke -v; cd ..
```

Native builds (`expo prebuild`, Gradle) run only in CI. Don't create `ios/` or `android/` locally: they are
generated (Continuous Native Generation).

## Security

- **Dependency review** (PRs) blocks adding a dependency with a high or critical advisory, or GPL-3.0 or
  AGPL-3.0 licences.
- **Dependency change review** lists every added, removed or changed package in the job summary. It fails on
  packages from outside the npm registry or without integrity hashes. It warns on new install scripts and
  major-version bumps.
- **npm audit** fails on critical advisories. The existing high advisories sit in Expo's build tooling
  (`plist`, `xcode`, `@expo/config`) and in `jsdom` (test-only), and clear with an Expo SDK upgrade. They are
  reported in the job summary. New ones are blocked by dependency review.
- **Secret scan** (gitleaks) checks the whole history. **CodeQL** scans JS/TS and Python and reports in
  Security → Code scanning.

## Releases and EAS

After `main` passes validation, `release.yml` reads the version from `package.json`, which must match
`app.json`. If `vX.Y.Z` has no release yet, it builds the bundles and creates a **draft** release with notes
from `CHANGELOG.md`. You review the draft and publish it yourself.

Optional EAS preview builds (internal distribution, never the production profile, never store submission):

1. Run `npx eas-cli@latest init` once and commit the `extra.eas.projectId` it adds to `app.json`.
2. Create a token at expo.dev → Account settings → Access tokens. Add it in GitHub → Settings → Secrets and
   variables → Actions → **Secrets** as `EXPO_TOKEN`.
3. In the same page, under **Variables**, add `EAS_PREVIEW_BUILDS` = `true`.
4. Optional: in Settings → Environments, create `eas-preview` and add required reviewers, so every cloud build
   waits for approval.

Android preview builds need no extra setup: EAS generates and stores the keystore. iOS builds need an Apple
Developer Program membership with credentials stored **in EAS**. Never put them in GitHub. Until then, choose
`android` when running the workflow by hand.

## Rules for every change

- One feature per branch (`feature/…`, `fix/…`, `ci/…`), reaching `main` only through a PR. Keep PRs small.
- Never use `continue-on-error` on a mandatory check, and never skip, delete or weaken a test to get green.
- Never merge a failing PR, and never auto-merge.
- Database changes are **new** migrations only: never edit or reorder a shipped one, never drop or rename a
  table or column. Persisted stores keep their key, and bump `version` with a `migrate` that reads the old shape.
- Read the full diff before approving.
