#!/bin/sh
# Checks out every application of the Brokered Composition at its
# `federation` branch, into apps/, which git ignores. No application's code is
# in this repository (ADR-0009). `docs/agents/external-repos.md` says why the
# branch is `federation`.
#
# A checkout with local changes is left as it is, with a line that says so.
# Somebody may be debugging that application inside the composition.

set -eu

# One line per repository: the folder under apps/, then the remote. The folder
# has the repository's name, because people run `git` in it by hand.
# compose.apps.yaml builds from these paths, so the two lists must agree.
APPS="
gdalface|https://github.com/Ibercivis/gdalface.git
citsci-api|https://github.com/Ibercivis/citsci-api.git
geonity|https://github.com/Ibercivis/Geonity.git
"

BRANCH=federation

# `--list` prints the folders and checks out nothing. deploy/deploy.sh reads it
# to check that every application is at `origin/federation`. A caller must not
# parse APPS itself: a change of format empties such a parse with no error, and
# the check then checks nothing. An unknown argument is refused for the same
# reason: a lost `--list` must fail, not clone.
#
# `--from FILE` reads the list from FILE, in the same form. The staging deploy
# uses it for the applications outside the composition (ADR-0009).
usage() {
  echo "usage: checkout-apps.sh [--list] [--from FILE]" >&2
  exit 2
}

list=no
while [ "$#" -gt 0 ]; do
  case "$1" in
    --list) list=yes; shift ;;
    --from)
      [ "$#" -ge 2 ] || usage
      APPS=$(cat -- "$2") || exit 2
      shift 2
      ;;
    *) usage ;;
  esac
done

if [ "$list" = yes ]; then
  echo "$APPS" | while IFS='|' read -r folder _; do
    [ -n "$folder" ] || continue
    printf '%s\n' "$folder"
  done
  exit 0
fi

root=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)
mkdir -p "$root/apps"

echo "$APPS" | while IFS='|' read -r folder remote; do
  [ -n "$folder" ] || continue
  path="$root/apps/$folder"

  if [ ! -d "$path/.git" ]; then
    echo "apps/$folder: cloning $remote at $BRANCH"
    git clone --quiet --branch "$BRANCH" "$remote" "$path"
    continue
  fi

  # Read first, and judge the result apart: as one condition, a git that failed
  # looks like a clean checkout, and a clean checkout gets `reset --hard`.
  if ! dirt=$(git -C "$path" status --porcelain); then
    echo "apps/$folder: git cannot read it, left untouched"
    continue
  fi

  if [ -n "$dirt" ]; then
    echo "apps/$folder: local changes, left untouched (on $(git -C "$path" branch --show-current))"
    continue
  fi

  git -C "$path" fetch --quiet origin "$BRANCH"
  before=$(git -C "$path" rev-parse HEAD)
  git -C "$path" switch --quiet --force "$BRANCH" 2>/dev/null ||
    git -C "$path" switch --quiet --force -c "$BRANCH" "origin/$BRANCH"
  git -C "$path" reset --quiet --hard "origin/$BRANCH"
  after=$(git -C "$path" rev-parse HEAD)

  if [ "$before" = "$after" ]; then
    echo "apps/$folder: already at $BRANCH $(git -C "$path" rev-parse --short HEAD)"
  else
    echo "apps/$folder: $BRANCH moved to $(git -C "$path" rev-parse --short HEAD) — rebuild with --build"
  fi
done
