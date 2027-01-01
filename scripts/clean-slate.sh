#!/bin/sh
# The per-application stacks keep their data, because somebody may be debugging
# in one. They stop because people mistake them for the composition
# (`docs/trying-it-by-hand.md`, "From nothing").

set -eu

root=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)
cd "$root"

exists() {
  docker compose ls --all --quiet | grep -qx "$1"
}

echo "== this repository's stacks, data and all"
for project in citsci-apps citsci-broker; do
  if exists "$project"; then
    docker compose -p "$project" --profile '*' down -v --remove-orphans
  else
    echo "$project: not there"
  fi
done

echo
echo "== the per-application stacks, stopped, their data kept"
# Other repositories choose these names: if one changes, its stack stays up.
for project in lostatnight-local citsci-api openred-local citscisort-local \
  refactored_platform; do
  if exists "$project"; then
    docker compose -p "$project" down --remove-orphans
  else
    echo "$project: not there"
  fi
done

echo
echo "== still running"
docker compose ls

echo
echo "Up again, from nothing: pnpm apps:up — slower than usual, because the"
echo "front ends' node_modules were volumes and went with the rest."
echo
echo "What stays: proxy/data/, the proxy's certificate authority. For a new one:"
echo "rm -rf proxy/data (with sudo on Linux), then pnpm apps:up, then the trust"
echo "step in README.md."
