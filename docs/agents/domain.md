# Domain Docs

How the engineering skills should consume this repo's domain documentation when exploring the codebase.

## Before exploring, read these

- **`GLOSSARY.md`** at the repo root, or
- **`GLOSSARY-MAP.md`** at the repo root if it exists: it points at one `GLOSSARY.md` per context. Read each one relevant to the topic.
- **`docs/adr/`**: read ADRs that touch the area you're about to work in. In multi-context repos, also check `src/<context>/docs/adr/` for context-scoped decisions.

If any of these files don't exist, **proceed silently**. Don't flag their absence; don't suggest creating them upfront. The `/domain-modeling` skill (reached via `/grill-with-docs` and `/improve-codebase-architecture`) creates them lazily when terms or decisions actually get resolved.

## File structure

Single-context repo (most repos):

```
/
├── GLOSSARY.md
├── docs/adr/
│   ├── 0001-event-sourced-orders.md
│   └── 0002-postgres-for-write-model.md
└── src/
```

Multi-context repo (presence of `GLOSSARY-MAP.md` at the root):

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

When your output names a domain concept (in an issue title, a refactor proposal, a hypothesis, a test name), use the term as defined in `GLOSSARY.md`. Don't drift to synonyms the glossary explicitly avoids.

If the concept you need isn't in the glossary yet, that's a signal: either you're inventing language the project doesn't use (reconsider) or there's a real gap (note it for `/domain-modeling`).

## Flag ADR conflicts

If your output contradicts an existing ADR, surface it explicitly rather than silently overriding:

> _Contradicts ADR-0004 (identities join by Verified Email), but worth reopening because…_

## When a decision earns an ADR

All three must hold:

1. **Hard to reverse.** Changing our mind later costs something real: a data migration, a release
   of an application we do not own, a Person signing in again.
2. **Surprising without context.** A reader of the code would wonder why it is this way, and might
   "fix" it.
3. **A real trade-off.** There was a genuine alternative, and it lost for a reason.

What fails one of them has another owner:

| What it is | Where it goes |
|---|---|
| A rule for how we work: language, merging, pins, what an agent publishes | `AGENTS.md`, or the `docs/agents/` file of its topic |
| A commitment of the protocol or of the Broker's behaviour | the spec |
| Evidence: a measurement, a reading of the applications, what was tried | a dated note in `docs/notes/` |
| One application's state at the Cutover | `docs/migration/<app>.md` |
| A trap at one line of code | a comment at that line, naming the owner of the why |
| What the code or a config file already says | nowhere |

An ADR is a title that states the decision, then one to three short paragraphs: what we decided and
why, what it rules out, and the condition that would change our mind. Add `## Considered Options`
only for a rejected alternative somebody would otherwise propose again. Mechanics, measurements and
ticket lists belong to the owners in the table above.

Correct an ADR in place when a detail changes. When the decision is reversed or folded into another
ADR, the file shrinks to one line, `Superseded by ADR-00NN.` or `Withdrawn: <reason>.`, and keeps its
number, because closed issues and pull requests link to it.
