#!/bin/sh
#
# Rewrites `.codex/hooks.json` from the `hooks` block in `.claude/settings.json`,
# so that Codex runs the same `scripts/hooks/` as Claude Code.
#
#   pnpm codex:hooks          # rewrites the file
#   pnpm codex:hooks:check    # fails if it is stale; `pnpm check` runs this
#
# `.claude/settings.json` is the one place a hook is wired. This writes the
# second copy Codex needs, and `--check` is what stops the two drifting: a hook
# wired in one harness and not the other is a hook that silently does nothing.
# The generated file is committed, so a fresh clone needs no step.
#
# The one substitution: Codex sets no project-directory variable, so
# `$CLAUDE_PROJECT_DIR` becomes `$(git rev-parse --show-toplevel)`, which the
# command resolves itself. `scripts/hooks/README.md` holds the rest of what
# Codex does and does not do with these.

set -eu

cd "$(git rev-parse --show-toplevel)"

target=.codex/hooks.json

generate() {
  jq '{
    description: "Generated from .claude/settings.json by scripts/sync-codex-hooks.sh. Edit that file, then run `pnpm codex:hooks`.",
    hooks: (.hooks | walk(
      if type == "string"
      then gsub("\\$CLAUDE_PROJECT_DIR"; "$(git rev-parse --show-toplevel)")
      else .
      end
    ))
  }' .claude/settings.json
}

if [ "${1:-}" = "--check" ]; then
  drift=$(generate | diff -u "$target" - 2>&1) && exit 0
  echo "$drift" >&2
  echo "sync-codex-hooks: $target is stale. Run: pnpm codex:hooks" >&2
  exit 1
fi

mkdir -p "$(dirname "$target")"
generate >"$target"
echo "sync-codex-hooks: wrote $target"
