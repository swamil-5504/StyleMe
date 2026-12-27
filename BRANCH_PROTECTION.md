# Branch protection for `main`

With these settings, `main` changes only through a pull request that:

1. passed every mandatory check, and
2. was approved by someone **other than the person who pushed its last commit**.

They also apply to admins and the repository owner. Nobody can push straight to `main`.

## Settings

GitHub → **Settings → Branches → Branch protection rules → `main`** (or _Add rule_, pattern `main`):

| Setting                                                              | Value                                                                                  | Why                                                                    |
| -------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Require a pull request before merging                                | ✅                                                                                     | no direct pushes                                                       |
| ↳ Required approvals                                                 | **1**                                                                                  | GitHub never counts the author's own approval                          |
| ↳ Dismiss stale pull request approvals when new commits are pushed   | ✅                                                                                     | an approval covers the code that was reviewed                          |
| ↳ Require approval of the most recent reviewable push                | ✅                                                                                     | the person who pushed the last commit can't be the one who approves it |
| ↳ Require conversation resolution before merging                     | ✅                                                                                     | review comments get answered                                           |
| Require status checks to pass before merging                         | ✅                                                                                     |                                                                        |
| ↳ Require branches to be up to date before merging                   | ✅                                                                                     | checks ran against the current `main`                                  |
| ↳ Required checks                                                    | `PR gate`, `Dependency review`, `Dependency change review`, `npm audit`, `Secret scan` | `PR gate` passes only if every job in `checks.yml` passed              |
| Require linear history                                               | ✅                                                                                     | squash or rebase merges, easy to revert                                |
| Do not allow bypassing the above settings (_Include administrators_) | ✅                                                                                     | applies to the owner too                                               |
| Allow force pushes                                                   | ❌                                                                                     |                                                                        |
| Allow deletions                                                      | ❌                                                                                     |                                                                        |

`PR gate` stands for all the jobs in `checks.yml`, so adding a check there needs no settings change.

## Apply with the GitHub CLI (PowerShell)

Needs admin rights on the repository (`gh auth login` first).

```powershell
@'
{
  "required_status_checks": {
    "strict": true,
    "checks": [
      { "context": "PR gate" },
      { "context": "Dependency review" },
      { "context": "Dependency change review" },
      { "context": "npm audit" },
      { "context": "Secret scan" }
    ]
  },
  "enforce_admins": true,
  "required_pull_request_reviews": {
    "required_approving_review_count": 1,
    "dismiss_stale_reviews": true,
    "require_last_push_approval": true
  },
  "restrictions": null,
  "required_linear_history": true,
  "allow_force_pushes": false,
  "allow_deletions": false,
  "required_conversation_resolution": true
}
'@ | gh api -X PUT repos/swamil-5504/StyleMe/branches/main/protection --input -
```

Check it:

```powershell
gh api repos/swamil-5504/StyleMe/branches/main/protection --jq '{checks: .required_status_checks.checks, approvals: .required_pull_request_reviews.required_approving_review_count, last_push: .required_pull_request_reviews.require_last_push_approval, admins: .enforce_admins.enabled}'
```

## What this means day to day

- Your own PRs need a collaborator's approval (for example KartikMaski). The same applies the other way round.
- If you push to a PR after it was approved, the approval is dismissed and someone else must approve again.
- If `main` moved on, click **Update branch** on the PR. Checks run again before merging.
- A red check blocks the merge button. Open the check, fix the cause and push. Don't disable the check.
- In an emergency, an admin can lift the rule temporarily under Settings → Branches. Do this only to revert a
  broken `main`, and turn it back on right away.

## Also recommended (Settings → Code security)

- Dependency graph, Dependabot alerts and Dependabot security updates: on
- Secret scanning and push protection: on (free for public repositories)
- Code scanning: CodeQL results from `security.yml` appear here
