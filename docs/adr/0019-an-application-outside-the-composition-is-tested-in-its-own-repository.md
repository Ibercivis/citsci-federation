# A Brokered App outside the composition is tested in its own repository

A Brokered App may be integrated without joining the Brokered Composition (ADR-0009). The tests that
cover its side of the integration then live in **its** repository and run in CI there. This
repository tests only the Broker's side.

ADR-0010 rejected this split: *each application testing its own sign-in, this repository testing the
crossing*. It rejected the split on cost, with a team of two and a January deadline, and it named the
condition for revisiting it: "This is where the design goes if the application-side layer ever earns
its place". The layer earns its place here, because the alternative is not *tests here instead* but
**no tests at all** for an application whose own repository can host them.

## What goes where

| In this repository | In the application's repository |
|---|---|
| The client in `broker/realm/base.json`, under the same refusals as the others | Everything about the application's own behaviour: what it stores, what it verifies, what it refuses, that its own sign-in and registration work with its switch open and every way in of its own is refused with it closed |
| Seam 1 and seam 2, which never read an application | A CI workflow on the `federation` branch only, running that application's suite |
| Seam 3, for the applications in the composition | — |

The Broker's half is still tested here. `declaration.test.ts` sends an authorization request for
every client that the layers declare. So the client of an application that nobody here can start is
tested exactly as the others are, with nothing added.

The workflow runs **on that branch only** — pushes to `federation` and pull requests into it. It
reaches `main` with the rest of `federation` (ADR-0033) and does not run there: the pinned release
moves on `federation`, by the bump pull request. The mobile contract test (ADR-0034) is the
application's own test and runs wherever its CI runs, `main` included.

## How a Broker change reaches it

**Through a release of the Conformance Suite** (ADR-0031). The application's workflow runs the
suite at a pinned release, against the Broker that release publishes. A new release opens a bump
pull request into its `federation` branch, and its CI runs there. A change on the Broker's side
therefore turns that application's CI red on the bump, not when somebody signs in.

The suite also checks its registration in a browser, offered with the switch open and refused with
it closed, as parts the application cannot skip without declaring them absent. Until an application
runs the suite in its own CI, that check is done by hand, and **the integration records who
performs it**, by name, in the pull request.

## Considered Options

- **Integrate it and test it nowhere.** Rejected, and it is the option this record exists to refuse.
  Everything the integration is held to — what it stores, what it verifies, the four refusals, the
  registration and sign-in that work until the Cutover and are refused after it — would be asserted
  by nobody and rechecked by hand at every change. An application outside the composition is the one
  that most needs its own suite, because nothing else watches it.
- **Both layers everywhere**: the application-side suite for every Brokered App, in the composition
  or not. Rejected as a requirement, not as a practice. It is two more suites in two more
  repositories that are not ours, each covering what seam 3 already drives in a browser, and the
  cost lands on applications whose integration is finished. An application that wants one is
  welcome to it. What every application outside the composition runs is the Conformance Suite,
  released from here (ADR-0031), not a suite of its own written twice.
- **A copy of the application's suite in this repository, run against a container built on demand.**
  Rejected: that is the composition, paid for once per test run instead of once, and it still needs
  the Dockerfile and the dataset that were the cost being avoided.
