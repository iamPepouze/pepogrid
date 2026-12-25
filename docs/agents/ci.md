# CI and merging

How changes reach `main`, and how to wait on CI from this machine.

- `check` (`.github/workflows/ci.yml`) is the one CI job. It runs on PRs into `main`, and `image.yml` reuses it, so the image is published only after the same checks a PR must pass. On a Markdown-only PR ([scripts/docs-only.sh](../../scripts/docs-only.sh), which the pre-push hook shares) it skips the tests and the build, and still runs the branch-name check, the linters and the contrast check. Nothing deploys to GitHub Pages on a push or PR; `notice.yml` deploys the moved notice there when started by hand ([ADR 0010](../adr/0010-server-is-home-pages-frozen.md)).
- `image.yml` runs on every push to `main` that changes more than Markdown, calling `check` first. A Markdown-only push doesn't retry a publish that failed before it: rerun that run with `gh run rerun <run-id> --failed`. It builds the [Dockerfile](../../Dockerfile) natively on an arm64 runner, runs [scripts/smoke-image.sh](../../scripts/smoke-image.sh) and a non-root check against the container, and only then pushes `ghcr.io/iampepouze/pepogrid:main-<unix-time>-<short-sha>`. A burst of pushes may skip the commits between the first and the last, since GitHub keeps one waiting run per concurrency group. A PR that touches a file the image is built from or the smoke check asserts on (the `paths` list in `image.yml`) runs the same build and checks without the push, since nothing else builds the image before `main`. That run is advice: only `check` is a required status, so a red image build doesn't block the merge.
- The "Protect main" ruleset requires a PR, a green `check` and squash merge, with no bypass. Direct pushes to `main` are rejected: work on a branch and open a PR.
- The repo's squash commit takes the PR title (`squash_merge_commit_title: PR_TITLE`), even for a one-commit PR, and lists the branch commits as its body. So the title is what `main` keeps, and branch commits can stay free-form. The title format is the "Branch names" rule in [CLAUDE.md](../../CLAUDE.md). `check` enforces that rule's branch-name half on PRs with [scripts/check-branch-name.sh](../../scripts/check-branch-name.sh); titles are unchecked.
- The user finishes a PR with `/land`: it merges once `check` is green, syncs `main`, and deletes merged branches. It stops on a PR with no local branch, so Dependabot PRs stay merged by hand.

- `check` runs the browser tests (`npm run test:browser`) after the fixed-seed rerun and before the build, in the runner's preinstalled Edge, and uploads the Playwright report as the `playwright-report` artifact only when a step fails. Download it with `gh run download <run-id> -n playwright-report`. If a runner image drops Edge, add `npx playwright install msedge` before the step.

## Dependabot

[.github/dependabot.yml](../../.github/dependabot.yml) opens PRs that go through the same `check` and are merged by hand.

- Ecosystems: npm, GitHub Actions, the base images in the [Dockerfile](../../Dockerfile), the linter images CI runs, and pip for the `check-jsonschema` pin in [.github/lint/requirements.txt](../../.github/lint/requirements.txt), which validates this file in CI. Those images are pinned in [.github/lint/compose.yml](../../.github/lint/compose.yml), because Dependabot can't read tags inside `docker run` or `docker://` steps. Bump them there, not in `ci.yml`.
- Version updates run weekly and wait 7 days after a release. Minor and patch bumps share one PR per ecosystem; each major bump gets its own.
- Security updates are neither delayed nor grouped: one PR per vulnerable dependency.
- A security alert that updates can't fix, on a development-only dependency whose attack needs input from someone else, is dismissed as `tolerable_risk`. The dismissal comment names the package that blocks the fix. The fix then arrives when a dependency listed in `package.json` releases with it, or through `npm update`.
- TypeScript major bumps are ignored while [ADR 0005](../adr/0005-typescript-pinned-to-6.md) holds. TypeScript minor and patch bumps get a PR of their own, apart from the other npm updates, because typescript-eslint's peer range can fail them.
- Every entry sets `commit-message` to the `chore` prefix, so its PRs are titled `chore: bump …` like other PR titles. Its branch names (`dependabot/…`) stay outside the branch-name rule.

## Before a push

[.githooks/pre-push](../../.githooks/pre-push) runs `npm run lint`, `npm run contrast`, `npm run typecheck`, `scripts/test-seeds.sh` and `npm run test:browser`, parts of `check` that a local `npm test` leaves out (its header says when it skips). It needs `git config core.hooksPath .githooks` once per clone.

## Waiting on a run

After a push, run [scripts/ci-wait.sh](../../scripts/ci-wait.sh) in the background (`run_in_background`). It takes a commit (default `HEAD`), waits for that commit's `ci.yml` run to appear and finish, prints each job's result and a failed run's errors, and exits non-zero unless the run passed. It ignores `image.yml`'s run, whose `check` is skipped on a PR yet ends as success. On `main` there is no `ci.yml` run to wait for.

It exists because the obvious ways fail here. `gh run watch` and `gh pr checks --watch` return early in this repo's Git Bash on Windows. Right after a push, no run exists yet. And the branch's latest run may still be the previous commit's.
