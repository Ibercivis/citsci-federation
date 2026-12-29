#!/usr/bin/env bash
set -euo pipefail

usage() {
  cat <<'USAGE'
Prints prose that the branch adds in two places: every line of a document, and
the comments and docstrings of a source file. Run it from inside the repository
of the branch.

  .../citsci-federation/scripts/check-repeated-prose.sh   the diff of the branch
  .../check-repeated-prose.sh --base origin/main          against another base
  .../check-repeated-prose.sh --words 9                   runs of 9 words, not of 7
  .../check-repeated-prose.sh pr-body.md                  the diff and a whole file
  gh pr view 1 --json body -q .body | .../check-repeated-prose.sh -

Start with the diff alone. A pull request body restates the change by design, so
most pairs that it adds are not a defect.

Exit 0: nothing is repeated. Exit 1: read each pair, and decide if it stays.
Exit 2: it cannot compare HEAD with the base.

The rule: docs/agents/external-repos.md, "Vocabulary: the application's words,
never ours". The evidence: docs/notes/2026-11-20-repeated-prose.md.
USAGE
}

WORDS=7
base=""
files=()
while [ $# -gt 0 ]; do
  case "$1" in
    --base) base="${2:?--base needs a ref}"; shift 2 ;;
    --words) WORDS="${2:?--words needs a count}"; shift 2 ;;
    -h|--help) usage; exit 0 ;;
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

# Prints "source <TAB> line number <TAB> text".
added_lines() {
  git diff --unified=0 "$base...HEAD" | awk '
    /^\+\+\+ b\// { file = substr($0, 7); next }
    /^@@/         { split($0, a, "+"); split(a[2], b, /[ ,]/); line = b[1]; next }
    /^\+/         { printf "%s\t%s\t%s\n", file, line++, substr($0, 2) }
  '
}

whole_files() {
  # Not `while read`: it would take the standard input that `-` needs.
  for f in ${files[@]+"${files[@]}"}; do
    if [ "$f" = "-" ]; then
      awk '{ printf "(stdin)\t%s\t%s\n", FNR, $0 }'
    else
      awk '{ printf "%s\t%s\t%s\n", FILENAME, FNR, $0 }' "$f"
    fi
  done
}

records=$(added_lines && whole_files)

hits=$(
  printf '%s\n' "$records" | awk -F'\t' -v want="$WORDS" '
    function is_document(s) { return s ~ /\.(md|markdown|txt|rst)$|^\(stdin\)$/ }
    function is_comment(s)  { return s ~ /^[ \t]*(#|\/\/|\/\*|\*|<!--|--|;|%)/ }

    function without_markers(s) {
      sub(/^[ \t]*("""|'\'''\'''\'')/, "", s)
      while (match(s, /^[ \t]*(\/\/+|\/\*|\*\/|<!--|-->|#+|--+|;+|%+|>+|\*|\+|-|[0-9]+\.)[ \t]+/))
        s = substr(s, RLENGTH + 1)
      sub(/^[ \t]*(\/\/+|\/\*|\*\/|<!--|-->|#+|;+|%+)[ \t]*/, "", s)
      sub(/[ \t]*(\*\/|-->|"""|'\'''\'''\'')[ \t]*$/, "", s)
      gsub(/^[ \t]+|[ \t]+$/, "", s)
      return s
    }

    function without_inline_code(s) { gsub(/`[^`]*`/, " ", s); return s }

    function is_prose(s,   n, i, t, words, parts) {
      s = without_inline_code(s)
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
      s = tolower(without_inline_code(s))
      gsub(/[^a-z0-9]+/, " ", s)
      gsub(/^ +| +$/, "", s)
      return s
    }

    # Compared by paragraph, because a copy wrapped at another column shares no
    # line with the original.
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

      # A docstring whose opening is not in the diff reads as code.
      quotes = gsub(/"""|'\'''\'''\''/, "&", raw)
      opened = in_docstring || raw ~ /"""|'\'''\'''\''/
      if (quotes % 2 == 1) in_docstring = !in_docstring

      line = without_markers(raw)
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

    function find_pairs_that_share_a_window(   p, i, m, n, key, seen) {
      for (p = 1; p <= count; p++)
        for (i = 1; i <= len[p] - want + 1; i++) {
          key = quote(p, i, want)
          if (key in window) {
            n = split(window[key], seen, " ")
            for (m = 1; m <= n; m++)
              if (seen[m] != p) candidate[seen[m] "," p] = 1
            # So that a third copy pairs with the second one too.
            if (seen[n] != p) window[key] = window[key] " " p
          } else window[key] = p
        }
    }

    function print_longest_run_of_each_pair(   pair, ends, p, q, n) {
      for (pair in candidate) {
        split(pair, ends, ",")
        p = ends[1]; q = ends[2]
        n = longest_run(p, q)
        printf "%03d\t%s:%s\t%s:%s\t%s\n", n, src[p], ln[p], src[q], ln[q],
          quote(p, end_p - n + 1, n)
      }
    }

    END {
      close_paragraph()
      find_pairs_that_share_a_window()
      print_longest_run_of_each_pair()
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
