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
- **Registration** is `POST /dj-rest-auth/registration/`. Since `issue #30` the React app no longer
  offers it. The Flutter client still does — `lib/api_service.dart` posts to it — and the endpoint
  stays open for that, although the client offers the Broker too on its `federation` branch
  (`issue #245`).
- **A Google provider of its own**: `POST /dj-rest-auth/google/`, with the application's own Google
  client. It does not pass through the Broker. A new Google login is connected to an existing
  account holding the same address (`users/adapters.py`,
  `AUTO_CONNECT_BY_EMAIL_PROVIDERS`), which is behaviour that predates the Broker and was narrowed to
  that one provider rather than removed.
- **The Broker** arrives as the `ibercivis` OpenID Connect provider (`issue #30`). An account it
  creates is a `SocialAccount(provider='ibercivis', uid=<Person Identifier>)` on a new `User` with
  no usable password. An address already held by an account is refused, unless the Account Link in
  `issue #460` offers that account. The offer requires `IBERCIVIS_ACCOUNT_LINKING`, off until the
  Cutover. Turning it off leaves existing links in place.
- **One library version differs between the branches.** `dj-rest-auth` is 7.2.0 on `federation`,
  in both of its dependency lists. On 6.0.0 two call sites raise a `TypeError` against the pinned
  allauth before any request leaves the process — the mechanism sits beside the pin in that
  application's `local_dev/requirements.txt` — so the code flow needs either this version or
  application code that absorbs both. The version was chosen over that code, which is the
  weighing ADR-0017's exception asks for rather than a case of the pin being immovable. `main`
  keeps 6.0.0, which is what production installs until the integration lands there; both lists on
  `federation` agree, so nothing deploying that branch is caught out (ADR-0017).
- **An account with no usable password survives in the Flutter client, but not at its password
  form.** That form posts to `/dj-rest-auth/login/`, which refuses such an account. A password is
  read nowhere else in the client — registration aside — and once signed in it holds a DRF token and
  nothing more, so the account arrives through the client's Broker button like any other. It can
  also arrive through the client's Google button, when its address is a Google account's: that
  route connects by address (above).
- A Person's work hangs off Django's own user: devices, tracks, measurements, missions, campaigns
  and stations. Nothing is keyed on an email address, which is what makes a move possible at all.
- Anonymous reading already exists and produces no account: `IsAuthenticatedOrReadOnly` serves the
  map, the aggregations and the reports to anybody. **Nothing about it needs migrating** (ADR-0006).

### Inventory for the Cutover

Read from this record's own sources at the commits in section 8. A row marked "not read" is an open
question, not an absence.

| Way in | Clients | What closes it |
|---|---|---|
| Registration, `POST /dj-rest-auth/registration/` | Flutter | Nothing yet; open for the Flutter client. |
| Password sign-in, `POST /dj-rest-auth/login/` | web, Flutter | Nothing yet. |
| Password reset | not read | Nothing yet. |
| The application's own Google, `POST /dj-rest-auth/google/` | Flutter; the web not read | Nothing yet. |
| Django's admin, `/admin/`, by username | staff | Nothing yet. |
| DRF tokens | web, Flutter | Revocation: every row deleted. |

Machine credentials: one ingest token per `Device`, authenticating an upload with no session. What
happens to them at the Cutover is pending in the spec. Role as identity provider to third parties:
none known.

## 2. Populations

Described by what each kind of account **has**, because that is what decides its steps:

- **A password and a confirmed address.** The ordinary case. Links on arrival after the Cutover.
- **A password and an address nobody confirmed.** Registered and never activated. It holds the
  address, and the guard (R4) refuses it whether linking is on or off. The spec links it once the
  production measurement is taken and does not reverse this, which is a change to the guard. Since
  `issue #30` the web offers no second registration.
- **A Google account of the application's own**, with no password. Its address was affirmed by
  Google, so it links on arrival like the first kind. **It has no other way in**, so it depends on
  the per-application step being in place on the date.
- **An account that is also a device owner.** Linking the account does not touch the `Device` or its
  ingest token. Whether the token is revoked on the day is pending (spec), and section 5 says what
  revoking costs.
- **Staff and superusers.** They sign in at `/admin/` with a **username**, which the Broker does not
  send. They arrive through the Broker like anyone else, and one emergency account survives (spec).

## 3. Requirements

Beyond what the spec requires of every application. One line each, each one testable.

