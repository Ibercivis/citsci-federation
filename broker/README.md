# The Broker's OpenID provider

Keycloak at a pinned version, behind the reverse proxy that `compose.yaml`
puts in front of it. The declaration in `realm/` is its whole configuration.
`Dockerfile` builds Keycloak and our extensions into one image. The
extensions are the Person Identifier mapper, the Verified Email rules, the
sign-in service's terms and the mail sent when a password is set.

```sh
pnpm broker:up      # docker compose up -d --wait --build
pnpm test           # drives the real protocol against it
pnpm broker:reset   # throws the realm away and applies it again from the declaration
pnpm broker:down    # and removes the volume
```

Discovery: `$BROKER_ISSUER/.well-known/openid-configuration`, where
`BROKER_ISSUER` is declared in `.env` and nowhere else (ADR-0002). The
hostname means the same thing to a browser and to a container on the compose
network, and `.env` says why.


In `testing`, the one Identity the realm declares is `demo` / `demo-password`,
and its sign-in page also offers the Mock Identity Sources, whose Identities are
declared in `mock-identity-source/mock.json` (password `mock`). In `production`
and `demo` there are neither: Google and GitHub are the only Identity Sources.

Admin console: under the same origin, at `/admin` (`admin` / `admin`) — **for
looking, not for changing.** A change made there is configuration no reviewer
can see, and `pnpm broker:reset` throws it away. Anything that needs to change
belongs in the declaration.

## Two layers, one realm

`realm/base.json` is the Broker anywhere it runs. `realm/testing.json` is
what exists only so that it can be tested. `BROKER_MODE` in `.env` picks one of
three Brokers, and which services each starts beside the realm is `.env`'s to
say: `testing` is the base plus the testing layer, and `production` and `demo`
are the base alone. Anything meant to be deployed runs `production`.

In `production` and `demo`, `tests/declaration.test.ts`, `tests/stack.test.ts`
and `tests/client-registration.test.ts` are the only test files that mean
anything. They mean it of this compose stack, not of a deployed Broker: the
registration cases read the realm as the bootstrap administrator compose
declares, `admin` / `admin`, and a deployment refuses that sign-in before any
policy is checked.
The rest of the suite signs Identities in through the Mock Identity Sources,
which only `testing` has.

Keycloak imports one complete realm per file and cannot layer two, so
`realm/derive.ts` does it inside the image build and writes the one file
Keycloak imports. That file exists only in the image, so nobody can edit it by
hand. The same step turns `realm/user-profile.json` into the realm's user
profile, and the files in `realm/texts/` into its `localizationTexts`.

**A layer only adds.** The testing layer may append entries to the base's lists.
It may not set a value of the base, nor declare an entry under a key the base
already uses: either would make the base mean something different depending on
the mode, and `derive.ts` refuses both. A case that needs a variant of a base
entry declares a new one beside it under its own key, the way
`mock-identity-source-affirming-a` and `mock-identity-source-affirming-b` sit
beside `mock-identity-source`.

### Which layer an addition belongs in

Ask whether a real deployment would ship it. Five kinds of thing never
should, and they are the testing layer:

- **A credential anybody can read here**, like the `demo` Identity's password.
- **An Identity Source that vouches for nobody**, like the Mock Identity
  Sources, which say whatever `mock-identity-source/mock.json` tells them to.
- **A client registered so that it can be refused**, like
  `misconfigured-client`.
- **A client whose tokens no application could live with**, like
  `expiring-client`, whose tokens expire seconds after they are issued so a
  case can hold an expired one.
- **A client standing in for a Brokered App**, like `brokered-app-public` and
  `brokered-app-confidential`: its callback is a development guess. A real
  Brokered App is declared in the base instead, as an entry of `brokeredApps`
  carrying its env-var prefix, its name, its description, its base address and
  its exact HTTPS callback, and once its application serves one, its
  back-channel logout URL, and a logo if it has one; `realm/derive.ts` writes
  the client from those,
  and refuses an entry missing one of the first five, or whose prefix another
  entry or a client block already makes into a client id. A stand-in stays a
  client block, because the stand-ins are different shapes and share none of
  what that entry assumes.

Everything else is base, including what was added *for* a case and that the
Broker needs anyway. The first broker login flow arrived with the tests for
ADR-0004, and it is base because it is how every Identity Source joins a
Person.

An entry in the base that refers to an entry in the testing layer is a sign
that one of them is in the wrong layer: the `production` CI job is where that
shows, because the base has to start on its own.

## The realm is applied from the declaration, and from nowhere else

`--import-realm` applies the realm the image carries when the realm is not yet
in the database. That is what makes the declaration reproducible rather than
merely versioned: the way to change this Broker is to edit `realm/` and run
`pnpm broker:reset`, which drops the volume, rebuilds the image and applies it
again from scratch. Nothing in this repository configures the realm through the
Admin API, so the declaration is the whole configuration, and the image built
from this directory the whole of the code. The one caller, `tests/administrator.ts`,
stands in for an administrator: it writes to a Person, and reads what Keycloak
adds to the realm on import.

An edit to the declaration does **not** reach a stack that is already up, and
neither does a change of `BROKER_MODE`. A `reset` is how either lands. Seam 2
fails on a Broker that has not had one: left in another mode, built from an
earlier declaration, or holding a realm an earlier container imported. A
Broker holding state worth keeping will need a migration path that does not
exist yet.

**Re-applying the file on every start was considered and rejected.** Keycloak
can be told to import with `--override`, which would make "applied at
start-up" literally true. It would also replace the realm wholesale on every
restart, and the realm is where Persons live: every Person who had signed in
would be deleted, and a Person Identifier that came back after a restart
would be a *different* one for the same human. ADR-0002 promises that a
Person Identifier is never reassigned and never recycled, so an import
strategy that recycles them is not available. Import-if-absent plus an
explicit `reset` keeps the promise and puts the destructive step behind a
command somebody has to type.

## Why the realm looks the way it does

The realm is JSON and JSON carries no comments, so the reasons live here. The
ones worth trusting are the cases in `tests/`, which demonstrate the behaviour
rather than reading the declaration back.

That is also why the earlier effort's `realm-config.test.ts` was not carried
over. It read this declaration back and asserted its shape. Almost everything
it asserted is shown at seam 1 instead, by driving the Broker the way a
Brokered App does, and the three prohibitions it existed to guard — no
protocol mappers, no user attributes in the provider, no Admin API — no longer
apply (`docs/specs/spec-shared-identification.md`, "Reuse from the earlier
effort").

### Development credentials in the file

Every credential here is a development constant on purpose. This stack is
meant to be destroyed and recreated, and a secret worth protecting has no
business being reproducible from a file in a public repository. Real secrets
are referenced, never declared: the realm names them, `.env.example` lists
them with no values, and `.env.local`, which git ignores, values them.
`tests/referenced-secrets.test.ts` fails when a referenced name is valued in
any tracked file.
