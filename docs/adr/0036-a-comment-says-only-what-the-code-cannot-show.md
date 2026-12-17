# A comment says only what the code cannot show, and names where the reason is written

A comment in the code of this repository says only what a reader of that line cannot learn from
the code. That is the behaviour of an external system, a constraint, a security reason, or what
breaks if the line moves. The reason for a decision is written in its ADR, note or `GLOSSARY.md`
entry, and the comment names that file in one line. We decided this because the largest waste in
our comments is a copy of another file, and the copy becomes false when that file changes
(`docs/notes/2026-12-15-what-the-comments-in-this-repository-carry.md`). This rule does not ban
comments, because half of the sampled comment lines describe a trap that no code can show. A rule
in prose alone did not hold in `issue #165`. So `pnpm check` runs a ratchet, a check that fails
when the share of comment lines in an area rises above the recorded figure. Change this decision if
people pass the ratchet by habit, or if a cut removes a trap and somebody loses time because of it.
