# Migration Requirements

What a Brokered App's **existing** accounts need in order to move onto the Broker at the Cutover,
recorded one file per app in `docs/migration/<app>.md`.

ADR-0027 decides it: on one date every Brokered App closes every way in of its own, and its accounts
link to a Person on arrival. `docs/specs/spec-cutover.md` is the procedure, written without naming
any application. **Each record is that spec's per-application half**: what differs for this
application, and the state of its items on the spec's checklist. What the spec already says, a
record points at and does not repeat.

Building what the checklist asks for is work on the application's `federation` branch. Closing the
ways in happens on the date, for every application at once, and never earlier for one of them.

## When this applies

While integrating a Brokered App you learn things about its existing accounts that the integration
itself does not need. That is the material. Start the app's record the first time you read its
authentication code, and update it whenever an answer changes.

Name the file after the app as `GLOSSARY.md` names it, lowercased: `docs/migration/lostatnight.md`.

## The split that decides what goes where

This repository is public. The requirement is publishable; the measurement is not.

| `docs/migration/<app>.md` — public | `docs/private/` — never published |
|---|---|
| What must happen, in what order, and who does it | Any count measured in a production database |
| A requirement stated as a conclusion | The query, the host, the credentials used |
| Which steps are reversible, and what each costs | Weaknesses found on the way → `security-findings.md` |
| That an emergency account exists | Where it lives and how to use it |

> "Some accounts have no local password, so they must be linked before that route closes" is a
> requirement. "7 of 10 accounts have no password" is a measurement of a partner's production
> system. Write the first, keep the second in `docs/private/security-findings.md`, and point at it
> without repeating the number.

## What a record holds

Eight short sections, in this order. If one is empty write "None known" — do not delete it, because
a missing section reads as "nothing to say" when it means "nobody looked".

1. **Identity today** — how the app authenticates now: library and version, the routes, any provider
   relationships it holds **of its own**, and what it uses as an account's identifier. It ends with
   the **inventory** the spec's checklist asks for: every client and every way in from the spec's
   scope, and what closes each one.
2. **Populations** — the kinds of existing account, each described by **what it has**: a password, a
   provider account, a verified address. Never by how many. The kinds are what decide the steps.
3. **Requirements** — what must be true before the Cutover, beyond what the spec requires of every
   application. One line each, each one testable.
4. **Order** — steps particular to this app that must happen in sequence, **with the consequence of
   the wrong order**. The order of the day itself is the spec's.
5. **Irreversible steps** — what cannot be undone in this app, and what it costs if done too early.
   Deleting the password hashes is the spec's.
6. **Who acts** — the team performs every step. This section names only the steps that write to a
   production database, which are authorised explicitly when taken (CLAUDE.md), and the reads that
   settle a measurement.
7. **Open questions** — what is not known, and **what measurement would settle it**. Name the
   measurement, not the answer you expect.
8. **Status** — `not started` / `agreed with the maintainer` / `done`, the date, and the commit of
   the app's code the record was written against. Name a commit on `federation`, never a tip of the
   branch in review and never a branch name: the tip is orphaned by the rebase before the merge, and
   the branch is deleted by the merge itself. Both have happened to the Observatorio's record. Below
   the status, the spec's per-application checklist, each item ticked or saying what it waits on.

## Rules that came from getting it wrong

**State the order's consequence, not just the order.** "Link before closing the app's own provider
route" is forgettable. "Closing it first locks out everyone who never set a password" is not, and it
is the same fact.

**Define a population by what it has, not by how it signed up.** An account with a verified address
and no password needs the same treatment whichever button produced it — and the next app will have
the same populations under different names.

**Ask which deployments share the code before inventorying a provider role.** The Observatorio's
`/openid/` and `/o/` had one client, Moodle, on the European deployment of the same repository. The
code, the public endpoints and this deployment's database could not have shown it; its maintainer
could, in one message.

**Say what the Cutover does not remove.** Closing sign-in leaves every stored password hash in the
database until the later deletion step (ADR-0027), and leaves whatever the spec lets survive: the
emergency account, a role as identity provider to third parties, a token that never expires. If a
record implies the app's exposure drops to nothing, say what stays and which step removes it.
