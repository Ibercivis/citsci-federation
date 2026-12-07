# Signing out of an application ends the Broker session, and no other application's

Story 17 is met by one half of OpenID Connect logout:

1. **RP-initiated logout, at every Brokered App.** Signing out of a Brokered App ends the Broker
   session as well as the application's own. The next "Sign in with your Ibercivis account", at that
   application or any other, asks for credentials.
2. **Back-channel logout is not built.** Ending the Broker session does not end the session at the
   other applications the Person entered. Each keeps it until the Person signs out there, or until
   it expires.

Front-channel logout stays ruled out. It depends on cookies that browsers block across sites, so it
would work under `.localhost` and fail in production. Issue #157 rejected silent sign-in for the same
reason.

The measurements behind every point here are in
`docs/notes/2026-11-24-signing-out-across-the-brokered-apps.md`.

## Why half 1

Without it, the Broker session outlives every application's sign-out. Pressing "Sign in with your
Ibercivis account" again, at that application or any other, signs the next person straight in.

Half 1 changes nothing a Person sees at the moment of signing out. It shows only at the next
sign-in, as a request for credentials, which is what a Person expects after signing out.

## Why not half 2

A Person who signs out of one application and finds they are signed out of the others does not know
why. At first, a Person does not know the applications share one account. Each is a project they
joined on its own, so losing their session at a second one looks like a fault in that application.

Build half 2 when a Person can be expected to know that the applications share one account, so that
a sign-out reaching all of them is what they expect.

## What half 1 alone leaves open

