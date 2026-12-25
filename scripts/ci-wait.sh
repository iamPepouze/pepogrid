#!/usr/bin/env bash
# Waits for the ci.yml run of one pushed branch commit, prints its result (and the errors of a failed one),
# and exits non-zero unless it passed.
# Usage: scripts/ci-wait.sh [commit]   (default: HEAD; run it in the background right after a push to a PR branch)
# On main, check runs inside image.yml instead, so there is no ci.yml run to find.
set -euo pipefail

FIND_TRIES=60
FIND_POLL_S=5
WATCH_POLL_S=10
MAX_LOG_LINES=40

sha=$(git rev-parse "${1:-HEAD}")

# A run appears a few seconds after the push. Match it by commit, never "the branch's latest",
# which can be the previous commit's run, and by workflow: a PR that touches the image also runs
# image.yml, whose check is skipped on a PR, so its success says nothing about check.
id=""
for _ in $(seq "$FIND_TRIES"); do
  id=$(gh run list --commit "$sha" --workflow ci.yml --limit 1 --json databaseId --jq '.[0].databaseId // empty')
  [ -n "$id" ] && break
  sleep "$FIND_POLL_S"
done
if [ -z "$id" ]; then
  echo "No CI run for $sha after $((FIND_TRIES * FIND_POLL_S)) seconds: was it pushed?" >&2
  exit 1
fi

until [ "$(gh run view "$id" --json status --jq .status)" = completed ]; do sleep "$WATCH_POLL_S"; done
gh run view "$id" --json conclusion,jobs --jq '.conclusion, (.jobs[] | "\(.name): \(.conclusion)")'
[ "$(gh run view "$id" --json conclusion --jq .conclusion)" = success ] && exit 0

# What failed, without the log's hundreds of passing lines: its errors and totals, or its end when it has
# neither (a linter's findings, say). `gh` starts each line with the job, the step and a timestamp,
# and can write a colour code's escape as the two characters `^[`.
log=$(gh run view "$id" --log-failed | cut -f3- | sed -E 's/^[^ ]+ //; s/(\x1b|\^\[)\[[0-9;]*m//g' || true)
errors=$(grep -E 'Error: |error TS[0-9]+|^ *FAIL ' <<<"$log" | head -n "$MAX_LOG_LINES" || true)
echo
if [ -n "$errors" ]; then
  echo "$errors"
  grep -E '^ *(Test Files +|Tests +)?[0-9]+ (failed|passed)' <<<"$log" || true
else
  tail -n "$MAX_LOG_LINES" <<<"$log"
fi
echo "Full log: gh run view $id --log-failed"
exit 1
