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

### The Person Identifier: the user id, scoped

Every Person is known to every Brokered App as `<uuid>@ibercivis.es`, in `sub`
and in `voperson_id`, in the ID token, the access token, userinfo and
introspection (ADR-0002).

The UUID is Keycloak's own user id. Keycloak mints it at random when a Person
is created, whichever way they arrive, keeps it, and never hands it to anyone
else, which is exactly what the identifier has to be. So nothing is minted and
nothing is stored for it: the `oidc-person-identifier-mapper` in
`person-identifier/` adds the scope to the user id, and that is all it does. A
way of arriving added later — a new Identity Source, registration — gets an
identifier without having to remember to make one.

The scope is configuration, `person.identifier.scope` on each mapper. A mapper
declared without one refuses to issue the token, because a bare UUID is the
shape ADR-0002 rejects and nothing downstream could tell it was wrong. The
mapper runs after Keycloak's own subject mapper, so the `sub` it writes is the
one that leaves.

**Keycloak accepts a realm that names a mapper it does not have, and says
nothing.** The tokens then go out with the bare user id. The cases in
`tests/person-identifier.test.ts` are what notice, and they say so.

### Mappers on each client, not in a shared scope

Each client declares its own two Person Identifier mappers. A client scope
shared by every client would be tidier, but declaring any client scope in the
realm file makes Keycloak skip creating its built-in ones (`basic`, `email`,
`acr`, `web-origins`) — it logs a warning and carries on — so a shared scope
would mean declaring all of those by hand as well. Registering a Brokered App
is therefore three mappers in its client, beside its redirect URIs: the two
Person Identifier mappers and the audience below.

### An audience per client

Each client puts its own id in the `aud` of its access tokens. Keycloak
normally takes an access token's audience from the `roles` scope, which this
realm removes, and this version refuses to introspect a token for a client
that is not in its audience. Without the mapper, introspection answers
`active: false` to every token.

Because the audience is per client, a client is the audience of its own tokens
and of nobody else's: it can introspect what was issued to it, and learns
nothing about what was issued to another application.

### Two clients, one for each shape a Brokered App comes in

A public client for a single-page application, which cannot hold a secret, and
a confidential one for a server-rendered backend, which can. Both are
stand-ins, so both are in the testing layer: a `production` Broker registers
the applications below and nothing else. The redirect URIs are development
guesses, and the confidential one follows the callback shape django-allauth
serves, because the integrated applications are Django. The other clients in
the testing layer are not Brokered Apps: `misconfigured-client`,
`expiring-client`, `nameless-client` and `conformance-suite`.
`tests/clients.ts` says why each one exists.

### And one client per Brokered App

One per application that has been integrated; which those are is `.env`'s
business, not this one's. Each one's id, secret and address are read from `.env`
and substituted into the realm by the import, so the Broker and the application
are told the same three values from one declaration. The application reads them
as configuration (ADR-0002) and holds none of them in its code.

**Declared once, as the five values that differ.** These clients are identical
but for the env-var prefix the three values above are read under, the `name` and
the `description` the consent screen shows, the `baseUrl` a Person is sent back
to, and the `redirectUris`. So the base declares each application as an entry of
`brokeredApps` carrying those five, and `realm/derive.ts` assembles the client:
confidential, code flow with PKCE, consent required, the two Person Identifier
mappers, an audience of its own, and the sign-out settings below. An entry may
declare a sixth value, `backchannelLogoutUrl`, once its application serves that
endpoint. Until it does, the Broker sends that application no sign-out. An
entry may also declare a `logo`: the name of an SVG or PNG file in
`realm/logos/`. `realm/derive.ts` writes the file into the `logoUri` attribute
as a `data:` URI. A URL would not do. The theme serves its files under a path
that changes with every Keycloak version, and a logo from the application's own
origin would be an image from another origin. The sign-in page shows the logo
beside the name of the application.
Integrating an application is one entry here,
three names in `.env`, and the same three names again in the Broker's
`environment:` in `compose.yaml`, in the lists of `deploy/deploy.sh` and in
`deploy/env.staging.example`. `tests/referenced-secrets.test.ts` checks `.env`,
and `tests/deploy-names.test.ts` the other three, naming any line that is missing.

The description, the base address and the redirect URIs are **verbatim**, never
composed from the prefix. What is below is why none of them follows from it, and
a template that assumed any would be wrong about an application already
registered.

**Not one per application `compose.apps.yaml` brings up.** Two of the five are
in the Brokered Composition, and it takes no more (ADR-0009). OpenRed,
CitSciSort and the Observatorio are registered here, absent from that file and
from the proxy, and tested in their own repositories against their own local
environments (ADR-0029). So the clients here are the longer list, and that is the one
asymmetry a reader of those two files meets.

**They are in the base layer**, not in the testing one. A stand-in exists for
the tests and stops existing in `production`; these are the applications
themselves, and a Broker that did not know them would have nothing to broker
for. What is development-only about them is the value of each `${NAME}`, which
is `.env`'s business and not the realm's.

**Each redirect URI is the one its integration settled on**, and three have
landed (`issue #30`, `issue #31`, `issue #94`), so none of those is a
development guess like the stand-ins above. CitSciSort's (`issue #242`) is the
fourth.

