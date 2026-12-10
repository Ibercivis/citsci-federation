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
  Identifier>)` on a new `auth_user` row with no usable password. An address already held by an
  account is refused, so today no existing account is ever reached through the Broker.
- **No version pin moves for the integration.** dj-rest-auth 5.0.2 redeems a code against allauth
  0.57.0 without raising — it calls `provider.get_scope(request)`, which that allauth accepts — so
  the pair this application already runs is the pair the integration runs. ADR-0017's exception is
  not needed here, unlike OpenRed's.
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
  here to migrate** (ADR-0006), and the glossary's term describes nothing in this application.

### Inventory for the Cutover

Read in `api/config/urls.py` and `api/config/settings.py` at `e5d2b5e` on `federation`. One
client, the web front end; the API is reachable by anyone who calls it.

| Way in | What closes it |
|---|---|
| Registration, `POST /api/auth/registration/` | The web page no longer offers it (`issue #242`). Nothing closes the endpoint yet. |
| Password sign-in, `POST /api/auth/login/` | Nothing yet. |
| Password reset, dj-rest-auth's under `/api/auth/password/reset/` | Nothing yet. |
| The application's own Google, `POST /api/auth/google/` | Nothing yet. |
| Django's admin, `/admin/`, by username; the RQ dashboard at `/django-rq/` rides on its session | Nothing yet. See R5. |
| DRF tokens, one per account, refused ten hours after sign-in | Revocation: every `authtoken_token` row deleted. |
| Web sessions (`SessionAuthentication`, bounded by `session_lifetime.py`) | Revocation: every `django_session` row deleted. |

Machine credentials: none known. Role as identity provider to third parties: none.

## 2. Populations

Described by what each kind of account **has**, because that is what decides its steps:

- **A password and a confirmed address.** The ordinary case. Links on arrival after the Cutover.
- **A password and an address nobody confirmed.** Registered and never activated. It holds the
  address, so the Broker route is refused for it until the Cutover, and since `issue #242` the web
  offers no second registration. Its confirmation mail still works. Whether it links at the Cutover
  is the measurement's (R4).
- **A Google account of the application's own**, with no password. It links when the Person arrives
  through the Broker at the same address, with Google or any other Identity: the address is the only
  thing that matches the two. If the per-application step is not in place on the date, closing the
  Google route locks it out.
- **An account that has not accepted the current legal versions.** It exists and can reach two
  endpoints. It links like any other, and whoever verifies the Cutover must not read "403
  everywhere" as a broken link.
- **An account holding a newsletter or activity-mail consent.** `newsletter_opt_in_at` and
  `activity_emails_opt_out_at` on the profile are **proof of consent with a date**. They are not
  identity, and they are the thing most easily dropped by a step that rebuilds profiles.
- **Staff and superusers.** They sign in at `/admin/` with a **username**, and the username is
  machine-generated and shown nowhere. The Broker sends no username. Unlike the other applications,
  a staff member here may not know what their username is, which matters for the emergency account.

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
- **R5** — Staff reach `/admin/` after the Cutover, and the emergency account's holder knows its
  generated username.
- **R6** — A linked account keeps its `UserProfile` row rather than getting a fresh one, so the
  legal acceptance and the two dated mail consents survive.
- **R7** — The per-application step records the application's terms. `accept-legal` already records
  a versioned acceptance on the profile; whether the step builds on it is open (section 7).

## 4. Order

The order of the day is the spec's. What is particular here:

1. **Resolve R3 before the date.** A link under a duplicate address attaches the Person to whichever
   row `.first()` returned, silently, and section 5 says why that is not undoable.
2. **Decide `/admin/` before the date.** Django's admin takes a username; a Person arriving from the
   Broker has none, and the staff who administer the platform would lose the screen they administer
   it from.

## 5. Irreversible steps

- **Linking under a colliding address.** Undoing it means knowing which rows belonged to which
  account before, and nothing records that — the work hangs off one user row either way. There is
  no detaching (ADR-0027).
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
| Revocation on the day: deleting every `authtoken_token` and `django_session` row | write, authorised when taken |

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
- **How many accounts have not accepted the current legal versions?** A count of `UserProfile` rows
  whose two version fields differ from the current settings. It says how many accounts would appear
  broken to whoever verifies the Cutover.
- **How many staff and superusers are there, and does any of them sign in only at `/admin/`?** A
  count of `is_staff` rows and their last login. It settles who holds the emergency account.
- **How does `/admin/` recognise a staff member who arrives through the Broker?** Settled by trying
  it against the local environment with the switch closed.
- **Does the per-application step build on `accept-legal`?** Settled by the template the spec asks
  for, once agreed.

Each count is a measurement of a production database. Taken, the figures go to `docs/private/`,
never here.

## 8. Status

`not started` — nothing has been agreed with the maintainer. Written 2026-11-28 against
`Ibercivis/citscisort` at `6adcbce` on `main`, read for `issue #242`. The inventory was read at
`e5d2b5e` on `federation`.

The spec's per-application checklist:

- [ ] **Inventory.** Drafted in section 1; `/admin/` is open.
- [ ] **The closure is a switch.** Not built.
- [ ] **The per-application step.** Not built.
- [ ] **The local guard** (R4). Not built.
- [ ] **Measured in production.** Waits until it is settled whether reading a production database
      is lawful.
- [ ] **Duplicates resolved** (R3). Waits on the measurement.
- [ ] **Revocation is ready.** Not built.
- [ ] **Staff reviewed** (R5). Open.
- [x] **Mobile.** None.
- [x] **Machine credentials.** None known.
- [x] **Third-party clients.** Not an identity provider.
- [ ] **Verified.** Waits on the switch.

**What the Cutover does not remove.** Every password hash stays in `auth_user` until the deletion
step the spec schedules after the date. An API token or a web session issued before the ways in
close lasts at most ten hours, and revocation on the day ends it sooner.
