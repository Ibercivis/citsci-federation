#!/usr/bin/env bash
# Prints prose that the branch adds in two places. The rule is in
# docs/agents/external-repos.md, "Vocabulary: the application's words, never
# ours". docs/notes/2026-11-20-repeated-prose.md says what this script finds,
# and why it is a reminder and not a gate.
#
# Run it from inside the repository whose branch is being read:
#
#   .../citsci-federation/scripts/check-repeated-prose.sh          # the branch's diff
#   .../check-repeated-prose.sh --base origin/main                 # against another base
#   .../check-repeated-prose.sh pr-body.md                         # the body, with the diff
#   gh pr view 1 --json body -q .body | .../check-repeated-prose.sh -
#
# A file named on the command line is read whole, together with the added
# lines: the rule treats the pull request body and the diff as one text. Start
# with the diff alone. A body restates the change by design, so most pairs
# that it adds are the body doing its job.
#
# Exit 0 when it finds nothing, 1 when it finds something, 2 when it cannot
# compare HEAD with the base. A pair is not a defect by itself. What is checked
# is that somebody read it.
set -euo pipefail

# A run of this many consecutive words, in two places, counts as repeated.
# docs/notes/2026-11-20-repeated-prose.md measured it.
WORDS=7

base=""
files=()
while [ $# -gt 0 ]; do
  case "$1" in
    --base) base="${2:?--base needs a ref}"; shift 2 ;;
    --words) WORDS="${2:?--words needs a count}"; shift 2 ;;
    -h|--help) sed -n '2,21p' "$0"; exit 0 ;;
    *) files+=("$1"); shift ;;
  esac
done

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
echo "# added lines, against $base, and any file named" >&2

# One record per line, from the diff or from a file:
#
#   source <TAB> line number <TAB> text
#
# Consecutive line numbers are what join a wrapped paragraph again.
records=$(
  git diff --unified=0 "$base...HEAD" | awk '
    /^\+\+\+ b\// { file = substr($0, 7); next }
    /^@@/         { split($0, a, "+"); split(a[2], b, /[ ,]/); line = b[1]; next }
    /^\+/         { printf "%s\t%s\t%s\n", file, line++, substr($0, 2) }
  '

  # A `for` loop, not `while read`: the body must inherit this script's
  # standard input, and a `while read` loop reads its list from there. With
  # `while read`, `-` read the list and not the body.
  for f in ${files[@]+"${files[@]}"}; do
    if [ "$f" = "-" ]; then
      awk '{ printf "(stdin)\t%s\t%s\n", FNR, $0 }'
    else
      awk '{ printf "%s\t%s\t%s\n", FILENAME, FNR, $0 }' "$f"
    fi
  done
)

