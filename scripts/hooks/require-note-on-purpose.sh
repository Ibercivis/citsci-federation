#!/bin/sh
# Refuses a tool call that reads a research note in passing. The rule is in
# `docs/agents/research-notes.md`; why the hook refuses instead of asking is in
# `scripts/hooks/README.md`. It guards context, not safety.
# Accepted ways past it: a path given with `@`, which the harness inserts with no tool
# call, and a `grep -r` that does not name `docs/notes`.

set -u

input=$(cat)

case "$input" in
  *docs/notes*) ;;
  *) exit 0 ;;
esac

# Anywhere in the payload: whoever typed the marker has already answered the question.
case "$input" in
  *NOTE_ON_PURPOSE=1*) exit 0 ;;
esac

deny() {
  jq -n '{
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: (
        "This is a research note: dated evidence for one topic, long on purpose. "
        + "docs/agents/research-notes.md gives the verdict of each note, which is the "
        + "cheaper read and usually the whole answer. grep returns lines, and this "
        + "hook does not refuse grep. If this note is itself the task at hand, read it "
        + "on purpose, through Bash: NOTE_ON_PURPOSE=1 cat <path>."
      )
    }
  }'
  exit 0
}

# One jq call per field: `@tsv` writes a newline as `\n`, which joins a heredoc into
# one line and leaves nothing for the strip below to remove.
file_path=$(printf '%s' "$input" | jq -r '.tool_input.file_path // ""' 2>/dev/null) || exit 0
command=$(printf '%s' "$input" | jq -r '.tool_input.command // ""' 2>/dev/null) || exit 0

# Only `Read` returns a whole file; `path` belongs to Grep and Glob, which return lines
# and names. `Read` has no environment, so it cannot have the marker: the refusal sends
# it to Bash.
case "$file_path" in
  *docs/notes/*) deny ;;
esac

[ -n "$command" ] || exit 0

# A heredoc body is data the command carries, not a path it opens. The line
# that opens the heredoc stays, because the path can be an argument on it.
stripped=$(printf '%s\n' "$command" | awk '
  {
    if (inside) { if ($0 == delim) inside = 0; next }
    if (match($0, /<<-?[ \t]*['"'"'"]?[A-Za-z_][A-Za-z0-9_]*['"'"'"]?/)) {
      d = substr($0, RSTART, RLENGTH)
      sub(/^<<-?[ \t]*/, "", d)
      gsub(/['"'"'"]/, "", d)
      delim = d; inside = 1
    }
    print
  }
')

# A reader at the start of a segment, after any environment assignments, with a note as
# its argument. `[^;&|>]*` keeps a write out: in `cat > docs/notes/x.md` a redirection
# stands between the verb and the path.
readers='cat|less|more|bat|nl|head|tail|sed'
if printf '%s' "$stripped" | grep -Eq \
  "(^|[;&|(])[[:space:]]*([A-Za-z_][A-Za-z0-9_]*=[^[:space:]]*[[:space:]]+)*($readers)[[:space:]][^;&|>]*docs/notes/[^[:space:]]*\.md"; then
  deny
fi

# `git show <rev>:<path>` prints the whole file.
if printf '%s' "$stripped" | grep -Eq 'git[[:space:]]+show[^;&|]*:docs/notes/'; then
  deny
fi

exit 0
