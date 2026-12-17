<!-- Research note, not a decision. Six runs of `.claude/workflows/plain-english-eval.js` and one
     run of a planted-defect check, on 17 December 2026, against `origin/main` at 60928dd. Runs 1
     to 5 used the same six passages: docs/specs/spec-cutover.md:128-138 and :32-41,
     docs/specs/spec-shared-identification.md:38-43 and :363-370, docs/migration/observatorio.md:159-169
     and :252-271. Run 6 used six other passages: docs/adr/0025-signing-out-ends-the-broker-session-and-no-other-application-s.md:63-71
     and :75-86, docs/migration/geonity.md:56-69, :115-124 and :217-234, and
     docs/specs/spec-legal-basis.md:18-35. -->

# A blind test of the Plain English rules

**Verdict.** The current rules make a passage easier to read than the original. In all six runs,
the judge ranked the original last for every passage. No change to the rules that we tested has
shown a gain that holds on new passages. Three results decide how far to trust the eval:

- **The meaning check is reliable.** It found all 12 meaning changes that we planted, and it
  reported no change in a faithful rewrite.
- **The total number of rereads measures nothing.** Four planted reading defects in each passage
  did not change it: 33 rereads with the defects, 32 without them. The readers did flag 10 of the 12
  planted sentences. So the sentence that a reader flags, and its cause, are evidence. The total is
  not.
- **A rule change that won on the passages that we tuned it on lost on new passages.** On the first
  six passages, a narrower active-voice rule removed the actors that the rewriter invented. On six
  new passages, the same rules made three meaning changes, against one for the current rules.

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
- **R**: a rewrite with the current rules on `main`;
- **V1**: R plus a rule against an ambiguous *it* or *this*;
- **V2**: V1, with a narrower active-voice rule. The rule asks for the active voice only when the
  source says who acts. Otherwise it keeps the passive, and keeps the subject as wide as the source.
  PR #573 proposes V2, with small changes to the wording. In the table, **V2′** is the wording of
  PR #573;
- **V3**: V2′ plus a rule to keep the force of each statement: *may* stays *may*, and a qualifier
  stays with the verb that it limits;
- **V4**: V2′, with a rule to define terms that also covers a common word with a narrow meaning,
  and a label such as "step 3".

## The runs

| Run | Passages | Condition | Difficulty (1–10) | Rereads | Quiz | Judge's rank (1 = easiest) | Meaning changes |
|---|---|---|---|---|---|---|---|
| 1 | first six | O | 6.2 | 26 | 18/18 | 3.0 | — |
| 1 | first six | C | 5.0 | 22 | 17/18 | 1.8 | 1 |
| 1 | first six | R | 5.0 | 23 | 18/18 | 1.2 | 1 |
| 2 | first six | O | 6.5 | 31 | 17/18 | 3.0 | — |
| 2 | first six | R | 5.0 | 27 | 17/18 | 1.8 | 4 |
| 2 | first six | V1 | 5.0 | 28 | 17/18 | 1.2 | 3 |
| 3 | first six | O | 6.2 | 25 | 18/18 | 3.0 | — |
| 3 | first six | R | 5.2 | 24 | 16/18 | 1.3 | 5 |
| 3 | first six | V2 | 4.8 | 23 | 17/18 | 1.7 | 2 |
| 4 | first six | O | 6.5 | 34 | 18/18 | 3.0 | — |
| 4 | first six | V2′ | 5.2 | 24 | 18/18 | 1.2 | 0 |
| 4 | first six | V3 | 5.3 | 29 | 18/18 | 1.8 | 1 |
| 5 | first six | O | 6.0 | 27 | 18/18 | 3.0 | — |
| 5 | first six | V2′ | 4.8 | 22 | 18/18 | 1.3 | 1 |
| 5 | first six | V4 | 5.0 | 23 | 17/18 | 1.7 | 2 |
| 6 | six new | O | 6.7 | 36 | 18/18 | 3.0 | — |
| 6 | six new | R | 5.5 | 29 | 17/18 | 1.2 | 1 |
| 6 | six new | V2′ | 5.7 | 26 | 17/18 | 1.8 | 3 |

Runs 2 and 3 used the same R text, because run 3 took the rewrite of run 2 from the cache. In runs
4 and 5, V2′ was rewritten each time.

## How much two runs differ

Some texts were the same in more than one run. Only the readers, the judge and the checker were
new:

