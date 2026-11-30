#!/bin/sh
# Research notes are opened on purpose, never in passing.
#
# `docs/agents/research-notes.md` keeps a verdict per note and says to take it
# from there, opening a note "only when one of its branches is yours"; the
# `deferred/` rule in `AGENTS.md` says not to read those at all unless the task
# at hand is that topic. Both are prose, and prose did not hold: one session
# read all four notes with those two lines in its context.
#
# What it guards is context, not safety.
#
# It refuses, and the refusal names the way back in: `NOTE_ON_PURPOSE=1` in
# front of the reader. What this hook is for is a note read in passing, and a
# marker somebody had to type is not in passing. So it is a speed bump and not
# a gate. A reader that steps over it is a tolerable failure; a session that
# stops is not.
#
# It answered `ask` until 30 November 2026, leaving the decision to a person per
# file. Of its 313 prompts in a month 229 opened no note —
# `docs/notes/2026-11-27-what-stops-a-session.md` has the count, and it was the
# largest single source of stops. Three times in four it woke somebody to be
# told no, and an `ask` is decided again on every call, so there was no relief
# to grant: an unattended session waits at the prompt until somebody comes back.
# Go back to `ask` when somebody is reliably watching, or when a note read by
# mistake is cheap enough not to matter.
#
# The git test for "a note this branch is writing" went with it. It existed to
# save a prompt — #98 wrote one note over two commits and paid one per reopen —
# and a branch editing its own note now types the marker, which costs nothing.
#
# It refuses a reader aimed at a note: `cat`, `less`, `more`, `bat`, `nl`,
# `head`, `tail`, `sed`, a `git show <rev>:<note>`, or the `Read` tool. `Read`
# carries no environment and so cannot hold the marker; its refusal sends it to
# Bash.
#
# Four things that merely carry the path go through, because none of them puts a
# note in the context:
#
#   - The body of a heredoc. A script that mentions the path is data, not an
#     argument, and this was the largest class of all: a measurement over one
#     month of sessions found 246 of 599 prompts avoidable, most of them a
#     `python3 -` or a `cat >` whose body held the string.
#   - Writing a note. Creating one is not reading it.
#   - Metadata: `ls`, `git add`, `git status`, `mkdir`, `echo`, `jq`, `gh`.
#   - A pattern match, in Bash or through the Grep tool. Lines leak, files do
#     not.
#
# Two ways past it that are not the marker, both of them fine. A path named with
# `@` is inserted into the prompt with no tool call, so no hook sees it. And a
# `grep -r` over `docs/` that never names the directory returns lines without
# tripping this.
#
# Wired on Bash|Read|Grep|Glob in `.claude/settings.json`.

set -u

input=$(cat)

# The fast path out, before jq is ever spawned: this hook runs on every Bash
# call, and almost none of them mention a note.
case "$input" in
  *docs/notes*) ;;
  *) exit 0 ;;
esac

# The marker, before the payload is parsed at all. Somebody typed it, which is
# the whole of what this hook wants to know.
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
        + "docs/agents/research-notes.md carries a verdict per note, which is the "
        + "cheaper read and usually the whole answer, and grep returns lines "
        + "without tripping this. If this note is itself the task at hand, read it "
        + "on purpose, through Bash: NOTE_ON_PURPOSE=1 cat <path>."
      )
    }
  }'
  exit 0
}

# One jq call per field rather than one `@tsv` for both: `@tsv` escapes a
# newline to a literal backslash-n, which glues a heredoc into a single line
# and leaves the stripping below nothing to strip.
file_path=$(printf '%s' "$input" | jq -r '.tool_input.file_path // ""' 2>/dev/null) || exit 0
command=$(printf '%s' "$input" | jq -r '.tool_input.command // ""' 2>/dev/null) || exit 0

# The `Read` tool names one file and returns the whole of it. `path` is not
# read: it belongs to Grep and Glob, which return lines and names.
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

# A reader, at the start of the command or of one of its segments, after any
# environment assignments, with a note as its argument. `[^;&|>]*` is what
# keeps a write out: in `cat > docs/notes/x.md` a redirection stands between
# the verb and the path.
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
