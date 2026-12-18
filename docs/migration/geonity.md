# Migration — Geonity

Geonity's half of `docs/specs/spec-cutover.md`: what differs for this application at the Cutover
(ADR-0027), and the state of its checklist. What the spec already says is not repeated here. See
`docs/agents/migration-requirements.md` for how to read and extend it.

No figure appears here, and no finding read from a production database; section 7 names the
measurements still to take.

## 1. Identity today

- **One account store, three clients.** `Ibercivis/citsci-api` is a Django API with
  **django-allauth 65.15.0** and **dj-rest-auth 7.2.0**. Its web app and admin panel
  (`Ibercivis/Geonity`) and its Flutter mobile app all sign in against it and hold a DRF token.
- The email address **is** the sign-in identifier: `ACCOUNT_AUTHENTICATION_METHOD = 'email'`,
  `ACCOUNT_EMAIL_VERIFICATION = 'mandatory'`. The username is generated from the address and nobody
  types it, except in Django's own admin.
- **Registration** is `POST /api/users/registration/`. The web app has offered none since
  `issue #31`. `issue #464` brings it back to the web for as long as the switch stays open (ADR-0007). The mobile app still offers it.
- **A Google provider of its own**: `POST /api/users/auth/google/`, used by the web app's and the
  admin panel's Google buttons, with the application's own Google client. It does not pass through
  the Broker. A new Google login is connected to an existing account with the same address
  (`users/adapters.py`, `AUTO_CONNECT_BY_EMAIL_PROVIDERS`).
- **The Broker** arrives as the `ibercivis` OpenID Connect provider (`issue #31`). An account it
  creates is a `SocialAccount(provider='ibercivis', uid=<Person Identifier>)` on a new `User` with
  no usable password. An address already held by an account is refused, unless the Account Link in
  `issue #459` offers that account. The offer requires the switch, `IBERCIVIS_ACCOUNT_ONLY`, which
  is off until the Cutover. On `federation` it turns on the link and closes the routes that change
  the address (below). `issue #464` builds the rest. Turning it off leaves existing links in place.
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

### Routes that change the address

After the Cutover, the address changes only at the Broker (ADR-0035). Read on `federation` at
`218b062` in `citsci-api` and `3a508d3` in `Geonity`.

No API route changes the address. `PATCH /api/users/profile/` writes no address, and every field of
`/api/users/authentication/user/` is read-only. Connecting a social account adds no address. The
web app, the admin panel and the mobile app send no change of address.

| Route | What closes it |
|---|---|
| allauth's `/accounts/email/` | The switch: a 403 with the code `ibercivis_account_only` (`users/ibercivis_account_only.py`). Issue #464 can add the other routes to the same list. |
| Django admin: the user form, and allauth's email addresses | The switch: `email` is read-only on the user form, and every field is read-only on the addresses. Staff cannot add an address row or mark one confirmed, because the local guard reads `verified`. Staff can still delete an address row, and the next sign-in writes it again. |

**Stale confirmations** (spec, "The address after the Cutover"): not needed. The local guard reads
allauth's `EmailAddress.verified` for the present address.

**The `email` claim at each sign-in:** with the switch closed, `copy_address` in
`users/ibercivis_account.py` copies the claim at each sign-in. It compares addresses
case-insensitively. It changes nothing and logs a warning in two cases: `email_verified` is not
true, or another account has the address in `auth_user` or in `account_emailaddress`. The warning
names the account ids. Otherwise, one verified, primary `EmailAddress` row for the new address
replaces the account's rows. If another account takes the address during the sign-in, the unique
constraint refuses the write, nothing changes, and the warning names this account.

**The profile page:** "who am I", `/api/users/authentication/user/`, also answers
`ibercivis_account_only`. With it true, the web app's profile page shows the address read-only. It
links to the Account Console, which the web app builds from its own `VITE_IBERCIVIS_ACCOUNT_ISSUER`.

## 2. Populations

Described by what each kind of account **has**:

- **A password and a verified address.** The ordinary case. Links on arrival after the Cutover.
- **A password and an address nobody ever confirmed.** Registered and never activated. The guard
  (R1) refuses it whether linking is on or off. Whether it links at the Cutover is the production
  measurement's (spec), and linking it is a change to the guard.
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

