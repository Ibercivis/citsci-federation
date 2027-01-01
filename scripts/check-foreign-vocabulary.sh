#!/usr/bin/env bash
set -euo pipefail

usage() {
  cat <<'USAGE'
Prints our vocabulary in what a branch adds to an external repository. Run it
from inside the clone of that repository.

  .../citsci-federation/scripts/check-foreign-vocabulary.sh   the diff of the branch
  .../check-foreign-vocabulary.sh --base origin/main          against another base
  .../check-foreign-vocabulary.sh pr-body.md                  whole files
  gh pr view 1 --json body -q .body | .../check-foreign-vocabulary.sh -

Exit 0: it finds nothing. Exit 1: read each line, and decide if it stays.
Exit 2: it cannot compare HEAD with the base.

The rule: docs/agents/external-repos.md, "Vocabulary: the application's words,
never ours".
USAGE
}

OURS_ANY_CASE='pilot|brokered app|federated app|federation proxy|broker'
OURS_CAPITALISED='(^|[^A-Za-z])(Person|Persons)([^A-Za-z]|$)'

# Reads "source <TAB> line number <TAB> text", and judges the text alone.
ours() {
  awk -F '\t' -v any_case="$OURS_ANY_CASE" -v capitalised="$OURS_CAPITALISED" '{
    text = substr($0, length($1) + length($2) + 3)
    if (tolower(text) ~ any_case || text ~ capitalised) print $1 ":" $2 ":" text
  }'
}

base=""
files=()
while [ $# -gt 0 ]; do
  case "$1" in
    --base) base="${2:?--base needs a ref}"; shift 2 ;;
    -h|--help) usage; exit 0 ;;
    *) files+=("$1"); shift ;;
  esac
done

hits=0
report() { [ -n "$1" ] && { printf '%s\n' "$1"; hits=1; }; return 0; }

if [ ${#files[@]} -gt 0 ]; then
  for f in "${files[@]}"; do
    if [ "$f" = "-" ]; then
      text=$(cat); src="(stdin)"
    else
      text=$(cat -- "$f"); src="$f"
    fi
    report "$(printf '%s\n' "$text" |
      awk -v src="$src" '{ printf "%s\t%d\t%s\n", src, NR, $0 }' | ours)"
  done
else
  if [ -z "$base" ]; then
    if git rev-parse --verify --quiet origin/federation >/dev/null; then
      base=origin/federation
    else
      base=origin/main
    fi
  fi
  if ! git merge-base "$base" HEAD >/dev/null 2>&1; then
    echo "cannot compare HEAD with $base: it does not exist here, or it shares no history with HEAD." >&2
    exit 2
  fi
  echo "# added lines and added paths, against $base" >&2

  report "$(git diff --name-only --diff-filter=AR "$base...HEAD" \
    | grep -Ei "$OURS_ANY_CASE" | sed 's|^|added path: |' || true)"

  report "$(git diff --unified=0 "$base...HEAD" | awk '
    /^\+\+\+ b\// { file = substr($0, 7); sub(/\t$/, "", file); next }
    /^@@/         { split($0, a, "+"); split(a[2], b, /[ ,]/); line = b[1]; next }
    /^\+/         { printf "%s\t%s\t%s\n", file, line++, substr($0, 2) }
  ' | ours)"
fi

if [ "$hits" -eq 0 ]; then
  echo "nothing of ours in it."
  exit 0
fi
echo >&2
echo "Our vocabulary, in somebody else's repository. See docs/agents/external-repos.md." >&2
exit 1
