#!/bin/sh
# Assigns the issue that an `issue-<n>` branch is for, once per issue per checkout.
# The rules and their reasons: `docs/agents/issue-tracker.md`, "Hooks".

set -u

branch=$(git branch --show-current 2>/dev/null) || exit 0

case "$branch" in
  issue-*) ;;
  *) exit 0 ;;
esac

issue=${branch#issue-}
issue=${issue%%-*}
case "$issue" in
  '' | *[!0-9]*) exit 0 ;;
esac

git_dir=$(git rev-parse --git-dir 2>/dev/null) || exit 0
marker="$git_dir/claimed-issue-$issue"
[ -e "$marker" ] && exit 0

# Before the network call: a crash after it must not give a second attempt.
: >"$marker" 2>/dev/null || exit 0

if ! ticket=$(gh issue view "$issue" --json state,assignees 2>/dev/null); then
  printf '{"systemMessage":"Could not reach issue #%s to mark it as started. Assign it yourself if you are working on it."}\n' "$issue"
  exit 0
fi

state=$(printf '%s' "$ticket" | jq -r '.state // ""')
assigned=$(printf '%s' "$ticket" | jq -r '.assignees | length')

[ "$state" = "OPEN" ] || exit 0
[ "$assigned" = "0" ] || exit 0

if gh issue edit "$issue" --add-assignee @me >/dev/null 2>&1; then
  printf '{"systemMessage":"Issue #%s is now assigned to you: work on it has started."}\n' "$issue"
else
  printf '{"systemMessage":"Could not assign issue #%s. Assign it yourself if you are working on it."}\n' "$issue"
fi

exit 0
