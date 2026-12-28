# Domain Docs

This file tells the engineering skills how to read the domain documentation of this repository when
they explore the code.

## Before exploring, read these

- **`GLOSSARY.md`** at the root of the repository, or
- **`GLOSSARY-MAP.md`** at the root of the repository, if it exists. It lists one `GLOSSARY.md` for
  each context. A context is a part of the system that has its own vocabulary. Read each
  `GLOSSARY.md` that is relevant to the topic.
- **`docs/adr/`**: read the ADRs about the area that you are going to work in. In a repository with
  several contexts, also look in `src/<context>/docs/adr/` for the decisions about one context only.

If any of these files does not exist, **continue and say nothing about it**. Do not report that the
file is missing. Do not suggest that somebody create it in advance. The `/domain-modeling` skill
creates these files only at the moment when the user and the agent agree on a term or a decision.
The skills `/grill-with-docs` and `/improve-codebase-architecture` start `/domain-modeling`.

## File structure

A repository with one context (most repositories):

```
/
├── GLOSSARY.md
├── docs/adr/
│   ├── 0001-event-sourced-orders.md
│   └── 0002-postgres-for-write-model.md
└── src/
```

A repository with several contexts (it has a `GLOSSARY-MAP.md` at the root):

```
/
├── GLOSSARY-MAP.md
├── docs/adr/                          ← system-wide decisions
└── src/
    ├── ordering/
    │   ├── GLOSSARY.md
    │   └── docs/adr/                  ← context-specific decisions
    └── billing/
        ├── GLOSSARY.md
        └── docs/adr/
```

## Use the glossary's vocabulary

When your output names a domain concept, use the term that `GLOSSARY.md` defines. This applies to
an issue title, a refactor proposal, a hypothesis and a test name. Do not change to a synonym that
the glossary lists under _Avoid_.

If the concept that you need is not in the glossary yet, there are two possible reasons. Either you
are inventing words that the project does not use: then reconsider them. Or the glossary has a real
gap: then note the gap for `/domain-modeling`.

## Flag ADR conflicts

If your output contradicts an existing ADR, state the contradiction explicitly. Do not override the
ADR without a word. Write it like this:

> _Contradicts ADR-0004 (identities join by Verified Email), but worth reopening because…_

## When a decision needs an ADR

This section replaces `ADR-FORMAT.md` of the `/domain-modeling` skill. Follow it also when an issue
or a prompt asks for an ADR by name.

**First, look in `docs/adr/` for an ADR about the same topic.** If there is one, correct its text and
do not create a file. The topic is the thing that we decide about, not the decision. For example, the
Brokered Composition is one topic: which applications are in it, and who can open it, are both in
ADR-0009.

A new ADR needs all three of these conditions:

1. **Hard to reverse.** We change the decision, or we try the alternative and then return to the
   decision, and our own work cannot undo the result. That is true in three cases:
   - Information is lost. For example, if we join two Persons by mistake, nobody can tell afterwards
     which data belongs to which Person.
   - The change waits for somebody we do not control. For example, an app store must approve a
     release, or people must update an installed app.
   - A Person must act. For example, they must sign in again or confirm an address.

   Work that we can do ourselves does not count: a simple data migration, or a change in the code.
   A loss of trust alone does not count either.
2. **Surprising without context.** A reader of the code would ask why the code is this way, and
   might "fix" it.
3. **A real trade-off.** There was a real alternative, and we rejected it for a reason.

If a thing fails one of these conditions, it goes in another place:

| What it is | Where it goes |
|---|---|
| A rule for how we work: language, merging, pins, what an agent publishes | `AGENTS.md`, or the file in `docs/agents/` for its topic |
| A promise that the protocol or the Broker makes about its behaviour | the spec |
| Evidence: a measurement, what we found when we read the code of the applications, an approach that somebody tried | a dated note in `docs/notes/` |
| The state of one application at the Cutover | `docs/migration/<app>.md` |
| A line of code that looks wrong but is correct | a comment on that line, which names where the reason is written |
| What is already in the code or in a config file | nowhere |

The body of the pull request says which case of condition 1 is true for a new ADR.

An ADR has a title that states the decision. After the title come one to three paragraphs: what we
decided and why, what the decision excludes, and the condition that would change our decision. The
whole file has at most 270 words. The first paragraph has at most 90 words, and gives the decision
and its reason. The only other section is `## Considered Options`. It has at most 3 rejected options:
the ones that somebody would otherwise propose again. Each option has at most 30 words: its name, and
one sentence that says why we rejected it.

**Test each sentence.** A sentence stays in an ADR only if it gives one of these four things:

- **The decision.** A cost or a risk that we accept is part of the decision.
- **The reason** for the decision.
- **What the decision excludes.**
- **What would reopen the decision.**

Any other sentence goes where the table above says. Usually it explains how something works, or it
is a measurement or a list of tickets. Before you cut it, check that the other file has the fact. If
no file has it, move it there in the same change.

For example, this longer version of a passage in ADR-0029 has two sentences that fail the test:

> The suite crosses to a client of its own, never to a second application. _It checks four things:
> leaving the Candidate, arriving at it, signing out at it, and signing out at the suite's client._ A
> second application would show only whether the browser has a Broker session, and which `sub` the
> Broker sends. One authorization request from the suite's client shows both facts. A fault in that
> application would fail the Candidate's CI. _The realm's tests check that the Broker sends one
> Person the same `sub` at every client._

The first one explains how the suite works, and `GLOSSARY.md` has that under "Conformance Suite". The
second one describes a test, and the spec has that under "Seam 3". Without them, the passage has the
decision and its two reasons:

> The suite crosses to a client of its own, never to a second application. A second application would
> show only whether the browser has a Broker session, and which `sub` the Broker sends. One
> authorization request from the suite's client shows both facts. A fault in that application would
> fail the Candidate's CI.

`pnpm adr-ratchet:check` reads the four limits from this file. An older ADR that is past a limit can
only get shorter. So when you add a sentence to it, first cut or move another one. When you combine
ADRs, the limits stay the same: move the detail to the spec, or delete it.

When a detail changes, correct the text of the ADR itself. When we reverse the decision, or combine
it with another ADR, the file then contains only one line: `Superseded by ADR-00NN.` or
`Withdrawn: <reason>.` The file keeps its number, because closed issues and pull requests link to
it.
