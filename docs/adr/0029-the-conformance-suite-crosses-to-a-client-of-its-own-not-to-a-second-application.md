# Every Brokered App passes one Conformance Suite, here or in its own CI

The Conformance Suite is what the Broker asks of every Brokered App. We write it once, in this
repository, because its claim is about the Broker and the applications together: one sign-in,
several applications, the same Person Identifier. It runs in two places: **here**, before a merge,
for the two applications of the Brokered Composition (ADR-0009), and **in the CI of every other
Brokered App**, on its `federation` branch only. That CI pins an exact release of the suite. It runs
the suite with the application's switch open and with it closed, the states before and after the
Cutover (ADR-0027). We publish a release only after the two applications here pass the suite with
the images of that release. So a change in the Broker turns the CI of an outside application red on
the pull request that raises its pin, and not on the day when a person signs in. The tests of an
application's own behaviour, such as what it stores and what it refuses, are in its own repository.
Of an outside application, this repository runs nothing and declares only the client:
`docs/agents/brokered-app-integration.md`, "What an application outside the Brokered Composition
gets". The tests here run code that is not ours, so a push to a `federation` branch can make them
fail. We accept that, because it is the earliest signal that an integration has changed.

**The suite crosses to a client of its own, never to a second application.** The suite signs in
through that client in the Candidate's browser. It checks four things: leaving the Candidate,
arriving at it, signing out at it, and signing out at the suite's client. A second application would
show only two facts, and both are about the Broker: whether the browser has a Broker session, and
which `sub` the Broker sends. One authorization request from the suite's client shows both. Also, a
fault in the second application would turn the Candidate's CI red for something that the Candidate
did not do. The Broker must send one Person the same `sub` at every client, and the realm's tests
check that. We would add a second application if a crossing fails between two applications that both
pass the suite, and a dated note records it.

**A representative is an application outside the composition that also runs here before a merge**,
because its sign-in has a shape that the composition does not cover. There is none today. We add or
remove one by changing this ADR, and we add one only when both of these are true:

- It differs from LostAtNight and Geonity in something that the Broker sees: the client type, where
  the application checks the identity (the ID token in the browser, or `userinfo` over the back
  channel), the OpenID Connect library, the flow, or the sign-out mechanism. The language, the
  framework and the database do not count.
- A dated note records a breakage: a change in the Broker turned a pull request that raises the pin
  red, and the composition did not catch that change.

We prefer a public example repository of ours with that shape to the real application. If a fault of
one application reaches production although its CI passes the suite, the suite misses a check, and
we look at this decision again.

## Considered Options

- **All the tests in this repository.** Rejected: to test an outside application here, we would have
  to build it, start it and fill it with data. ADR-0009 refuses that cost, so nobody would test that
  application at all.
- **All the tests in the applications' repositories.** Rejected: a change in the Broker would have no
  signal before its merge.
- **A sign-in suite that each application writes for itself.** Rejected as a requirement: it is the
  same checks, written once for each repository. An application can still have one.
- **A scheduled job here that runs the suite for every application.** Rejected: it has the cost of
  the first option, and it cannot reach the results of a private repository.
