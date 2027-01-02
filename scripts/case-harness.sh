# A hook never sources this file: `CODING_STANDARDS.md`, "What a gate may share,
# a hook may not".
# shellcheck shell=bash

# The `pre-push` hook runs `pnpm check`, and git sets these for a hook. A `git`
# call in a case would then commit to this checkout, whatever directory it names.
unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_PREFIX GIT_COMMON_DIR \
  GIT_OBJECT_DIRECTORY GIT_ALTERNATE_OBJECT_DIRECTORIES

# Git reports the real path, and on macOS `mktemp -d` returns a symlinked one.
work=$(cd "$(mktemp -d)" && pwd -P)
trap 'rm -rf "$work"' EXIT

# A case that is outside a repository of its own finds none above it.
export GIT_CEILING_DIRECTORIES="$work"

failures=()
total=0
note() { failures+=("$1"); }

report() {
  if ((${#failures[@]} > 0)); then
    printf '\n  %d of %d cases in %s fail:\n\n' "${#failures[@]}" "$total" "$1" >&2
    printf '  - %s\n\n' "${failures[@]}" >&2
    exit 1
  fi
  printf '%s: %d cases.\n' "$1" "$total"
}
