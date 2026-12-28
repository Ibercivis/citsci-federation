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
- **Registration** is `POST /api/users/registration/`. The web app and the mobile app offer it
  while the switch is off. With the switch on, the API refuses it (`issue #464`).
- **A Google provider of its own**: `POST /api/users/auth/google/`, used by the web app's and the
  admin panel's Google buttons, with the application's own Google client. It does not pass through
  the Broker. A new Google login is connected to an existing account with the same address
  (`users/adapters.py`, `AUTO_CONNECT_BY_EMAIL_PROVIDERS`).
- **The Broker** arrives as the `ibercivis` OpenID Connect provider (`issue #31`). An account it
  creates is a `SocialAccount(provider='ibercivis', uid=<Person Identifier>)` on a new `User` with
  no usable password. An address already held by an account is refused, unless the Account Link in
  `issue #459` offers that account. The offer requires the switch, `IBERCIVIS_ACCOUNT_ONLY`, which
  is off until the Cutover. With the switch on, the API offers the link and closes every other way
  in (the inventory below). Turning it off leaves existing links in place.
- A Person's work hangs off Django's own user: projects, observations, memberships, likes and the
  profile. Nothing is keyed on an email address, which is what makes a move possible at all.
- Anonymous contribution by QR (`/contribute/<token>`) creates no account. Its token belongs to a
  project, not a person, so revocation leaves it alone. **Nothing about it needs migrating.**

### Inventory for the Cutover

Read in `citsci-api/urls.py`, `users/api/urls.py` and `citsci-api/settings.py` at `0331b0b` on
`federation`, and in `flutter/` for `issue #244`. The closures are in `users/ibercivis_account_only.py`
in `citsci-api` (`issue #464`). A closed route answers 403 with the code `ibercivis_account_only`,
except where the table says otherwise. A test in that repository fails when a new route that needs
no account is neither closed nor listed as open.

| Way in | Clients | What closes it |
|---|---|---|
| Registration, `POST /api/users/registration/`, and the routes of its confirmation mail | web, mobile | The switch. Registration answers 400 with the notice of section 5. |
| Password sign-in, `POST /api/users/authentication/login/` | web, admin panel, mobile | The switch. |
| Password reset, under `/api/users/authentication/password/` | web, mobile | The switch. The reset request answers 400 with the notice of section 5. |
| allauth's browser pages, mounted at `/accounts/` | none known | The switch, for every page under that prefix. |
| The application's own Google, `POST /api/users/auth/google/` | web, admin panel, Android build | The switch. |
| Django's admin, `/admin/`, by username | staff | The switch. The password form becomes a page that names the single-use link (R6). |
| DRF tokens (`SignInToken`, a new one per sign-in) | all three | Revocation: `manage.py end_every_sign_in` deletes every token, every session and every stored confirmation. It refuses to run while the switch is off. |

The two 400 answers carry `{"detail": <notice>}` and no code. An installed mobile build shows every
value of that answer as a line of text, so a code would be a line that nobody can read.

The web app, the admin panel and the R7 release ask
`GET /api/users/authentication/sign-in-options/` which ways in are open. With the switch on, each one
shows only the Broker sign-in. Section 5 says what the older mobile builds get.

Some links are not stored, so revocation cannot delete them: a password reset link and allauth's
signed confirmation link. The switch refuses the routes that read them. If somebody turns the
switch off again, a reset link already mailed works again until it expires. The single-use admin
link is the reverse: it opens the admin only while the switch is on, once, for ten minutes.

Machine credentials: none known. Role as identity provider to third parties: none.

### Routes that change the address

After the Cutover, the address changes only at the Broker (ADR-0005). Read on `federation` at
`218b062` in `citsci-api` and `3a508d3` in `Geonity`.

No API route changes the address. `PATCH /api/users/profile/` writes no address, and every field of
`/api/users/authentication/user/` is read-only. Connecting a social account adds no address. The
web app, the admin panel and the mobile app send no change of address.

| Route | What closes it |
|---|---|
| allauth's `/accounts/email/` | The switch: a 403 with the code `ibercivis_account_only` (`users/ibercivis_account_only.py`). |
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
  the date: the mobile app shows its own sign-up screen and Google button until the switch closes
  (R7).
- **Staff and superuser accounts.** They arrive through the Broker like anyone else. One emergency
  account survives (spec).

## 3. Requirements

Beyond what the spec requires of every application.

- **R1** — The local guard (spec, "The Account Link") reads a verified `EmailAddress` row, and
  `auth_user` and `EmailAddress` must name the same single account. `dj-rest-auth` refuses the link
  outright, so the guard runs on the `ibercivis` path in the API before allauth acts.
- **R3** — No two `auth_user` rows share an address. allauth enforces uniqueness on its own
  `EmailAddress` table, not on `auth_user.email`, so rows created outside allauth can collide.
- **R4** — A linked account keeps its projects, observations, memberships and profile. The Person
  Identifier is added beside the existing user; nothing is re-keyed.
- **R5** — Anonymous contribution is untouched and still reaches no Broker route.
- **R6** — Staff reach Django's admin after the Cutover, which takes a username the Broker does not
  send.
