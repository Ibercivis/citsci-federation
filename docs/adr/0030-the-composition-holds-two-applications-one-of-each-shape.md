# The composition holds two applications, one of each shape

The Brokered Composition holds **LostAtNight and Geonity**. OpenRed leaves it and becomes a Brokered
App outside the composition on ADR-0019's terms, as CitSciSort and the Observatorio are.

This replaces the count in ADR-0026, which put three applications in the composition. The rest of
that record stands: the composition grows no further, and every other Brokered App is tested in its
own repository.

## Why

A Broker change breaks a Brokered App through the shape of its sign-in, not through what the
application does. Two shapes are in use, and each application kept in the composition is one:

- **LostAtNight**: server-rendered, a confidential client, the Person read from `userinfo`.
- **Geonity**: a browser front end with a public PKCE client whose code the API redeems, and a
  mobile app in the split flow (ADR-0007, ADR-0022).

OpenRed is Geonity's shape again: a React front end, a django-allauth API and a Flutter client. Its
mobile case asserted what Geonity's already asserts, and its web sign-in through the Broker was
walked by hand, so it added no evidence about the crossing. It was also the costliest of the three
to build: a database image with an extension compiled for it, and a webpack dev server whose
install and caches cost `issue #267` and `issue #284`.

Two applications are enough to cross. ADR-0029 has the Conformance Suite cross to a client of its
own, so the suite no longer needs a third application either.

## What OpenRed keeps

- **Its client** in `broker/realm/base.json`, with redirect URIs at the addresses its local
  environment serves (ports on localhost, in `.env`) and at staging's.
- **Its local environment**, on its `federation` branch.
- **Its own sign-in tests**, run by the workflow on that branch.
- **Its place on staging**, started from its own compose file with `deploy/compose.openred.yaml` on
  top, the way CitSciSort and the Observatorio are.

Its API's side of the sign-in, the mobile callback included, is in those tests. That its web front
end offers its registration only while the switch is open never was: it was walked by hand in the
composition, and is walked by hand on staging until OpenRed runs the Conformance Suite in its own
CI (`issue #490`). The pull request that moved it out names who walks it.

## Considered Options

- **Keep three.** Rejected: OpenRed's tests repeat Geonity's, and its build is paid for by every
  `pnpm apps:up` and every CI run that starts the composition.
- **Keep OpenRed and drop Geonity.** Rejected: the same shape, at a higher cost.
- **One application.** Rejected: the Conformance Suite crosses to a client of its own (ADR-0029),
  but the crossing people walk by hand needs two real applications, and the server-rendered shape
  and the browser shape break in different ways.

## What would change our mind

A Broker change that breaks OpenRed while LostAtNight and Geonity still pass, recorded in a dated
note. That would be a third shape, and the composition would need an application that has it.