An application the Person already entered stays signed in until its own credential ends. That is
10 hours from sign-in at LostAtNight, CitSciSort and the Observatorio (issue #370), and never at
Geonity and OpenRed, whose API tokens have no expiry (issue #394). On a shared computer, the next
person to open one of those two is signed in as the last one.

The application's own credential lifetime is the only bound on that.
`docs/agents/brokered-app-integration.md` holds the rule, under "The application's own sign-in
expires", and story 18 owns the lifetimes.

## A web sign-out leaves the Person's phone signed in

Signing out in a browser ends that browser's credential and its Broker session, and no phone app's
credential. A phone is the Person's own, not the shared computer story 17 is about, and ending its
session costs the Person a sign-in and protects nobody.

Geonity and OpenRed have phone apps. Geonity's `citsci-api` issued one API token per Person,
shared by the web app, the phone app and `geonity-admin`, so deleting it on a web sign-out signed
the phone out. Issue #388 makes it a token per sign-in, and a sign-out deletes only its own. It lands
before Geonity's half 1. The phone app's sign-out then reaches only the phone.

OpenRed does not meet this yet. Its phone app signs in with a password or Google and holds the one
DRF token per Person the web app holds, and the web sign-out already deleted that token before
story 17. So a web sign-out at OpenRed signs the phone out. A token per sign-in, as issue #388 built
at Geonity, is what would change it.

With one token per Person, OpenRed and CitSciSort each keep one ID token per Person, the latest
Ibercivis sign-in's (issue #359, issue #360). A sign-out in another browser, including one signed in
with a password or Google, hands the Broker that ID token. If that browser has its own Broker
session, the Broker asks before ending both. If not, it ends the other browser's session without
asking. Both end more sessions than the Person asked to, never fewer.

This is accepted. The sign-out has already deleted the token the other browser held, so that browser
is signed out of the application either way. An ID token per sign-in needs a token per sign-in
first.

## Half 1, the same at every application

- **The sign-out sends `id_token_hint`.** Without it, RP-Initiated Logout 1.0 §2 requires the
  provider to ask "Do you want to log out?". That requirement binds every provider, Keycloak
  included, so sending `client_id` alone is not an option.
- **The application keeps the raw ID token on its server, taken from its own callback.** No setting
  stores it: allauth's `SocialToken` has no field for one.
- **The browser still never holds a Broker token.** Where an API redeems the code, the API ends its
  own credential and answers the sign-out with the URL to visit. The web app follows that URL.
- **The post-logout redirect is the application's base URL.** `derive.ts` builds it from the
  `baseUrl` every Brokered App already declares. Every redirect URI is a callback, and a callback
  reached with no `code` is an error page.
- **The application ends its own credential first.** A Broker that cannot be reached never leaves
  the Person signed in at the application.

## Half 2, when it is built

The shape was measured and decided along with half 1. It holds until the condition above is met.

- **It follows one application at a time, each after its own half 1.** A client's
  `backchannel.logout.url` points at an endpoint, and the endpoint has to exist first.
- **Every Brokered App client declares `backchannel.logout.session.required`**, so every logout
  token carries `sid`. It is one default in `derive.ts`, and it is already there: it sends nothing
  until a client declares a URL.
- **A client declares `backchannel.logout.url` once its application's endpoint exists**, in the
  `brokeredApps` entry.
- **The logout token carries the Person Identifier in `sub`**, as every other token does (ADR-0002).
  `PR #279` builds it, and was closed unmerged: it lands with half 2. No application needs to know
  the bare Keycloak id that `sub` holds without it.
- **What an application ends follows from what it holds:**
  - **A credential per sign-in** (LostAtNight, Geonity's `citsci-api`, and the Observatorio, whose
    sessions are Django's): the application ends the one whose `sid` matches, and no other.
    LostAtNight indexes `sid` through `allauth.usersessions`, which allauth ships unused. The
    Observatorio has no allauth and keeps its own `sid → session_key` record.
  - **One API token per Person** (OpenRed, CitSciSort): the application deletes that Person's
    token, found by `sub`. This signs out every client holding the token, as the application's own
    sign-out already does. A narrower teardown needs a token per sign-in, and that is each
    application's model to change, not ours.
- **The endpoint verifies the logout token as Back-Channel Logout 1.0 §2.6 requires**: signature,
  issuer, audience, expiry, `events`, `sub` or `sid` present, and no `nonce`. It answers 200 or 400
  (§2.8), and reuses the verification the application's sign-in already has, minus the `nonce`.
- **It is best effort.** The Broker POSTs once and does not retry. The Person is never told that a
  POST failed: the note measured this, and §2.5 allows it. An application that is down at that
  moment keeps its session. Accept that rather than build retries; the application's credential
  lifetime bounds it, as above.

## Outside this record

- **Session lifetimes**, the realm's and each application's, belong to story 18. The note's finding
  goes there with them: the clock a Person meets first is the application's, so shortening the
  Broker's changes nothing a Person sees.
- **A phone app's own sign-out.** The Geonity phone app keeps it, and it deletes the phone's token.
  Nothing here asks it to end the Broker session held in the system browser.
- **Silent sign-in** stays rejected (issue #157). If it is reopened, no application ships it before
  its own half 1.

## Considered Options

- **Both halves: half 1 at every application, then half 2 one application at a time.** Not now: a
  Person signed out of applications they did not sign out of, before they know those applications
  share an account, is the confusion in "Why not half 2".
- **Both halves at one application before starting the next.** Rejected for the same reason, and
  because re-entry with no password is the larger risk, which half 1 everywhere closes sooner.
- **`client_id` instead of `id_token_hint`.** Rejected: the specification requires the
  confirmation page whenever the hint is missing.
- **A `sid → token` record at the applications with one API token per Person.** Rejected: it adds a
  model and a migration to two repositories and narrows nothing, because there is only one token
  to delete.
- **A web sign-out that deletes the one API token a Person's clients share.** Rejected: it signs
  the Person's phone out, which is not the shared computer story 17 protects. It cost no code at
  Geonity, and the token per sign-in it was weighed against costs one model and a migration in
  `citsci-api`.
- **Front-channel logout.** Rejected for the third-party cookies it depends on.

## Consequences

- The build is these tickets:
  - The realm: issue #354. It measured that the Broker accepts an expired `id_token_hint`, which
    half 1 depends on.
  - Half 1: LostAtNight issue #357, Geonity issue #358 after issue #388, OpenRed issue #359,
    CitSciSort issue #360, Observatorio issue #361.
  - The browser assertion: issue #362.
- **Half 2's tickets are closed as not planned**: LostAtNight issue #363, Geonity issue #364,
  OpenRed issue #365, CitSciSort issue #355, Observatorio issue #356. Each still holds its
  application's plan. Reopen them when half 2 is built.
- **Every sign-out path is hand-written, per application.** `django-allauth` has neither half as a
  relying party at any version the applications pin. ADR-0016's argument against hand-written
  protocol code does not apply: it weighs a rule of ours, and story 17 is a story the spec commits
  to. Each pull request still answers for its lines, as `docs/agents/brokered-app-integration.md`
  requires.
- **An application integrated from now on includes half 1 in its integration**, so the gap closed
  here does not reopen with each new application.
