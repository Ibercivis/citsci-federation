# Migration — OpenRed

OpenRed's half of `docs/specs/spec-cutover.md`: what differs for this application at the Cutover
(ADR-0027), and the state of its checklist. What the spec already says is not repeated here. See
`docs/agents/migration-requirements.md` for how to read and extend it.

No figure appears here, and no finding read from a production database; section 7 names the
measurements still to take.

## 1. Identity today

- **One account store, three clients.** `Ibercivis/OpenRed` is a Django API with
  **django-allauth 65.0.2** and, on `main`, **dj-rest-auth 6.0.0**. Its React app
  (`Ibercivis/openred-react`) and its Flutter client (`Ibercivis/openred-flutter`) both sign in
  against it and hold a DRF token.
- The email address **is** the sign-in identifier: `ACCOUNT_AUTHENTICATION_METHOD = 'email'`,
  `ACCOUNT_EMAIL_VERIFICATION = 'mandatory'`. The username is generated from the address and
  nobody types it, except in Django's own admin.
- **Registration** is `POST /dj-rest-auth/registration/`. The React app and the Flutter client
  offer it until the switch below closes it at the Cutover (`issue #537`, ADR-0027). On its
  `federation` branch, the Flutter client offers the Broker too (`issue #245`).
- **A Google provider of its own**: `POST /dj-rest-auth/google/`, with the application's own Google
  client. It does not pass through the Broker. A new Google login is connected to an existing
  account holding the same address (`users/adapters.py`,
  `AUTO_CONNECT_BY_EMAIL_PROVIDERS`), which is behaviour that predates the Broker and was narrowed to
  that one provider rather than removed.
- **The Broker** arrives as the `ibercivis` OpenID Connect provider (`issue #30`). An account it
  creates is a `SocialAccount(provider='ibercivis', uid=<Person Identifier>)` on a new `User` with
  no usable password. An address already held by an account is refused, unless the Account Link in
  `issue #460` offers that account. The offer requires the switch below, which is off until the
  Cutover. Turning it off leaves existing links in place.
- **One library version differs between the branches.** `dj-rest-auth` is 7.2.0 on `federation`, in
  both of its dependency lists. On 6.0.0 two call sites raise a `TypeError` against the pinned
  allauth before any request leaves the process — the mechanism sits beside the pin in that
  application's `local_dev/requirements.txt` — so the code flow needs either this version or
  application code that absorbs both. The version was chosen over that code, which is the exception
  in `docs/agents/external-repos.md`, "Pins". `main` keeps 6.0.0, which is what production installs
  until the integration lands there; both lists on `federation` agree, so nothing deploying that
  branch is caught out.
- **An account with no usable password survives in the Flutter client, but not at its password
  form.** That form posts to `/dj-rest-auth/login/`, which refuses such an account. A password is
  read nowhere else in the client — registration aside — and once signed in it holds a DRF token and
  nothing more, so the account arrives through the client's Broker button like any other. It can
  also arrive through the client's Google button, when its address is a Google account's: that
  route connects by address (above).
- A Person's work hangs off Django's own user: devices, tracks, measurements, missions, campaigns
  and stations. Nothing is keyed on an email address, which is what makes a move possible at all.
- Anonymous reading already exists and produces no account: `IsAuthenticatedOrReadOnly` serves the
  map, the aggregations and the reports to anybody. **Nothing about it needs migrating.**

### Inventory for the Cutover

Read on `federation` at `042aa22` in OpenRed, `e267787` in openred-react and `df69529` in
openred-flutter, with the change `issue #466` builds on the first two. The row for the admin's two
forms that set a password describes the code of PR Ibercivis/OpenRed#18 (`issue #594`), which is on
`federation` at `917b251`. The rows for API tokens and device ingest tokens describe `federation` at
`0b0a079`. The sentences on the Ibercivis button of the web app describe the code of PR
Ibercivis/openred-react#14 (`issue #607`). The registration row describes the web app with the change
of `issue #537`.

