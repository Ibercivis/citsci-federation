#!/bin/sh
# Checks every tracked file for copyright and licence information (ADR-0013).
#
# It hands `reuse` the tracked files and does not let it walk the tree. In a
# worktree, `.git` points outside the volume, so `reuse` cannot read
# `.gitignore` and takes `node_modules` for our code. Do not fix that by adding
# the licence it then asks for: the code would still be declared as ours.
# `lint-file` does not report a text in `LICENSES/` that no file uses.
set -eu

count=$(git ls-files | wc -l | tr -d ' ')
if [ "$count" -eq 0 ]; then
  echo "reuse-lint: git listed no tracked files, so nothing was checked" >&2
  exit 1
fi

git ls-files -z | xargs -0 docker run --rm \
  --user "$(id -u):$(id -g)" \
  --volume "$PWD:/data" \
  fsfe/reuse:6.3.0@sha256:2748d04c2adeb747c9a44831bc99a9cbfd7bf7ff6fc371a4b63204944e3e47b6 \
  lint-file

echo "reuse-lint: $count tracked files carry copyright and licence information"
