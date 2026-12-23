# The end-to-end tests live in this repository

Tests that drive a real browser across the whole composition live here, not in the Brokered Apps'
repositories. They run against the composition of ADR-0009, and they exist for one assertion no
single application repository can make: **one sign-in, two applications, the same Person
Identifier**.

The Conformance Suite among them is also released, and every Brokered App outside the composition
runs it in its own CI (ADR-0031). It is written and kept here either way.

They are a deliverable, not an optional extra: what is built is going to be judged by somebody
clicking through it, and what somebody clicks through is worth having a machine click through first.

## Considered Options

- **One end-to-end harness per application repository.** Rejected: it would sit next to the code it
  exercises, which is the argument in its favour, but no single application's repository can host a
  claim that spans two applications, each harness would have to know how to bring up the Broker, and
  each is a second thing to maintain in a repository that is not ours.
- **Both layers, with an explicit split** — each application testing its own sign-in, this repository
  testing the crossing. Rejected on cost rather than on principle, with a team of two and a January
  deadline. This is where the design goes if the application-side layer ever earns its place.
- **No end-to-end tests, seam 1 only.** That was the previous decision, and it is the one being
  overturned.

## Consequences

**This repository now runs code it does not own.** A Brokered App's `federation` branch can move and
break a test here. That is accepted, and it is most of the value: a red test here is the earliest
signal that an integration has drifted.

**One of the two things the spec said could not be tested becomes testable.** The spec listed the
closed registration (ADR-0027) as unverifiable, because the Broker cannot see it. A browser can:
with the switch closed, the test asserts the application's own web front end offers no registration.
It runs here for the applications in the composition, and in its own CI for every other Brokered
App, as a part of the released Conformance Suite (ADR-0031). That each application attaches its
roles to the Person (ADR-0003) stays untested.

**Seam 1 does not shrink.** Every protocol assertion stays where it is cheaper and more precise — the
discovery document, the tokens, the error responses. The end-to-end seam asserts only what a person
can see: the pages, the redirects between applications, the absence of a second sign-in. A Person
Identifier is read where an application already exposes it, never from the Broker's database and
never from an application's.