- **R1** — The local guard (ADR-0018) reads a verified `EmailAddress` row, and `auth_user` and
  `EmailAddress` must name the same single account. `dj-rest-auth` refuses the link outright, so the
  guard runs on the `ibercivis` path in the API before allauth acts.
- **R3** — No two `auth_user` rows share an address. allauth enforces uniqueness on its own
  `EmailAddress` table, not on `auth_user.email`, so rows created outside allauth can collide.
- **R4** — A linked account keeps its projects, observations, memberships and profile. The Person
  Identifier is added beside the existing user; nothing is re-keyed.
- **R5** — Anonymous contribution is untouched and still reaches no Broker route.
- **R6** — Staff reach Django's admin after the Cutover, which takes a username the Broker does not
  send.
- **R7** — A mobile release shows the ways in its server reports open: today's until the Cutover,
  and after it the Broker alone, with no sign-up screen, password form or Google button. Broker
  sign-in ships in it behind that answer and keeps the custom-scheme redirect (ADR-0032). It is in
  both stores before the date, as early as it can be approved (ADR-0034).
- **R8** — An installed build that calls a closed way in tells its user to update, on a screen that
  build already renders. Section 5 says how.
- **R9** — The R7 release names itself and its version in `X-Citsci-App` (ADR-0034) on every request, and stops at
  launch below a minimum version the server sets.
- **R10** — The R7 release installs on every OS version the installed builds run on, or the notice
  in R8 names the web app as the way in.
- **R11** — The R7 release's contract (ADR-0034) for the Broker sign-in and the Account Link:

  ```text
  POST /api/users/auth/ibercivis/       {code, code_verifier, redirect_uri}
    200 {key}
    202 {link_ticket, email, wording: {version, title, body, terms, decline_note, accept, decline}}
    400 {email: [message]}                the message is shown as it comes
  POST /api/users/auth/ibercivis/link/  {link_ticket, wording: <wording.version>}
    200 {key}
    400                                   any answer without `key` is a refusal
  ```

  The release shows no text of its own about linking or about a refused address. The shared
  wording and the closure therefore change the API alone. `users/test_mobile_app_contract.py` in
  `citsci-api` holds this contract. R9's header and the ways-in route join it when they are built.

## 4. Order

The order of the day is the spec's. What is particular here:

- **The mobile release (R7) ships early enough to be installed before the date.** Every build still
  calling `POST /api/users/registration/`, the password sign-in or the Google endpoint stops working
  at the Cutover.
- **The Google route closes in three places at once**: the web app, the admin panel and the Android
  build. Closing two leaves the third as a way in.
- **The header in R9 is in the R7 release before the date.** Without it the server cannot tell an
  installed build from the new one, and shows the update notice to people who did update.
- **The notice in the project list goes up weeks before the date**, while updating still costs the
  user nothing. It runs in production, so it reaches `main` with the routes the R7 release reads,
  ahead of the integration if that comes later (ADR-0034).

## 5. Irreversible steps

- **Installed mobile builds.** A build that calls the application's own endpoints cannot be
  withdrawn, and nothing forces it to update: it has no minimum-version check, no in-app update and
  no push notifications, and neither store can force one. What the server does about it follows.

### What an installed build shows

Read in `flutter/` at `a56caca`, build 1.3.1+12:

| Route | Shows the server's text |
|---|---|
| Password sign-in | No. A fixed message. |
| The application's own Google (Android) | No. A fixed message. |
| Registration | Yes, verbatim, on any error status. |
| Password reset | Yes, verbatim. |
| Any 401 | Clears the token and returns to sign-in. |
| The project list, signed in | Name, description and cover image. The detail renders the description as HTML, links included. |

The sign-in screen shows nothing from the server. Everything behind it does. So:

1. **Registration and password reset answer with the notice** once the switch closes: a 400 with
   `{"detail": "<notice>"}`. A user told their password is wrong tries the reset next.
2. **Before the date, a notice in the project list.** A pseudo-project at the top, its cover image
   carrying the text, its description linking to both stores. It is served only to installed
   builds, which identify as `Dart/… (dart:io)` and send no header of their own.
