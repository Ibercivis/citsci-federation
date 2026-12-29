#!/usr/bin/env bash
# The cases of `hooks/claim-issue.sh`. A stub `gh` records every call and fails,
# so no case assigns a live issue. The claim itself is not tested: the hook
# stops before `gh issue edit`.

set -euo pipefail

# shellcheck source=scripts/case-harness.sh
. "$(dirname "$0")/case-harness.sh"

hook=$(cd "$(dirname "$0")" && pwd)/hooks/claim-issue.sh

export GH_LOG="$work/gh-calls"
mkdir -p "$work/bin"
cat >"$work/bin/gh" <<'STUB'
#!/bin/sh
printf '%s\n' "$*" >>"$GH_LOG"
exit 1
STUB
chmod +x "$work/bin/gh"
export PATH="$work/bin:$PATH"

# One claiming case per checkout: the hook spends its one attempt on the first.
for branch in issue-102-hooks-directory issue-102 issue-77-twice \
  issue-102abc issue-abc no-issue; do
  mkdir -p "$work/checkout-$branch"
  git -C "$work/checkout-$branch" init -q -b "$branch"
done

hook_status=0

run() {
  local branch=$1
  : >"$GH_LOG"
  hook_status=0
  (cd "$work/checkout-$branch" && "$hook" >"$work/stdout" 2>"$work/stderr") ||
    hook_status=$?
}

exits_zero() {
  ((hook_status == 0)) ||
    note "$1: the hook exited $hook_status, and a claim must never fail its event."
}

claims() {
  local name=$1 branch=$2 issue=$3
  total=$((total + 1))
  run "$branch"
  exits_zero "$name"
  if ! grep -qFx "issue view $issue --json state,assignees" "$GH_LOG"; then
    note "$name: the hook asked about $(wc -l <"$GH_LOG" | tr -d ' ') call(s), none of them issue #$issue:
$(sed 's/^/      /' "$GH_LOG")"
  elif ! grep -qF "#$issue" "$work/stdout"; then
    note "$name: the hook asked about issue #$issue but never said so: $(cat "$work/stdout")"
  fi
}

claims_nothing() {
  local name=$1 branch=$2
  total=$((total + 1))
  run "$branch"
  exits_zero "$name"
  if [ -s "$GH_LOG" ]; then
    note "$name: the hook asked the tracker about a branch that names no issue:
$(sed 's/^/      /' "$GH_LOG")"
  elif [ -s "$work/stdout" ]; then
    note "$name: the hook said something about a branch that names no issue: $(cat "$work/stdout")"
  fi
}

# `docs/agents/issue-tracker.md`, "Which branch names count".

claims "a slugged branch" issue-102-hooks-directory 102

claims "a bare branch" issue-102 102

claims_nothing "a branch whose number runs into the slug without a boundary" issue-102abc

claims_nothing "a branch under the prefix that names no number" issue-abc

claims_nothing "a branch that is no issue's" no-issue

# `docs/agents/issue-tracker.md`, "once per issue per checkout".
total=$((total + 1))
run issue-77-twice
exits_zero "a second attempt on the same branch"
run issue-77-twice
if [ -s "$GH_LOG" ]; then
  note "a second attempt on the same branch: the hook asked again:
$(sed 's/^/      /' "$GH_LOG")"
fi

total=$((total + 1))
git -C "$work/checkout-issue-77-twice" checkout -q -b issue-77-under-another-name
run issue-77-twice
if [ -s "$GH_LOG" ]; then
  note "a second branch for the same issue in one clone: the hook asked again:
$(sed 's/^/      /' "$GH_LOG")"
fi

report claim-issue.sh
