#!/bin/sh
# `AGENTS.md`, "Internal notes".

set -u

# `git add -f docs/private` stages a gitlink, with no file under it.
staged=$(git diff --cached --name-only --diff-filter=ACMR | grep -E '^docs/private(/|$)' || true)

[ -z "$staged" ] && exit 0

cat >&2 <<EOF

  Refusing this commit: it stages internal notes.

$(printf '%s\n' "$staged" | sed 's/^/    /')

  docs/private/ is its own private repository and must never enter this one,
  which is public. Unstage it and commit there instead:

    git restore --staged docs/private
    git -C docs/private commit -am "<what changed>" && git -C docs/private push

EOF
exit 1
