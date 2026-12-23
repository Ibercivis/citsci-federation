#!/usr/bin/env bash
#
# The cases of `hooks/cap-test-assertions.sh`.

set -euo pipefail

# `pnpm check` runs from `pre-push`, and git hands a hook its own repository in
# the environment. Inherited, those variables send every `git -C "$repo"` below
# to this checkout: its commits land on the branch being pushed.
unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_PREFIX GIT_COMMON_DIR \
  GIT_OBJECT_DIRECTORY GIT_ALTERNATE_OBJECT_DIRECTORIES

hook=$(cd "$(dirname "$0")" && pwd)/hooks/cap-test-assertions.sh

failures=()
total=0
note() { failures+=("$1"); }

repo=$(mktemp -d)
trap 'rm -rf "$repo"' EXIT
git -C "$repo" init -q
git -C "$repo" -c user.name=x -c user.email=x@x commit -q --allow-empty -m base
git -C "$repo" update-ref refs/remotes/origin/main HEAD

# A test function named $1 with $2 assertions.
test_with() {
  printf 'def %s():\n' "$1"
  for _ in $(seq "$2"); do printf '    assert True\n'; done
}

decision() {
  local out
  out=$(printf '%s' "$1" | jq -Rs '{tool_input: {file_path: .}}' | "$hook" 2>/dev/null) || true
  if [[ $out == *'"block"'* ]]; then printf 'block'; else printf 'pass'; fi
}

blocks() {
  total=$((total + 1))
  [ "$(decision "$2")" = "block" ] || note "$1: the hook let a wall of assertions through."
}

passes() {
  total=$((total + 1))
  [ "$(decision "$2")" = "pass" ] || note "$1: the hook blocked an edit it should leave alone."
}

# --- What it is for ---------------------------------------------------------

test_with test_six 6 >"$repo/test_new.py"
blocks "a new test file with six assertions" "$repo/test_new.py"

test_with test_five 5 >"$repo/test_five.py"
passes "five assertions, the limit itself" "$repo/test_five.py"

{
  printf 'class T:\n    def assert_refused(self):\n        pass\n'
  printf '    def test_helpers(self):\n'
  for _ in 1 2 3 4 5; do printf '        self.assert_refused()\n'; done
} >"$repo/test_helper.py"
passes "a named helper counts once per call" "$repo/test_helper.py"

# --- The application's own tests --------------------------------------------

test_with test_theirs 9 >"$repo/test_theirs.py"
git -C "$repo" add test_theirs.py
git -C "$repo" -c user.name=x -c user.email=x@x commit -q -m theirs
git -C "$repo" update-ref refs/remotes/origin/main HEAD

test_with test_ours 2 >>"$repo/test_theirs.py"
passes "a wall already on the base, untouched" "$repo/test_theirs.py"

perl -pi -e 's/^(def test_theirs\(\):)$/$1\n    x = 1/' "$repo/test_theirs.py"
blocks "a wall already on the base, edited" "$repo/test_theirs.py"

# --- Not a test -------------------------------------------------------------

test_with not_a_test 6 >"$repo/module.py"
passes "a module that is not a test file" "$repo/module.py"

printf 'x' >"$repo/notes.md"
passes "a file that is not Python" "$repo/notes.md"

if [ ${#failures[@]} -gt 0 ]; then
  printf '%s\n' "${failures[@]}" >&2
  printf '%d of %d cases failed.\n' "${#failures[@]}" "$total" >&2
  exit 1
fi
printf 'cap-test-assertions: %d cases.\n' "$total"