**The switch is `IBERCIVIS_ACCOUNT_ONLY`**, one setting in the API, refused without the Broker's
issuer. The web app and the R6 release ask the API for it and hide what it closes. The Ibercivis
button of the web app depends on the switch too: `/login` shows it only while the switch is closed.
While the switch is open, the team signs in through the Broker at `/login?ibercivis`, in production
too. No page links to that address. The production build of the web app needs
`REACT_APP_IBERCIVIS_ACCOUNT_ISSUER` and `REACT_APP_IBERCIVIS_ACCOUNT_CLIENT_ID` before the day of
the Cutover. Without them, the web app shows no Ibercivis button in either state of the switch.

Section 5 says what an older Flutter build shows.

A test in the API, `TheInventory`, reads every route of the API (`federation` at `6e25a01`). It
fails on a route that is open without an account, unless the switch closes the route or the test
lists it with the reason it stays open. If the view of a route comes from a sign-in library,
dj-rest-auth or allauth, the same rule applies even when the route needs an account. The test does
not read this record. It does not check:

- the routes of `devices`, `measures` and `missions`, and the index page of the API: the test lists
  these modules as OpenRed's own data;
- any other route that needs an account. The test reads the `permission_classes` of the view, not
  those of one action;
- the pages of Django's admin, except its sign-in page, and the RQ dashboard.

| Way in | Clients | What closes it |
|---|---|---|
| Registration, `POST /dj-rest-auth/registration/` | web, Flutter | The switch. The web page `/register` shows the sign-up form while the switch is open, and leads to `/login` while it is closed (`issue #537`, ADR-0027). |
| Confirming an address, and asking for the mail again | web, Flutter | The switch: confirmation decides whether an account can link, so it stays fixed while the switch is closed. |
| Password sign-in, `POST /dj-rest-auth/login/` | web, Flutter | The switch. |
| Password reset, dj-rest-auth's: asking for a link and following one | web, Flutter | The switch. The web's reset pages say passwords are over. |
| Password reset, Django's own form at `/password-reset-confirm/`, which takes the same link with no client | none | The switch. |
| Changing a password, `POST /dj-rest-auth/password/change/`: with a token, it gives a password to an account that had none | web, Flutter | The switch. |
| The application's own Google, `POST /dj-rest-auth/google/` | web, Flutter | The switch. |
| allauth's own pages under `/accounts/`: sign-in, sign-up, reset, its Google and OpenID Connect flows | none | The switch closes every route under the prefix. |
| Django's admin password form, `/admin/login/`; the RQ dashboard at `/django-rq/` rides on its session | staff | The switch. Staff arrive another way: R5. |
| Django admin's two forms that set a password without the old one: the form that creates an account, and the form that sets another account's password | staff | The switch: both answer 403. A new member of staff signs in once through the Broker, and then an admin marks that account as staff. |
| API tokens (`SignInToken`), one per sign-in. A browser's token ends 10 hours after the sign-in. A phone's token ends after 30 days without use | web, Flutter | Revocation: `manage.py end_every_sign_in` deletes every `users_signintoken` row. |
| Sessions, the admin's only: `REST_AUTH['SESSION_LOGIN']` is `False` | staff | Revocation: the same command deletes every `django_session` row. |
| Address confirmation links, stored (`ACCOUNT_EMAIL_CONFIRMATION_HMAC = False`) | mail | Revocation: the same command deletes every `account_emailconfirmation` row. |
| Device ingest tokens, one per `Device` (`ingest_token_hash`), authenticating an upload with no session | devices | Revocation: `manage.py end_every_sign_in` clears `ingest_token_hash` and `ingest_token_created_at` (R7). |

**Mailed reset links are not revoked.** Nothing stores them, so nothing can delete them. The switch
refuses every route that takes one. Reopening the switch within an hour (`PASSWORD_RESET_TIMEOUT`)
brings them back.

