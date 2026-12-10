# Existing accounts wait for one decision, taken before production

What happens to the accounts a Brokered App already holds is decided **once, for every integrated
application, before the composition serves anybody in production**. It is not decided inside an
integration, and no integration may close an option.

Five applications are integrated or being integrated, each with accounts of its own that predate the
Broker. Nothing has been agreed with any maintainer, and no measurement has been taken from any
production database. The decision is therefore not postponed for lack of will: it is postponed
because the evidence that would settle it does not exist yet, and because taking it five times, one
integration at a time, is how it would be taken worst.

## What this qualifies

ADR-0007 holds that deferring is safe "for as long as it takes", because two ways in coexist and
nothing is broken. That stays true of the **cost** and stops being true of the **term**: the
deferral ends before production, and it ends in one answer rather than five. ADR-0018 says
"Migration is outside the committed scope ... so the switch waits" — the switch still waits, and this
record says what it waits for and who throws it.

Neither record is reversed, and neither was wrong about the thing it was deciding. What was missing
from both is that a deferral with no term and no owner cannot be told apart from nobody having
decided — which is what let two criteria in `issue #327` ask one integration for a migration answer.

## What is deferred

Three questions that look separate and are one:

- **Whether an Account Link is offered at all.** ADR-0018 says what a link requires when an
  application offers one. It does not say that any application will.
- **What happens meanwhile to an address the application already holds.** Today: the arrival is
  refused, and the page says so before the button. That is the behaviour that touches nothing.
- **When each application closes its own registration.** ADR-0007 keeps every application's own
  sign-in with no sunset date, so this one is open by that record already.

## Why one decision and not five

A Person crosses every application (ADR-0009). An answer taken per application produces a Person
whose earlier contributions survive in some applications and not in others, decided by which one was
integrated first — which is the opposite of the claim the composition exists to make.

The populations are also the same everywhere. `docs/agents/migration-requirements.md` already
requires each record to describe an account by **what it has** — a password, a provider account, a
verified address — precisely because the next application has the same kinds under other names.
Five decisions would re-answer one question, each time with less evidence than the last one had.

## What keeps every option open

- **No integration writes to an account the application already held.** Not a merge, not a re-key,
  not a deletion.
- **The Person Identifier is the only thing stored** (ADR-0002), so offering a link later is an
  insert beside an existing account and never a migration of it.
- **Each application keeps its own sign-in** (ADR-0007), so no existing account is locked out while
  the decision waits.
- **Requirements are recorded as the integration turns them up**, per application, in
  `docs/migration/<app>.md` — and a record is not a commitment.

## What an integration may not do

- **Require a second account at an address the application already holds.** Two of `issue #327`'s
  acceptance criteria did, and the Observatorio cannot satisfy them: `authtools` keys an account on
  its address, with a unique index saying so. ADR-0018 declines the same thing on its own terms —
  declining a link is not a route to a second account at the same address.
- **Read today's refusal as the answer.** It is what keeps the options open, not a decision about
  them. An application that wanted to change it would be taking this decision alone, which is what
  this record forbids.

## When it is taken

Before production, against the measurements each record's section 7 names, and with each
application's maintainer. The first application to reach that point does not decide for the others:
it brings the material to the decision.

**How an answer is then carried out is `issue #351`, not this record.** The steps, their order, who
performs each, the consent page ADR-0018 requires and no application has, what is verified and what
can be undone — that is a procedure, and writing it five times is the failure this record is about
at one level down. It waits on `issue #255` and `issue #156`, because what the Broker guarantees
about an address decides how much the local half has to carry.

The two gatings are not the same and neither overrides the other. This record's holds the
**decision**: no measurement, no maintainer, no answer. `issue #351`'s holds the **execution**: no
procedure, no application takes a step, whatever the answer turns out to be.

## Considered Options

- **Decide per application, as each is integrated.** Rejected: it is the same question answered five
  times with the least evidence available each time, and it produces a Person whose history depends
  on the order the applications were integrated in.
- **Decide now, for all five.** Rejected: the populations behind every option are counts in five
  production databases that nobody has read. A decision taken now would be a guess given the
  authority of a record.
- **Leave it unwritten and handle it per ticket.** Rejected: that is what produced the two
  impossible criteria in `issue #327`. An unwritten deferral is indistinguishable from nobody
  having thought about it, and the next ticket writes the same requirement again.

## Consequences

- `issue #327` is finished at what it could ask for: an arrival at an address the application
  already holds is refused, and the page says so before the button. Its two criteria asking for a
  second account are not requirements and are not carried anywhere.
- A ticket that asks an integration to take a migration step contradicts this record, and the
  integration is not where that is settled.
- `issue #351` keeps everything it asked for except its premise. It opened by saying that ADR-0007's
  and ADR-0018's "outside the committed scope" had to be amended explicitly rather than reread in a
  pull request; this record is that amendment, so the ticket starts from it rather than asking.
- The word stays split, deliberately: `docs/migration/` is the programme — what existing accounts
  would need — while `GLOSSARY.md` asks that the per-account act be called an **Account Link** and
  never a migration.

## Amended on 2026-12-10

The decision is taken: ADR-0027. Every application's existing accounts move at the Cutover, on one
date, and each application's own sign-in closes then. How it is carried out is
`docs/specs/spec-cutover.md`, which is what `issue #351` asked for.
