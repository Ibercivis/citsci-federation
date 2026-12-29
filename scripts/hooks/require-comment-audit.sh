#!/bin/sh
# Refuses a `gh pr create` whose branch adds comments that nobody audited
# (`CODING_STANDARDS.md`, "Comments").

set -u

lister=$(cd "$(dirname "$0")/.." && pwd)/added-comments.ts
input=$(cat)

case "$input" in
  *"gh pr create"*) ;;
  *) exit 0 ;;
esac

command=$(printf '%s' "$input" | jq -r '.tool_input.command // ""')

printf '%s' "$command" |
  grep -Eq '(^|[;&|(])[[:space:]]*([A-Za-z_][A-Za-z0-9_]*=(\$\([^)]*\)|"[^"]*"|[^[:space:]]*)[[:space:]]+)*gh[[:space:]]+pr[[:space:]]+create([[:space:]]|$)' ||
  exit 0

# $1 is one ERE group of the spellings that come before the value.
value_after() {
  for shape in '"([^"]*)"' "'([^']*)'" '([^[:space:];&|]+)'; do
    value=$(printf '%s' "$command" | sed -E -n "s/(^|.*[[:space:];&|(])$1[ =]+$shape.*/\\3/p" | head -1)
    if [ -n "$value" ]; then
      printf '%s' "$value"
      return
    fi
  done
}

cwd=$(printf '%s' "$input" | jq -r '.cwd // ""')
[ ! -d "$cwd" ] || cd "$cwd" || exit 1
moved_to=$(value_after '(cd|pushd)')
case "$moved_to" in
  "~"*) moved_to=$HOME${moved_to#"~"} ;;
esac
[ ! -d "$moved_to" ] || cd "$moved_to" || exit 1

repository=$(value_after '(--repo|-R)')
[ -n "$repository" ] || repository=$(git remote get-url origin 2>/dev/null)
case "${repository%.git}" in
  *[Ii]bercivis/citsci-federation) ;;
  *) exit 0 ;;
esac

base=$(value_after '(--base|-B)')
base=origin/${base:-main}
head=$(value_after '(--head|-H)')
head=${head#*:}
head=${head:-HEAD}
git rev-parse --verify --quiet "$head^{commit}" >/dev/null || head=origin/$head

tip=$(git rev-parse --verify --quiet "$head^{commit}") || tip=$head
if ! blocks=$(node "$lister" "$base" "$tip"); then
  echo "require-comment-audit: cannot compare $head with $base, so nobody checked its comments." >&2
  exit 1
fi
[ -n "$blocks" ] || exit 0

audited=$(printf '%s' "$command" | sed -E -n 's/(^|.*[[:space:];&|(])COMMENTS_AUDITED=([0-9a-f]{7,40})[[:space:]].*/\2/p' | head -1)
if [ -n "$audited" ]; then
  case "$tip" in
    "$audited"*) exit 0 ;;
  esac
fi

cat >&2 <<MESSAGE

  Refusing this pull request: the branch adds lines to these comment
  blocks, and nobody audited them at $tip.

$(printf '%s\n' "$blocks" | sed 's/^/    /')

  Run the \`comment-audit\` skill on the branch and commit its cuts. Then name
  the commit that you audited. Write the hash itself, not a variable:

    COMMENTS_AUDITED=<commit> gh pr create ...

  A later commit needs a new audit. After the cuts, this command without
  COMMENTS_AUDITED prints the comments that stay, and the commit to name.

MESSAGE
exit 2