Machine credentials: one ingest token per `Device`, revoked at the Cutover (R7). Role as identity
provider to third parties: none known.

### Routes that change the address

After the Cutover, the address changes only at the Broker (ADR-0005). Read on `federation` at
`7328ffd` in OpenRed and `d4caa00` in `openred-react`.

| Route | What closes it |
|---|---|
| The API's user endpoints, `/dj-rest-auth/user/` and `/api/users/<id>/`, through `UserSerializer` | The switch: `UserSerializer` refuses a new `email` with a 403 and the code `ibercivis_account_only`. A refusal, not a read-only field: `email` is the only field that a client writes there, and a read-only field would answer 200 and drop the change. |
| allauth's `/accounts/email/` | The switch, already: it closes everything under `accounts/`. A test covers this page. |
| Django admin: the user form, and allauth's email addresses | The switch: the user form shows the address read-only. Staff can read and delete the address rows, but cannot change or add one. The action that marks an address confirmed is removed. A row stays deletable so that staff can still delete an account. |

**Stale confirmations** (spec, "The address after the Cutover"): not needed. The local guard reads
allauth's `EmailAddress.verified` for the present address.

**The `email` claim at each sign-in:** with the switch closed, `copy_the_address` in
`users/ibercivis_account_email.py` copies the claim when a known Ibercivis account signs in again
(allauth's `social_account_updated`). It compares addresses case-insensitively. It changes nothing
and logs a warning in two cases: `email_verified` is not true, or another account has the address in
`auth_user` or in `account_emailaddress`. The warning names the account id, never an address.
Otherwise, one verified, primary `EmailAddress` row for the new address replaces the account's rows.
If another account takes the address during the sign-in, the unique constraint refuses the write,
and the copy changes nothing and logs a warning.

**The profile page:** `GET /dj-rest-auth/sign-in-options/` also answers `ibercivis_account_url`, the
Account Console. With the switch closed, the profile page of `openred-react` shows the address
read-only, with a link to it.

## 2. Populations

Described by what each kind of account **has**, because that is what decides its steps:

- **A password and a confirmed address.** The ordinary case. Links on arrival after the Cutover.
- **A password and an address nobody confirmed.** Registered and never activated. It holds the
  address, and the guard (R4) refuses it whether linking is on or off. The spec links it once the
  production measurement is taken and does not reverse this, which is a change to the guard.
- **A Google account of the application's own**, with no password. Its address was affirmed by
  Google, so it links on arrival like the first kind. **It has no other way in**, so it depends on
  the per-application step being in place on the date.
- **An account that is also a device owner.** Linking the account does not touch the `Device`.
  Revocation clears its ingest token on the Cutover day (R7). After signing in through the Broker,
  the owner generates a new token on `/devices` and puts it on the device.
- **Staff and superusers.** They sign in at `/admin/` with a **username**, which the Broker does not
  send. A sign-in on the web app opens no admin session either: in production the web app and the
  API are different origins, and the web app sends no cookie. So staff reach the admin by R5's link,
  and one emergency account survives (spec).

## 3. Requirements

Beyond what the spec requires of every application. One line each, each one testable.

- **R3** — No two `auth_user` rows share an address. allauth enforces uniqueness on its own
  `EmailAddress` table, not on `auth_user.email`, so rows created outside allauth can collide — and
  this application's `CustomRegisterSerializer` checks `User.objects.filter(email=...)` rather than
  `EmailAddress`, so the two tables can disagree.
- **R4** — The local guard (spec, "The Account Link") reads a verified `account_emailaddress` row,
  and both tables must name the same single account. `dj-rest-auth` refuses the link outright, so the
  guard runs on the `ibercivis` path before allauth acts.
- **R5** — Staff reach `/admin/` with the switch closed, without a username: through a single-use
  link minted from a shell on the host, by email address or username, for an active staff account.
  The link route answers only while the switch is closed. Opening the link asks, and only its button
  signs in. A Broker button on the admin is possible later and needs a callback registered at the
  Broker; it is not built. The API needs `API_PUBLIC_URL`, its own public address, before the switch
  closes. Without it, the link names `http://localhost:8000`.
- **R6** — A Flutter release shows the ways in its server reports open: today's until the Cutover,
  and after it the Broker alone, with no registration, password form or Google button. Broker
  sign-in ships in it behind that answer and keeps the custom-scheme redirect (ADR-0022). Both
  questions of the per-application step ship in it too: the Account Link, and the terms for a
  person with no account here. It sends its version on every request and stops below the server's
  minimum. It is published before the date, as early as it can be approved (ADR-0034).
- **R7** — Revocation clears every device's ingest token (`ingest_token_hash` and
  `ingest_token_created_at`) at the Cutover (issue #451). Maintainers agreed to revoke them because
  owners can create a new token the same way they created the first one. After signing in through
  the Broker, the device owner opens `/devices` and generates a new token
  (`POST /api/devices/{id}/regenerate_token/`). The page shows the new token once, and the owner
  puts it on the device in the field.
- **R8** — A build older than R6 that calls a closed way in, or syncs a track under a revoked token,
  tells its user to update, on a screen that build already renders. Section 5 says how.
- **R9** — The R6 release names itself and its version in `X-Citsci-App` on every request, and stops at
  launch below a minimum version the server sets (`docs/specs/spec-cutover.md`, "The mobile
  release"). A launch that cannot reach the server starts as
  usual: recording in the field needs no network.
- **R10** — The R6 release installs on every OS version the older builds run on, or the notice in R8
  names the web app as the way in. Their iOS target is 13.0. Whoever cannot install it keeps the
  tracks not yet synced on the phone, with no way left to send them.
- **R11** — The R6 release is published wherever older builds came from. The repository's
  `download_page.html` offers an Android APK, and a build installed that way updates only when its
  user downloads another. Every R6 build keeps `es.ibercivis.openred` and the signing key of the
  build it replaces. Otherwise Android refuses the update, and uninstalling first deletes the tracks
  R12 syncs. **R6 cannot update a build with the id `es.openred.openred`**, the Android id at
  `f29dd08`. Android installs R6 next to that build, and R6 cannot read its tracks. Whoever has that
  build must sync its tracks before the Cutover. Section 7 asks whether anybody has it.
- **R12** — The R6 release syncs the tracks an older build left on the phone, once its user signs in.
  **Its code cannot do this yet**: no screen has a button that syncs a track. The redesign in
  1.0.1+3 (`c57c117`) removed the button, and the function `_syncLocalTrack` has no caller.
- **R13** — The R6 release, refused for its stored token, removes the token and the stored user id
  and opens its sign-in screen. Every sign-in stores the user id the server answers. Revocation on
  the day reaches every R6 install signed in before it, and today's code keeps a refused token and
  a stale id.

## 4. Order

The order of the day is the spec's. What is particular here:

- **The Flutter release (R6) ships early enough to be installed before the date.** Every older build
  stops signing in at the Cutover: it calls only the registration, password and Google endpoints.
- **The header in R9 is in the R6 release before the date.** Without it the server cannot tell an
  older build from the new one, and shows the update notice to people who did update.
- **Close, then revoke.** `end_every_sign_in` refuses to run while the switch is open: anyone it
  signed out could sign straight back in with a password.
- **The `dj-rest-auth` move travels with the integration**, which is why both of `federation`'s
  lists carry it. Separated, the first sign-in through the Broker raises rather than answers.

## 5. Irreversible steps

- **Revoking a device's ingest token.** The token is shown once and a device in the field carries
  it. Once revoked, the device stops uploading until its owner generates a new token on `/devices`
  and puts it on the device.
- **Installed Flutter builds.** A build that calls the application's own endpoints cannot be
  withdrawn, and nothing forces it to update: it has no minimum-version check, no in-app update and
  no push notifications, and an APK installed from the download page is outside every store. What
  the server does about it follows.

### What a build older than R6 shows

Read in `Ibercivis/openred-flutter` at `c57c117` (`main`, 1.0.1+3) and at `5915adf` (1.0.0+1). The
track list, the track sync, the password sign-in and the launch were also run on an Android phone
(`docs/notes/2026-12-28-what-an-installed-openred-build-shows.md`).

Here, 1.0.0+1 means `5915adf`. The build at `f29dd08` has the same number. For a refused track list,
it shows the text of the server and hides the tracks until the person signs in and reloads the list.

| Route | What the build shows |
|---|---|
| Password sign-in | `non_field_errors[0]`, else `detail`, verbatim. |
| The application's own Google | The same. |
| Registration | The first of `email`, `password1`, `username` and `non_field_errors`. Never `detail`. |
| Password reset | Not in the app. |
| Track sync, `POST /tracks/upload_json/` | **1.0.1+3 has no button for it.** 1.0.0+1 shows "Sync failed: " and `non_field_errors[0]`, else `detail`. A text holding "unauthorized" or "not authenticated" becomes a bare "Unauthorized". The track stays on the phone. |
| The track list | 1.0.0+1 shows "Server down" for any refusal. In 1.0.1+3, a 401 whose text holds "invalid token" shows the sign-in prompt and hides the tracks on the phone. The Spanish text shows "Server down". |
| Any 401 or 403 | Retried once with the other authorization scheme: `Bearer` first, which OpenRed ignores, then `Token`. The build shows the answer to the `Token` request. The token is never cleared. |
| At launch | The main screen whenever a token is stored, valid or not. The profile then shows the sign-in form if the token is refused. |
| Any answer that is not JSON | "Network error: …", on sign-in, Google and registration. |

Recording needs no server: it checks a stored user id. So after the Cutover an older build keeps
recording. Its user sees the notice when they sign in or, in 1.0.0+1, when they sync a track. No
tombstone is needed:

1. **The closure's refusal carries the notice in `non_field_errors` as well as `detail`.** One body
   then reaches sign-in, Google and registration. `non_field_errors` is a list of one string: the
   build reads its `[0]`, which on a bare string is the first character. A request without R9's
   header that identifies as `Dart/… (dart:io)` gets the update notice. The web app keeps today's
   text, which points at its own Ibercivis button.
2. **A sync under a revoked token answers 401 with the notice as its `detail`**, for the same
   requests and only while the switch is closed. The usual answer would show "Sync failed: Token no
   válido.". Before the Cutover the same 401 means a token deleted for another reason, and reopening
   the switch withdraws the notice with the closure. It goes on the answer to the `Token` request,
   the one the build shows. The track stays on the phone for the R6 release (R12). The notice holds
   neither "unauthorized" nor "not authenticated", which would replace it.
3. **The track list answers 401 with the English "Invalid token."**, for the same requests, with the
   switch open or closed. In 1.0.1+3 it brings up the sign-in prompt. If the app started with the
   refused token, the button of the prompt opens the sign-in form. With the switch open the person
   signs in there. With it closed they see the notice of step 1. **If the app was already open, the
   button opens the profile as if the person were signed in.** The form then appears only after they
   sign out or start the app again. In 1.0.0+1 the answer changes nothing: the list says "Server
   down". The API answers everybody else in Spanish, whatever `Accept-Language` says.
4. **The R6 release does not repeat this**: R9. R13 says what it does with a revoked token instead.

**The notice names both places R6 is published**, the store and the download page's address. The
server cannot tell an APK from a store install. It is written in Spanish and English, the two
languages the app ships, because the build sends no `Accept-Language`. **It is short**, because the
build shows it for about four seconds. In each language, it starts with the update and the warning
not to uninstall.

**In 1.0.0+1, a refused token shows "Server down", also before the Cutover.** A phone token ends
after 30 days without use (issue #547), and nothing on the screen names the sign-in. **We accept
this**, because no answer of the server changes it in that version. No track is lost, and until the
Cutover the person can open the profile and sign in there.

The mailed notice (issue #447) and the download page back these up. Before the date, the only text
of the server's that an older build shows is a mission's or a campaign's name, in the dropdowns of
the sync dialog (`GET /projects/{id}/missions/`, `GET /missions/{id}/campaigns/`). Those requests go
out as `Bearer` first, so they are answered without the token. Section 7 asks whether a notice goes
there.

### What the R6 release reads

ADR-0034's contract, written once here. After publication nothing in it is removed, renamed or given
another meaning.

| Request | What R6 reads |
|---|---|
| `X-Citsci-App: open_red/<version>+<build number>`, on every request | Nothing: the server reads it |
| `GET /api/minimum-app-build/`, at launch | `minimum_build`, a build number: R6 stops below it. `download_url`, the page its message opens |
| `GET /dj-rest-auth/sign-in-options/`, at the sign-in screen | `ibercivis_account_only`: true shows the Broker alone, false today's ways in. `app_sign_in`: the Broker's `issuer` and this application's `client_id` there, or null |
| The same request, after the hidden gesture (ADR-0034) | The same `app_sign_in`, which the server also answers with the switch open |
| `POST /dj-rest-auth/ibercivis/`, with the `code` the Broker returned, its `code_verifier`, and `redirect_uri`, always `es.ibercivis.openred:/oauth2redirect` | A token, as the password sign-in gives today. The first sign-in is different. If an account here already holds the address: with the switch closed, 202 with `link_ticket` and `email` if the guard (R4) lets that account link, and 400 under `email` if it does not. With the switch open, always 400 under `email`. If no account does: 202 with `new_account_ticket` and `email` with the switch closed, and a token with it open |
| `POST /dj-rest-auth/ibercivis/link/`, once the person accepts the Account Link. It sends `link_ticket`, and in `wording` the version of the text the app showed | A token |
| `POST /dj-rest-auth/ibercivis/new-account/`, once a person with no account here accepts the terms. It sends `new_account_ticket`, and in `wording` the version of the text the app showed | A token, for the account the server has just made |

**The Broker's address is never compiled into the app.** `deploy.sh` builds the APK with no
build-time values. A release that needed them would show no button on the day, and no release can
follow it before the date. The Broker's address can also change after the app is published.

**The callback, `redirect_uri`, is compiled into the app.** Android and iOS register its scheme when
they install the app. So `IBERCIVIS_ACCOUNT_MOBILE_REDIRECT_URI` in production, and the Broker's
client, keep that value for as long as somebody has R6. The contract test has the value written out.
It cannot check the setting in production.

**Both texts of the per-application step must be final before the release is submitted**: the text of
the Account Link, and the text that a person with no account here sees. The app has each text and
its version compiled in, and the server refuses any version other than its own. If the server's
version changes after publication, the published app can no longer link an existing account, or no
longer make a new one.

**The Broker sign-in must be in production before the release is submitted.** `main` has none, so this
waits for the merge of `federation` into `main`, with the switch open, and for
`IBERCIVIS_ACCOUNT_MOBILE_REDIRECT_URI`. Without them `app_sign_in` is null or absent. Then the
hidden gesture says that the sign-in is not available, and a store reviewer cannot try it. If the
switch closes in that state, R6 shows today's ways in and the server refuses each one.

**The Broker must let in the account of the store reviewers**, from the submission until both stores
approve the release (`docs/specs/spec-cutover.md`, "Before the day"). Otherwise it refuses them,
because they are not in the team.

**The hidden gesture is to press and hold the logo on the sign-in screen.** `STORE-REVIEW.md` in
`Ibercivis/openred-flutter` has the review notes that name it.

**Two settings of the API decide the minimum version.** `MINIMUM_APP_BUILD` is the oldest build
number that starts. `APP_DOWNLOAD_URL` is the page that the notice for older builds names. R6 offers
that page on Android only, because it has no iOS app. The setting is empty by default, and then both
name only the store. On 2026-12-28 the address in `deploy.sh`, `https://lostatnight.org/openred-map/`,
answered 404. So before the release, somebody publishes the page and sets its address in production.

**When the server refuses the token during a recording, R6 waits.** Leaving the device page loses the
points that are not in a file. So R6 keeps the token until the recording is saved or discarded, and
the next request signs the person out.

The contract tests are `users/test_app_contract.py` and `users/test_app_contract_ibercivis.py`. The
routes and their tests go to `main` with the merge of `federation`, not before it
(`docs/agents/external-repos.md`, "A pull request against `main`").

Every other route R6 calls keeps the answer it gives today's builds.

## 6. Who acts

The team performs every step. These touch the production database:

| Step | Kind |
|---|---|
| The counts in section 7 | read |
| Resolving a shared address (R3) | write, authorised when taken |
| Revocation on the day: `end_every_sign_in`, deleting every `users_signintoken`, `django_session` and `account_emailconfirmation` row, and clearing every `Device` ingest token (R7) | write, authorised when taken |

**Last sign of use**, when it is measured: the latest of
the date of the API token, the `SocialAccount`'s `last_login`, measurements, tracks and spectra
uploaded, devices registered and their ingest tokens issued, stations created and their last
reading, missions, campaigns and projects created, and the admin log. `REST_AUTH['SESSION_LOGIN']`
is `False`, so `last_login` moves only on Google and admin sign-ins. Not the `updated_at` columns,
which commands and the admin move.

Which column dates the API token depends on whether `federation` is deployed:

- **Before the deploy**, `authtoken_token.created`. A password sign-in leaves a token only when none
  exists.
- **After the deploy**, `created` and `last_used` in `users_signintoken`. The migration empties
  `authtoken_token`, and it sets `last_used` on every token it copies to the moment it runs. That
  moment is not a sign of use.

## 7. Open questions

What is not known, and the measurement that would settle each.

- **How many accounts hold a password, and how many only the application's own Google route?** A
  count of `auth_user` rows with an unusable password, joined against `socialaccount_socialaccount`
  by provider.
- **How many accounts were registered and never confirmed?** A count of `account_emailaddress` rows
  with `verified = false`, and how old they are.
- **Do `auth_user.email` and `account_emailaddress.email` agree, and does any address repeat when
  compared case-insensitively?** R3 rests on the answer.
- **How many staff and superusers are there, and does any of them sign in only at `/admin/`?** A
  count of `is_staff` rows and their last login. It settles which account is the emergency one.
- **How many devices upload, and how often?** It shows how many device owners must replace a
  revoked token after the Cutover (R7).
- **Which Flutter versions are installed, and from where?** The repository's history holds 1.0.0+1
  and 1.0.1+3. The number 1.0.0+1 has two Android ids: `es.openred.openred` at `f29dd08`, and
  `es.ibercivis.openred` from `5915adf`. Only the second one can update to R6 (R11). Whether anybody
  received the first, whether a build of either is in a store, and whether any iOS build exists, is
  the store maintainer's to say. So is the key that signed each, which R11 needs, and whether Google
  Play re-signs the store's build: a build from one source updates from the other only under the
  same signature. Settled by the download page's history and the stores' version distribution, and
  by running each build in use from source against the local environment with the switch closed. A
  published binary cannot use a local API.
- **Does a notice go in the sync dialog before the date?** A mission served only to older builds,
  named as the notice, would reach whoever opens the dropdown while it is still free to update.
  Only 1.0.0+1 opens that dialog. It also puts a choice in the upload form that the server has to
  refuse, with the notice, keeping the track. The maintainer decides, with the store figures on how
  many builds are old.

The measurements among those are of a production database or a store. Taken, the figures go to
`docs/private/`, never here.

## 8. Status

`not started` — only R7 (device ingest tokens, issue #451) has been agreed with the maintainer.
Written 2026-12-09 against `Ibercivis/OpenRed` at `1c3de09`, `Ibercivis/openred-react` at
`cdc134e`, and `Ibercivis/openred-flutter` at `6cfc892`, all on `federation`. The two items built
for `issue #460` are on `federation` through the pull requests Ibercivis/OpenRed#11,
Ibercivis/openred-react#5 and Ibercivis/openred-flutter#4. The inventory was read at the commits
it names. The switch and revocation built for `issue #466` are on `federation` through the pull
requests Ibercivis/OpenRed#12 and Ibercivis/openred-react#7. The work of `issue #556` on the
address is on `federation` through the pull requests Ibercivis/OpenRed#15 and
Ibercivis/openred-react#9, at `7328ffd` and `d4caa00`.

The spec's per-application checklist:

- [x] **Inventory.** Section 1. A test in the application fails on a new sign-in route that is
      neither closed nor listed, within the limits that section 1 gives.
- [x] **The closure is a switch.** `IBERCIVIS_ACCOUNT_ONLY`.
- [ ] **The per-application step.** In both clients, and only with the switch closed. It is shown
      when the guard (R4) offers an account here. It shows the terms. Accepting records the
      acceptance and the version of that text in `users.IbercivisAccountLink`. Declining writes
      nothing. The same step for a person with no account here, before the account is made
      (`issue #713`), waits for the pull requests Ibercivis/OpenRed#43, Ibercivis/openred-react#16
      and Ibercivis/openred-flutter#9. Wording awaits the shared template.
- [x] **The local guard** (R3, R4).
- [x] **The address changes only at the Broker** (ADR-0005). The two routes, the claim copy and
      the profile page (section 1).
- [x] **Stale confirmations cleared.** Not needed (section 1).
- [ ] **The admin action of the protocol.** Not built.
- [ ] **Measured in production.** Waits until it is settled whether reading a production database
      is lawful.
- [ ] **Duplicates resolved** (R3). Waits on the measurement.
- [x] **Revocation is ready.** `manage.py end_every_sign_in`, on `federation` at `0b0a079`
      (PR Ibercivis/OpenRed#21). Mailed reset links are the exception in section 1.
- [ ] **Staff reviewed** (R5). The link route is built and recorded in `docs/private/`. Which
      account is the emergency one waits on the staff count in section 7.
- [ ] **Mobile** (R6, R8–R13). The code of the R6 release and of the server's half (section 5) is
      on `federation` (`issue #470`), except the button that R12 needs and the step for a person
      with no account here (Ibercivis/OpenRed#43 and Ibercivis/openred-flutter#9). It also waits on
      both texts of the per-application step, on the Broker sign-in in production, on the
      reviewers' account at the Broker, on a download page that answers, and on a build number
      above the last one in each store. After that come a run on a device, an install over the
      published Android build (R11), and both stores.
- [x] **Machine credentials** (R7). Inventoried and agreed (issue #451): revoked at the Cutover;
      owners generate a new token on `/devices` after signing in through the Broker.
- [x] **Third-party clients.** Not an identity provider, as far as known.
- [ ] **Verified.** Waits on the Flutter client run with the switch closed, and on the same Person
      reaching their account in a second application. It also waits on a device owner generating a
      new token on the web app's `/devices` page after revocation. OpenRed's tests cover the API's
      part: it refuses the old token, issues a new one, and accepts an upload with it.
      On 2026-12-15, against the local environment and the Broker, the API refused every way in
      that section 1 named then, and the web app offered only the Broker's button. An arrival at a
      confirmed address reached the account here through the switch. Revocation signed the web app
      out, and the link opened the admin once. The admin's two forms that set a password were
      verified on 2026-12-23, at `917b251`, in the local environment without the Broker. With the
      switch closed, staff in the admin got 403 from both forms, and a POST to each changed no
      account. With the switch open, the same POSTs set a password and created an account.

**What the Cutover does not remove.** Every password hash stays until the deletion step the spec
schedules after the date.
