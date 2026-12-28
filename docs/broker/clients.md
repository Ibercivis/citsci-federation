# The clients of the Broker

A client is the record of one application in the realm. This file gives the reasons for what each
client declares, and for the policies that apply to all of them. `realm/` and `person-identifier/`
are in `broker/`.

## The Person Identifier: the user id, scoped

Every Brokered App receives the Person Identifier as `<uuid>@ibercivis.es`, in `sub` and in
`voperson_id`. Both are in the ID token, the access token, userinfo and introspection (ADR-0002).

The UUID is Keycloak's own user id. Keycloak creates it at random with the Person, keeps it, and
never gives it to another Person. So we create and store nothing: the
`oidc-person-identifier-mapper`, in `person-identifier/`, only adds the scope to the user id. A new
way to arrive, such as a new Identity Source, gets a Person Identifier with no extra work.

`person.identifier.scope` on each mapper is the scope. A mapper without it refuses to issue the
token, because ADR-0002 rejects a bare UUID and no application could notice the mistake. The mapper
runs after Keycloak's own subject mapper, so its `sub` is the one in the token.

**Keycloak accepts a realm that names a mapper it does not have, and reports nothing.** The tokens
then contain the bare user id. Only the cases in `tests/person-identifier.test.ts` notice.

## Mappers on each client, not in a shared scope

Each client declares its own two Person Identifier mappers. One client scope for all of them would
be shorter. But if the realm file declares any client scope, Keycloak does not create its built-in
ones (`basic`, `email`, `acr`, `web-origins`), and only logs a warning. We would then have to
declare all of those by hand.

## An audience per client

Each client puts its own id in the `aud` of its access tokens, with a third mapper. Keycloak
normally takes the audience from the `roles` scope, which this realm assigns to no client. This
version of Keycloak answers `active: false` when a client introspects a token and is not in its
audience. So without the mapper, introspection refuses every token.

A client is in the audience of its own tokens only. So it can introspect the tokens that the Broker
issued to it, and learns nothing about the tokens of another application.

## Two clients, one for each shape a Brokered App comes in

The testing layer has two stand-ins. `brokered-app-public` is a public client, for a single-page
application, which cannot keep a secret. `brokered-app-confidential` is a confidential client, for
an application with a server that can keep one. The callback that the tests use for it has the shape
that `django-allauth` serves, because the integrated applications are Django. `tests/clients.ts`
says why each of the other clients of the testing layer exists.

## And one client per Brokered App

Each integrated application has one client. The base declares it as an entry of `brokeredApps`, with
only the values that differ between applications. `realm/derive.ts` writes the rest of the client,
and refuses an entry that is not complete:

- **`prefix`**: the start of the names in `.env` that give the client id and the secret. The realm
  import puts those values in the realm, and the application reads the same ones as its own
  configuration (ADR-0002).
