#!/usr/bin/env bash
#
# The cases `hooks/claim-issue.sh` has to get right. They drive the hook
# through its process, as `scripts/hooks/README.md` describes.
#
# A stub `gh` on PATH records every call and fails. So a case sees the issue
# number the hook read, with no network and no assignment on a live issue. On
# that failure the hook names the issue in its message, so the number can be
# seen twice. The claim itself is not tested: the stub fails before
# `gh issue edit`.

set -euo pipefail

# `pnpm check` runs from `pre-push`, and git gives a hook its own repository
# in the environment. Inherited, these variables make every `git` call below
# answer with this checkout's branch, whatever directory it names.
unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_PREFIX GIT_COMMON_DIR \
  GIT_OBJECT_DIRECTORY GIT_ALTERNATE_OBJECT_DIRECTORIES

hook=$(cd "$(dirname "$0")" && pwd)/hooks/claim-issue.sh

# `pwd -P` because a case's directory has to be the path git will report, and
# on macOS `mktemp -d` hands back one that reaches it through a symlink.
work=$(cd "$(mktemp -d)" && pwd -P)
trap 'rm -rf "$work"' EXIT

# Nothing below should ever discover a repository above its own.
export GIT_CEILING_DIRECTORIES="$work"

export GH_LOG="$work/gh-calls"
mkdir -p "$work/bin"
cat >"$work/bin/gh" <<'STUB'
#!/bin/sh
printf '%s\n' "$*" >>"$GH_LOG"
exit 1
STUB
chmod +x "$work/bin/gh"
export PATH="$work/bin:$PATH"

# Every case runs in a checkout on a branch it chose. One claiming case per
# checkout, because the hook spends its one attempt on the first.
# `git branch --show-current` answers before the first commit, so an empty
# repository is enough.
for branch in issue-102-hooks-directory issue-102 issue-77-twice \
  issue-102abc issue-abc no-issue; do
  mkdir -p "$work/checkout-$branch"
  git -C "$work/checkout-$branch" init -q -b "$branch"
done

failures=()
total=0
hook_status=0

# The hook ignores its payload, so a case is only the directory it runs in.
run() {
  : >"$GH_LOG"
  hook_status=0
  (cd "$work/checkout-$1" && "$hook" >"$work/stdout" 2>"$work/stderr") ||
    hook_status=$?
}

note() { failures+=("$1"); }

# A `PostToolUse` hook has no call to refuse (`scripts/hooks/README.md`), so
# every case expects exit 0.
exits_zero() {
  ((hook_status == 0)) ||
    note "$1: the hook exited $hook_status, and a claim must never fail its event."
}

# $1 what the case is called, $2 the branch, $3 the issue it names
claims() {
  total=$((total + 1))
  run "$2"
  exits_zero "$1"
  if ! grep -qFx "issue view $3 --json state,assignees" "$GH_LOG"; then
    note "$1: the hook asked about $(wc -l <"$GH_LOG" | tr -d ' ') call(s), none of them issue #$3:
$(sed 's/^/      /' "$GH_LOG")"
  elif ! grep -qF "#$3" "$work/stdout"; then
    note "$1: the hook asked about issue #$3 but never said so: $(cat "$work/stdout")"
  fi
}

# $1 what the case is called, $2 the branch
claims_nothing() {
  total=$((total + 1))
  run "$2"
  exits_zero "$1"
  if [ -s "$GH_LOG" ]; then
    note "$1: the hook asked the tracker about a branch that names no issue:
$(sed 's/^/      /' "$GH_LOG")"
  elif [ -s "$work/stdout" ]; then
    note "$1: the hook said something about a branch that names no issue: $(cat "$work/stdout")"
  fi
}

# --- The slug every branch here actually carries -----------------------------
#
# The hook once read no slugged branch, and issue #102 stayed unassigned for a
# whole session (issue #205). Which names count: `docs/agents/issue-tracker.md`,
# "Which branch names count".

claims "a slugged branch" issue-102-hooks-directory 102

claims "a bare branch" issue-102 102

# --- The one direction the widening could have gone too far ------------------
#
# A rule that looked for digits anywhere would read 102 out of this branch and
# assign an issue the branch never named.

claims_nothing "a branch whose number runs into the slug without a boundary" issue-102abc

claims_nothing "a branch under the prefix that names no number" issue-abc

claims_nothing "a branch that is no issue's" no-issue

# --- One attempt, and it belongs to the issue --------------------------------
#
# The rule: `docs/agents/issue-tracker.md`, "once per issue per checkout". The
# stub fails, so this branch's claim failed and is not tried again.

total=$((total + 1))
run issue-77-twice
exits_zero "a second attempt on the same branch"
run issue-77-twice
if [ -s "$GH_LOG" ]; then
  note "a second attempt on the same branch: the hook asked again:
$(sed 's/^/      /' "$GH_LOG")"
fi

# Per issue, not per branch: a second branch for the same issue finds the
# attempt spent. The record is in the git directory of the clone, so the case
# uses the same checkout.
total=$((total + 1))
git -C "$work/checkout-issue-77-twice" checkout -q -b issue-77-under-another-name
run issue-77-twice
if [ -s "$GH_LOG" ]; then
  note "a second branch for the same issue in one clone: the hook asked again:
$(sed 's/^/      /' "$GH_LOG")"
fi

# --- The report --------------------------------------------------------------

if ((${#failures[@]} > 0)); then
  printf '\n  %d of %d cases in claim-issue.sh fail:\n\n' "${#failures[@]}" "$total" >&2
  printf '  - %s\n\n' "${failures[@]}" >&2
  exit 1
fi

printf 'claim-issue.sh: %d cases.\n' "$total"
