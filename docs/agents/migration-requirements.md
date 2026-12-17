# Migration Requirements

This file says how to record what the **existing** accounts of a Brokered App need before and at
the Cutover, so that the people who have these accounts can still reach them through the Broker.
Each app has one file, `docs/migration/<app>.md`, which we call its record.

ADR-0027 makes the decision: on one date, every Brokered App closes every way in of its own. The
first time that someone with an existing account signs in to the app through the Broker, they can
accept an Account Link between that account and a Person. `docs/specs/spec-cutover.md` gives the
procedure, and it names no application. **Each record is the half of that spec for one
application**: what is different for this application, and the state of each item of the spec's
checklist for it. When a fact is already in the spec, the record refers to the spec and does not
repeat the fact.

We do the work on the items of the checklist on the `federation` branch of the application. We
close the ways in on that date, for every application at the same time. We never close them
earlier for one application.

## When this applies

While you integrate a Brokered App, you learn facts about its existing accounts that the
integration itself does not need. The record contains these facts. Start the record of the app the
first time you read its authentication code, and update the record whenever an answer changes.

Name the file with the name that `GLOSSARY.md` gives the app, in lowercase:
`docs/migration/lostatnight.md`.

## The split that decides what goes where

This repository is public. A requirement can be published. A measurement cannot.

| `docs/migration/<app>.md` — public | `docs/private/` — never published |
|---|---|
| What must happen, in what order, and who does it | Any count measured in a production database |
| A requirement stated as a conclusion | The query, the host, the credentials that were used |
| Which steps are reversible, and what each step costs | Weaknesses found during this work → `security-findings.md` |
| That an emergency account exists | Where it is and how to use it |

> "Some accounts have no local password, so they must be linked before that route closes" is a
> requirement. "7 of 10 accounts have no password" is a measurement of a partner's production
> system. Write the first sentence in the record. Keep the second in
> `docs/private/security-findings.md`, and refer to it without repeating the number.

## What a record contains

A record has eight short sections, in this order. If a section is empty, write "None known" in it.
Do not delete the section. A reader takes a missing section to mean "nothing to say", but it means
"nobody looked".

1. **Identity today** — how the app authenticates people now: the library and its version, the
   routes, and what the app uses as the identifier of an account. Also every relationship with a
   provider that the app has **of its own**. For example, the app signs people in with a provider of
   its own. Or the app has a provider role: it signs people in for other applications. The section
   ends with the **inventory** that the spec's checklist requires: every client and every way in
   within the scope of the spec, and what closes each one.
2. **Populations** — the kinds of existing account. Describe each kind by **what it has**: a
   password, an account at a provider, a verified address. Never describe a kind by how many
   accounts it has. The kinds decide the steps.
3. **Requirements** — what must be true before the Cutover, beyond what the spec requires of every
   application. Write one line for each requirement. Each requirement must be testable.
4. **Order** — the steps that only this app has and that must happen in sequence, **with the
   consequence of the wrong order**. The order of the steps on the day of the Cutover is in the
   spec.
5. **Irreversible steps** — what nobody can undo in this app, and what it costs if somebody does it
   too early. The spec covers the deletion of the password hashes.
6. **Who acts** — the team does every step. This section names only two kinds of step. The first
   kind writes to a production database, and the user authorises each of these steps explicitly at
   the time it is taken (CLAUDE.md). The second kind is a read that takes a measurement.
7. **Open questions** — what nobody knows yet, and **what measurement would answer it**. Name the
   measurement, not the answer that you expect.
8. **Status** — `not started` / `agreed with the maintainer` / `done`, the date, and the commit of
   the app's code that the record describes. Name a commit on `federation`. Never name the tip of a
   branch in review, that is, its latest commit, and never name a branch. The rebase before the
   merge leaves that commit on no branch, and the merge itself deletes the branch. Both of these
   things have happened to the record of the Observatorio. Below the status, put the spec's
   checklist for one application. Mark each item as done, or write what the item waits for.

## Rules that came from getting it wrong

**State the consequence of the order, not only the order.** A reader easily forgets "Link before
closing the app's own provider route". A reader does not forget "Closing it first locks out
everyone who never set a password", and it is the same fact.

**Define a population by what it has, not by how its owners signed up.** An account with a
verified address and no password needs the same steps, whichever button created it. Also, the next
app will have the same populations, under different names.

**Before you add a provider role to the inventory, ask which deployments use the same code.** The
`/openid/` and `/o/` paths of the Observatorio had one client, Moodle, on the European deployment
of the same repository. The code, the public endpoints and the database of this deployment could
not show that client. Its maintainer could show it, in one message.

**Say what the Cutover does not remove.** When the app closes sign-in, every stored password hash
stays in the database until the later deletion step (ADR-0027). Everything that the spec allows to
remain also stays: the emergency account, a provider role for other applications, a token
that never expires. If a record suggests that nothing in the app is exposed any more, say what
stays and which step removes it.
