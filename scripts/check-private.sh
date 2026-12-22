#!/bin/sh
# Refuses a commit that stages anything under docs/private/.
#
# The rule: AGENTS.md, "Internal notes". `git add -f` defeats the ignore rule,
# and a push to the public remote cannot be undone. This cannot stop
# `git commit --no-verify`: it catches the mistake, not the decision.

set -u

# Matches the path itself as well as anything under it: the nested repository
# makes individual files unstageable, but `git add -f docs/private` still
# records a gitlink, and a pointer to a private repository has no business here.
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
