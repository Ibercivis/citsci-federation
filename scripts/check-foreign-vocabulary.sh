#!/usr/bin/env bash
# Prints our vocabulary in what a branch adds to an external repository. The
# rule is in docs/agents/external-repos.md, "Vocabulary: the application's
# words, never ours".
#
# Run it from inside the external repository's clone:
#
#   .../citsci-federation/scripts/check-foreign-vocabulary.sh         # the branch's diff
#   .../check-foreign-vocabulary.sh --base origin/main                # against another base
#   .../check-foreign-vocabulary.sh pr-body.md                        # whole files
#   gh pr view 1 --json body -q .body | .../check-foreign-vocabulary.sh -
#
# Exit 0 when it finds nothing, 1 when it finds something, 2 when it cannot
# compare HEAD with the base. A hit is not a defect by itself. What is checked
# is that somebody read it.
set -euo pipefail

# Lowercase, because the diff scan lowercases what it compares.
LOOSE='pilot|brokered app|federated app|federation proxy|broker'
# The common noun is the application's; the capitalised term is ours.
STRICT_GREP='\b(Person|Persons)\b'
STRICT_AWK='(^|[^A-Za-z])(Person|Persons)([^A-Za-z]|$)'

base=""
files=()
while [ $# -gt 0 ]; do
  case "$1" in
    --base) base="${2:?--base needs a ref}"; shift 2 ;;
    -h|--help) sed -n '2,15p' "$0"; exit 0 ;;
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
    # The filename is added after the match: one with our word would flag every line.
    report "$(printf '%s\n' "$text" | grep -nEi "$LOOSE" | sed "s|^|$src:|" || true)"
    report "$(printf '%s\n' "$text" | grep -nE "$STRICT_GREP" | sed "s|^|$src:|" || true)"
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
    | grep -Ei "$LOOSE" | sed 's|^|added path: |' || true)"

  # The filter is inside awk, so that it never reads the path it prints.
  report "$(git diff --unified=0 "$base...HEAD" | awk -v loose="$LOOSE" -v strict="$STRICT_AWK" '
    /^\+\+\+ b\// { file = substr($0, 7); next }
    /^@@/        { split($0, a, "+"); split(a[2], b, /[ ,]/); line = b[1]; next }
    /^\+/ {
      content = substr($0, 2)
      if (tolower(content) ~ loose || content ~ strict) print file ":" line ":" content
      line++
    }
  ')"
fi

if [ "$hits" -eq 0 ]; then
  echo "nothing of ours in it."
  exit 0
fi
echo >&2
echo "Our vocabulary, in somebody else's repository. See docs/agents/external-repos.md." >&2
exit 1
