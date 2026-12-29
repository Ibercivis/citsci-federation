# What the `check-*.sh` files that run cases share. Sourced, never run. A hook
# never sources it: `CODING_STANDARDS.md`, "What a gate may share, a hook may
# not".
# shellcheck shell=bash

# `pre-push` runs `pnpm check`, and git gives a hook its own repository in the
# environment. With these set, a `git` call in a case reads this checkout, or
# commits to its branch, whatever directory the call names.
unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_PREFIX GIT_COMMON_DIR \
  GIT_OBJECT_DIRECTORY GIT_ALTERNATE_OBJECT_DIRECTORIES

# `pwd -P`, because git reports the real path, and on macOS `mktemp -d` returns
# one that goes through a symlink.
work=$(cd "$(mktemp -d)" && pwd -P)
trap 'rm -rf "$work"' EXIT

# A case that is outside a repository of its own finds none above it.
export GIT_CEILING_DIRECTORIES="$work"

failures=()
total=0
note() { failures+=("$1"); }

# report NAME: prints the failed cases and exits 1, or prints how many passed.
report() {
  if ((${#failures[@]} > 0)); then
    printf '\n  %d of %d cases in %s fail:\n\n' "${#failures[@]}" "$total" "$1" >&2
    printf '  - %s\n\n' "${failures[@]}" >&2
    exit 1
  fi
  printf '%s: %d cases.\n' "$1" "$total"
}
