# Repository settings

GitHub does not copy rulesets or security settings to a new repository. The workflow files only run checks; the settings below make those checks mandatory.

## Branch ruleset

Add a branch ruleset under **Settings > Rules > Rulesets**. Set it to **Active** and target `main`, the only protected branch.

| Rule | Value |
| --- | --- |
| Restrict deletions | On |
| Block force pushes | On |
| Require a pull request before merging | On, with one approval, dismissed by new commits, and resolved conversations |
| Allowed merge method | Squash |
| Require linear history | On |
| Require status checks to pass | `quality` and `container`, from GitHub Actions |
| Require branches to be up to date before merging | On |

The required check names are the job names in [`ci.yml`](../.github/workflows/ci.yml). Renaming a job, or adding a matrix to it, changes the name that GitHub reports, and pull requests then wait for a check that never arrives. Update the ruleset in the same change.

Leave the jobs in [`security.yml`](../.github/workflows/security.yml) out of the ruleset. They scan for known vulnerabilities every week and when a pull request changes `bun.lock`, `package.json`, the `Dockerfile` or the workflow. A new advisory can fail them without a change in the repository, and it should not block unrelated work. A pull request that skips the workflow would also wait forever for a required check.

Under **Settings > General > Pull Requests**, allow squash merging only and delete head branches automatically.

## Security settings

Under **Settings > Advanced Security**, enable:

- private vulnerability reporting, which [SECURITY.md](../SECURITY.md) tells reporters to use;
- secret scanning and push protection, where your plan includes them. The gitleaks checks in the hooks and CI still run without them.

Dependabot reads [`dependabot.yml`](../.github/dependabot.yml) from the default branch, so changes to it take effect only after they reach `main`.

## License

The code is under [AGPL-3.0-or-later](../LICENSE). `license` in [`package.json`](../package.json) and the label in the [`Dockerfile`](../Dockerfile) name the same license.
