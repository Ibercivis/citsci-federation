# A Brokered App outside the composition is tested in its own repository

A Brokered App may be integrated without joining the Brokered Composition. When it is, the tests
that cover its side of the integration live in **its** repository and run in CI there, and this
repository holds only the client the Broker knows it by.

ADR-0009 says the composition is the Broker and **every Brokered App that has been integrated**.
That is qualified here: every one whose evidence the composition is the only place to get. Two
applications are in it, and they already show one Person crossing several applications without a
second sign-in — the claim ADR-0009 put them there to make visible. A third adds a Dockerfile, a
proxy block, a database, a seeded dataset and a build to keep green, and adds no evidence that the
claim holds, because the claim is about crossing and two applications cross. A second reason
arrived while this was being written: `issue #252` has to start the composition on a hosted runner,
and every stack added to it is paid for there as well, by a machine nobody has measured.

**How many applications the composition holds is ADR-0030.** It holds two, and every other Brokered
App is tested on the terms this record set for CitSciSort.

It is also the split ADR-0010 rejected, taken up on the terms that record left: *each application
testing its own sign-in, this repository testing the crossing*. That was rejected on cost with a
team of two and a January deadline, and ADR-0010 named the condition for revisiting it — "this is
where the design goes if the application-side layer ever earns its place". It earns it when the
alternative is not *tests here instead* but **no tests at all** for an application whose own
repository can host them.

## What goes where

| In this repository | In the application's repository |
|---|---|
| The client in `broker/realm/base.json`, under the same refusals as the others | Everything about the application's own behaviour: what it stores, what it verifies, what it refuses, that its own sign-in and registration work with its switch open and every way in of its own is refused with it closed |
| Seam 1 and seam 2, which never read an application | A CI workflow on the `federation` branch only, running that application's suite |
| Seam 3, for the applications in the composition | — |

The Broker's half is still tested here, and a client in the base layer is covered without anything
being added: `declaration.test.ts` drives an authorization request for every client the layers
declare, so the registration of an application nobody here can start is exercised exactly as the
others are. What stops at the frontier is the application.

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

- **Put every integrated application in the composition, as ADR-0009 reads.** Rejected on what the
  third one buys. The containers are real work — a Dockerfile, a seeded dataset, a proxy block, a
  stack in the compose file and a build that has to stay green — and the assertion they would
  enable is one the composition's applications already make. ADR-0009's reason was that single
  sign-on cannot be tested with one application; it can be tested with two, and another tests the
  same thing again. This record was replaced by that version on `issue #242`'s branch and restored before the
  merge, on the objection of the reviewer who maintains the composition. ADR-0026 settled the
  argument the same way for every later application.
- **Integrate it and test it nowhere.** Rejected, and it is the option this record exists to
  refuse. Everything the integration is held to — what it stores, what it verifies, the four
  refusals, the registration and sign-in that work until the Cutover and are refused after it — would be asserted by nobody and
  rechecked by hand at every change. An application outside the composition is the one that most
  needs its own suite, because nothing else watches it.
- **Both layers everywhere**: the application-side suite for every Brokered App, in the composition
  or not. Rejected as a requirement, not as a practice. It is two more suites in two more
  repositories that are not ours, each covering what seam 3 already drives in a browser, and the
  cost lands on applications whose integration is finished. An application that wants one is
  welcome to it. What every application outside the composition runs is the Conformance Suite,
  released from here (ADR-0031), not a suite of its own written twice.
- **A copy of the application's suite in this repository, run against a container built on demand.**
  Rejected: that is the composition, paid for once per test run instead of once, and it still needs
  the Dockerfile and the dataset that were the cost being avoided.

## Consequences

**The Brokered Composition stops being the list of integrated applications.** It is the applications
whose crossing is demonstrated, and `GLOSSARY.md` is corrected here: it said "every Brokered App
already integrated", which an application integrated and outside it makes false. The list of
integrated applications is wider, and `docs/local-development.md` is where it can be read: an
application outside the composition still gets a local environment, because the environment is what
makes the application startable and the composition is what makes two of them crossable.

**The promise made to the application repositories changes again.** ADR-0009 made it "the
authentication hook, the registration link, and a container recipe on the `federation` branch". For
an application outside the composition it is "the authentication hook, the registration link, a
local environment and a test suite with a workflow to run it" — no container recipe for the
composition, and a CI workflow instead. Both live on `federation` until ADR-0033's pull request, and
the net change in somebody else's repository is smaller than the composition's.

**`pnpm apps:up` does not bring up every integrated application**, and `scripts/apps-up.sh` checking
one it cannot start would be a false failure. An application outside the composition is absent from
`compose.apps.yaml`, from the local proxy's Caddyfile and from that script, and present in
`broker/realm/base.json` — which is the one asymmetry a reader of those files will trip over, so the
client's description in the realm says it.

**The client's redirect URI names an address the composition does not serve.** Every other client's
is a hostname under `.localhost` served by the proxy (ADR-0009, ADR-0012); this one is wherever that
application's local environment runs, and its staging hostnames. The Broker is configuration either
way (ADR-0001), and an installation that moves the application changes one declared value.

**On staging it is behind the same proxy as the composition.** Outside the composition means outside
its compose project, not outside the proxy. Every application outside it is placed the same way: the
compose file of its own `federation` branch, `deploy/compose.<app>.yaml` on top, a compose project of
its own, and a block in `deploy/Caddyfile.staging` that reaches it over the edge network at its own
hostnames. The next application follows that pattern. A departure from it is argued in the pull
request that integrates the application.

**It covers the Observatorio** (`issue #243`) unchanged, as ADR-0026 says it covers every later
application. What that application adds is its own: a `federation` branch cut from a deployed branch
rather than from `main`, and a different library's request shape at seam 1.
