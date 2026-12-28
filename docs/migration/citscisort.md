# Migration — CitSciSort

CitSciSort's half of `docs/specs/spec-cutover.md`: what differs for this application at the Cutover
(ADR-0027), and the state of its checklist. What the spec already says is not repeated here. See
`docs/agents/migration-requirements.md` for how to read and extend it.

No figure appears here, and no finding read from a production database; section 7 names the
measurements still to take.

One requirement below rests on a finding reported privately rather than on anything in this file.
It is stated as the requirement it is, and the finding is not described here
(`docs/agents/security-findings.md`).

## 1. Identity today

- **One account store, one client.** `Ibercivis/citscisort` is a Django REST API (`api/`) with
  **Django 4.2.7**, **django-allauth 0.57.0** and **dj-rest-auth 5.0.2**, serving a React + Vite
  front end from the same repository (`react-code/`). There is no mobile client.
- **Django's own `auth.User`.** No custom user model, so nothing about an account is keyed on
  anything but its primary key.
- The email address **is** the sign-in identifier: `ACCOUNT_AUTHENTICATION_METHOD = 'email'`,
  `ACCOUNT_EMAIL_REQUIRED = True`, `ACCOUNT_USERNAME_REQUIRED = False`. The username is
  **generated and never shown**: `CustomAccountAdapter.generate_unique_username` makes
  `<local-part>_<8 hex>`, so no Person knows theirs. That matters in section 2, because Django's
  admin asks for it.
- A second path to the same thing: `apps.authentication.backends.EmailBackend` is first in
  `AUTHENTICATION_BACKENDS` and looks an account up by `User.objects.filter(email=…).first()`,
  falling back to `username`. The lookup is **case-sensitive and takes the first row**, which is
  what R3 is about.
- **Registration** is `POST /api/auth/registration/`, dj-rest-auth's, with
  `CustomRegisterSerializer`: an address, a password, and two email preferences. There is no second
  registration path and no invitation flow.
- **Sign-in** is `POST /api/auth/login/`, with `CustomLoginSerializer`, answering with a DRF
  token.
- **A Google provider of its own**: `POST /api/auth/google/`, a `dj_rest_auth` `SocialLoginView`
  over allauth's Google adapter, with the application's own Google client. It does not pass through
  the Broker, and the front end posts the ID token it gets in the browser. The application sets
  `SOCIALACCOUNT_EMAIL_AUTHENTICATION` and `SOCIALACCOUNT_EMAIL_AUTHENTICATION_AUTO_CONNECT`
  **globally**, so a Google arrival is connected to an existing account holding the same address.
  That behaviour predates the Broker. The integration (`issue #242`) narrows it to Google by
  declaring it per provider instead, rather than removing it.
- **The Broker** arrives as an allauth `openid_connect` app with `provider_id = 'ibercivis'`
  (`issue #242`). An account it creates is a `SocialAccount(provider='ibercivis', uid=<Person
  Identifier>)` on a new `auth_user` row with no usable password. The Account Link in
  `issue #458` requires the switch below, which is off until the Cutover. Turning it off leaves
  existing links in place.
- **No version pin moves for the integration.** dj-rest-auth 5.0.2 redeems a code against allauth
  0.57.0 without raising — it calls `provider.get_scope(request)`, which that allauth accepts — so
  the pair this application already runs is the pair the integration runs. The exception in
  `docs/agents/external-repos.md`, "Pins", is not needed here.
- **One API token per account, refused ten hours after the sign-in that created it**
  (`rest_framework.authtoken`, wrapped by `ActivityTokenAuthentication`, which also records one
  `DailyActivity` row per account per day; the lifetime is `API_TOKEN_LIFETIME`, in `tokens.py`).
  The next sign-in replaces an expired token. The token is not derived from the password, so a
  password change leaves it working until it expires. Revocation at the Cutover ends the ones that
  have not.
- **Legal acceptance is a gate on everything.** `HasAcceptedLegal` is a project-wide default
  permission class beside `IsAuthenticated`: an account whose `UserProfile` does not hold the
  current `CURRENT_TERMS_VERSION` and `CURRENT_PRIVACY_VERSION` gets 403 from every endpoint except
  `legal-status` and `accept-legal`. It is stored on the profile row, so it moves with the account.
