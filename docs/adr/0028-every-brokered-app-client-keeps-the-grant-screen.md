# Every Brokered App client keeps the grant screen

Every Brokered App client keeps `consentRequired: true`. No client is exempted for being
first-party, and none for having passed a review. The spec already required it; this record says why
dropping it was weighed and refused.

The evidence is in `docs/notes/2026-12-10-dropping-the-grant-screen-for-first-party-apps.md`.

## Why

**An exemption would be granted one client at a time, and there will be many clients.** More
Brokered Apps are expected than the five taken on (ADR-0026), and not all of them will be
Ibercivis's. Dropping the screen is safe only for a client whose redirect URIs are all exact `https`
pages of its own, with no custom scheme, no public client, no `offline_access` and no optional scope.
Every new client would have to be checked against that, and every change to an old one checked
again. One miss hands a silent code to an application the Person never used. With the screen on
every client, nobody has to classify one.

**It costs a Person one click per application.** Keycloak remembers the grant, so the screen shows
on the first arrival at each application and never again.

**Stories 6 and 7 rest on it.** It names the application asking and what it will receive before
anything is released. The application's own terms step (ADR-0027) comes after `sub` and the address
have reached the application.

## What the screen does not cover

- **A mobile app impersonating Geonity or OpenRed after the first visit.** Both register a custom
  scheme beside the web callback (ADR-0022), and their APIs redeem a code and a verifier from any
  caller. From the second visit on, the remembered grant approves an app that claims the scheme and
  brings its own PKCE pair. RFC 8252 §8.6 asks for an interaction there every time. The screen guards
  the first visit and nothing after it. Closing the rest is a change to the mobile redirect or to the
  redeem endpoint, not to consent.
- **Clients registered through the registration endpoint.** Anonymous registration is refused, and a
  client registered that way is forced to consent, only by Keycloak's default policies. The realm
  declares neither; `tests/client-registration.test.ts` holds them in place. A client registered
  with an initial access token is not held to the consent policy at all, so the same file asserts
  the realm holds none.

## Considered Options

- **`consentRequired: false` on every client.** Rejected: at Geonity and OpenRed it gives an
  impersonating app a token on the first visit, and the Person sees nothing.
- **Consent off for clients whose redirect URIs are exact `https` pages of their own.** Rejected. It
  is safe today for CitSciSort and the Observatorio, and for LostAtNight once its wildcard redirect
  URI is exact. But it turns every client into a classification that somebody has to make and keep
  right, to save one click per Person per application.
- **The mobile redirect URI on a client of its own, so the web client could drop consent.** Not
  needed while every client keeps the screen. It costs a second client id, and a second `aud` the
  application's API has to accept.

## Consequences

- `tests/consent.test.ts` keeps asserting the screen on every client type, and an integration that
  asks for an exemption is refused (`docs/agents/brokered-app-integration.md`, criterion 1).
- **What would change our mind:** evidence that the screen at first arrival turns people away.
  Even then, a client loses it only if all of these hold: its redirect URIs are exact `https` pages
  of its own; it has no custom scheme or other redirect whose owner the Broker cannot verify;
  `pkce-enforcer` stays on `any-client`; anonymous registration is refused and a test asserts it;
  and it has neither `offline_access` nor an optional scope.
