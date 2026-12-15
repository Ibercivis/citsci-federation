# A comment holds what the line cannot say, and points at the why

A comment in this repository's code holds only what a reader of that line cannot learn from the code
and would pay for not knowing. That means an external system's behaviour, a constraint, a security
reason, or what breaks if the line moves. The reason for a decision lives in the ADR, note or
`GLOSSARY.md` entry that owns it, and the comment points there in one line. A config file keeps the
reason for its own settings beside them, as `CODING_STANDARDS.md` already asks. This ADR does not
change that.

A comment leaves out what `CLAUDE.md` keeps out of documents: a measurement of the present, a defence
of something that works, the history of an edit, and anything said elsewhere. Code it could rename,
type or assert into saying is not commented either. A test's reason goes in its `it(...)` and in
`expect(value, message)`.

This answers the second question `issue #165` left open, *which surface owns why*, for comments in
code. The concrete case it waited for is `docs/notes/2026-12-15-what-the-comments-in-this-repository-carry.md`.
Its largest finding is restatement: comments copying the ADR or file that owns their point, and going
stale where the copy drifted from the owner.

## Considered Options

- **No comments, or none in chosen folders.** Rejected. Half the comment lines sampled hold a trap no
  code can carry: a health check that answers `UP` while the realm is still importing, a resolver
  that ignores a setting silently, a skipped job that counts as a passing check. Deleting those
  costs the next person a day.
- **A prose rule in the review checklist.** Rejected. `issue #165` showed five such instruments did
  not hold, and the note it closed on found blocking prose gates dropped wherever they were tried.
- **Leave it as it is.** Rejected. The note counts what keeping comments in step with their code
  costs every change, and none of that cost buys a reader anything.

## Consequences

- `pnpm check` runs a ratchet, `scripts/check-comment-ratchet.ts`, whose header says what it counts.
  It judges no wording. A fall is recorded by hand with `pnpm comment-ratchet:update`. The check does
  not demand it, so a change that only adds code is never refused.
- The `comment-audit` skill classifies comments and proposes cuts, pointers and renames. It is run on
  an area to cut it, or on a branch before its pull request. A person decides what goes.
- What a cut must not lose: a decision held only in a comment moves to its ADR or note **before** the
  comment shrinks to a pointer.

What would change this: the ratchet passed by habit through `--no-verify` or a reflexive `--update`,
or a cut that loses a trap and costs debugging time somebody can point at.
