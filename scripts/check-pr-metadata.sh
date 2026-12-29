#!/usr/bin/env bash
# Checks the title and body that a merge publishes: docs/verification.md.
#
# Usage: scripts/check-pr-metadata.sh "<title>" "<body>" [<author>]

set -euo pipefail

title=${1-}
body=${2-}
# Two rules below do not apply to Dependabot. One bot by name, not every
# `[bot]`: the next bot may write its own subject.
dependabot=false
if [[ ${3-} == "dependabot[bot]" ]]; then
  dependabot=true
fi

# A ceiling, not a target. GitHub adds " (#123)" to the published subject.
readonly max_title=100

failures=()
fail() { failures+=("$1"); }

if [[ -z ${title//[[:space:]]/} ]]; then
  fail "The title is empty."
fi

# Not Dependabot: it writes the full SHA of an action in its subject.
if [[ $dependabot == false ]] && ((${#title} > max_title)); then
  fail "The title is ${#title} characters; the limit is ${max_title}."
fi

if [[ $title == *. ]]; then
  fail "The title ends in a period. A commit subject does not."
fi

# Subjects are sentences, not Conventional Commits: `docs/verification.md`,
# "The gate on `main`".
if [[ -n ${title//[[:space:]]/} && ! $title =~ ^(\[#[0-9]+\][[:space:]]+)?[A-Z] ]]; then
  fail "The title should start with a capital letter, or with [#12] and then one."
fi

# A low floor on purpose: this refuses an empty box, not a short explanation.
body_text=${body//[[:space:]]/}
if ((${#body_text} < 20)); then
  fail "The body is too short to say anything. It becomes the commit message."
fi

# Not Dependabot: its body quotes an upstream changelog, so a `#1234` in it is
# an issue of another repository.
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
