# The Conformance Suite crosses to a client of its own, not to a second application

The Conformance Suite checks a crossing, so it needs a second party: somewhere the Person goes after
signing in at the candidate, and somewhere they sign in before arriving at it. The suite fills that
role itself. It signs in through a public client of the realm's testing layer, in the same browser
the candidate used, and reads the Person Identifier from the ID token the Broker gives it. No
application is built, published or started to play that part.

## Why

**A second application would check nothing about the candidate that the suite's client does not.**

A second application tells the crossing only two things, and both are about the Broker: whether the
browser holds a Broker session, and which `sub` the Broker sends. One authorization request from the
suite's client answers both. Whether that `sub` is the same at every client is the Broker's
property, and the realm's tests hold it. Anything else a second application could fail on is a fault
of that application, not of the candidate.

`tests/sign-out.test.ts` asks whether a sign-out ended the Broker session with `prompt=none`, and
uses no application at all.

An application built only to be crossed to would add costs. It is a relying party to write and keep
working, an image to publish, a client to declare, and a page to label as fake. A fault in it would
turn a candidate's CI red for something the candidate did not do. Examples are a local session that
outlives the Broker's, or a callback that breaks. A test that drives an application tests that
application. `tests/clients.ts` gives this as the reason the realm has stand-in clients.

## What the suite checks this way

These are the checks for a candidate. The other party is the suite's client:

- **Leaving the candidate.** A Person signed in at the candidate reaches the suite's client with no
  password field. The ID token's `sub` is the Person Identifier the candidate shows.
- **Arriving at the candidate.** A Person signed in through the suite's client reaches the candidate
  with no password field, as the same Person. A Person arrives at an application as often as they
  leave one.
- **Signing out at the candidate.** Afterwards, the suite's client asks with `prompt=none` and gets
  `login_required`, and the candidate's next sign-in asks for credentials. The first shows the Broker
  session ended, the second that the candidate's own did too (ADR-0025).
- **Signing out somewhere else.** The suite's client signs out with its `id_token_hint`. After that,
  the candidate's next sign-in asks for credentials (ADR-0025).

ADR-0020's rules apply. A consent screen is accepted whenever one appears. "Not asked to sign in
again" means no password field. The suite's client keeps the grant screen, as every client does
(ADR-0028).

A candidate never signs in through the suite's client. If the two shared a client, nothing would be
crossed.

## What it leaves to others

- **One Person gets the same `sub` at every client.** This is a property of the Broker, not of the
  candidate, so the realm's tests hold it. It also lets two candidates that each match the suite's
  client be counted as matching each other. That is why the composition's two suite runs replace the
  direct test between LostAtNight and Geonity.
- **Two real applications crossing.** People still click across the Brokered Composition by hand
  (ADR-0009).

## Considered Options

- **An application built only to be crossed to, kept in the composition and published as an
  image.** Rejected for the reasons above.
- **A real Brokered App as the other party in every application's CI.** Rejected. Each application's
  CI would have to build and seed another application, the cost ADR-0026 refused. That other
  application's faults would then turn the first one's CI red.

## Consequences

- The published suite is two images: a Broker and a runner.
- The suite's client is declared in the testing layer and is never in demo mode. The generic
  candidate clients of issue #488 are separate from it.

## What would change our mind

A crossing that fails between two applications even though each one passes the suite, recorded in a
dated note. That would be a fault only a second relying party can show, and it would need one.
