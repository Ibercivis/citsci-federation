#!/usr/bin/env bash
#
# Checks the title and body that a merge publishes. docs/verification.md says
# why; the reason for each rule is next to the rule.
#
# Usage: scripts/check-pr-metadata.sh "<title>" "<body>" [<author>]

set -euo pipefail

title=${1-}
body=${2-}
# Whether Dependabot opened this pull request: two rules below do not apply to
# it. With no author, every rule applies. One bot by name, not every `[bot]`:
# the next bot may write its own subject, and this check should read it.
dependabot=false
if [[ ${3-} == "dependabot[bot]" ]]; then
  dependabot=true
fi

# A ceiling, not a target: it refuses a title that became a paragraph. The
# published subject is longer, because GitHub adds " (#123)".
readonly max_title=100

failures=()
fail() { failures+=("$1"); }

if [[ -z ${title//[[:space:]]/} ]]; then
  fail "The title is empty."
fi

# Not Dependabot: this repository pins every action by full SHA, so the
# subject Dependabot writes for an action bump is too long for any ceiling
# that still refuses a paragraph.
if [[ $dependabot == false ]] && ((${#title} > max_title)); then
  fail "The title is ${#title} characters; the limit is ${max_title}."
fi

if [[ $title == *. ]]; then
  fail "The title ends in a period. A commit subject does not."
fi

# Subjects are sentences, not Conventional Commits (`docs/verification.md`,
# "The gate on `main`"): a capital letter, after the optional `[#12]` prefix.
if [[ -n ${title//[[:space:]]/} && ! $title =~ ^(\[#[0-9]+\][[:space:]]+)?[A-Z] ]]; then
  fail "The title should start with a capital letter, or with [#12] and then one."
fi

# A low floor on purpose: this refuses an empty box, not a short explanation.
body_text=${body//[[:space:]]/}
if ((${#body_text} < 20)); then
  fail "The body is too short to say anything. It becomes the commit message."
fi

# Either half may carry the reference: both go into the same commit. `No
# ticket` makes a change without an issue a sentence that somebody wrote.
#
# Not Dependabot: its body quotes an upstream changelog, so a `#1234` in it is
# another repository's, and the rule would pass or fail by chance.
if [[ $dependabot == false && ! ${title}${body} =~ (#[0-9]+|No\ ticket) ]]; then
  fail "No issue reference (#12) in the title or the body. Write 'No ticket' if there is none."
fi

if ((${#failures[@]} > 0)); then
  printf 'The title and body are what land in main, and they do not:\n\n' >&2
  printf '  - %s\n' "${failures[@]}" >&2
  printf '\nEdit the pull request; this check re-runs on an edit.\n' >&2
  exit 1
fi

echo "Title and body check out; they are what the merge will publish."
