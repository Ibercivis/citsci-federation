<!-- Research note, not a decision. Measured 15 December 2026 on `main` at 43a9db8. Code files only:
     `docs/`, Markdown and the lockfile excluded, SPDX tags and tool directives too. The sample was
     classified by three agents working separately, with one rubric, on three slices of the tree. -->

# What the comments in this repository carry

**Verdict.** A third of the lines in this repository's code are comments. About half of the lines
sampled carry nothing a reader would miss. The largest category of waste is not a comment restating
its code (7%). It is a comment restating an ADR, a note or another file (21%). The density has held
since the first code landed, so it is the house style, not drift. Comments cost a third of every
diff's changed lines. The comment rule in `CODING_STANDARDS.md` came from it.

**Read on only if** you are moving a figure in `scripts/comment-ratchet.json`, cutting an area's
comments and want to know what the sample found there, or changing the comment rule in
`CODING_STANDARDS.md`.

## Density

| | Share of non-blank lines that are comments |
|---|---|
| The whole repository | 32% |
| `scripts/hooks` | 45% |
| `broker/verified-email` | 42% |
| `scripts` | 33% |
| `tests` | 29% |
| `broker/realm` | 27% |

Sampled from the first code commit (17 November) to this one, the share stayed between 32% and 36%.
For scale, the repository in the talk that prompted this held 12%, and its author called a feature
at 18% too much.

There are 1,345 contiguous comment blocks. The 245 of 8 lines or more hold 54% of the comment lines,
and 66 run past 15.

## What comments cost a change

Counted over `git log --no-merges -p` on the same files:

- 34% of changed lines are comment lines.
- 54 of 373 commits change comments and nothing else.

Those subjects are mostly a comment caught up with its code or with another file. Three examples:
"Say each thing about the suite's release once", "Correct the two passages that still describe
LostAtNight's wildcard", and "Cut the explanation this change wrote more than once".

## What the sample holds

The sample was 2,556 comment lines, 41% of the total, in three slices:
- the Broker: `broker/verified-email` Java, `broker/Dockerfile`, `broker/realm`;
- tests: seven files of `tests/` and the Mock Identity Source;
- config and scripts: ten files of compose, CI, lint, hook and proxy configuration.

| Category | Broker | Tests | Config | Share |
|---|---|---|---|---|
| Keep: a trap or constraint the code cannot carry | 310 | 358 | 618 | 50% |
| Restates an ADR, a note or another file | 216 | 191 | 135 | 21% |
| A name, a helper, a type or an assertion message would carry it | 82 | 124 | 62 | 10% |
| Restates its code | 58 | 99 | 16 | 7% |
| A decision or measurement that belongs in an ADR or note | 64 | 22 | 71 | 6% |
| Contradicts the code | 19 | 13 | 97 | 5% |

Config and scripts keep the most, 62% of their comment lines. A reason recorded beside a setting is
mostly the reason. The tests keep 44%, and the Broker 41%.

Tagged across all three slices, independently of the category:
- about 46 blocks tell an edit's history, often as an issue number;
- 28 defend something that works;
- 23 measure the present;
- 22 read as a note to a future session.

`CLAUDE.md` keeps those four out of documents. Nothing kept them out of code.

The duplication is concentrated. `FreeAnUnaffirmedAddress.java`, `ConfirmAddressByMail.java` and the
`describe` blocks of `tests/verified-email-join.test.ts` restate ADR-0004, in places word for word.
The refresh reasoning for `issue #255` is written in six places. `scripts/check-repeated-prose.sh`
reads a branch's added lines only, so it never compared these with the ADRs they copy.

## What a cut has to carry first

Two decisions are held only in a comment. Each moves to its owner before the comment shrinks:
- `tests/hardening.test.ts`: the Observatorio narrows its scope rather than the realm granting
  `profile`. Its owner is `docs/broker/clients.md`, "No `profile` client scope".
- `broker/Dockerfile`: the Maven retry arithmetic, and a cache mount that was tried and reverted.
  Their note is `2026-12-21-maven-retries-against-central.md`.

Two traps are written nowhere else and survive as one line each:
- `EndSessionsOfAnUnaffirmedAddress`'s transaction and rollback semantics;
- the prefix of Maven's retry settings, because the resolver ignores a prefix it does not know and
  reports nothing.

## What a rule can see

The figures that `scripts/check-comment-ratchet.ts` holds are a share per area and a count of long
blocks. Both are mechanical, and they catch growth. Restatement, staleness and a comment that should
have been a name are judgement, and stay with the `comment-audit` skill.

Literal copies between a comment and an ADR would come within reach of a whole-tree mode of
`scripts/check-repeated-prose.sh`. That mode is not built.