- **`name`** and **`description`**. The grant screen shows the name ("Consent required on every
  client", below).
- **`baseUrl`**: where a Person goes back to ("A base address on every client", below).
- **`redirectUris`** ("The redirect URIs", below).
- **`backchannelLogoutUrl`**, optional ("Signing out", below).
- **`logo`**, optional: the name of an SVG or PNG file in `realm/logos/`. The sign-in page shows it
  beside the name of the application. `derive.ts` writes the file into the client as a `data:` URI.
  We rejected a URL. The path of a file in the theme changes with every Keycloak version, and a logo
  from the application's own origin would be an image from another origin.

`derive.ts` never builds the description, the base address or the redirect URIs from the prefix.
They do not follow from it, as the table of redirect URIs shows.

**Integrating an application is one entry here and three names in `.env`.** The three names are its
address, its client id and its secret. Write the same names in the `environment:` of the Broker in
`compose.yaml`, in the lists of `deploy/deploy.sh`, and in `deploy/env.staging.example`.
`tests/referenced-secrets.test.ts` and `tests/deploy-names.test.ts` name each line that is missing.

**An unset name survives the import as the literal `${NAME}`.** So if the secret of a client is that
string, a variable is missing, and the realm file is correct. `compose.yaml` does not start if
`.env` does not declare one of these names.

**They are in the base layer**, because they are the applications themselves and not stand-ins for
the tests. So every mode needs their values. Only the values are for development.

**`compose.apps.yaml` does not start all of them.** OpenRed, CitSciSort and the Observatorio have a
client here, but they are not in that file or behind the proxy (ADR-0009). Each one is tested in its
own repository (ADR-0029).

### The redirect URIs

**No redirect URI here is a pattern.** RFC 9700 §2.1 requires an exact match. With a wildcard, the
Broker could send a code to any page under the prefix, and an open redirect or a `Referer` on that
page could then leak it (`issue #454`). A case in `tests/hardening.test.ts` checks every Brokered
App.

| Application | Redirect URI | What decides the path |
|---|---|---|
| LostAtNight | `<LOSTATNIGHT_BASE_URL>/accounts/oidc/ibercivis/login/callback/` | `django-allauth`. `ibercivis` is the provider id in the settings of LostAtNight |
| Observatorio | `<OBSERVATORIO_BASE_URL>/oauth2/complete/ibercivis/` | `social_django.urls`, under the prefix in the URLconf of that application |
| Geonity, OpenRed and CitSciSort | `<…_WEB_BASE_URL>/auth/ibercivis/callback` | The web app of each one |
| The admin panel of Geonity | `<GEONITY_ADMIN_BASE_URL>/auth/ibercivis/callback` | The admin panel, a second front end on its own address |
| The mobile apps of Geonity and OpenRed | A custom scheme (`docs/mobile-sign-in.md`, "The custom scheme") | The mobile app |

- **The trailing slash of the first two is part of the address.** Keycloak compares strings,
  although Django would redirect to the address with the slash.
- **At Geonity, OpenRed and CitSciSort, the address is the web app's and not the API's.** The web
  app starts the code flow and receives the code, and the API redeems it with the secret. So the
  client is confidential, and the browser sends the PKCE challenge.
- **When Geonity accepts only an Ibercivis account, a staff member can sign in to the admin panel
  only through its own address** (`issue #464`).
- **A custom scheme is a literal and not a `${NAME}`**, because it is the same string in every
  environment.
- **If somebody renames one of these pages in the application, the sign-in stops working** until the
  realm changes too. For Geonity, three places name the page: the realm, the compose file and the
  front end. For OpenRed and CitSciSort there are two, because no compose file here starts them.
  Geonity's API could build the address itself, but then the path would still be in two places in
  that application. No test compares the copies. A difference appears as `invalid_redirect_uri` when
  somebody signs in by hand. Write that test if a difference ever costs somebody an hour.

## Two clients for a Candidate not yet integrated

An application that has no client in the base yet can still run the Conformance Suite in its own
CI. It signs in through one of two generic candidate clients in the testing layer:
`candidate-confidential` for an application with a server, and `candidate-public` for an
application in the browser alone. A Broker for `production` or `demo` does not have them, and no
real Person ever signs in through them. The secret of `candidate-confidential` is a development
constant in the realm file for that reason.

- **Each one has the settings of a Brokered App's client**, so the suite cannot pass an
  application that the production Broker refuses. `tests/candidate-clients.test.ts` compares every
  setting with every Brokered App's client. It accepts a difference only in what names one
  application: its id, name, addresses, secret and logo. Then it checks that each of those names
  the candidate itself: its own sign-out address, its own audience, and a secret only on the
  confidential client. The public client may also differ in
  being public, and in its web origins. A browser application redeems its code from its own
  origin. So `candidate-public` has `webOrigins: ["+"]`, which Keycloak reads as the origin of its
  redirect URI and of no other address.
- **The candidate gives its addresses when it runs the suite**, in
  `CONFORMANCE_CANDIDATE_BASE_URL` and `CONFORMANCE_CANDIDATE_REDIRECT_URI`. Both clients read the
  same two names, because one run checks one candidate. Keycloak puts them in the realm on import.
  Unset, each one has a default on the loopback, which nothing serves. The Action also gives both
  names to the application's `start` script, so that the workflow writes each address once.
- **Both addresses are exact, like a Brokered App's** ("No redirect URI here is a pattern", above).
  The base address is also the address that sign-out returns to, and there Keycloak reads `*`, `+`
  and `##` as more than one address. Before any case runs, the runner refuses a value that is not
  one `http` or `https` address, and a run that gives only one of the two. It also refuses:
  - **a value that is empty or has a space at either end.** Keycloak uses a name that is set as it
    is, so an empty value replaces the default, and a space stays in the address.
  - **a loopback address with no port**, such as `http://localhost/callback`. Keycloak accepts that
    path on every port of the loopback. `:80` counts as no port, because it is the default.
  - **any `#`.** A redirect URI has no fragment (RFC 6749, section 3.1.2), and Keycloak would
    register even a `#` with nothing after it.
- **They have no back-channel sign-out address.** Keycloak cannot leave out an attribute that a
  placeholder sets. A candidate that needs that endpoint checked waits for its own client.
- **They are not the suite's own client** (ADR-0029). A candidate signs in through one of them and
  crosses to `conformance-suite`. If the two were one client, nothing would be crossed.

When the application is integrated, it gets its own client in the base, and runs the suite through
that client from then on.

## A base address on every client, so a Person can get back

The pages of Keycloak find the way back to an application only in `baseUrl`. `error.ftl` has no
other source. `info.ftl` uses it when the Person opens the link of a mail in a browser where the
sign-in did not start, because a cookie ties that link to the browser of the sign-in. Suppose that a
Person registers in one browser and confirms the address in another. If the client has no `baseUrl`,
that Person has finished at the Broker, but has no link back to the application (`issue #257`).

So every client declares one, including the stand-ins and `misconfigured-client`.
`tests/way-back.test.ts` checks them all.

## Signing out: the Broker session, and no other application's

ADR-0025 divides sign-out in two halves, and we build only half 1. `derive.ts` writes these settings
on the client of every Brokered App:

- **Half 1: `post.logout.redirect.uris` is exactly the `baseUrl`.** By default, Keycloak accepts the
  redirect URIs instead, and each of those is a callback that shows an error when it gets no `code`.
  Keycloak compares strings. So the application sends the value that it was given, and adds no
  trailing slash.
- **Half 2: `backchannel.logout.url` is the `backchannelLogoutUrl` of the entry**, if the entry
  declares one. The Broker sends a logout token only to an application that declares it. So an entry
  declares it only when half 2 is built and the application serves the endpoint. The Broker's
  container calls this address, not the browser. So it cannot be the `baseUrl`: that container
  cannot reach the `localhost` addresses of the browser, and on staging an application started from
  its own compose file is outside the network of the composition. Declare it as a `${NAME}` that
  each environment fills.
- **Half 2: `backchannel.logout.session.required` is `true`.** It sends nothing by itself. It makes
  a logout token include `sid`, so that the application ends only that session.

Front-channel logout stays off (ADR-0025). It would work under `.localhost` and fail in production,
because browsers block the third-party cookies that it needs.

The applications depend on two more behaviours, and `tests/sign-out.test.ts` checks both. An expired
`id_token_hint` still skips the confirmation page. A hint from another Broker session of the same
Person ends that other session, for example the one on the phone.

## Code flow only, for every client

One client policy limits every client to the code flow with PKCE and S256, whatever the settings of
the client say. No response type can put a token in a URL. We use a policy because somebody would
have to remember a setting on every new client.

A second policy requires a `nonce` from **public clients only** (ADR-0016 gives the reason). The
policy reads the type of the client on each request. So if a confidential client becomes public, the
Broker starts to refuse its requests that have no nonce. That is correct, and not a regression.

Each client also has its own PKCE setting. The discovery document announces `plain` in
`code_challenge_methods_supported`, and nobody can remove it from that list. So discovery does not
show what this Broker accepts. The refused requests in `tests/hardening.test.ts` do.

## Consent required on every client

`consentRequired: true` shows a Person the grant screen: a page that names the application that
asks. The spec requires it of every client. A grant is remembered per application, so the Person
sees the page once for each application, and not once for each session.

In this version, a client that does **not** require consent ignores `prompt=consent`: the Person
goes straight back to the application and sees no page. So in `tests/consent.test.ts`, the page is
evidence that the client requires consent, and not only that Keycloak obeyed the parameter.

## No `profile` client scope, and no `roles`

Keycloak assigns `profile` to every new client. Its mappers put `name`, `given_name`, `family_name`
and `preferred_username` in the ID token. That is **Profile**, and the Broker does not give it out.
So no client has the scope, as a default or as an option. `python-social-auth` asks for `openid
profile email` by default. So the Observatorio asks for less in its own backend, and the realm does
not grant `profile` for it.

No client has `roles` either, because the Broker emits no role (ADR-0003).

`email` stays. The address belongs to the **Identity**, not to the Profile, and it decides whether a
new Identity belongs to an existing Person (ADR-0004).

### What the realm declares for `demo`

The realm import adds nothing to a user that the realm file declares. So the realm file gives the
Person `demo` two things that every other Person gets from the Broker:

- **The role `default-roles-citsci`**, which lets a Person read their own data in the Account
  Console. Without it, `/realms/citsci/account` shows "Something went wrong" after a correct
  sign-in. The role never reaches an application, because no client has the `roles` scope.
- **An `id`**, so that the Person Identifier of `demo` stays the same after a reset, and an account
  at a Brokered App that stored it still finds the same Person. The Broker creates the id of every
  other Person, and that id exists only as long as the Broker's database (`issue #332`).
