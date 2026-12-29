# The Broker's OpenID provider

The Broker is Keycloak at a pinned version, behind the reverse proxy of `compose.yaml`. The
declaration in `realm/` is its whole configuration, except for who may sign in: `BROKER_OPEN_TO` in
the environment decides that. `Dockerfile` builds Keycloak and our extensions into one image. The
extensions are the Person Identifier mapper, the rules for a Verified Email, the terms of the sign-in
service, the mail sent when a password is set, and the checks that refuse an address which
`BROKER_OPEN_TO` does not list.

```sh
pnpm broker:up      # builds the image and starts the Broker
pnpm test           # drives the real protocol against it
pnpm broker:reset   # deletes the realm and applies it again from the declaration
pnpm broker:down    # stops the Broker and deletes the volume
```

Discovery is at `$BROKER_ISSUER/.well-known/openid-configuration`. `.env` declares `BROKER_ISSUER`.

`BROKER_MODE` in `.env` chooses one of three modes: `testing`, `production` or `demo` ("Two layers,
one realm", below). In `testing`, the realm declares one Person, who signs in with the username
`demo` and the password `demo-password`. The sign-in page of that mode also offers the Mock Identity
Sources. `mock-identity-source/mock.json` declares their Identities, and the password of each one is
`mock`. In `production` and `demo`, Google and GitHub are the only external Identity Sources.

The admin console is at `/admin` on the same origin (`admin` / `admin`). **Use it to look, not to
change.** No reviewer sees a change made there, and `pnpm broker:reset` deletes it. Make every
change in the declaration.

## Where each topic is explained

| File | What it explains | Open it when |
|---|---|---|
| [`docs/broker/clients.md`](../docs/broker/clients.md) | The clients, their tokens, addresses and sign-out, and the policies that every client obeys | You add or change a Brokered App, a redirect URI, a claim or a scope |
| [`docs/broker/verified-email.md`](../docs/broker/verified-email.md) | How a new Identity joins a Person, and what happens to an address that nobody affirmed | You change the first broker login flow or `verified-email/`, or raise the Keycloak version |
| [`docs/broker/registration.md`](../docs/broker/registration.md) | The terms of the sign-in service, the names, and the Local Credential | You change registration, recovery, the password policy, the terms or the user profile |
| [`docs/broker/open-to.md`](../docs/broker/open-to.md) | The setting that opens the Broker to the team only, or to everyone | You run a Broker in production, change who may sign in, or raise the Keycloak version |
| [`docs/broker/identity-sources.md`](../docs/broker/identity-sources.md) | Google, GitHub and the Mock Identity Sources | You add or change an Identity Source, or register its credentials |
| [`docs/broker/themes.md`](../docs/broker/themes.md) | The texts, the login theme, the email theme, and the mail sent when a password is set | You change what a page or a mail shows, or raise the Keycloak version |

`docs/mobile-sign-in.md` explains how a mobile app signs in.

## Two layers, one realm

`realm/base.json` is the Broker anywhere it runs. `realm/testing.json` is what exists only so that
we can test it. `BROKER_MODE` in `.env` chooses the layers: `testing` is the base and the testing
layer, and `production` and `demo` are the base alone. A Broker that serves real people runs
`production`.

On a Broker in `production` mode, CI runs only three of the test files: `tests/declaration.test.ts`,
`tests/stack.test.ts` and `tests/client-registration.test.ts`. Most of the others need the Mock
Identity Sources, which only `testing` has. These three test this compose stack, not a deployed
Broker: the registration cases sign in as the administrator that `compose.yaml` declares, and a
deployment refuses that password.

Keycloak imports one complete realm from one file, and cannot combine two. So `realm/derive.ts`
combines the layers during the image build, and writes the file that Keycloak imports. That file
exists only in the image, so nobody can edit it by hand. The same step adds the user profile from
`realm/user-profile.json` and the texts from `realm/texts/`.

**A layer only adds.** The testing layer may add entries to the lists of the base. It may not set a
value of the base, or declare an entry under a key that the base already uses. Otherwise the base
would mean something different in each mode. `derive.ts` refuses both. When a case needs a variant
of a base entry, it declares a new entry under its own key.

### Which layer an addition belongs in

Ask whether a real deployment would include it. These five kinds of entry belong in the testing
layer:

- **A credential that anybody can read here**, like the password of the `demo` Identity.
- **An Identity Source that vouches for nobody**, like the Mock Identity Sources.
- **A client that exists to be refused**, like `misconfigured-client`.
- **A client whose tokens no application could use**, like `expiring-client`, whose tokens expire a
  few seconds after the Broker issues them.
- **A stand-in for a Brokered App**, like `brokered-app-public`. Its callback is an invented
  development address. A stand-in is a complete client and not an entry of `brokeredApps`, because
  the stand-ins are of different types, and an entry gives every client the same settings. A real
  Brokered App is an entry of `brokeredApps` in the base (`docs/broker/clients.md`, "And one client
  per Brokered App").

Everything else belongs in the base, even if we added it *for* a case. For example, we added the
first broker login flow together with the tests for ADR-0004. It is in the base because every
Identity Source uses it to join a Person.

If an entry in the base refers to an entry in the testing layer, one of them is in the wrong layer.
The `production` job in CI finds this, because there the base has to start on its own.

## The realm is applied from the declaration, and from nowhere else

`--import-realm` applies the realm in the image only when the database does not have that realm yet.
So to change this Broker, edit `realm/` and run `pnpm broker:reset`, which deletes the volume,
builds the image and applies the realm again. Nothing here configures the realm through the Admin
API. `tests/administrator.ts` is the only caller of that API, and it acts as an administrator: it
writes to a Person, and reads what Keycloak adds to the realm on import.

An edit to the declaration does **not** reach a stack that is already running, and neither does a
change of `BROKER_MODE`. Both need a reset. `tests/declaration.test.ts` and `tests/stack.test.ts`
fail on a Broker that needs one. A Broker with data worth keeping will need a way to migrate its
realm, and we do not have one yet.

**We rejected applying the file again at every start.** Keycloak can import with `--override`, which
replaces the whole realm at each restart. The Persons are in the realm, so each restart would delete
every Person who had signed in. The same human would then come back with a *different* Person
Identifier, and ADR-0002 promises that this never happens. With our design, only a command that
somebody types deletes the realm.

## Why the realm looks the way it does

The realm is JSON, and JSON has no comments. So the reasons are in the files of the index above, and
the cases in `tests/` show the behaviour.

### Development credentials in the file

Every credential in the realm is a development constant on purpose, because people delete this stack
and create it again. The realm only names a real secret. `.env.example` lists those names with no
values, and `.env.local`, which git ignores, gives the values. `tests/referenced-secrets.test.ts`
fails when a tracked file gives a value to one of those names.
