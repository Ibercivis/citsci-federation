#!/usr/bin/env bash
# The cases of `hooks/require-note-on-purpose.sh`: the classes of call that
# `docs/notes/2026-11-27-what-stops-a-session.md` counted, and the marker.

set -euo pipefail

# shellcheck source=scripts/case-harness.sh
. "$(dirname "$0")/case-harness.sh"

hook=$(cd "$(dirname "$0")" && pwd)/hooks/require-note-on-purpose.sh

# Each argument is one line of the command.
command_payload() { printf '%s\n' "$@" | jq -Rs '{tool_input: {command: .}}'; }

file_payload() { printf '%s' "$1" | jq -Rs '{tool_input: {file_path: .}}'; }
search_payload() { printf '%s' "$1" | jq -Rs '{tool_input: {path: ., pattern: "x"}}'; }

decision() {
  local out
  out=$(printf '%s' "$1" | "$hook" 2>/dev/null) || true
  if [[ $out == *'"deny"'* ]]; then printf 'deny'; else printf 'pass'; fi
}

refuses() {
  local name=$1 payload=$2
  total=$((total + 1))
  [ "$(decision "$payload")" = "deny" ] ||
    note "$name: the hook let a note's body through."
}

passes() {
  local name=$1 payload=$2
  total=$((total + 1))
  [ "$(decision "$payload")" = "pass" ] ||
    note "$name: the hook refused a call that opens no note."
}

refuses "the Read tool on a note" "$(file_payload 'docs/notes/2026-11-26-x.md')"
refuses "cat" "$(command_payload 'cat docs/notes/2026-11-26-x.md')"
refuses "head" "$(command_payload 'head -40 docs/notes/2026-11-26-x.md')"
refuses "sed over a range" "$(command_payload "sed -n '1,80p' docs/notes/2026-11-26-x.md")"
refuses "a reader in a later segment" "$(command_payload 'cd /r && cat docs/notes/x.md | head -5')"
refuses "a reader after an assignment" "$(command_payload 'S=/tmp tail -20 docs/notes/x.md')"

refuses "git show at a revision" "$(command_payload 'git show origin/issue-91:docs/notes/x.md')"
refuses "git show piped into grep" \
  "$(command_payload 'git show origin/issue-91:docs/notes/x.md | grep -n "foo"')"

passes "the marker in front of a reader" \
  "$(command_payload 'NOTE_ON_PURPOSE=1 cat docs/notes/2026-11-26-x.md')"
passes "the marker in front of a range" \
  "$(command_payload "NOTE_ON_PURPOSE=1 sed -n '1,120p' docs/notes/x.md")"
passes "the marker in front of git show" \
  "$(command_payload 'NOTE_ON_PURPOSE=1 git show origin/issue-91:docs/notes/x.md')"
passes "the marker exported first" \
  "$(command_payload 'export NOTE_ON_PURPOSE=1' 'cat docs/notes/x.md')"

passes "a script whose body names a note" "$(command_payload \
  'python3 - <<PY' \
  's = "docs/notes/x.md"' \
  'print(s)' \
  'PY')"
passes "a script written out with the string inside" "$(command_payload \
  "cat > p.py <<'PY'" \
  'if "docs/notes" in arg: pass' \
  'PY')"
# `$(` starts a command for the hook, so this case fails unless the hook
# removes the body.
# shellcheck disable=SC2016  # the body must reach the hook unexpanded
passes "a script whose body opens a note in a subshell" "$(command_payload \
  'cat > report.sh <<SH' \
  'body=$(cat docs/notes/x.md)' \
  'SH')"

passes "writing a note" "$(command_payload \
  "cat > docs/notes/2026-11-27-x.md <<'EOF'" \
  'text' \
  'EOF')"

passes "listing the directory" "$(command_payload 'ls docs/notes/')"
passes "listing one note" "$(command_payload 'ls -la docs/notes/x.md')"
passes "staging a note" "$(command_payload 'git add docs/notes/x.md')"
passes "git status on the directory" "$(command_payload 'git status docs/notes/')"
passes "a diff" "$(command_payload 'git diff docs/notes/x.md')"
passes "counting lines" "$(command_payload 'wc -l docs/notes/x.md')"
passes "making the directory" "$(command_payload 'mkdir -p docs/notes/deferred')"
passes "a label" "$(command_payload 'echo "=== docs/notes ==="')"
passes "a path as a value" "$(command_payload 'jq -n "{path:\"docs/notes/x.md\"}" > c3.json')"

passes "grep with a pattern" "$(command_payload 'grep -n "What no parser fixes" docs/notes/x.md')"
passes "grep over the directory" "$(command_payload 'grep -rn "foo" docs/notes/')"
passes "the Grep tool" "$(search_payload 'docs/notes')"

passes "a command that names no note" "$(command_payload 'git status --short')"

report require-note-on-purpose.sh
