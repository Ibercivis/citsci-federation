#!/bin/sh
# Refuses a `gh pr create` for an issue if the body neither closes it nor says `Part of`.
# PreToolUse on Bash: exit 2 blocks the command and gives stderr to the agent.
# The rule, and the order in which the hook finds the issue:
# `docs/agents/issue-tracker.md`, "Hooks".

set -u

input=$(cat)

case "$input" in
  *"gh pr create"*) ;;
  *) exit 0 ;;
esac

command=$(printf '%s' "$input" | jq -r '.tool_input.command // ""')

# The substring is only a filter: a command that only mentions the phrase (a commit
# message, for example) does not open a pull request. Count an invocation only: the
# words at the start of a segment, after any environment assignments.
printf '%s' "$command" |
  grep -Eq '(^|[;&|(])[[:space:]]*([A-Za-z_][A-Za-z0-9_]*=[^[:space:]]*[[:space:]]+)*gh[[:space:]]+pr[[:space:]]+create([[:space:]]|$)' ||
  exit 0

# The value of a flag, quoted "x", 'x' or bare; empty when the flag is absent. $1 must
# be one ERE group of the flag's spellings, so that the value is group 3.
# The hook sees the command before the shell expands it, so a value built from a
# variable has no value here.
flag_value() {
  for shape in '"([^"]*)"' "'([^']*)'" '([^[:space:]]+)'; do
    value=$(printf '%s' "$2" | sed -E -n "s/(^|.*[[:space:]])$1[ =]+$shape.*/\\3/p" | head -1)
    if [ -n "$value" ]; then
      printf '%s' "$value"
      return 0
    fi
  done
  return 1
}

# Which names count: "Which branch names count" in `docs/agents/issue-tracker.md`.
issue_in_branch() {
  case "$1" in
    issue-*)
      candidate=${1#issue-}
      candidate=${candidate%%-*}
      case "$candidate" in
        '' | *[!0-9]*) ;;
        *) printf '%s' "$candidate" ;;
      esac
      ;;
  esac
}

# Two traps. Read `[#n]` from the value of the title only: a body can quote one as an
# example. Skip the branch of the checkout when `--head` is given: `--head` names the
# branch, and the checkout can be another worktree.
issue=""
why=""

# `gh` takes `owner:branch` when the head is on a fork.
head=$(flag_value '(--head|-H)' "$command")
head=${head#*:}

issue=$(issue_in_branch "$head")
[ -n "$issue" ] && why="--head names \`$head\`"

if [ -z "$issue" ]; then
  title=$(flag_value '(--title|-t)' "$command")
  issue=$(printf '%s' "$title" | sed -E -n 's/.*\[#([0-9]+)\].*/\1/p' | head -1)
  [ -n "$issue" ] && why="the title carries \`[#$issue]\`"
fi

if [ -z "$issue" ] && [ -z "$head" ]; then
  # The harness gives the directory of the command as `.cwd`. The directory of this hook
  # has the same branch only when nobody works in a worktree.
  cwd=$(printf '%s' "$input" | jq -r '.cwd // ""')
  [ -n "$cwd" ] && [ -d "$cwd" ] || cwd=$PWD

  branch=$(git -C "$cwd" branch --show-current 2>/dev/null || true)
  issue=$(issue_in_branch "$branch")
  [ -n "$issue" ] && why="\`$cwd\` is on \`$branch\`"
fi

[ -z "$issue" ] && exit 0

# `--body-file` is the only spelling that keeps the body outside the command text. A
# file that this hook cannot open gets its own refusal: the message gives the reasons.
text=$command
unreadable=""
body_file=$(flag_value '(--body-file|-F)' "$command")
if [ -n "$body_file" ]; then
  if [ -f "$body_file" ]; then
    text="$text
$(cat "$body_file")"
  else
    unreadable=$body_file
  fi
fi

# An application repository must write `Ibercivis/citsci-federation#n`
# (`docs/agents/external-repos.md`). The `#n` of any other repository does not count.
reference="(Ibercivis/citsci-federation)?#$issue([^0-9]|$)"

# GitHub's own keywords, and then ours for the deliberate opt-out.
if printf '%s' "$text" |
  grep -Eqi "(clos(e|es|ed)|fix(es|ed)?|resolv(e|es|ed))[[:space:]]+$reference"; then
  exit 0
fi

if printf '%s' "$text" |
  grep -Eqi "(part of|refs|references)[[:space:]]+$reference"; then
  exit 0
fi

if [ -n "$unreadable" ]; then
  cat >&2 <<EOF

  Refusing this pull request: it serves issue #$issue, and the body it names
  could not be read:

    $unreadable

  How we know: $why.

  That is not a claim that the body says nothing — the body was never opened.
  The hook sees the command before the shell expands it, so a path built from
  a variable has no value yet, and a relative path is read against this hook's
  directory rather than yours.

  Give the path literally and absolutely, or pass the body with \`--body\`.

EOF
  exit 2
fi

cat >&2 <<EOF

  Refusing this pull request: it serves issue #$issue and says nothing about
  what happens to it.

  How we know: $why.

  A branch name or a \`[#n]\` in the title does not close the issue. GitHub
  closes an issue on merge only for a keyword in the PR body. Add one line to
  the body:

    Closes #$issue          the PR finishes the issue
    Part of #$issue         it advances the issue, which stays open

  Use the second only when it is true: the issue then stays open.

EOF
exit 2
