# The composition grows no further, and every other application is tested locally

The Brokered Composition grows no further. Every Brokered App outside it is tested in its own
repository, against its own local environment, on ADR-0019's terms. CitSciSort and the Observatorio
were the first two. Which applications it holds, and why those, is ADR-0030: **LostAtNight and
Geonity**.

This settles `issue #262`. It qualifies ADR-0009, which put every integrated application in the
composition, and ADR-0010, whose end-to-end tests cover only what the composition holds. ADR-0019
stops being one application's exemption and becomes the rule.

## Why

More applications are expected to join than the five taken on so far. Each one in the composition
costs a Dockerfile, a database, a seeded dataset, a proxy block, a stack in `compose.apps.yaml` and
migrate-and-seed steps in `scripts/apps-up.sh`. Bringing the composition up grows with every one,
and so does the build CI keeps green. At ten applications nobody starts it to try one sign-in.

What the composition exists to show is the crossing: one Person, several applications, no second
sign-in (ADR-0009). Two applications show it. A third shows it again.

`PR #379`, which put the Observatorio in, also showed a cost that does not scale with the stack
count: its repository is private, so every developer's `pnpm apps:up` and every CI run needed a
credential for it. Any application of ours that is private brings the same.

## What an application outside the composition gets

- **A client in `broker/realm/base.json`**, under the same refusals as the others. Seams 1 and 2
  cover it with nothing added (ADR-0019).
- **A local environment on its `federation` branch**, in `LOCAL-DEV.md`, listed in
  `docs/local-development.md`. Its redirect URI is the address that environment publishes, a port
  on localhost, declared in `.env`.
- **A Broker started from a checkout of this repository**, with `pnpm broker:up`, for its local
  environment. Its CI starts the Broker a Conformance Suite release publishes instead (ADR-0031).
- **Its own suite**, covering what it stores, verifies and refuses, and that its registration
  closes with its switch (ADR-0019, "What goes where").
- **A place on staging** (ADR-0023), started from the compose file its own repository already has
  rather than from `compose.apps.yaml`.

## Considered Options

- **Every integrated application in the composition**, as ADR-0009 reads and `issue #329` built for
  the Observatorio. Rejected: the cost grows with each application and the evidence does not.
- **A composition with a profile per application**, started on demand. Rejected: the Dockerfile,
  dataset, proxy block and build are paid for whether the profile is started or not.

## Consequences

**Staging shows every Brokered App, not just the composition's.** An application outside the composition is
containerised on its `federation` branch anyway, for its local environment. The staging deploy
checks it out and starts that compose file beside the composition, and the staging proxy routes its
hostname to it. Being on staging is not a reason to join the composition, and joining it is not the
way onto staging.

**A front end that builds to static files has no container recipe of its own.** It runs nowhere in
Docker on the application's side, so staging builds every one with `deploy/static-front-end.Dockerfile`,
which names no application.

**`compose.apps.yaml`, the proxy's Caddyfile and `scripts/checkout-apps.sh` name the composition's
applications.** Another one there is a change to ADR-0030, not to those files.

**What would change our mind:** one of the two leaves the project, so the crossing needs another
application to show it; or an outside application's integration drifts unnoticed until a person
signs in, although its CI runs the Conformance Suite (ADR-0031).
