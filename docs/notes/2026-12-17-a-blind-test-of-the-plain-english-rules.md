<!-- Research note, not a decision. Three runs of `.claude/workflows/plain-english-eval.js` on
     17 December 2026, against `origin/main` at 60928dd. All three runs used the same six passages:
     docs/specs/spec-cutover.md:128-138 and :32-41, docs/specs/spec-shared-identification.md:38-43
     and :363-370, docs/migration/observatorio.md:159-169 and :252-271. -->

# A blind test of the Plain English rules

**Verdict.** The current rules make a passage easier to read than the original. In all three runs,
the judge ranked the original last for all six passages. The mean difficulty was 6.2 to 6.5 for
the original, and 4.8 to 5.2 for a rewrite. Against a rewrite with no rules, the current rules
gained nothing in reading effort, and only the judge preferred them. The clearest result is about
meaning, not reading effort. The active-voice rule makes the rewriter name an actor that the source
does not name. For example, "All are revoked" became "The application revokes all of them". A
version of the rule that keeps the passive when the source names nobody removed all of these
changes. A rule against an ambiguous *it* or *this* halved the ambiguous references in both runs
that tested it. The number of rereads varies too much between runs to show any other difference.

**Read on only if** you change the Plain English rules in `AGENTS.md`, you run the eval, or you
want to know how far to trust its numbers.

## What one run measures

The workflow rewrites each passage under two sets of rules. Three blind readers read each passage
once, in a different condition each, and one judge ranks the three versions of each passage. Each
reader has the persona of a Spanish developer with B2 English. A reader lists each sentence that
the reader read twice, with one cause from a fixed list, and answers three questions about the
passage. One more agent finds the meaning changes and grades the answers.

The conditions are:

- **O**: the original passage;
- **C**: a rewrite with no rules;
- **R**: a rewrite with the current rules;
- **V1**: R plus a rule against an ambiguous *it* or *this*;
- **V2**: V1, with a narrower active-voice rule. The rule asks for the active voice only when the
  source says who acts. Otherwise it keeps the passive, and keeps the subject as wide as the
  source.

## The three runs

| Run | Condition | Difficulty (1–10) | Rereads | Quiz | Judge's rank (1 = easiest) | Meaning changes |
|---|---|---|---|---|---|---|
| 1 | O | 6.2 | 26 | 18/18 | 3.0 | — |
| 1 | C | 5.0 | 22 | 17/18 | 1.8 | 1 |
| 1 | R | 5.0 | 23 | 18/18 | 1.2 | 1 |
| 2 | O | 6.5 | 31 | 17/18 | 3.0 | — |
| 2 | R | 5.0 | 27 | 17/18 | 1.8 | 4 |
| 2 | V1 | 5.0 | 28 | 17/18 | 1.2 | 3 |
| 3 | O | 6.2 | 25 | 18/18 | 3.0 | — |
| 3 | R | 5.2 | 24 | 16/18 | 1.3 | 5 |
| 3 | V2 | 4.8 | 23 | 17/18 | 1.7 | 2 |

Runs 2 and 3 used the same R text, because run 3 took the rewrite of run 2 from the cache. Run 1
used a different R text.

Ambiguous references, as a cause of a reread: in run 2, O 5, R 6 and V1 3. In run 3, O 3, R 5 and
V2 3.

## How much two runs of the same text differ

The text of O was the same in all three runs, and the text of R was the same in runs 2 and 3. Only
the readers, the judge and the checker were new. Even so:

- the rereads of O were 26, 31 and 25;
- the rereads of R were 27 and 24, and its rank was 1.8 and 1.3;
- the checker found 4 and then 5 meaning changes in the same R text.

So with six passages, a difference of up to six rereads, half a rank or one meaning change is
noise. The quiz is nearly always 16 to 18 of 18, so it shows only a large loss of meaning.

## What the meaning changes show

The checker gives each meaning change a kind. In the same R text, it found three or four changes
of the kind *subject-changed* or *scope-changed*, and each one named an actor that the source did
not name:

- "a Person could be created" became "the Broker could create a Person";
- "All are revoked" became "The application revokes all of them";
- "Nothing may read it" became "No code may read that record".

The current rule says "Active voice: say who does what". A rewriter obeys it by choosing a subject,
and the subject that it chooses is often narrower than the source. V1 kept this rule, and it still
named an actor twice: "No code may read that record", and "a developer must change". V2 had none,
and it wrote "a Person can be created", "All of these are revoked" and "Nothing may read that
record". The cost of V2: the judge called it "more passive" in two passages. The readers recorded no
reread for a passive in R or in V2.

The changes that remain in V2 are of the kind *force-changed*: a split sentence turns "may" into
"must", or changes the claim of a clause. R has this kind too.

## What no rule covers yet

These causes of rereads remained in R and in both candidates:

- **Common words with a narrow project meaning**: "the closure", "arrival", "the join", "the
  switch". The rule to define a term did not make the rewriters treat an ordinary word as a term.
  In runs 2 and 3, this was the largest cause in every rewrite: 7 to 12 rereads.
- **Labels that point to another part of a document**: "R4", "section 2", "see Pending".
- **Technical words that the rules keep on purpose**: "503", "ingest", "OIDC".

## Limits of the test

- The readers see an excerpt, and cannot open `GLOSSARY.md`. So they count a term that the glossary
  or an earlier section defines as undefined. Part of the *undefined-term* count comes from the
  test, not from the rules.
- The readers are language models. They imitate a Spanish reader, and they are not one.
- Six passages from three files are a small sample. The documents that the team reads most often,
  such as `GLOSSARY.md` and `AGENTS.md`, are not among them.

A test with real team members, or a run on nine or more passages, would show whether the reading
effort really differs between R and a candidate. Neither would change the result about the
active-voice rule, which comes from the meaning changes and not from the reading effort.
