# Migration — Geonity

Geonity's half of `docs/specs/spec-cutover.md`: what differs for this application at the Cutover
(ADR-0027), and the state of its checklist. What the spec already says is not repeated here. See
`docs/agents/migration-requirements.md` for how to read and extend it.

No figure appears here. The counts taken so far are in `docs/private/migration-measurements.md`;
section 7 names the rest.

## 1. Identity today

- **One account store, three clients.** `Ibercivis/citsci-api` is a Django API with
  **django-allauth 65.15.0** and **dj-rest-auth 7.2.0**. Its web app and admin panel
  (`Ibercivis/Geonity`) and its Flutter mobile app all sign in against it and hold a DRF token.
- The email address **is** the sign-in identifier: `ACCOUNT_AUTHENTICATION_METHOD = 'email'`,
  `ACCOUNT_EMAIL_VERIFICATION = 'mandatory'`. The username is generated from the address and nobody
  types it, except in Django's own admin.
- **Registration** is `POST /api/users/registration/`. Since `issue #31` the web app no longer
  offers it. The mobile app still does, and the endpoint stays open for it.
- **A Google provider of its own**: `POST /api/users/auth/google/`, used by the web app's and the
  admin panel's Google buttons, with the application's own Google client. It does not pass through
  the Broker. A new Google login is connected to an existing account with the same address
  (`users/adapters.py`, `AUTO_CONNECT_BY_EMAIL_PROVIDERS`).
- **The Broker** arrives as the `ibercivis` OpenID Connect provider (`issue #31`). An account it
  creates is a `SocialAccount(provider='ibercivis', uid=<Person Identifier>)` on a new `User` with
  no usable password. An address already held by an account is refused, so today no existing
  account is ever reached through the Broker.
- A Person's work hangs off Django's own user: projects, observations, memberships, likes and the
  profile. Nothing is keyed on an email address, which is what makes a move possible at all.
- Anonymous contribution by QR (`/contribute/<token>`) creates no account. Its token belongs to a
  project, not a person, so revocation leaves it alone. **Nothing about it needs migrating.**

### Inventory for the Cutover

Read in `citsci-api/urls.py`, `users/api/urls.py` and `citsci-api/settings.py` at `5d006da` on
`federation`, and in `flutter/` for `issue #244`.

| Way in | Clients | What closes it |
|---|---|---|
| Registration, `POST /api/users/registration/` | mobile | Nothing yet; open for the mobile app. |
| Password sign-in, `POST /api/users/authentication/login/` | web, admin panel, mobile | Nothing yet. |
| Password reset, under `/api/users/authentication/password/reset/` | not read | Nothing yet. |
| allauth's browser pages, mounted at `/accounts/` | none known | Nothing yet. |
| The application's own Google, `POST /api/users/auth/google/` | web, admin panel, Android build | Nothing yet. |
| Django's admin, `/admin/`, by username | staff | Nothing yet. |
| DRF tokens (`SignInToken`, a new one per sign-in) | all three | Revocation: every row deleted. |

Machine credentials: none known. Role as identity provider to third parties: none.

## 2. Populations

Described by what each kind of account **has**:

- **A password and a verified address.** The ordinary case. Links on arrival after the Cutover.
- **A password and an address nobody ever confirmed.** Registered and never activated. Whether it
  links at the Cutover is the production measurement's (spec).
- **A Google provider account and no usable password.** Created through the app's own Google
  button. **These accounts have no other way in**, so they depend on the per-application step being
  in place on the date.
- **A Google provider account and a password.** Either signed up with a password and later used
  Google, which connects by address, or the reverse.
- **Accounts created on the mobile app.** The same kinds as above. They keep being created until
  the date: the mobile app's own sign-up screen and Google button are untouched, beside its Broker
  sign-in (`issue #244`).
- **Staff and superuser accounts.** They arrive through the Broker like anyone else. One emergency
  account survives (spec).

## 3. Requirements

Beyond what the spec requires of every application.

- **R1** — The local guard (ADR-0018) reads `EmailAddress.verified`. It goes on the `ibercivis`
  path in the API, where `dj-rest-auth` refuses the link outright today, so it is code rather than
  a setting. The per-application step is a page the web app, the admin panel and the mobile app do
  not have yet.
