#!/bin/sh
# Runs check-test-assertions.py on each edited Python file
# (docs/agents/external-repos.md, "One behaviour per test").
#
# PostToolUse: the edit has already happened, so "block" only hands the reason
# back (scripts/hooks/README.md).

set -u

input=$(cat)

case "$input" in
  *.py\"*) ;;
  *) exit 0 ;;
esac

file_path=$(printf '%s' "$input" | jq -r '.tool_input.file_path // ""' 2>/dev/null) || exit 0
[ -f "$file_path" ] || exit 0

check="$(cd "$(dirname "$0")/.." && pwd)/check-test-assertions.py"
found=$(python3 "$check" "$file_path" 2>/dev/null) || true
[ -n "$found" ] || exit 0

jq -n --arg found "$found" '{
  decision: "block",
  reason: (
    "These tests assert more than five times:\n" + $found + "\n\n"
    + "Each one checks several behaviours, and its name has to cover all of them. "
    + "Split it by behaviour, one test each, named for what it shows. "
    + "Facts that make up one fact become one assertion on a dict or a tuple. "
    + "A group of assertions that always travel together becomes a helper such as "
    + "assert_refused(), which counts once. "
    + "See docs/agents/external-repos.md in citsci-federation, \"One behaviour per test\"."
  )
}'
exit 0