- **R3** — No two `auth_user` rows share an address. allauth enforces uniqueness on its own
  `EmailAddress` table, not on `auth_user.email`, so rows created outside allauth can collide — and
  this application's `CustomRegisterSerializer` checks `User.objects.filter(email=...)` rather than
  `EmailAddress`, so the two tables can disagree.
- **R4** — The local guard (ADR-0018) reads a verified `account_emailaddress` row, and both tables
  must name the same single account. `dj-rest-auth` refuses the link outright, so the guard runs on
  the `ibercivis` path before allauth acts.
- **R5** — Staff reach `/admin/` after the Cutover, which takes a username the Broker does not send.
- **R6** — A Flutter release that signs in only through the Broker, without its own registration,
  password form or Google button, is published before the date.
- **R7** — The treatment of device ingest tokens is agreed before the date: they survive, or every
  device in the field is given a new one.

## 4. Order

The order of the day is the spec's. What is particular here:

- **The Flutter release (R6) ships early enough to be installed before the date.** Every build still
  calling the registration, password or Google endpoint stops working at the Cutover.
- **The `dj-rest-auth` move travels with the integration**, which is why both of `federation`'s
  lists carry it. Separated, the first sign-in through the Broker raises rather than answers.

## 5. Irreversible steps

- **Revoking a device's ingest token.** The token is shown once and a device in the field carries
  it. Revoked, every device needs a new one, and a Person who cannot reach theirs reflashes it.
- **Installed Flutter builds.** A build that calls the application's own endpoints cannot be
  withdrawn. What is done about it is pending in the spec.

## 6. Who acts

The team performs every step. These touch the production database:

| Step | Kind |
|---|---|
| The counts in section 7 | read |
| Resolving a shared address (R3) | write, authorised when taken |
| Revocation on the day: deleting every DRF token row, and ingest tokens if R7 says so | write, authorised when taken |

**Last sign of use**, when it is measured: the latest of
`authtoken_token.created`, the `SocialAccount`'s `last_login`, measurements, tracks and spectra
uploaded, devices registered and their ingest tokens issued, stations created and their last
reading, missions, campaigns and projects created, and the admin log. `REST_AUTH['SESSION_LOGIN']`
is `False`, so `last_login` moves only on Google and admin sign-ins, and a password sign-in leaves a
token only when none exists. Not the `updated_at` columns, which commands and the admin move.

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
  count of `is_staff` rows and their last login.
- **How many devices upload, and how often?** It sizes what revoking ingest tokens would cost (R7).
- **Does the web offer the application's own Google button, and where is password reset served?**
  Settled by reading `openred-react` and the API's URL configuration.
- **Which Flutter versions are installed, and which call the endpoints that close?** Settled by the
  release history and the stores' version distribution.

Each of those is a measurement of a production database or a store. Taken, the figures go to
`docs/private/`, never here.

## 8. Status

`not started` — nothing has been agreed with the maintainer. Written 2026-12-09 against
`Ibercivis/OpenRed` at `1c3de09`, `Ibercivis/openred-react` at `cdc134e`, and
`Ibercivis/openred-flutter` at `6cfc892`, all on `federation`. The two items built for
`issue #460` reach `federation` through Ibercivis/OpenRed#11, Ibercivis/openred-react#5 and
Ibercivis/openred-flutter#4.

The spec's per-application checklist:

- [ ] **Inventory.** Drafted in section 1; password reset and the web's Google button not read.
- [ ] **The closure is a switch.** Not built.
- [x] **The per-application step.** In both clients, shown when the guard (R4) offers an account
      here. An arrival at an address no account here holds is shown no terms. Wording awaits the
      shared template.
- [x] **The local guard** (R3, R4).
- [ ] **Measured in production.** Waits until it is settled whether reading a production database
      is lawful.
- [ ] **Duplicates resolved** (R3). Waits on the measurement.
- [ ] **Revocation is ready.** Not built.
- [ ] **Staff reviewed** (R5). Open.
- [ ] **Mobile** (R6). The Broker sign-in exists (`issue #245`); the release without the old ways in
      does not.
- [ ] **Machine credentials** (R7). Inventoried; their treatment is pending.
- [x] **Third-party clients.** Not an identity provider, as far as known.
- [ ] **Verified.** Waits on the switch.

**What the Cutover does not remove.** Every password hash stays until the deletion step the spec
schedules after the date. Device ingest tokens stay too, unless R7 revokes them.
