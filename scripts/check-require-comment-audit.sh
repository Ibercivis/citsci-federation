#!/usr/bin/env bash
# The cases of `hooks/require-comment-audit.sh`. Write this file with an editor:
# the hooks read a heredoc that contains `gh pr create` as the command itself.

set -euo pipefail

# shellcheck source=scripts/case-harness.sh
. "$(dirname "$0")/case-harness.sh"

hook=$(cd "$(dirname "$0")" && pwd)/hooks/require-comment-audit.sh

export GIT_AUTHOR_NAME=case GIT_AUTHOR_EMAIL=case@example.invalid
export GIT_COMMITTER_NAME=case GIT_COMMITTER_EMAIL=case@example.invalid

commit() {
  git -C "$1" add -A
  git -C "$1" -c core.hooksPath=/dev/null -c commit.gpgsign=false commit -q -m "$2"
}

repository_with_an_old_comment() {
  local at=$work/$1 url=$2
  mkdir -p "$at"
  git -C "$at" init -q -b main
  git -C "$at" remote add origin "$url"
  printf '# An old comment.\nset -eu\n' >"$at/old.sh"
  commit "$at" "main"
  git -C "$at" update-ref refs/remotes/origin/main HEAD
}

ours=$work/ours
repository_with_an_old_comment ours https://github.com/Ibercivis/citsci-federation.git

git -C "$ours" switch -q -c without-comments
printf 'echo "a line of code"\n' >>"$ours/old.sh"
printf '# A heading, not a comment\n' >"$ours/README.md"
commit "$ours" "code and a document"

git -C "$ours" switch -q -c moves-a-file main
git -C "$ours" mv old.sh moved.sh
commit "$ours" "a rename"

git -C "$ours" switch -q -c with-comments main
printf 'set -eu\n# A new comment,\n# on two lines.\necho "x"\n' >"$ours/new.sh"
commit "$ours" "a comment"
audited=$(git -C "$ours" rev-parse HEAD)

git -C "$ours" switch -q -c stacked
printf 'echo "y"\n' >>"$ours/new.sh"
commit "$ours" "code on top of it"
git -C "$ours" update-ref refs/remotes/origin/with-comments with-comments

git -C "$ours" switch -q -c two-hunks main
printf '++ b/other.sh\n# An old comment.\nset -eu\n# The last line.\n' >"$ours/old.sh"
commit "$ours" "a line that looks like the header of a file in a diff"

git -C "$ours" worktree add -q --detach "$work/elsewhere" main

git -C "$ours" switch -q with-comments

repository_with_an_old_comment application https://github.com/Ibercivis/OpenRed.git
printf '# A comment of the application.\n' >"$work/application/new.sh"
git -C "$work/application" switch -q -c topic
commit "$work/application" "a comment"

status=0
run() {
  local session_directory=$1 command=$2
  total=$((total + 1))
  status=0
  jq -n --arg cwd "$session_directory" --arg command "$command" \
    '{cwd: $cwd, tool_input: {command: $command}}' |
    "$hook" >/dev/null 2>"$work/stderr" || status=$?
}

allowed() {
  local case=$1 session_directory=$2 command=$3
  run "$session_directory" "$command"
  ((status == 0)) || note "$case: exit $status, and it should let the command through."
}

refused() {
  local case=$1 session_directory=$2 command=$3 phrase=$4
  run "$session_directory" "$command"
  if ((status != 2)); then
    note "$case: exit $status, and it should refuse the command."
  elif ! grep -qF -- "$phrase" "$work/stderr"; then
    note "$case: refused, but the message never says \"$phrase\"."
  fi
}

create='gh pr create --title "A thing" --body "No ticket"'

refused "a new comment" "$ours" "$create" "new.sh:2-3 (2 added)"
refused "the refusal gives the commit to name" "$ours" "$create" "$audited"
refused "the short flag of the head" "$work/elsewhere" "$create -H with-comments" "new.sh:2-3"
refused "a head on a fork" "$work/elsewhere" "$create --head someone:with-comments" "new.sh:2-3"
refused "a session in another directory" "$work/elsewhere" "cd $ours && $create" "new.sh:2-3"
refused "a quoted directory" "$work/elsewhere" "cd \"$ours\" && $create" "new.sh:2-3"
refused "a stacked branch against main" "$ours" "$create --head stacked" "new.sh:2-3"
refused "a comment after a line that looks like a header" "$ours" "$create --head two-hunks" "old.sh:4-4 (1 added)"

allowed "a stacked branch against its own base" "$ours" "$create --head stacked --base with-comments"
allowed "a branch with no new comment" "$ours" "$create --head without-comments"
allowed "a file that only moved" "$ours" "$create --head moves-a-file"
allowed "the repository of an application" "$work/application" "$create"
allowed "an application named by the flag" "$ours" "$create -R Ibercivis/OpenRed"
allowed "a command that only mentions the phrase" "$ours" 'grep -rn "gh pr create" scripts/'

allowed "the audited commit" "$ours" "COMMENTS_AUDITED=$audited $create"
allowed "the audited commit, abbreviated" "$ours" "COMMENTS_AUDITED=${audited:0:10} $create"
allowed "the audited commit after a cd" "$work/elsewhere" "cd $ours && COMMENTS_AUDITED=$audited $create"
refused "a commit after the audit" "$ours" "COMMENTS_AUDITED=$audited $create --head stacked" "new.sh:2-3"
# shellcheck disable=SC2016  # the hook reads this text before a shell expands it
refused "a hash the shell has not expanded yet" "$ours" \
  'COMMENTS_AUDITED=$(git rev-parse HEAD) '"$create" "Write the hash itself"

run "$ours" "$create --head no-such-branch"
if ((status != 1)) || ! grep -qF "nobody checked its comments" "$work/stderr"; then
  note "a branch it cannot find: exit $status, and it should pass with a warning."
fi

report require-comment-audit.sh
