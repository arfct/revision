#!/bin/sh
# Prints the build number of a commit (HEAD unless one is given), by the
# Primer's "Version and build numbers" (arfct/ops primer/deployment.md):
#
#   - a commit on origin/main: main's commit count there, no offset (22);
#   - any other commit: the count where it left main, a period, then its own
#     commits since (22.3 is three commits past main's 22). Apple compares
#     each part as a number, so it ranks above 22 and below main's next, 23.
#
# Nothing is committed for a release; the number comes from git each time.
# Used by scripts/release.sh. Android's versionCode is one integer, so its build
# takes main's count and a branch build isn't uploaded. Doesn't fetch: run
# `git fetch` first. Without an origin/main it prints the plain count.
set -eu

commit=${1:-HEAD}
cd "$(dirname "$0")/.."
head=$(git rev-parse "$commit^{commit}")
if ! git rev-parse -q --verify origin/main >/dev/null \
    || git merge-base --is-ancestor "$head" origin/main; then
  git rev-list --count "$head"
else
  base=$(git merge-base "$head" origin/main)
  echo "$(git rev-list --count "$base").$(git rev-list --count "$base..$head")"
fi
