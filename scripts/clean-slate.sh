#!/bin/sh
# Leaves this machine with nothing of the composition running and no data behind it,
# so that the next `pnpm apps:up` is a first run again.
#
# This repository's two stacks, the Brokered Composition and the Broker alone,
# lose their volumes. The per-application stacks of `docs/local-development.md`
# belong to other repositories: they stop and keep their data, because somebody
# may be debugging in one. They stop because people mistake them for the
# composition (`docs/trying-it-by-hand.md`, "From nothing").

set -eu

root=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)
cd "$root"

# For the output, not the exit code: `down` on an unknown project warns and
# exits 0, and a line that names what was not there reads better.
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
# The names that those repositories give their compose projects. If a name
# changes, a line says so and that stack stays up.
for project in lostatnight-local citsci-api openred-local; do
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