3. **After the date, a tombstone token.** Password and Google sign-in answer 200 with a token that
   grants nothing, and a revoked token gets the same treatment instead of a 401. A user who never
   signed out reaches the home screen at the next launch and finds one project: the notice.
   - **It is served only to a request without R9's header.** The stored token survives an update,
     so a revoked token presented by the new release gets a real 401 and its sign-in screen.
   - **It is no user.** No row in `auth_user` stands behind it, and nothing resolves it to one, so
     no permission check can match it to an account.
   - **It opens an explicit list of routes**, the ones the home screen calls. Every other route
     answers an error that is not 401.
   - **The pseudo-project takes no contribution** and is not one the app can keep for offline use.
   - It checks no password, creates no account, returns no personal data, and answers every input
     alike, so it reveals no account either.
   - It answers no write with success. The app keeps observations offline, and a 200 to an upload
     discards them. Any error but 401 keeps them for the new release.
   - The user-info call carries a `terms_accepted_at`, or the app opens the consent screen instead.
   - Every call the home screen makes answers 200. One 401 loops back to sign-in.
4. **The new release does not repeat this**: R9.

The mailed notice (issue #447) and a banner on the web app back these up. They reach nobody who
does not read them.

## 6. Who acts

The team performs every step. These touch the production database:

| Step | Kind |
|---|---|
| The counts in section 7 | read |
| Resolving a shared address (R3) | write, authorised when taken |
| Revocation on the day: deleting every `SignInToken` row | write, authorised when taken |

**Last sign of use**, when it is measured: the latest of `last_login`,
`authtoken_token.created`, the `SocialAccount`'s `last_login`, observations created or edited by
their `creator`, coordinator annotations and mails, projects created, status changes not marked
`estimated`, memberships joined, invitations sent, the admin log, and consents given after sign-up.
`last_login` alone misses work done under a token kept between sign-ins. Not the newsletter
acceptance migration `users/0007` wrote in bulk, nor `Observation.timestamp`, which the client sets.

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
- **Which mobile app versions are installed, and does each behave as section 5's table says?**
  The imported history of `flutter/` starts at 1.3.1+12, so older builds' code is not in the
  repository. Settled by the stores' version distribution, and by running the tombstone against
  each build still in use in the local environment.
- **Does anything use allauth's pages at `/accounts/`?** Settled by the access logs.
- **How does Django's admin recognise a staff member who arrives through the Broker?** Settled by
  trying it against the local environment with the switch closed.

## 8. Status

`not started` — nothing has been agreed with the maintainer. Written 2026-11-19 against
`Ibercivis/citsci-api` at `9bc11b3` and `Ibercivis/Geonity` at `8317e37`, both on `federation`.
The inventory was read at `citsci-api` `5d006da`. The work of `issue #556` on the address is on
`federation` at `citsci-api` `218b062` (PR #26) and `Geonity` `3a508d3` (PR #42).

The spec's per-application checklist:

- [ ] **Inventory.** Drafted in section 1.
- [ ] **The closure is a switch.** `IBERCIVIS_ACCOUNT_ONLY` closes only the routes that change the
      address. The other ways in wait on `issue #464`.
- [x] **The per-application step.** On `federation` in the web app and the mobile app
      (`issue #459`), shown when the guard (R1) offers an account here. Its text comes
      from the API with the offer (R11), so the shared template changes the API alone. The admin
      panel has no Broker sign-in, so it has no step either; one comes with that sign-in. The composition's assertion (ADR-0010) waits until Geonity enables
      the link, as ADR-0018 says.
- [x] **The local guard** (R1). On `federation` (`issue #459`).
- [x] **The address changes only at the Broker** (ADR-0035). The two routes, the claim copy
      and the profile page (section 1).
- [x] **Stale confirmations cleared.** Not needed (section 1).
- [ ] **The admin action of the protocol.** Not built.
- [ ] **Measured in production.** Waits until it is settled whether reading a production database
      is lawful.
- [ ] **Duplicates resolved** (R3). Waits on the measurement.
- [ ] **Revocation is ready.** Not built.
- [ ] **Staff reviewed** (R6). Open.
- [ ] **Mobile** (R7–R10). The Broker sign-in exists (`issue #244`); the release without the old
      ways in does not, and neither does anything section 5 asks of the server.
- [x] **Machine credentials.** None known.
- [x] **Third-party clients.** Not an identity provider.
- [ ] **Verified.** Waits on the switch.

**What the Cutover does not remove.** Every password hash stays until the deletion step the spec
schedules after the date.