LostAtNight's is the one page django-allauth serves its callback at,
`<LOSTATNIGHT_BASE_URL>/accounts/oidc/ibercivis/login/callback/`, and the
process that receives the code redeems it. `ibercivis` is the provider id
LostAtNight's settings register; renaming it there breaks the sign-in until the
realm is changed too. **No redirect URI here is a pattern.** RFC 9700 §2.1
requires exact matching, and a wildcard lets a code land on any page under the
prefix and leak from there through an open redirect or a `Referer`
(`issue #454`). A case in `tests/hardening.test.ts` holds every Brokered App to
it.

The Observatorio's (`issue #326`) is one page on its own address,
`<OBSERVATORIO_BASE_URL>/oauth2/complete/ibercivis/`, and it is the only one
here that no library of ours chose the shape of: it is the path
`social_django.urls` serves, under the prefix that application's own URLconf
includes it at. Server-rendered like LostAtNight, so the site that receives the
code is the one that redeems it. As at LostAtNight, the **trailing slash is part
of it**, because a redirect URI is matched as the string it is while Django
would have redirected to the slashed form.

Geonity's, OpenRed's and CitSciSort's are one page each, and on their **web
app's** address rather than their API's:
`<GEONITY_WEB_BASE_URL>/auth/ibercivis/callback`,
`<OPENRED_WEB_BASE_URL>/auth/ibercivis/callback` and
`<CITSCISORT_WEB_BASE_URL>/auth/ibercivis/callback`. The web app starts the code
flow and receives the code, and the API redeems it with the secret. So the
client is confidential, and the browser carries PKCE.

OpenRed's and CitSciSort's addresses are **ports on the machine**, not hostnames
under `.localhost` like every other one here. Nothing in this composition serves
them, so there is no proxy block to put them behind; `.env` says what they are
instead.

Geonity and OpenRed each have a **second** one, for their mobile app:
`es.ibercivis.geonity:/oauth2redirect` (`issue #244`) and
`es.ibercivis.openred:/oauth2redirect`. Each is a literal and not a `${NAME}`,
because a custom scheme is the same string in every environment. "The split flow
of a mobile app", below, says how the app uses it.

Geonity has a **third** one, `<GEONITY_ADMIN_BASE_URL>/auth/ibercivis/callback`,
for its admin panel (`issue #464`). The admin panel is a second front end on its
own address, and its flow is the web app's. So the client is the same one. When
Geonity accepts only an Ibercivis account, this page is the only way a staff
member signs in to the admin panel.

**Three places name that page**: here, the compose file that passes the
application its configuration, and the front end that serves it. Deriving it
inside the API instead would move the copy rather than remove it — the path
would then be declared twice within one application. Nothing asserts the three
agree, and a disagreement arrives as `invalid_redirect_uri` on the walk
through; a case that compared them is worth writing the day that costs somebody
an hour. For OpenRed and CitSciSort there are two places, because no compose
file of the composition starts them.

An unset name survives the import as the literal `${NAME}`, so a client whose
secret is that string is the signature of a missing variable rather than of a
mistake in this file. `compose.yaml` passes every one of these values, and
fails to start if `.env` does not declare one of them.

### The split flow of a mobile app

A mobile app starts the code flow in the system browser, with PKCE, and receives
the code at its custom scheme. It sends the code and the PKCE verifier to the
application's API. The API redeems the code with the client secret, and answers
with a token of its own. So neither the secret nor the Broker's tokens reach the
phone. Any app on the phone can claim the same custom scheme. ADR-0022 says why we
use one, and not a verified HTTPS link, and which gap that leaves open.

The mobile app uses the client of the web app, with one more redirect URI, and
that client is confidential. The backend decides this, not the phone: if an
application had no API to redeem the code, its app would need a public client
with PKCE.

The scheme is a domain that Ibercivis has, reversed. It is not the identifier of
the app in the store, which for Geonity on iOS is `com.ibercivis.geonity`.

### What a verified link would need

Verified links (Android App Links, iOS Universal Links) are the planned
replacement for the custom scheme (ADR-0022). Using the callback page of the web
app as the redirect URI of the mobile app needs the same things:

- Two files on each production domain, tied to the keys that sign the app. A
  phone stores the link between the domain and the app. So if somebody signs the
  app with another key, sign-in stops working on the phones that stored the old
  link.
- A domain with TLS to serve the files from. A local environment has none.
- On iOS, a version whose `ASWebAuthenticationSession` accepts an `https`
  callback. This is reported to arrive in iOS 17.4.

### A base address on every client, so a Person can get back

`baseUrl` is the only place Keycloak's pages find the way back to an
application. `error.ftl` has no other source at all, and `info.ftl` falls
through to it whenever the page is reached in a browser the dialogue was never
in: the mailed token is bound to the authentication session by cookie, and
without it there is no client session for `actionUri` to come from. A client
without one strands whoever registers in one browser and confirms the address
in another — complete at the Broker, unknown to the application that sent them
(`issue #257`).

So every client declares one, the stand-ins and `misconfigured-client`
included. What that last one is careless about is the flows it enables, and the
way back is owed to every client the Broker registers.
`tests/way-back.test.ts` walks them all.

### Signing out: the Broker session, and no other application's

ADR-0025 splits sign-out in two halves, and builds only the first:

1. **Half 1, at every application.** Signing out of an application ends its own
   session and the Broker session. Every other application the Person entered
   stays signed in.
2. **Half 2 is not built.** It would have the Broker POST a logout token to
   every application the Person entered, and each end its own session. The
   Broker POSTs only to an application whose entry declares a
   `backchannelLogoutUrl`, and no entry declares one.

`derive.ts` writes these settings on every Brokered App's client:

- **Half 1: `post.logout.redirect.uris` is the `baseUrl`, verbatim, and nothing
  else.** Keycloak's default admits the redirect URIs instead, and every one of
  them is a callback that shows an error without a `code`. Keycloak compares the
  two as strings, so the application sends the `${NAME}` value it was given and
  adds no trailing slash.
- **Half 2: `backchannel.logout.url` is the entry's `backchannelLogoutUrl`**, and
  is absent when the entry declares none. An application declares one only
  once half 2 is built and its endpoint exists. It is the one address in an entry that
  the Broker calls rather than the browser, so it is what the Broker's container
  can reach, which is not the `baseUrl`. Locally the browser's `localhost`
  addresses do not lead out of that container. On staging, an application
  started from its own compose file sits outside the composition's network.
  Declare it as a `${NAME}` each environment fills, as `baseUrl` is.
- **Half 2: `backchannel.logout.session.required` is `true`** on every client.
  It sends nothing by itself. It only decides that a logout token, once one is
  sent, carries `sid`, so the application ends the one session it was sent for.

Front-channel logout stays off: it needs third-party cookies.

`tests/sign-out.test.ts` holds what the applications build on: an expired
`id_token_hint` still skips the confirmation page, and a hint from another of
the Person's Broker sessions ends that session, the phone's included.

### Code flow only, for every client

One client policy holds every client in the realm to the code flow, whatever
its own settings say: PKCE with S256 and nothing else, and no response type
that hands a token to the browser in a URL. A setting has to be remembered on
every client registered from now on; a policy does not.

A second policy requires a `nonce`, and applies to **public clients only** —
its condition is `client-access-type`. A nonce binds an ID token to the sign-in
that asked for it, which is worth having where a browser can see that token and
is nothing a confidential client can use, since it fetches its own tokens over
a channel no browser is on. ADR-0016 has the argument: no release of
`django-allauth` sends a nonce for OpenID Connect, so requiring one of every
client refuses every Django Brokered App. The condition reads the type of the
client on each request. So if a confidential client becomes public, the Broker
starts to refuse its requests that have no nonce. That is correct, and not a
regression.

The PKCE setting on each client stays anyway. The realm's discovery document
advertises `plain` in `code_challenge_methods_supported` and that list cannot
be trimmed, so discovery is not evidence of what this Broker allows; the cases
in `tests/hardening.test.ts` that drive a flow and get turned away are.

### Consent required on every client

`consentRequired: true` is what puts a page in front of a Person naming the
application that is asking. It is on the stand-ins, on the two applications
of the composition and on the testing fixture alike: the spec requires it of
every client, and a client registered without it is the one place that rule
could be lost. A grant is remembered per application, so they see
it once per application rather than once per session.

Measured against this pinned version: a client that does **not** require
consent ignores a `prompt=consent` request and sends the Person straight back
to the application with no page at all. That is what makes `prompt=consent`
usable as evidence in `tests/consent.test.ts` — the page appearing means this
client requires consent, rather than meaning the parameter was honoured.

### The sign-in service's terms, once per version

The Broker shows a Person the terms of the sign-in service, and the information
Art. 13 GDPR requires, once, when it creates them
(`docs/specs/spec-cutover.md`, "What a Person sees"). Keycloak's own
`TERMS_AND_CONDITIONS` records when they were accepted but not which terms, and
never asks again. So the action is ours, `citsci-sign-in-terms` in
`sign-in-terms/`. It asks every Person who holds no acceptance of the version
the realm declares, which is every Person on their first sign-in, whichever way
they were created.

- **The version is in `realm/base.json`**, as the action's `config.version`,
  **and the wording is in the `signInTerms*` files of `realm/texts/`**.
  **Changing the wording means changing the version**, or Persons who accepted
  the old wording are recorded as accepting the new one. Changing the version
  asks every Person again at their next sign-in.
- **Accepting records** `signInTermsVersion` and `signInTermsAcceptedAt` on the
  Person. The user profile declares both readable by an administrator and
  editable by nobody, so the Person never sees them and no form can change
  them.
- **Terms, never consent.** Nothing on the page or in the record is named
  consent. The grant screen that follows is Keycloak's consent, and a separate
  thing ("Consent required on every client", above).
- **Declining** records no acceptance, and the application receives
  `access_denied`. The Person already exists by then: Keycloak creates them
  before any required action runs. The action stays pending, so the next
  sign-in asks again.
- **Its priority is after the address and the password.** A registration
  confirms its address and chooses its password first, so the mail goes out
  at the same point it always did.
- **Its accept button is `accept-terms`, not `accept`.** `accept` belongs to the
  grant screen, and the test drivers tell the two pages apart by that name.

`tests/sign-in-terms.test.ts` holds all of it.

### No `profile` client scope, and no `roles`

Keycloak assigns `profile` to every new client, and that scope's mappers put
`name`, `given_name`, `family_name` and `preferred_username` in the ID token.
Those are **Profile**, which is not the Broker's to hold or hand out. So no
client is assigned the scope, as a default or as an option it could ask for.
python-social-auth asks for `openid profile email` by default, so the
Observatorio narrows the scope in its own backend, and the realm does not grant
`profile` to suit that default.

`roles` is gone for the same kind of reason: authorisation belongs to the
Person on the applications' side of the frontier (ADR-0003), so the Broker has
no roles to hand out and no token of its own carries one.