- the rereads of O were 26, 31, 25, 34 and 27;
- in runs 2 and 3, the rereads of R were 27 and 24, and its rank was 1.8 and 1.3;
- in runs 2 and 3, the checker found 4 and then 5 meaning changes in the same R text.

In runs 4 and 5, two rewrites with the same rules (V2′) differed by 0.4 in difficulty, by 2
rereads and by one meaning change.

So with six passages, a difference of up to six rereads, half a rank or one meaning change is
noise. The quiz is nearly always 16 to 18 of 18, so it shows only a large loss of meaning.

## A check with planted defects

An agent rewrote each of the first six passages twice, with no rules. The first rewrite is
faithful. The second is the same text with four planted defects: two meaning changes and two reading
defects. The kinds rotate between passages. The checker and three readers then got the same prompts
as in the eval. The checker did not know which rewrite had the defects.

| What was planted | Planted | Found | With the right cause |
|---|---|---|---|
| Meaning changes: subject, force, scope, dropped, added | 12 | 12 | — |
| Reading defects: figure of speech, ambiguous *it*, long sentence, undefined term, two *which* clauses, fragment | 12 | 10 | 8 |

The checker reported no meaning change in a faithful rewrite. It reported one more change in a
planted rewrite, and that change was real: a reading defect had removed "(Google and others)".

The readers missed one undefined term and one *it*. But the totals did not move: 33 rereads for
the planted rewrites, 32 for the faithful ones, and 30 for the originals. A reader who meets a
planted defect seems to flag it in place of another sentence. So compare conditions by the
sentences that the readers flag and the causes that they give, not by the total.

This check did not test the judge.

## What the meaning changes show

On the first six passages, R made three or four changes of the kind *subject-changed* or
*scope-changed* in each run. Each of these changes named an actor that the source did not name:

- "a Person could be created" became "the Broker could create a Person";
- "All are revoked" became "The application revokes all of them";
- "Nothing may read it" became "No code may read that record".

The current rule says "Active voice: say who does what". A rewriter obeys it by choosing a subject,
and the subject that it chooses is often narrower than the source. V2 and V2′ made none of these
changes in runs 3, 4 and 5.

On the six new passages, this result did not hold:

- R made one change. It gave an action to Google: "later used Google, which connects by address"
  became "Google connected to the account by address".
- V2′ made three changes. The rule against an ambiguous *it* chose the wrong noun: "Both end more
  sessions than the Person asked to" became "the Broker ends more sessions". A sentence that V2′
  joined to the one before it turned "is not an option" into "is not possible". And a clause that
  V2′ moved into a sentence of its own covered both cases of an *either … or*, not one.
- V2′ also made sentences passive that R had made active. The judge preferred R in both passages,
  for example "We accept this behaviour" against "This behaviour is accepted".

V3 and V4 were tested only on the first six passages. V3 had no change of force to prevent: V2′
made none in run 4. V4 lowered the undefined-term rereads from 9 to 6, but its definitions in
parentheses made long sentences, and it added a meaning once.

## What no rule covers yet

These causes of rereads remained in every rewrite, on both sets of passages:

- **Common words with a narrow project meaning**: "the closure", "arrival", "the join", "the
  switch".
- **Labels that point to another part of a document**: "R4", "section 2", "see Pending", "the guard
  (R1)".
- **Technical words that the rules keep on purpose**: "503", "ingest", "OIDC", "DPIA".

## Limits of the test

- The readers see an excerpt, and cannot open `GLOSSARY.md`. So they count a term that the glossary
  or an earlier section defines as undefined. Part of the *undefined-term* count comes from the
  test, not from the rules.
- The readers are language models. They imitate a Spanish reader, and they are not one. A reread
  is a report from the model, not a measurement of reading.
- The judge, the rewriters and the readers are the same model. The judge may prefer text that this
  model writes. In run 1, it gave a rewrite with no rules a mean rank of 1.8, and a rewrite with
  the rules 1.2. That difference is inside the noise.
- We tuned V1 to V4 on the same six passages. Run 6 shows what that costs: a gain on those passages
  did not hold on new ones.
- The analysis at the end of a run is written by a language model. In four runs, it proposed a rule
  whose example was a sentence from the test passages. A rule with that example would pass the next
  run on the same passages, and prove nothing.

A test with real team members is the only way to check the judge and the reading effort. Before a
candidate rule is adopted, run it on passages that nobody used to write it.
