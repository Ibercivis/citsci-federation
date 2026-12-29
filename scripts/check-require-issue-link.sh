#!/usr/bin/env bash
# The cases of `hooks/require-issue-link.sh`. Write this file with an editor:
# the hooks read a heredoc that contains `gh pr create` as the command itself.

set -euo pipefail

# shellcheck source=scripts/case-harness.sh
. "$(dirname "$0")/case-harness.sh"

hook=$(cd "$(dirname "$0")" && pwd)/hooks/require-issue-link.sh

for branch in issue-52 issue-116 issue-102-hooks-directory issue-102abc no-issue; do
  mkdir -p "$work/checkout-$branch"
  git -C "$work/checkout-$branch" init -q -b "$branch"
done

checkout_on() { printf '%s' "$work/checkout-$1"; }
unticketed=$(checkout_on no-issue)

payload_cwd=""

run() {
  local directory=$1 command=$2
  printf '%s' "$command" |
    jq -Rs --arg cwd "$payload_cwd" \
      'if $cwd == "" then {tool_input: {command: .}}
       else {cwd: $cwd, tool_input: {command: .}} end' |
    (cd "$directory" && "$hook" 2>"$work/stderr")
}

note_with_stderr() {
  note "$1"$'\n'"$(sed 's/^/    /' "$work/stderr")"
}

allowed() {
  local name=$1 directory=$2 command=$3 status=0
  total=$((total + 1))
  run "$directory" "$command" || status=$?
  payload_cwd=""
  ((status == 0)) || note_with_stderr "$name: refused (exit $status), and should not have been."
}

refused() {
  local name=$1 directory=$2 command=$3 stated_cause=$4 status=0
  total=$((total + 1))
  run "$directory" "$command" || status=$?
  payload_cwd=""
  if ((status != 2)); then
    note_with_stderr "$name: allowed (exit $status), and should have been refused."
  elif ! grep -qF -- "$stated_cause" "$work/stderr"; then
    note_with_stderr "$name: refused, but the message never says \"$stated_cause\"."
  fi
}

# shellcheck disable=SC2016  # the hook reads this text before a shell expands it
allowed "a bracketed number that appears only in the body" "$unticketed" '
gh pr create --title "Refuse a pull request that says nothing" --body "$(cat <<EOF
The subject carries the issue, as in [#52] Rename the thing, and nothing more.

No ticket
EOF
)"
'

cat >"$work/body.md" <<'EOF'
This pull request advances the ticket without finishing it.

Part of #52
EOF

allowed "a --body-file given as a quoted literal path" "$unticketed" \
  "gh pr create --title \"[#52] A thing\" --body-file \"$work/body.md\""

# shellcheck disable=SC2016  # the hook reads this text before a shell expands it
refused "a --body-file the shell has not expanded yet" "$unticketed" \
  'gh pr create --title "[#52] A thing" --body-file "$dir/body.md"' \
  "could not be read"

allowed "a pull request for a branch checked out in another worktree" \
  "$(checkout_on issue-116)" \
  'gh pr create --head issue-38 --title "[#38] A thing" --body "Part of #38"'

refused "the same pull request, saying nothing" \
  "$(checkout_on issue-116)" \
  'gh pr create --head issue-38 --title "[#38] A thing" --body "It does a thing."' \
  "issue #38"

allowed "a pull request for a branch that is no issue's" \
  "$(checkout_on issue-116)" \
  'gh pr create --head dependabot/npm_and_yarn/toolchain --title "Bump the toolchain group" --body "Upstream release notes."'

payload_cwd=$(checkout_on issue-52)
refused "the branch of the directory the command came from" "$unticketed" \
  'gh pr create --title "A thing" --body "It does a thing, at some length."' \
  "is on \`issue-52\`"

refused "an issue named by the branch, and no keyword anywhere" \
  "$(checkout_on issue-52)" \
  'gh pr create --title "A thing" --body "It does a thing, at some length."' \
  "is on \`issue-52\`"

refused "an issue named by a double-quoted title, and no keyword anywhere" "$unticketed" \
  'gh pr create --title "[#52] A thing" --body "It does a thing, at some length."' \
  "the title carries"

refused "an issue named by a slugged --head, and no keyword anywhere" \
  "$unticketed" \
  'gh pr create --head issue-102-hooks-directory --title "A thing" --body "It does a thing, at some length."' \
  "issue #102"

payload_cwd=$(checkout_on issue-102-hooks-directory)
refused "a slugged branch, read from the directory the command came from" "$unticketed" \
  'gh pr create --title "A thing" --body "It does a thing, at some length."' \
  "is on \`issue-102-hooks-directory\`"

allowed "a branch whose number runs into the slug without a boundary" \
  "$(checkout_on issue-102abc)" \
  'gh pr create --title "A thing" --body "It does a thing, at some length."'

refused "an issue named by a single-quoted title" "$unticketed" \
  "gh pr create --title '[#52] A thing' --body \"It does a thing, at some length.\"" \
  "issue #52"

refused "an issue named by an unquoted title" "$unticketed" \
  'gh pr create --title=[#52] --body "It does a thing, at some length."' \
  "issue #52"

refused "an issue named by the title's short flag" "$unticketed" \
  'gh pr create -t "[#52] A thing" --body "It does a thing, at some length."' \
  "issue #52"

allowed "a body file named by the short flag" "$unticketed" \
  "gh pr create --title \"[#52] A thing\" -F \"$work/body.md\""

allowed "a head named by the short flag" "$(checkout_on issue-116)" \
  'gh pr create -H issue-38 --title "[#38] A thing" --body "Part of #38"'

allowed "a head on a fork" "$(checkout_on issue-116)" \
  'gh pr create --head someone:issue-38 --title "[#38] A thing" --body "Part of #38"'

# A pull request in an application repository must use the spelling of these
# cases (issue #150).
allowed "a closing keyword in the cross-repository spelling" "$(checkout_on issue-52)" \
  'gh pr create --title "A thing" --body "It does a thing. Closes Ibercivis/citsci-federation#52"'

allowed "part of, in the cross-repository spelling" "$(checkout_on issue-52)" \
  'gh pr create --title "A thing" --body "It does a thing. Part of Ibercivis/citsci-federation#52"'

refused "a cross-reference to another repository's issue" "$(checkout_on issue-52)" \
  'gh pr create --title "A thing" --body "It does a thing. Part of other/repo#52"' \
  "is on \`issue-52\`"

allowed "a body that says what becomes of the issue" "$(checkout_on issue-52)" \
  'gh pr create --title "A thing" --body "It does a thing. Closes #52"'

allowed "a pull request that serves no issue at all" "$unticketed" \
  'gh pr create --title "A thing" --body "No ticket. It does a thing."'

allowed "a command that only mentions the phrase" "$(checkout_on issue-52)" \
  'grep -rn "gh pr create" scripts/'

report require-issue-link.sh
