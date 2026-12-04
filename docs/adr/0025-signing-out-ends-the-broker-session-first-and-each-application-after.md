# Signing out ends the Broker session first, and each application's after

Story 17 is met by both halves of OpenID Connect logout, built in order:

1. **RP-initiated logout.** Signing out of a Brokered App ends the Broker session as well as the
   application's own. It is built at every Brokered App before half 2 is built at any.
2. **Back-channel logout.** Ending the Broker session ends the session at every application the
   Person entered from it. It follows one application at a time, each after its own half 1.

Front-channel logout stays ruled out. It depends on cookies that browsers block across sites, so it
would work under `.localhost` and fail in production. Issue #157 rejected silent sign-in for the same
reason.

The measurements behind every point here are in
`docs/notes/2026-11-24-signing-out-across-the-brokered-apps.md`.

## Why half 1 goes first, everywhere

Without it, the Broker session outlives every application's sign-out. Pressing "Sign in with your
Ibercivis account" again, at that application or any other, signs the next person straight in.
Half 1 closes that at every application for the smaller of the two costs.

Half 2 could not lead anyway. Its realm attribute points at an endpoint, and the endpoint has to
exist first.

## What story 17 lacks until half 2 lands at an application

An application the Person already entered stays signed in until its own credential ends. That is
14 days at LostAtNight, and never at Geonity, OpenRed and CitSciSort, whose API tokens have no
expiry. Half 2 closes that gap, which is why it is not optional.

## Half 1, the same at every application

- **The sign-out sends `id_token_hint`.** Without it, RP-Initiated Logout 1.0 §2 requires the
  provider to ask "Do you want to log out?". That requirement binds every provider, Keycloak
  included, so sending `client_id` alone is not an option.
- **The application keeps the raw ID token on its server, taken from its own callback.** No setting
  stores it: allauth's `SocialToken` has no field for one.
- **The browser still never holds a Broker token.** Where an API redeems the code, the API ends its
  own credential and answers the sign-out with the URL to visit. The web app follows that URL.
- **The post-logout redirect is the application's base URL.** `derive.ts` builds it from the
  `baseUrl` every Brokered App already declares. Today the realm admits only the redirect URIs. Each
  of those is a callback, and a callback reached with no `code` is an error page.
- **The application ends its own credential first.** A Broker that cannot be reached never leaves
  the Person signed in at the application.

## Half 2

- **Every Brokered App client declares `backchannel.logout.session.required`**, so every logout
  token carries `sid`. It is one default in `derive.ts`, not a choice each application makes.
- **A client declares `backchannel.logout.url` once its application's endpoint exists**, in the
  `brokeredApps` entry.
- **The logout token carries the Person Identifier in `sub`**, as every other token does (ADR-0002).
  `PR #279` builds it. No application needs to know the bare Keycloak id that `sub` held before.
- **What an application ends follows from what it holds:**
  - **A session per sign-in** (LostAtNight, and the Observatorio if its sessions are Django's): the
    application ends the session whose `sid` matches, and no other. LostAtNight indexes `sid`
    through `allauth.usersessions`, which allauth ships unused.
  - **One API token per Person** (Geonity's `citsci-api`, OpenRed, CitSciSort): the application
    deletes that Person's token, found by `sub`. This signs out every client holding the token,
    including Geonity's phone app and `geonity-admin`. Those applications' own sign-out already
    reaches that far: the Geonity phone app's sign-out deletes the same token. A narrower teardown
    needs a token per sign-in, and that is each application's model to change, not ours.
- **The endpoint verifies the logout token as Back-Channel Logout 1.0 §2.6 requires**: signature,
  issuer, audience, expiry, `events`, `sub` or `sid` present, and no `nonce`. It answers 200 or 400
  (§2.8), and reuses the verification the application's sign-in already has, minus the `nonce`.

## Accepted: back-channel logout is best effort

The Broker POSTs once and does not retry. The Person is never told that a POST failed: the note
measured this, and §2.5 allows it. An application that is down at that moment keeps its session. We
accept that rather than build retries. The mitigation would be a short application credential, and
that belongs to story 18.

## Outside this record

- **Session lifetimes**, the realm's and each application's, belong to story 18. The note's finding
  goes there with them: the clock a Person meets first is the application's, so shortening the
  Broker's changes nothing a Person sees.
- **Phone apps.** Story 17 is about a shared computer, and a phone is not one. The Geonity phone app
  keeps its own sign-out, which already deletes the API token. Nothing here asks it to end the Broker
  session held in the system browser.
- **Silent sign-in** stays rejected (issue #157). If it is reopened, no application ships it before
  its own half 1.

## Considered Options

- **Half 1 only, as the end state.** Rejected: story 17 promises "the applications I entered", and an
  application already entered would stay signed in for 14 days or with no limit. Half 1 is the first
  step, not the end state.
- **Both halves at one application before starting the next.** Rejected: re-entry with no password
  is the larger risk, and doing half 1 everywhere first closes it at every application sooner.
- **`client_id` instead of `id_token_hint`.** Rejected: the specification requires the
  confirmation page whenever the hint is missing.
- **A `sid → token` record at the applications with one API token per Person.** Rejected: it adds a
  model and a migration to three repositories and narrows nothing, because there is only one token
  to delete.
- **Front-channel logout.** Rejected for the third-party cookies it depends on.

## Consequences

- The build is these tickets, each blocked by the ones before it:
  - The realm: issue #354. Its first task is to measure whether the Broker accepts an expired
    `id_token_hint`. Half 1 assumes it does. If it does not, this record is reopened before any
    application ticket starts.
  - Half 1: LostAtNight issue #357, Geonity issue #358, OpenRed issue #359, CitSciSort issue #360,
    Observatorio issue #361.
  - The browser assertion: issue #362.
  - Half 2: LostAtNight issue #363, Geonity issue #364, OpenRed issue #365, CitSciSort issue #355,
    Observatorio issue #356.
- **Every sign-out path is hand-written, per application.** `django-allauth` has neither half as a
  relying party at any version the applications pin. ADR-0016's argument against hand-written
  protocol code does not apply: it weighs a rule of ours, and story 17 is a story the spec commits
  to. Each pull request still answers for its lines, as `docs/agents/brokered-app-integration.md`
  requires.
- **An application integrated from now on includes half 1 in its integration**, so the gap closed
  here does not reopen with each new application.
