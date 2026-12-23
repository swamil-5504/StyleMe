## What and why

<!-- One feature or fix per PR. Link the issue: "Closes #N" / "Part of #N". -->

## How it was tested

<!-- Commands run, devices or screens checked. -->

## Checklist

- [ ] Branched from `main`; this PR contains only this change
- [ ] `npm run verify` passes locally
- [ ] No regression test was deleted, skipped or weakened (if one changed on purpose, say why above)
- [ ] Database changes are new migrations only: no edited, dropped or renamed tables or columns
- [ ] Persisted data from earlier versions still loads
- [ ] No secrets, API keys or signing files committed

### Only if this PR touches the AI Stylist, shopping or virtual try-on

- [ ] Tests cover: wardrobe-only items, verified product data, budget never exceeded, correct totals, missing
      product data, invalid AI responses, empty wardrobe, failed requests, no silent wardrobe changes,
      try-on failure isolated (see CI_CD.md)
- [ ] External AI and shopping APIs are mocked in tests; CI makes no paid calls
- [ ] Any model is tested for loading, shapes and errors against the real model, not only through mocks