- **R3** — No two `auth_user` rows share an address. allauth enforces uniqueness on its own
  `EmailAddress` table, not on `auth_user.email`, so rows created outside allauth can collide.
- **R4** — A linked account keeps its projects, observations, memberships and profile. The Person
  Identifier is added beside the existing user; nothing is re-keyed.
- **R5** — Anonymous contribution is untouched and still reaches no Broker route.
- **R6** — Staff reach Django's admin after the Cutover, which takes a username the Broker does not
  send.
- **R7** — A mobile release that signs in only through the Broker, without its own sign-up screen,
  password form or Google button, is in both stores before the date.
- **R8** — Whether an account is in use is read from its last sign of life, not `last_login`.
  A client keeps its token between sign-ins, so work done under it does not move `last_login`. Read
  the latest of `last_login`, `authtoken_token.created`, the `SocialAccount`'s `last_login`,
  observations created or edited by their `creator`, coordinator annotations and mails, projects
  created, status changes not marked `estimated`, memberships joined, invitations sent, the admin
  log, and consents given after sign-up. Not the newsletter acceptance written in bulk by migration
  `users/0007`, and not `Observation.timestamp`, which the client sets.

## 4. Order

The order of the day is the spec's. What is particular here:

- **The mobile release (R7) ships early enough to be installed before the date.** Every build still
  calling `POST /api/users/registration/`, the password sign-in or the Google endpoint stops working
  at the Cutover.
- **The Google route closes in three places at once**: the web app, the admin panel and the Android
  build. Closing two leaves the third as a way in.

## 5. Irreversible steps

- **Installed mobile builds.** A build that calls the application's own endpoints cannot be
  withdrawn. What is done about it is pending in the spec.

## 6. Who acts

The team performs every step. These touch the production database:

| Step | Kind |
|---|---|
| The counts in section 7 | read |
| Resolving a shared address (R3) | write, authorised when taken |
| Revocation on the day: deleting every `SignInToken` row | write, authorised when taken |

## 7. Open questions

- **How large is each population in section 2?** Settled by read-only counts on the production
  database: accounts with no usable password and a Google `SocialAccount`, addresses without a
  verified `EmailAddress`, and `auth_user.email` values held by more than one row, compared
  case-insensitively. The counts go to `docs/private/`, not here.
- **Does the mobile app have its own Google sign-in, and against which client?** **Yes**, read in
  `flutter/` while adding its Broker sign-in (`issue #244`): the app's own Google client, posting a
  Google access token to `POST /api/users/auth/google/` — and at the production host specifically,
  which `app_config.dart` says in a comment. The button is shown on Android only; the iOS build
  offers a password and the Broker.
- **Which mobile app versions are installed, and which call the endpoints that close?** Settled by
  the release history and the stores' version distribution.
- **Does anything use allauth's pages at `/accounts/`?** Settled by the access logs.
- **How does Django's admin recognise a staff member who arrives through the Broker?** Settled by
  trying it against the local environment with the switch closed.

## 8. Status

`not started` — nothing has been agreed with the maintainer. Written 2026-11-19 against
`Ibercivis/citsci-api` at `9bc11b3` and `Ibercivis/Geonity` at `8317e37`, both on `federation`.
The inventory was read at `citsci-api` `5d006da`.

The spec's per-application checklist:

- [ ] **Inventory.** Drafted in section 1.
- [ ] **The closure is a switch.** Not built.
- [ ] **The per-application step.** Not built, in any of the three clients.
- [ ] **The local guard** (R1). Not built.
- [x] **Measured in production.** Taken 2026-12-10 for unconfirmed addresses, case-insensitive
      duplicates, and the unconfirmed accounts' last sign of life (R8)
      (`docs/private/migration-measurements.md`). Most unconfirmed accounts show no sign of use in the last year. Some hold observations.
- [ ] **Duplicates resolved** (R3). Addresses collide on case; none resolved.
- [ ] **Revocation is ready.** Not built.
- [ ] **Staff reviewed** (R6). Open.
- [ ] **Mobile** (R7). The Broker sign-in exists (`issue #244`); the release without the old ways
      in does not.
- [x] **Machine credentials.** None known.
- [x] **Third-party clients.** Not an identity provider.
- [ ] **Verified.** Waits on the switch.

**What the Cutover does not remove.** Every password hash stays until the deletion step the spec
schedules after the date.
