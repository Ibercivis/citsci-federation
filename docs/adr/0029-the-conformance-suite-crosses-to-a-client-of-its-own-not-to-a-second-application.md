# Every Brokered App passes one Conformance Suite, here or in its own CI

We write the Conformance Suite once, in this repository, because it checks the Broker and the
applications together. It runs **here**, before a merge, for the two applications of the Brokered
Composition (ADR-0009), and **in the CI of every other Brokered App**, which pins an exact release.
We publish a release only after the two applications here pass it. So a change in the Broker that
breaks an application fails on the pull request that raises its pin, not when a person signs in. The
tests of an application's own behaviour are in its own repository. A push to a `federation` branch
can make the tests here fail. We accept that: it is the earliest signal that an integration has
changed.

**The suite crosses to a client of its own, never to a second application.** It checks four things:
leaving the Candidate, arriving at it, signing out at it, and signing out at the suite's client. A
second application would show only whether the browser has a Broker session, and which `sub` the
Broker sends. One authorization request from the suite's client shows both facts. A fault in that
application would fail the Candidate's CI. The realm's tests check that the Broker sends one Person
the same `sub` at every client.

We would add a second application if a crossing fails between two applications that both pass the
suite, and a dated note records it. We reopen this decision if a fault reaches production in an
application that passes the suite. An outside application runs here only under the conditions in
`docs/agents/brokered-app-integration.md`, "When an outside application also runs here".

## Considered Options

- **All the tests in this repository.** Rejected: ADR-0009 refuses the cost of building and seeding
  every application here.
- **All the tests in the applications' repositories.** Rejected: a change in the Broker would have no
  signal before its merge.
- **A sign-in suite that each application writes for itself.** Rejected as a requirement: it is the
  same checks, written again in each repository.
