#!/usr/bin/env bash
# Exits 0 when every file changed since the merge base with a base is Markdown (or nothing changed), so the
# pre-push hook and CI's `check` skip the slow checks on the same branches. Any other exit means run them,
# an error included, such as a base that isn't fetched.
# Usage: scripts/docs-only.sh [base]   (default: origin/main)
set -euo pipefail

# --no-renames lists both names of a moved file, so code renamed to .md still counts as a code change.
changed=$(git diff --name-only --no-renames "${1:-origin/main}...HEAD")
[ -z "$changed" ] || ! grep -qv '\.md$' <<<"$changed"