hits=$(
  printf '%s\n' "$records" | awk -F'\t' -v want="$WORDS" '
    # ---- what counts as prose -------------------------------------------
    #
    # Every line of a document, and only the comments and docstrings of a
    # source file. A fixture can read like a sentence, and an import block in
    # two test files is not prose written twice.

    function is_document(s) { return s ~ /\.(md|markdown|txt|rst)$|^\(stdin\)$/ }
    function is_comment(s)  { return s ~ /^[ \t]*(#|\/\/|\/\*|\*|<!--|--|;|%)/ }

    # Comment and Markdown markers, off the front and the back.
    function strip(s) {
      sub(/^[ \t]*("""|'\'''\'''\'')/, "", s)
      while (match(s, /^[ \t]*(\/\/+|\/\*|\*\/|<!--|-->|#+|--+|;+|%+|>+|\*|\+|-|[0-9]+\.)[ \t]+/))
        s = substr(s, RLENGTH + 1)
      sub(/^[ \t]*(\/\/+|\/\*|\*\/|<!--|-->|#+|;+|%+)[ \t]*/, "", s)
      sub(/[ \t]*(\*\/|-->|"""|'\'''\'''\'')[ \t]*$/, "", s)
      gsub(/^[ \t]+|[ \t]+$/, "", s)
      return s
    }

    # Inline code is not prose: two paragraphs that name the same variable
    # are not alike.
    function uncode(s) { gsub(/`[^`]*`/, " ", s); return s }

    # Counted on tokens, not characters: an identifier is one long token and a
    # sentence is many short ones.
    function is_prose(s,   n, i, t, words, parts) {
      s = uncode(s)
      if (s ~ /[{}]|==|=>|->|::|\$\(|--[a-z]/) return 0
      n = split(s, parts, /[ \t]+/)
      if (n < 3) return 0
      words = 0
      for (i = 1; i <= n; i++) {
        t = parts[i]
        gsub(/^[^A-Za-z]+|[^A-Za-z]+$/, "", t)
        if (t ~ /^[A-Za-z]+$/ && length(t) > 1) words++
      }
      return words / n >= 0.6
    }

    function normalise(s) {
      s = tolower(uncode(s))
      gsub(/[^a-z0-9]+/, " ", s)
      gsub(/^ +| +$/, "", s)
      return s
    }

    # ---- paragraphs ------------------------------------------------------
    #
    # A copy can hide in the wrapping: the same sentence wrapped at another
    # column shares no line with the original. So consecutive prose lines
    # join into one paragraph, and the comparison runs over its words.

    function close_paragraph(   n, i) {
      if (para == "") return
      n = split(normalise(para), w, " ")
      if (n >= want) {
        count++
        src[count] = para_src; ln[count] = para_line; len[count] = n
        for (i = 1; i <= n; i++) word[count, i] = w[i]
      }
      para = ""
    }

    {
      this_src = $1; this_line = $2 + 0
      rest = substr($0, index($0, "\t") + 1)
      raw = substr(rest, index(rest, "\t") + 1)

      if (this_src != para_src) in_docstring = 0

      # The docstring toggle sees only the added lines. So a one-line edit
      # inside a docstring whose opening is not in the diff reads as code, and
      # is skipped: one line is not prose written twice.
      quotes = gsub(/"""|'\'''\'''\''/, "&", raw)
      opened = in_docstring || raw ~ /"""|'\'''\'''\''/
      if (quotes % 2 == 1) in_docstring = !in_docstring

      line = strip(raw)
      if (!(is_document(this_src) || is_comment(raw) || opened) || !is_prose(line)) {
        close_paragraph(); para_src = this_src; next_line = -1; next
      }
      if (this_src != para_src || this_line != next_line) {
        close_paragraph()
        para_src = this_src; para_line = this_line
      }
      para = (para == "") ? line : para " " line
      next_line = this_line + 1
    }

    # ---- the pairs -------------------------------------------------------
    #
    # Two paragraphs share a run of `want` words only if they share a window
    # of that length, so an index over windows finds every candidate in one
    # pass. The run is then extended, because its length sorts the report.

    function longest_run(p, q,   i, j, here, best, prev_row, this_row) {
      best = 0
      for (i = 1; i <= len[p]; i++) {
        for (j = 1; j <= len[q]; j++) {
          here = (word[p, i] == word[q, j]) ? prev_row[j - 1] + 1 : 0
          this_row[j] = here
          if (here > best) { best = here; end_p = i }
        }
        for (j = 0; j <= len[q]; j++) prev_row[j] = this_row[j]
      }
      return best
    }

    function quote(p, from, n,   i, s) {
      s = word[p, from]
      for (i = from + 1; i < from + n; i++) s = s " " word[p, i]
      return s
    }

    END {
      close_paragraph()

      # Index every paragraph on a window, not only the first: a paragraph
      # written three times must also pair copies two and three.
      for (p = 1; p <= count; p++)
        for (i = 1; i <= len[p] - want + 1; i++) {
          key = quote(p, i, want)
          if (key in window) {
            n = split(window[key], seen, " ")
            for (m = 1; m <= n; m++)
              if (seen[m] != p) candidate[seen[m] "," p] = 1
            if (seen[n] != p) window[key] = window[key] " " p
          } else window[key] = p
        }

      for (pair in candidate) {
        split(pair, ends, ",")
        p = ends[1]; q = ends[2]
        n = longest_run(p, q)
        printf "%03d\t%s:%s\t%s:%s\t%s\n", n, src[p], ln[p], src[q], ln[q],
          quote(p, end_p - n + 1, n)
      }
    }
  ' | sort -rn | awk -F'\t' '{ printf "%d words  %s  <->  %s\n    \"%s\"\n", $1, $2, $3, $4 }'
)

if [ -z "$hits" ]; then
  echo "nothing written twice."
  exit 0
fi
printf '%s\n' "$hits"
echo >&2
echo "Prose written more than once. It goes once: docs/agents/external-repos.md." >&2
exit 1