That is about tokens, and not about Keycloak's own roles, which is why the
`demo` Identity holds `default-roles-citsci` — the composite Keycloak gives
every user of a realm so that they can read their own account. Every Person the
Broker creates from an Identity Source is given it without being asked; only a
user *declared* in a realm file is not, because the import takes the
representation literally and adds nothing to it. Without it the account console
at `/realms/citsci/account` refuses its own API, after a sign-in that worked,
and says "Something went wrong" — which is a fixture that behaves unlike every
Person the Broker makes. None of it crosses the frontier: no client is assigned
the `roles` scope, which is what the paragraph above is about.

The same literalness is why that Identity's `id` is declared rather than left
to the import. Keycloak honours a declared one, so the Person Identifier the
`demo` Identity carries is a value in the file instead of a fresh uuid every
time the realm is applied — and an account at a Brokered App that stored it
still resolves to the same Person after the realm is imported again. It
generalises to nothing else: every Person the Broker creates from an Identity
Source has its id minted, and the identifier of one of those survives only as
long as the Broker's database does (`issue #332`).

`email` stays. The email address belongs to the **Identity** — it is how a
Person proves who they are, not something they declare about themselves — and
it is the one key that decides whether a new Identity belongs to an existing
Person (ADR-0004).

### `VERIFY_PROFILE` disabled

Keycloak will not let a Person finish signing in until their first and last
name are filled, because it assumes it owns their Profile. It does not, so the
required action is disabled rather than the Identity being given a name.

### Names are optional