- **R7** — A mobile release shows the ways in its server reports open: today's until the Cutover,
  and after it the Broker alone, with no sign-up screen, password form or Google button. Broker
  sign-in ships in it behind that answer and keeps the custom-scheme redirect (ADR-0022). It is in
  both stores before the date, as early as it can be approved (ADR-0034).
- **R8** — An installed build that calls a closed way in tells its user to update, on a screen that
  build already renders. Section 5 says how.
- **R9** — The R7 release names itself and its version in `X-Citsci-App` on every request, and stops at
  launch below a minimum version the server sets (`docs/specs/spec-cutover.md`, "The mobile
  release"). The API's setting `MINIMUM_APP_BUILD` is that minimum, one number for Android and iOS.
  Raise it only to a build that both stores already have: the user cannot skip the message to update.
- **R10** — The R7 release installs on every OS version the installed builds run on, or the notice
  in R8 names the web app as the way in. R7 keeps the minimums of build 1.3.1+12: Android API 24,
  which the Flutter 3.38 SDK sets, and iOS 14.0.
- **R11** — The R7 release's contract (ADR-0034). Every request sends R9's header.

  ```text
  GET /api/minimum-app-build/                            at launch
    200 {minimum_build}                 below `minimum_build` the app stops
  GET /api/users/authentication/sign-in-options/         at the sign-in screen
    200 {ibercivis_account_only, app_sign_in: {issuer, client_id} or null}
  POST /api/users/auth/ibercivis/       {code, code_verifier, redirect_uri}
    200 {key}
    202 {link_ticket, email, wording: {version, title, body, terms, decline_note, accept, decline}}
    400 {email: [message]}                the message is shown as it comes
  POST /api/users/auth/ibercivis/link/  {link_ticket, wording: <wording.version>}
    200 {key}
    400                                   any answer without `key` is a refusal
  ```

  The API sends the text of the offer to link and of a refused address. The shared wording and the
  closure therefore change the API alone. The release has two messages of its own, only in Spanish: one
  after the user declines to link, and one when the API refuses the link. No change on the server can
  correct them in an installed build. `users/test_mobile_app_contract.py` in `citsci-api` sends these
  requests.
- **R12** — The R7 release sends the observations that an older build left on the phone. A build stops
  sending an observation after five failures. An older build counts every failure, so it can use up
  those five while the switch is closed. So the update sets the count back to 0. The R7 release
  counts only an answer that refuses the observation itself. A 403 counts. A 401, a server error or no
  network does not count.
- **R13** — Before the R7 release is submitted, `app_sign_in` in production is not null. It needs
  `IBERCIVIS_ACCOUNT_ISSUER` and `IBERCIVIS_ACCOUNT_MOBILE_REDIRECT_URI` in the API's environment, and
  the code that reads them, which goes to `main` with the merge of `federation`. Set
  `IBERCIVIS_ACCOUNT_CLIENT_ID`, `IBERCIVIS_ACCOUNT_CLIENT_SECRET` and `IBERCIVIS_ACCOUNT_REDIRECT_URI`
  at the same time: if the issuer is set and one of these three is missing, the API does not start.
  If `app_sign_in` is null, the hidden gesture says that the sign-in is not available, and a store
  reviewer cannot try it. If it is null while the switch is closed, the app shows today's ways in, and
  the server refuses each one.
- **R14** — `IBERCIVIS_ACCOUNT_MOBILE_REDIRECT_URI` and the Broker's client keep
  `es.ibercivis.geonity:/oauth2redirect` for as long as somebody has the R7 release installed, because
  that value is compiled into the app. The Broker's address is not compiled in.
- **R15** — The Broker lets in the account of the store reviewers, from the submission until both stores
  approve the R7 release. `STORE-REVIEW.md` in `Ibercivis/Geonity` has the review notes. They name the
  hidden gesture: press and hold the logo on the sign-in screen.

## 4. Order

The order of the day is the spec's. What is particular here:

- **The mobile release (R7) ships early enough to be installed before the date.** Every build still
  calling `POST /api/users/registration/`, the password sign-in or the Google endpoint stops working
  at the Cutover.
- **The Google route closes in three places at once**: the web app, the admin panel and the Android
  build. The switch closes it at the API, so the three lose it together.
- **The web app and the admin panel that read `sign-in-options` are deployed before the switch turns
  on, each with `VITE_IBERCIVIS_ACCOUNT_ISSUER` and `VITE_IBERCIVIS_ACCOUNT_CLIENT_ID` set.** An
  older build still shows its password form and its Google button, and each one answers 403. A
  build without those two values shows no Broker sign-in, so with the switch on it has no way in.
  Each one shows the Broker sign-in only once `sign-in-options` says the switch is on, so the public
  sees no Broker button before the date (spec, "Before the day").
  The API needs `IBERCIVIS_ACCOUNT_ADMIN_PANEL_REDIRECT_URI`, and Geonity's client at the Broker
  needs the same page. Without either one, the admin panel's sign-in is refused.
- **The header in R9 is in the R7 release before the date.** Without it the server cannot tell an
  installed build from the new one, and shows the update notice to people who did update.
- **The notice in the project list goes up weeks before the date**, while updating still costs the
  user nothing. It runs in production, so it goes to `main` with the merge of `federation`, weeks
  before the Cutover (ADR-0027).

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

`users/older_app_builds.py` in `citsci-api` does steps 2 and 3. **The setting `OLDER_APP_BUILDS_NOTICE`
turns step 2 on.** Turn it on only when both stores have the R7 release, because the notice links
there. Step 3 depends only on the switch. The notice has one text for before and after the date, in
the four languages of the app. It tells the user not to uninstall, which would delete the observations
that are not sent (R12).

The mailed notice (issue #447) and a banner on the web app back these up. They reach nobody who
does not read them.

## 6. Who acts

The team performs every step. These touch the production database:

| Step | Kind |
|---|---|
| The counts in section 7 | read |
| Resolving a shared address (R3) | write, authorised when taken |
| Revocation on the day: `manage.py end_every_sign_in` deletes every `SignInToken`, session and stored confirmation | write, authorised when taken |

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

## 8. Status

`not started` — nothing has been agreed with the maintainer. Written 2026-11-19 against
`Ibercivis/citsci-api` at `9bc11b3` and `Ibercivis/Geonity` at `8317e37`, both on `federation`.
The inventory was read at `citsci-api` `0331b0b`. The work of `issue #556` on the address is on
`federation` at `citsci-api` `218b062` (PR #26) and `Geonity` `3a508d3` (PR #42).

The spec's per-application checklist:

- [x] **Inventory.** Section 1. A test in `citsci-api` fails on a new route that needs no account and
      is neither closed nor listed as open.
- [x] **The closure is a switch.** `IBERCIVIS_ACCOUNT_ONLY` closes every way in of the inventory
      (section 1), on `federation` at `citsci-api` `5db3dbd` (PR #28). The web app and the admin
      panel hide what it closes, on `federation` at `Geonity` `53acc03` (PR #43).
- [x] **The per-application step.** On `federation` in the web app and the mobile app
      (`issue #459`), shown when the guard (R1) offers an account here. Its text comes
      from the API with the offer (R11), so the shared template changes the API alone. The admin
      panel shows it too, with its Broker sign-in (`Geonity` `53acc03`, PR #43). In the composition,
      the closed-state part of the Conformance Suite (ADR-0029) accepts the step in the web app.
- [x] **The local guard** (R1). On `federation` (`issue #459`).
- [x] **The address changes only at the Broker** (ADR-0005). The two routes, the claim copy
      and the profile page (section 1).
- [x] **Stale confirmations cleared.** Not needed (section 1).
- [ ] **The admin action of the protocol.** Not built.
- [ ] **Measured in production.** Waits until it is settled whether reading a production database
      is lawful.
- [ ] **Duplicates resolved** (R3). Waits on the measurement.
- [x] **Revocation is ready.** `manage.py end_every_sign_in`, on `federation` at `citsci-api`
      `5db3dbd` (PR #28).
- [ ] **Staff reviewed** (R6). Staff reach Django's admin through a single-use link that
      `manage.py admin_sign_in_link` prints, as CitSciSort's R5 does. Staff reach the admin panel
      through the Broker. The link is on `federation` (citsci-api PR #28). The admin panel's
      Broker sign-in is on `federation` too (Geonity PR #43). The maintainer has not reviewed them.
- [ ] **Mobile** (R7–R15). The server's half (R11 and section 5) is on `federation` at `citsci-api`
      `0331b0b` (PR #31 and PR #32). The code of the R7 release is written (`issue #469`), on a topic
      branch that is not merged. It also waits on the Broker sign-in in production, on the reviewers'
      account at the Broker, and on a build number above the last one in each store. After that come a
      run on a device, an update over build 1.3.1+12 with unsent observations (R12), and both stores.
- [x] **Machine credentials.** None known.
- [x] **Third-party clients.** Not an identity provider.
- [x] **Verified** in the Brokered Composition on 2026-12-28, at `citsci-api` `0331b0b` and `Geonity`
      `af00bca` on `federation`. With the switch on, the API refused the ways in of section 1, and also
      a reset link and a confirmation link mailed before. The web app and the admin panel offered only
      the Ibercivis button. A Person with the confirmed address of a volunteer's account declined the
      link, and nothing changed. The same Person then accepted, and reached that account with its
      observations and memberships. In the same browser, LostAtNight asked for no password and showed
      the same Person Identifier. A staff account reached the admin panel through the Broker. The
      single-use link opened Django's admin once. Revocation refused every token and admin session
      tried, some issued with the switch off and some with it on. The volunteer then signed in again
      through the Broker. The Conformance Suite passed. With the switch off, password sign-in worked in
      the web app, the admin panel and Django's admin, and so did registration and password reset at
      the API. Nobody tried a sign-in with Google, because the local environment does not have its
      credentials. Nobody ran a mobile build: see **Mobile**.

**What the Cutover does not remove.** Every password hash stays until the deletion step the spec
schedules after the date.