- A Person's work hangs off that user row: classifications, sessions, saved abstracts, the profile,
  daily activity, debates, comments, followed debates, shares, notifications and the engagement-mail
  log. Nothing is keyed on an email address, which is what makes a move possible at all.
- **Anonymous use produces no account and no contribution.** The only unauthenticated surfaces are
  read-only: `GET /api/stats/overview/`, `GET /api/stats/abstracts/` and
  `/.well-known/stats.json`. Classifying requires an account. `Classification.user` is nullable,
  but for account deletion rather than for anonymous work — so there is **no Anonymous Contribution
  here to migrate**, and the glossary's term describes nothing in this application.

### Inventory for the Cutover

Read at `a9ea201` (`issue #463`), merged into CitSciSort's `federation` at `c573e1f`. The
registration row and the row for the user admin's two password forms describe the code of
`citscisort` PR #14, which is on `federation` at `e30b3ff`.
One client, the web front end; the API is reachable by anyone who calls it.

**The switch is `IBERCIVIS_ACCOUNT_ONLY`**, one setting in the API. The web app asks the API for
it and hides what it closes.

A test in the API, `TheInventory`, reads every route of the API (`federation` at `4abb913`). It
fails on a route that is open without an account, unless the switch closes the route or the test
lists it with the reason it stays open. The test does not read this record. It does not check:

- the routes that need an account;
- the pages of Django's admin, except its sign-in page, and the RQ dashboard;
- the permissions that a view chooses in `get_permissions()`: the test reads only
  `permission_classes`.

| Way in | What closes it |
|---|---|
| Registration, `POST /api/auth/registration/` | The switch. The web page `/register` shows the sign-up form while the switch is open, and only the Ibercivis account while it is closed (`issue #537`, ADR-0027). |
| Confirming an address, and asking for the mail again | The switch: confirmation decides whether an account can link, so it stays fixed while the switch is closed. |
| Password sign-in, `POST /api/auth/login/` | The switch. |
| Password reset, asking for a link and following one | The switch. |
| The application's own Google, `POST /api/auth/google/` | The switch. |
| Django's admin password form, `/admin/login/`; the RQ dashboard at `/django-rq/` uses the same admin session | The switch. Staff arrive another way: R5. |
| Django's user admin: the form that creates an account, and the form that sets another account's password | The switch (`issue #593`). Both forms set a password without asking for an old one. A new member of staff signs in once with an Ibercivis account, and an admin marks that account as staff. |
| DRF tokens, one per account, refused ten hours after sign-in | Revocation: `manage.py end_every_sign_in` deletes every `authtoken_token` row. |
| Web sessions (`SessionAuthentication`, bounded by `session_lifetime.py`) | Revocation: the same command deletes every `django_session` row. |

**Mailed reset and confirmation links are not revoked.** Nothing stores them, so nothing can delete
them. The switch refuses the routes that take them. Reopening the switch within three days
(`PASSWORD_RESET_TIMEOUT`, `ACCOUNT_EMAIL_CONFIRMATION_EXPIRE_DAYS`) brings them back.

Machine credentials: none known. Role as identity provider to third parties: none.

### Routes that change the address

After the Cutover, the address changes only at the Broker (ADR-0005). Read on `federation` at
`91d20c7`.

No route lets a person change their own address: the API serializers ignore `email`, and allauth's
pages are not mounted. A test checks this.

| Route | What closes it |
|---|---|
| Django admin: the user form | The switch makes the address read-only (`apps/authentication/admin.py`). |
| Django admin: allauth's email addresses | The switch allows no change, no add, and no "Mark as verified". The local guard reads `verified`, so the whole row is read-only. Delete stays: the admin deletes an account only if staff may delete its addresses too. |

**Stale confirmations** (spec, "The address after the Cutover"): not needed. The local guard reads
allauth's `EmailAddress.verified` for the present address.

**The `email` claim at each sign-in:** with the switch closed, `copy_address` in
`ibercivis_account.py` copies the claim at each sign-in. It compares addresses case-insensitively.
If another account has the address in `auth_user` or in `account_emailaddress`, it changes nothing
and logs a warning that names the two account ids. Otherwise, the account keeps one `EmailAddress`
row, for the new address, verified and primary. The sign-in refuses an address that the Broker has
not confirmed, so the row is verified. If another account takes the address during the sign-in, the
unique constraint refuses the write, and the copy changes nothing and logs a warning.

