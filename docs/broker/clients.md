# The clients of the Broker

## The Person Identifier: the user id, scoped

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

## Mappers on each client, not in a shared scope

Each client declares its own two Person Identifier mappers. A client scope
shared by every client would be tidier, but declaring any client scope in the
realm file makes Keycloak skip creating its built-in ones (`basic`, `email`,
`acr`, `web-origins`) — it logs a warning and carries on — so a shared scope
would mean declaring all of those by hand as well. Registering a Brokered App
is therefore three mappers in its client, beside its redirect URIs: the two
Person Identifier mappers and the audience below.

## An audience per client

Each client puts its own id in the `aud` of its access tokens. Keycloak
normally takes an access token's audience from the `roles` scope, which this
realm removes, and this version refuses to introspect a token for a client
that is not in its audience. Without the mapper, introspection answers
`active: false` to every token.

Because the audience is per client, a client is the audience of its own tokens
and of nobody else's: it can introspect what was issued to it, and learns
nothing about what was issued to another application.

## Two clients, one for each shape a Brokered App comes in

A public client for a single-page application, which cannot hold a secret, and
a confidential one for a server-rendered backend, which can. Both are
stand-ins, so both are in the testing layer: a `production` Broker registers
the applications below and nothing else. The redirect URIs are development
guesses, and the confidential one follows the callback shape django-allauth
serves, because the integrated applications are Django. The other clients in
the testing layer are not Brokered Apps: `misconfigured-client`,
`expiring-client`, `nameless-client` and `conformance-suite`.
`tests/clients.ts` says why each one exists.

## And one client per Brokered App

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

Geonity has a **second** one, `es.ibercivis.geonity:/oauth2redirect`, for its
mobile app (`issue #244`). It is a literal rather than a `${NAME}`, because a
custom scheme is the same string in every environment: what varies between
deployments is an address, and this is not one. The scheme is the application's
reversed domain and the flow is the web app's — the app receives the code, the
API redeems it — so the client is the one above, unchanged. ADR-0022 is why a
custom scheme rather than a verified HTTPS link.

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

## A base address on every client, so a Person can get back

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

## Signing out: the Broker session, and no other application's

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

## Code flow only, for every client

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

## Consent required on every client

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

## No `profile` client scope, and no `roles`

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