Keycloak's default user profile requires a first and a last name, and stops a
Person arriving through an Identity Source for the first time on a page asking
for them. A name is **Profile**, so the user profile is declared with both
attributes optional. They are kept rather than removed: whether the Broker
should hold a name a source sends at all is a question for the first source
that sends one (#28).

It is declared in `realm/user-profile.json`, not in `realm/base.json`. The
realm format has no field of its own for a user profile, only a `components`
entry whose value is the whole profile as one escaped JSON string, which nobody
can review. So the profile is kept readable in a file of its own, and
`realm/derive.ts` makes the `components` entry from it. If the profile ever
stops being applied, the cases in `tests/mock-identity-source.test.ts` notice:
they stop on "Update Account Information".

### The texts of the pages and the mails

Each text the realm gives Keycloak is a file of its own,
`realm/texts/<locale>/<key>.html` for HTML and `<key>.txt` for the rest. The
key is the name of the Keycloak message that the text replaces, or of a message
that our theme or our extension shows. `realm/derive.ts` refuses a
`localizationTexts` in `base.json`: there, a mail would be one JSON string with
every quote escaped, and nobody can review a mail that way.

- **A newline in a file is part of the text**, except the last one. The text
  part of a mail shows each newline.
- **The texts are not in the theme's `messages_en.properties`.** The texts of
  the mails and of the sign-in pages would then be in two places.

### The Local Credential

An email address and a password the Broker holds itself (ADR-0005). The address
is the username, and it counts for nothing until it is confirmed by mail. All
of it is base: a deployment ships it.

**Every required action the realm uses is named in it.** Importing a
`requiredActions` list replaces Keycloak's defaults, so an action left out does
not exist. Without `VERIFY_EMAIL`, an unconfirmed registration signed straight
in — measured.

**The password is chosen after the address is confirmed.** With `verifyEmail`
on, this version's registration form asks for the address and an optional name,
and the link in the mail leads to `UPDATE_PASSWORD`. So until the mailbox
answers, there is no credential at all. `VERIFY_EMAIL` has the lower priority so
that it comes first. The registration step's `always_set_password_on_register_form` would
put the password back on the form; leave it off, or an unconfirmed
registration holds a password.

**The policy is `length(12)` and nothing else.** No composition rules, no
expiry. The import validates the realm's own users against it, which is why
`demo`'s password is long.

**Recovery at an address nobody confirmed asks for the confirmation first.** A
registration that nobody confirmed still has its address, so a Person can ask to
recover a password that they never set. The recovery link does not confirm the
address. Keycloak mails the address again, and only the link in that mail leads
to the password form. So the Person gets three mails: registration, recovery and
confirmation. We refused to confirm the address on the recovery link. That link
proves the same mailbox, but it needs a step of our own in Keycloak's recovery
flow, which we would have to maintain at each upgrade, to save one mail. We would
look at this again if the extra mail causes real support work, or if Keycloak
starts to confirm the address on that link.

**A Person who arrived through an Identity Source adds a password with "Forgot
password?".** They type the address that the Broker has for them, follow the link
in the mail and choose a password. If they are signed in, they can use "Set up
password" in the Account Console, which asks for their session and not for their
mailbox. Their Person Identifier and their Identities stay the same. Registration
refuses them, because their address is already a username. A Person with no
address can use neither path: their source is their only way in until they
confirm an address. The texts of the recovery pages and of the mail fit a first
password as well as a changed one.

ADR-0005 accepts that a mailbox is enough for this. We refused three ways to
prevent it:

- **`reset-password` on `CONDITIONAL`.** The mail link then signs in a Person who
  has no password, with no page, and writes nothing. The same mailbox is still
  enough. Also, the Admin Console cannot show that requirement, so saving the
  flow there would lose it.
- **`resetPasswordAllowed: false`.** It applies to the whole realm, so the Persons
  who have a Local Credential would lose recovery too.
- **A condition or a required action of our own.** It is Java and a copy of the
  recovery flow to maintain at each upgrade, and a mailbox could still do the
  same.

We would look at this again if Keycloak starts to treat a first password
differently from a changed one. The measurements are in
`docs/notes/2026-11-23-adding-a-local-credential-to-a-brokered-person.md`,
`docs/notes/2026-11-24-what-would-turn-off-adding-a-local-credential.md` and
`docs/notes/2026-11-25-a-conditional-reset-password-turns-recovery-into-a-mail-link-sign-in.md`.

**An address changes only once the new one is confirmed.** That is the
`update-email` feature, which `Dockerfile` turns on and says why, with its
`UPDATE_EMAIL` action. The console's button sends the
Person to `kc_action=UPDATE_EMAIL`, and without the feature there is no such
page. Writing `email` straight into the account API is refused for another
reason: the address is the username, and `editUsernameAllowed` is off. Leave it
off. What else that API can and cannot do is in
`docs/notes/2026-11-18-account-rest-api-credential-operations.md`.

The base names its mail server as `${SMTP_HOST}` and `${SMTP_PORT}`. In
`testing` and `demo` they point at the mail catcher `compose.yaml` runs, whose
inbox is at `MAIL_BASE_URL` in `.env`.

### The first broker login flow, and the three rules in it

The first time somebody arrives from an Identity Source, the Broker either
creates a Person for them or decides they are a Person it already knows. It
decides that by email address, and it asks them nothing (ADR-0004). The
built-in flow asks them to confirm the link instead, which is why this realm
declares a flow of its own.

All three read one question — did the source this Identity came from affirm the
address now in the flow? — from the same place in `verified-email/`. **Now in**
carries the review page: an address typed over the one that arrived was
affirmed by nobody, whatever the source said about the one it sent
(issue #182). The first holds the join back until the address itself answers.
The second withholds the **address**, on the path where there is nobody to
join. The third reads it beside a second question the condition cannot answer —
did the Person **already holding** the address affirm it, which is the verdict
the Broker stored on them — and where the two differ it moves the address
rather than joining anybody to them.

```text
citsci first broker login
  idp-review-profile                                REQUIRED
  citsci create a Person, or join one               REQUIRED
    idp-create-user-if-unique                       ALTERNATIVE
    citsci join the Person holding this address     ALTERNATIVE
      citsci confirm an unverified address by mail  CONDITIONAL
        citsci-condition-unverified-email           REQUIRED
        citsci-confirm-address-by-mail              REQUIRED
      citsci-free-an-unaffirmed-address             REQUIRED
      idp-auto-link                                 REQUIRED
  citsci withhold an unverified address             CONDITIONAL
    citsci-condition-unverified-email               REQUIRED
    citsci-withhold-unverified-email                REQUIRED
```

`realm/base.json` declares that as a flat list of flows joined by `flowAlias`
and ordered by `priority`, so the block above is a reconstruction. It is not a
hand-drawn one: `renderFlowTree` in `realm/flows.ts` makes it, and a case in
`tests/realm-derivation.test.ts` fails when the two disagree, with the render
on one side of the diff.

**The risk this flow exists to handle.** `idp-auto-link`, the authenticator
that performs the join, compares the address and nothing else. It never checks
whether the arriving source said it had verified that address. On its own it
therefore gives away an account: register somewhere that never checks
addresses, using somebody else's, and wait for its owner to arrive (issue #75).

So a conditional subflow sits **ahead** of `idp-auto-link`: a condition of ours
from `verified-email/`, and the mail behind it. Unverified address, no join
until the mail the Broker sends to the address that Person holds is answered —
and whoever answers it holds the address, which is all ADR-0004 asks of a join.

Five things about that shape are decisions rather than taste:

- **The condition is ours because none of Keycloak's can do it.** The only one
  that could name such a flag reads a user's attributes, and at this point in
  the flow there is no user yet. The measurements, and the two routes that were
  refused, are in
  `docs/notes/conditional-subflow-and-brokered-email-verified.md`.
- **Ahead of the join, not after it.** Nothing is written to
  `federated_identity` until the flow finishes, so an arrival that never
  answers the mail leaves no trace at all. Holding it back afterwards would
  mean undoing a decision already taken.
- **The mail behind the condition rather than in the built-in flow's own
  slot.** There it is reached by every duplicate address, verified or not, so
  it would put a mail in front of the silent join ADR-0004 is about. Behind the
  condition it is reached only by the arrivals that would otherwise be given
  away.
- **The mail is `citsci-confirm-address-by-mail`, ours, and it is
  Keycloak's `idp-email-verification` with one branch taken out.** That one
  declines to mail an address **changed** on the review page and reports
  `attempted()`; the built-in flow has a re-authentication alternative to
  absorb that, and a subflow holding a condition and one authenticator has
  nothing. The sign-in died on "Invalid username or password" instead
  (issue #182). It also owns the click, which the section below is about.
- **Bound on the realm, not on each source.** `firstBrokerLoginFlow` is what
  every Identity Source uses, and no source names a flow of its own, so one
  added later cannot miss this rule by nobody remembering to attach it.

**The Person who has the address pays for this mail.** Each unverified arrival at
their address sends them one that they did not ask for. Keycloak limits a resend
inside one sign-in, and nothing limits the rest.

Everything else is the built-in flow's shape, `idp-review-profile` included:
the only step that decides differently is the join. Declaring these flows does
not cost the realm its built-in ones — the note says what that was measured
against.

### The rule on the join path's other side: the Person holding the address

The condition above asks what the **arrival's** source affirmed. The Person it
would be joined to can hold an address nobody affirmed either, and the Broker's
own registration is how: it creates the Person at the typed address before the
mail is answered, so a registration nobody confirmed absorbs the genuine
holder's verified arrival — stopped on "verify your email", carrying an
abandoned `UPDATE_PASSWORD` they never asked for (`issue #148`).

`citsci-free-an-unaffirmed-address` is what answers it: the address goes to the
arrival whose source affirmed it, the Person who held it is asked for another
one, and the flow restarts from its first execution so that Keycloak creates
the arrival's Person itself. Refusing the arrival would lock the real owner out
(ADR-0004). Two Persons at one address are not possible, because the realm signs
in with the address.

Two things about the **declaration** are decisions rather than taste:

- **An authenticator rather than a conditional subflow.** The decision needs
  two facts read together, and a condition answers with one bit. No condition
  of ours can be negated from the realm either: none of them is configurable.
- **Behind the mail subflow rather than ahead of it.** The position is the whole
  of what keeps it off the arrivals that subflow owns, which reach it with the
  click already behind them — and the authenticator says what it would cost to
  act on one of those.

**What that subflow's own arrivals need is done inside it, and the tree above
cannot show it.** They join the same abandoned registration on the click, so
`citsci-confirm-address-by-mail` affirms the address there and clears every
action pending on the Person (`issue #316`). There is no execution to read it
off — the authenticator that sends the mail is the one that sees it answered —
so what holds it up is `tests/verified-email-join.test.ts` and nothing static.

- **Why every pending action goes.** In this realm, a Person at an address nobody
  affirmed is a registration that nobody finished. Nobody who can still arrive
  asked for its pending actions. If they stayed, whoever answered the mail would
  have to confirm the same address again, and then choose a password for a
  registration that somebody else abandoned.
- **What would change this rule**: an administrator who writes an unaffirmed
  address on a Person whose pending actions matter.
- **The address does not move to these arrivals.** The flow would restart, and the
  rule below would take the address off them, because their source did not affirm
  it. Somebody who had just proved a mailbox would be asked for another address.

### The rule on the create path: no Person keeps an address nobody affirmed

The rule above guards the join, and the same takeover works by arriving
**first**, on a path that never reaches `idp-auto-link`. Somebody takes the
address of another person at a source that affirms nothing, and the Broker
creates a Person there. When the real owner arrives with that address verified,
Keycloak joins them to that Person, because it matches on the address alone.

What the realm does about it: a second conditional subflow at the **end** of
the flow, the same condition, and `citsci-withhold-unverified-email` from
`verified-email/` behind it. The address comes off the Person who was just
created, and Keycloak's `UPDATE_EMAIL` asks them for one it confirms by mail
itself.

**At the end of the flow rather than inside the create path**, because
`idp-create-user-if-unique` has to stay `ALTERNATIVE` beside the join subflow:
there is nowhere inside the create path to put it. So the rule runs after the
decision and reads which way it went — which is also why it only ever reaches
a Person this flow has just made.

**`registrationEmailAsUsername` stays on**, so the address is taken off the
Person and not left unwritten: Keycloak takes the username from the address, and
creates nobody without one. Until the Person confirms an address, their username
is their user id. With the setting off, Keycloak could create a Person
with no address, but we refused that (`issue #156`):

- Registration would still create a Person at an address nobody confirmed.
- The username would come from the source. Keycloak also joins on the username,
  and sends no mail first.
- Registration would ask for a username, which ADR-0005 rules out.

We would look at this again if Keycloak confirms an address before it creates the
user.

The authenticator says why it asks for `UPDATE_EMAIL` and not `VERIFY_EMAIL`.
`docs/notes/2026-11-20-withholding-an-unaffirmed-address.md` has the
measurements, and two results of this rule: a Person whose source affirms no
address is asked for one twice, and an arrival that never answers the mail does
not create a second Person when it comes back.

### Outside the flow: no session outlives an affirmed address

The three rules above guard authentication flows, and a refresh enters none.
An administrator's write can leave a signed-in Person holding an address
nobody affirmed, and their next refresh would hand it on with
`email_verified: false` (`issue #255`). Once the session ends, userinfo and
introspection refuse its access token too.

`citsci-end-sessions-of-an-unaffirmed-address`, from `verified-email/`, is an
admin event listener that ends every session of such a Person. Three things
about it are decisions:

- **Declared in the realm's `eventsListeners`, not global.** A global listener
  needs no declaration, and that is the reason against it: the declaration is
  the whole configuration. `jboss-logging` is listed beside it because the list
  replaces Keycloak's default rather than adding to it.
- **Base, not testing.** A real deployment has administrators.
- **A removal that fails undoes the write.** Keycloak calls the listener in the
  transaction of the admin request, after the write, whether or not the realm
  stores admin events. So a write that rolls back takes the removal with it.
  Keycloak only logs what a listener throws, and commits the write anyway. So
  the listener marks the transaction rollback-only, and the write is undone.
  That rollback is silent, and nobody has checked what the administrator sees.

`tests/verified-email-join.test.ts` holds both what it ends and what it leaves
alone.

### The launch sources: Google and GitHub

Both are in the base, because a real deployment ships them. A source added
later decides its own `trustEmail` (ADR-0004).

- **Both have `trustEmail` on.** Google sends `email_verified`. GitHub sends
  no such claim: what it says about an address is the `verified` field of its
  `/user/emails` list, which Keycloak's GitHub provider never reads. So GitHub
  runs through a provider of ours (below), and on our condition an address
  GitHub did not verify is mailed before it joins anybody or becomes a Person.
- **GitHub's `providerId` is `github`, the stock one, and ours is what answers
  to it.** The login theme draws GitHub's mark only for that id, and reads the
  id rather than the alias, so an id of our own cost the button its mark —
  which act 2 of `docs/demo-script.md` presses in front of people
  (`issue #225`). Nothing lighter reaches the mark: `social-providers.ftl`
  switches on a hardcoded list of stock ids and writes `default.svg` for
  anything else, so there is no file to drop in, and `displayIconClasses`
  swaps the whole button for a span `keycloak.v2` loads no icon font for. The
  one route left is a login theme of our own, maintained against every move of
  the Keycloak pin, for one icon: refused, and the id moved
  instead.
- **Their credentials are `${NAME:not-configured}`.** The value comes from
  outside the repository (`.env.example` names them). A name nobody valued
  would otherwise be imported as the literal `${NAME}`. The default makes the
  request a Person is sent with say `client_id=not-configured`, and Google or
  GitHub refuses it on their own page. The buttons stay, so a stack without
  credentials is still the declared one. The default applies only to a name
  that is unset: `NAME=` with nothing after it is set to the empty string,
  and that source's button fails at the Broker. So `.env.example` names
  them commented out.
- **Each source's callback is `${BROKER_ISSUER}/broker/<alias>/endpoint`.** That
  is the redirect URI registered with Google and GitHub, so renaming an alias
  breaks every sign-in through it until the registration follows. Locally,
  Google's is `https://broker.localtest.me:8443/realms/citsci/broker/google/endpoint`:
  Google refuses `.localhost` and plain HTTP for any other host, which is why
  the Broker is served where it is (`issue #239`).
- **Only the address is asked for**: `openid email` from Google, and
  `user:email` from GitHub. Keycloak's default for Google adds `profile`, and
  names are optional here.
- **PKCE on Google, not on GitHub.** Nothing here has shown GitHub accepting it.
  A real sign-in that does is the reason to turn it on.

### GitHub through a provider of ours

The condition reads `email_verified` from what the source sent, and GitHub
sends none. Keycloak's GitHub provider takes the primary address from GitHub's
`/user/emails` list and never reads the `verified` field beside it. With
`trustEmail` on, that leaves the condition finding no verdict, so every GitHub
arrival counts as unaffirmed. And Keycloak would store whatever Person it
creates as verified, whatever GitHub had said.

`verified-email/`'s provider is the stock one with GitHub's `verified` put into
the brokered context as `email_verified`, and read back on the create path as
the OpenID provider reads the claim. Both paths then rest on what GitHub said,
and whatever cannot be established counts as unverified.

It registers under the stock id, `github`, so the button keeps GitHub's mark.
Which of the two factories then answers to that id is settled rather than
raced, and `docs/notes/2026-11-25-two-provider-factories-under-one-id.md` holds
the rule and the measurements. Keycloak reports the collision at debug level and
nowhere else, so nothing announces a build that resolved it the other way: one
case in `tests/github-source.test.ts` fails against the stock provider, and that
is the whole guard.

What the id rules out is the stock provider itself. Every realm in this image
that declares `github` gets ours, including one somebody adds later, and no id
is left to ask for Keycloak's by. A realm that wants GitHub's `verified`
unread has to come off this image.

### The Mock Identity Source

A test Identity Source this repository runs itself (`mock-identity-source/`), so
that what a source says about an address can be decided by hand: per Identity,
and separately for the ID token and for userinfo. Every registration is in the
testing layer. Each is declared with a display name that says it is not for
launch, because that name is what a Person reads on the sign-in page.

**Six of them, over one server.** `federated_identity` holds one link per
source per Person, so a second Identity from the *same* source is refused by
the schema — and ADR-0004 is entirely about what happens when a Person's
second Identity arrives. One source cannot stage either half of it.

- **`mock-identity-source` affirms nothing**: `trustEmail` off, which is how a
  source arrives whose word on an address the Broker has not been told to trust.
  Everything through it is unverified, whatever its claims say.
- **`mock-identity-source-affirming-a` and `mock-identity-source-affirming-b`
  affirm addresses**: `trustEmail` on. Two, so that one Person can hold an
  Identity from each — which is what both halves of the join need, the silent
  one and the one that waits for the mail. `trustEmail` is set per source and
  never on the realm (ADR-0004).
- **`mock-identity-source-affirming-named` affirms addresses and asks for
  `profile`**: the only one that does, so an Identity can carry a name in its ID
  token. A and B ask for `openid email`, which is all issue #28 asks Google for,
  so the cases built on them see what a launch source sends.
- **`mock-identity-source-sending-no-address` is asked for `openid` alone**: so
  it releases neither the address nor a verdict about one, and an Identity
  arriving through it reaches `idp-review-profile` with the one required field
  empty. That is the page issue #182 reports, and nothing else in the
  declaration reaches it with no address at all. `trustEmail` is on, so a case
  through it cannot pass merely because the Broker distrusts the source.
- **`mock-identity-source-github` imitates GitHub**, at
  `${MOCK_IDENTITY_SOURCE_ISSUER}/github`, through the same provider with
  `trustEmail` on, as `github` is in the base. The same one on purpose: it is
  what carries what those cases prove onto the launch button, which no test can
  sign in through. `derive.ts` refuses a realm that splits the two, because
  nothing further on would: two working sources import, and the cases stay
  green while the button serves stock Keycloak again. It is not an OpenID source:
  what it says about an address is the `verified` field of its `/user/emails`
  list (`mock-identity-source/README.md`).
- **Userinfo is on**, because the reported advisory this source exists to
  stage is about the address being read from userinfo. On is enough: Keycloak
  calls it on every sign-in that returns an access token, names or not
  (`docs/notes/2026-11-23-trust-email-and-userinfo.md`).
- **Its endpoints are `${MOCK_IDENTITY_SOURCE_ISSUER}/…`**, written in by the
  image build, so the address is declared once, in `.env`, and a testing build
  without it fails.

### Development credentials in the file

Every credential here is a development constant on purpose. This stack is
meant to be destroyed and recreated, and a secret worth protecting has no
business being reproducible from a file in a public repository. Real secrets
are referenced, never declared: the realm names them, `.env.example` lists
them with no values, and `.env.local`, which git ignores, values them.
`tests/referenced-secrets.test.ts` fails when a referenced name is valued in
any tracked file.

## The login theme

The realm's `loginTheme` is `ibercivis`, in `theme/ibercivis/login/`. It gives
the Broker's pages the look of the Cuenta ibercivis design. The values it uses
are in the "Design values" section of issue #551.

- **It replaces one template, `login.ftl`, and only restyles the others.**
  The theme inherits `keycloak.v2`, and `css/ibercivis.css` restyles the
  markup of that theme. Keycloak can change a template in any release, so a
  replaced template must be compared with the new one at every Keycloak
  upgrade. The tests also find fields and buttons by the ids and classes of
  `keycloak.v2`. So replace a template only when the design needs markup that
  CSS cannot add. `login.ftl` is replaced for the sign-in page: the name and
  logo of the Brokered App in the title, the line "Sign in with your ibercivis
  account", and the headline on the panel. The comment at the top of the file
  names the Keycloak version that it copies.
- **The fonts and images are in the theme.** No page of the Broker loads a
  font, a stylesheet or an image from a third party. `tests/theme.test.ts`
  fails when a stylesheet or an image of the sign-in page comes from another
  origin.
- **There is no dark mode**, because the design has no dark version. Without
  `darkMode=false`, `keycloak.v2` turns dark when the system of the Person
  prefers dark.

A running stack shows the theme only after a reset, because Keycloak imports
the realm that names the theme only into an empty database. Each stack has its
own database. Reset the Broker alone with `pnpm broker:reset`, and the Brokered
Composition with `pnpm apps:reset`. A reset deletes all the data of its stack.
To work on the CSS, mount `theme/ibercivis` into a Keycloak started with
`start-dev`, which caches no theme, so a reload shows each edit.

## The email theme

The realm's `emailTheme` is `ibercivis`, in `theme/ibercivis/email/`. It gives
the Broker's mails the look of the Cuenta ibercivis design.

- **It replaces one template, `html/template.ftl`.** Keycloak renders every
  HTML mail of the `base` email theme inside the `emailLayout` macro of that
  file. The template of each mail stays Keycloak's, and its words are the
  realm's `localizationTexts`. Compare this file with Keycloak's at every
  Keycloak upgrade. A mail whose words the realm does not set, for example
  the mail that confirms a new address, gets the card around Keycloak's words.
- **What the whole mail needs goes in the layout, not in the words.** The
  realm's HTML for a mail passes through `kcSanitize`, which keeps `class`
  and simple inline styles but drops `display` and `role`. So the layout
  contains the `<style>` block, the card and the preheader.
- **Each style is also inline.** Some mail programs drop the `<style>` block.
  So the button is a table cell with its padding on the cell, not a link
  shown as a block.
- **The preheader is the message `preheader.<template>`**, for example
  `preheader.email-verification`. The preheader is the line a mail program
  shows after the subject.
- **The logo is a PNG in `email/resources/img/`.** Gmail and Outlook do not
  show SVG. The mail links the PNG on the Broker's origin, through
  `url.resourcesUrl`, so the mail loads nothing from a third party. A mail
  program that blocks images shows the `alt` text.
- **The mails load no font.** Gmail and Outlook ignore `@font-face`, so a
  font that the Broker serves would reach only some readers. The others see
  Helvetica or Arial.

`tests/mail-theme.test.ts` reads the mails in the mail catcher.

### The mail sent when a password is set

`citsci-password-notice`, in `password-notice/`, is an event listener. It
sends a mail to the Person each time they set a password, except the first
password of a registration. The realm declares it in `eventsListeners`, as it
declares `citsci-end-sessions-of-an-unaffirmed-address`. Its words are the
realm's `eventUpdateCredential*` texts.

- **It is ours, not Keycloak's `email` listener.** That listener sends two
  mails for each change, and one for the first password of a registration.
  `docs/notes/2026-12-21-a-notice-when-a-password-changes.md` gives the
  reasons and the other options.
- **It skips a Person who has the `UPDATE_PASSWORD` required action.** The
  registration, an administrator's temporary password, and an administrator
  who adds the action by hand put that action on the Person. Keycloak removes
  the action only after it saves the password. So a Person who has the action
  gets no mail. This is on purpose for a change that an administrator forces,
  even when the new password replaces a real one. A password expiry in the
  policy would add the action too, and then send no mail.
- **A Person who signed in through an Identity Source and adds a password
  gets the mail.** For that Person the password is new, not changed. The mail
  states only that the account has a new password, so it fits both cases.
- **It sends only to a verified address.** It sends after the transaction
  commits, as Keycloak's own listener does, so a change that fails sends
  nothing.

`tests/local-credential.test.ts` counts the mails. `tests/mail-theme.test.ts`
compares the mail with the design.