**The profile page:** with the switch closed, `GET /api/auth/sign-in-options/` also answers
`account_console_url`, and the account page links the address to the Account Console.

## 2. Populations

Described by what each kind of account **has**, because that is what decides its steps:

- **A password and a confirmed address.** The ordinary case. Links on arrival after the Cutover.
- **A password and an address nobody confirmed.** Registered and never activated. It holds the
  address, so the Broker route is refused for it until the Cutover. Its confirmation mail still
  works. Whether it links at the Cutover is the measurement's (R4).
- **A Google account of the application's own**, with no password. It links when the Person arrives
  through the Broker at the same address, with Google or any other Identity: the address is the only
  thing that matches the two. If the per-application step is not in place on the date, closing the
  Google route locks it out.
- **An account that has not accepted the current legal versions.** Accepting the link also
  satisfies the legal gate for the versions shown.
- **An account holding a newsletter or activity-mail consent.** `newsletter_opt_in_at` and
  `activity_emails_opt_out_at` on the profile are **proof of consent with a date**. They are not
  identity, and they are the thing most easily dropped by a step that rebuilds profiles.
- **Staff and superusers.** They sign in at `/admin/` with a **username**, and the username is
  machine-generated and shown nowhere. The Broker sends no username. Unlike the other applications,
  a staff member here may not know what their username is, so nothing after the Cutover asks for
  it (R5).

## 3. Requirements

Beyond what the spec requires of every application. One line each, each one testable.

- **R1** — Withdrawn: the Broker's Verified Email is the arriving half for every application, and
  the spec says so.
- **R2** — Withdrawn: after the Cutover no account keeps a way in of its own, so "a way in" is the
  Broker for all of them.
- **R3** — No two `auth_user` rows share an address, and none differs from another only by case.
  allauth enforces uniqueness on its own `account_emailaddress` table, not on `auth_user.email`,
  and `EmailBackend` resolves a sign-in with `.first()` on a case-sensitive match — so two rows
  that collide do not fail, they pick one.
- **R4** — The local guard reads the address's confirmation from a `verified = true` row in
  `account_emailaddress` for that account, **read from that table**. That the account signs in is
  not evidence of it, and must not be used as evidence of it. Whether an unconfirmed address links
  at the Cutover is the production measurement's; either way the guard reads this table. This is
  the requirement that rests on the private finding.
- **R5** — Staff reach `/admin/` with the switch closed, without a username: through the web app's
  sign-in, whose session the admin reads, or through a single-use link minted from a shell on the
  host, by email address. The link route answers only while the switch is closed. Opening the link
  asks, and only its button signs in.
- **R6** — A linked account keeps its `UserProfile` row rather than getting a fresh one, so the
  legal acceptance and the two dated mail consents survive.
- **R7** — `IbercivisLinkAcceptance` keeps the terms and privacy versions and acceptance dates
  from the profile alongside the acceptance at linking. Later changes through `accept-legal`
  affect only the profile.

## 4. Order

The order of the day is the spec's. What is particular here:

1. **Resolve R3 before the date.** The guard refuses a duplicate address. Closing the other
   ways in would lock out both accounts.
2. **Close, then revoke.** `end_every_sign_in` refuses to run while the switch is open: anyone it
   signed out could sign straight back in with a password.

## 5. Irreversible steps

- **Linking under a colliding address.** Undoing it means knowing which rows belonged to which
  account before, and nothing records that — the work hangs off one user row either way. There is
  no detaching (spec, "The Account Link").
- **Deleting an account through `DELETE /api/auth/delete-account/`.** It takes a
  `delete_classifications` flag: false preserves the classifications with `user = NULL`, true
  deletes them. Either way the profile and the account go, and **the preserved rows can never be
  reattached**, because the only thing that pointed at the Person was the column just nulled. It
  is the one destructive endpoint a Person can reach themselves, and after the Cutover it is how an
  Account Link ends.
- **Rebuilding a `UserProfile`.** The two consent timestamps are the record that consent was given;
  recreated, the row says consent with no date, which is worse than no row.

## 6. Who acts

The team performs every step. These touch the production database:

| Step | Kind |
|---|---|
| The counts in section 7 | read |
| Resolving a duplicate or case-colliding address (R3) | write, authorised when taken |
| Revocation on the day: `end_every_sign_in`, deleting every `authtoken_token` and `django_session` row | write, authorised when taken |

