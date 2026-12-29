---
name: comment-audit
description: Classify code comments as keep, restates, rename, redesign, move or stale, and propose the cut or the code change for each. Use when cutting an area's comments, or when reviewing the comments a branch adds before its pull request.
---

# Comment audit

The "Comments" section of `CODING_STANDARDS.md` is the rule, and this skill applies it one block
at a time. Read that section first. A block is a run of comment lines with no code or blank line
between them.

## Steps

1. **Fix the scope.** An area is every tracked file under a path. A branch is the comment lines in
   `git diff origin/main...HEAD`, read in the files they sit in. Skip SPDX tags and tool
   directives. Done when the list of blocks is written down with `file:line`.
2. **Classify every block** under exactly one category below. Read the code around it. Grep
   `docs/adr/`, `docs/notes/`, `GLOSSARY.md`, `docs/agents/` and the other source files for its key
   phrases before calling it *keep* or *move*. Before calling it *keep*, also grep for the code it
   explains: the same workaround in another file makes it *redesign*. Done when every block in the
   list has a category, every *restates* and *move* names its owner by path, and every *redesign*
   names the code change and the files it touches.
3. **Report**: a table of category against blocks and lines, then one line per block giving
   `file:line`, the category and the proposed cut. List *move* first, because its owner is edited
   before its comment shrinks. List *redesign* next, one line per code change, with every block that
   the change removes.
4. **Apply.** On a branch, cut the comments that the branch adds, and do not wait for an answer.
   Apply the rest only if the user approved it in this turn: a *redesign*, a cut in a comment that
   was there before the branch, and every cut in an area. Write each *move* into its owner first,
   then make the cuts. Make each *redesign* in a commit of its own, and show that its checks still
   fail when the code is wrong. Then run `pnpm comment-ratchet:update` and `pnpm check`. Done when
   both pass and `scripts/comment-ratchet.json` holds the lower figures.

## Categories

- **keep**: a trap: the behaviour of an external system, a constraint, a security reason, or what
  breaks if the line moves. No change to our code would remove it. Propose the shortest wording that
  still warns the reader.
- **restates**: the code, a name, a type or another file already says it. Delete it when the code
  says it. Use a one-line pointer to the owner when another file says it.
- **rename**: a name, the `it(...)` or `expect(value, message)` would say it. Propose the name or
  the message.
- **redesign**: a smell. The comment gives a true reason, but the reason is for a workaround that our
  own code could avoid, or that several files repeat. Propose the code change: a wrapper around the
  external system, one shared helper with the only copy of the reason, or a type that refuses the
  wrong value.
- **move**: a decision or a measurement written nowhere else. Name the ADR, note or migration record
  it belongs in.
- **stale**: it contradicts the code. Propose a correction that drops the number or version that
  went stale, so the comment cannot go stale the same way twice.

In any category, cut what `AGENTS.md` keeps out of documents: a measurement of the present, a
defence of something that works, and the history of an edit. Cut a note to a future session too.