**Last sign of use**, when it is measured: the latest of
`authtoken_token.created`, the `SocialAccount`'s `last_login`, classifications,
`dailyactivity.first_seen_at` (recorded since 2026-11-17), saved, followed and shared abstracts and
debates, debates and comments, notifications read, challenge participation, suggested
infrastructures and meta-aspects, and the profile's consent and mail-preference timestamps.
`CustomLoginSerializer` calls `authenticate()` alone and `SESSION_LOGIN` is `False`, so `last_login`
moves only on Google and admin sign-ins. Not `userprofile.updated_at`, which every save and every
classification moves.

## 7. Open questions

What is not known, and the measurement that would settle each.

- **How many accounts hold a password, and how many only the application's own Google route?** A
  count of `auth_user` rows with an unusable password, joined against `socialaccount_socialaccount`
  by provider.
- **How many accounts were registered and never confirmed, and how old are they?** A count of
  `account_emailaddress` rows with `verified = false`, by age. It is the population whose linking
  the spec's measurement decides.
- **Do `auth_user.email` and `account_emailaddress.email` agree, and does any pair of rows collide
  on case?** A row count for each. R3 rests on both answers.
- **How many staff and superusers are there, and does any of them sign in only at `/admin/`?** A
  count of `is_staff` rows and their last login. It settles which account is the emergency one.

Each count is a measurement of a production database. Taken, the figures go to `docs/private/`,
never here.

## 8. Status

`not started` — nothing has been agreed with the maintainer. Written 2026-11-28 against
`Ibercivis/citscisort` at `6adcbce` on `main`, read for `issue #242`. The inventory was read at
`a9ea201`. The two items built for `issue #458` and the switch and revocation built for
`issue #463` are on CitSciSort's `federation`, merged at `3479c9a` and `c573e1f`. The work
of `issue #556` on the address is on `federation` at `91d20c7` (`citscisort` PR #12). The
admin's two password forms (`issue #593`) and the sign-up form while the switch is open
(`issue #537`) are on `federation` at `e30b3ff` (`citscisort` PR #14).

The spec's per-application checklist:

- [x] **Inventory.** Section 1. A test in the application fails on a new sign-in route that is
      neither closed nor listed, within the limits that section 1 gives.
- [x] **The closure is a switch.** `IBERCIVIS_ACCOUNT_ONLY`.
- [x] **The per-application step** (R6, R7). Wording awaits the shared template.
- [x] **The local guard** (R3, R4). Both tables must identify the same single account.
- [x] **The address changes only at the Broker** (ADR-0005). The admin, the claim copy and the
      profile page (section 1).
- [x] **Stale confirmations cleared.** Not needed (section 1).
- [ ] **The admin action of the protocol.** Not built.
- [ ] **Measured in production.** Waits until it is settled whether reading a production database
      is lawful.
- [ ] **Duplicates resolved** (R3). Waits on the measurement.
- [x] **Revocation is ready.** `end_every_sign_in`. Mailed links are the exception in section 1.
- [ ] **Staff reviewed** (R5). Both routes are built. Which account is the emergency one waits on
      the staff count in section 7, and is recorded in `docs/private/`.
- [x] **Mobile.** None.
- [x] **Machine credentials.** None known.
- [x] **Third-party clients.** Not an identity provider.
- [x] **Verified** against the local environment and the Broker on 2026-12-14, at `a9ea201`. With
      the switch closed every way in that section 1 named then was refused, on the API and in the
      web app. A staff account at a confirmed address linked on arrival and reached `/admin/`, then
      signed in again straight to it. A token issued before revocation was refused after it.
      Opening the single-use link asked, and its button signed in once. With the switch open each
      way in worked again. The two rows of `citscisort` PR #14 were verified on 2026-12-21, at
      `e30b3ff`. With the switch closed, a staff account in the admin got 403 from both password
      forms, and a POST to each changed no account. The user page and the user list linked to
      neither form. With the switch open, `/register` showed the sign-up form, and an account made
      there confirmed its address and signed in with its password.

**What the Cutover does not remove.** Every password hash stays in `auth_user` until the deletion
step the spec schedules after the date. An API token or a web session issued before the ways in
close lasts at most ten hours, and revocation on the day ends it sooner.
