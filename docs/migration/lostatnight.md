# Migration — LostAtNight

LostAtNight's half of `docs/specs/spec-cutover.md`: what differs for this application at the
Cutover (ADR-0027), and the state of its checklist. What the spec already says is not repeated here.
See `docs/agents/migration-requirements.md` for how to read and extend it.

No figure appears here, and no finding read from a production database; section 7 names the
measurements still to take.

## 1. Identity today

- **django-allauth 65.15.0**, with `allauth.account` and `allauth.socialaccount`.
- The email address **is** the sign-in identifier: `ACCOUNT_AUTHENTICATION_METHOD = 'email'`,
  `ACCOUNT_USERNAME_REQUIRED = False`, `ACCOUNT_EMAIL_VERIFICATION = 'mandatory'`.
- Self-service registration and password recovery at `/accounts/`.
- **A Google provider of its own**: `allauth.socialaccount.providers.google`, configured in
  `SOCIALACCOUNT_PROVIDERS` with the application's own client id and secret, with a hardcoded
  "Sign in with Google" button in `templates/socialaccount/snippets/login.html`. This route does not
  pass through the Broker.
- A Person's work hangs off Django's own user: `GeoAttempt.assignedUser`, `Batch.user`,
  `UserProfile` (one-to-one). Nothing is keyed on an email address, which is what makes a move
  possible at all.
- Anonymous participation already exists and already behaves as the spec requires
  (`docs/specs/spec-shared-identification.md`, "Anonymity and visibility"): the attempt's
  user is left null when nobody is authenticated. **Nothing about it needs migrating.**
- **The Account Link is built and switched off** (`issue #462`). With `IBERCIVIS_ACCOUNT_ONLY`
  on, an arrival that the local guard (R1) accepts is asked first, at `/accounts/ibercivis/connect/`,
  instead of refused. Accepting attaches a `SocialAccount` for `ibercivis` to the existing user, and
  allauth then signs that user in. The code is `gdalface/existing_account.py`. The question waits in
  the session for ten minutes. allauth's own email authentication stays off for this provider,
  because it wipes the account's password. The page is the only way an existing account gets an
  Account Link, and nobody can remove the link themselves.

### Inventory for the Cutover

Read in `gdalface/urls.py`, `gdalface/adapters.py` and `user_profile/` at `e347808` on
`federation`. One client, the server-rendered web site; no mobile client is known.

| Way in | What closes it |
|---|---|
| Registration, `/accounts/signup/` | Closed at all times: `AccountAdapter.is_open_for_signup` answers no. It answers yes until the Cutover, from the switch (ADR-0027). |
| A first arrival through the application's own Google button | Not closed: `SocialAccountAdapter.is_open_for_signup` answers yes for every provider, so it still makes accounts. |
| Password sign-in, `/accounts/login/` | Nothing yet. |
| Password reset, `/accounts/password/reset/` | Nothing yet. |
| The application's own Google button | Nothing yet. |
| Django's admin, `/admin/` | Nothing yet. |
| Web sessions | Revocation: every session ended. |
| The staff export token (`ApiToken`, a Bearer token on `/api/v1/export/images/`, issued at `/user-profile/api-access/`) | Revocation, unless it is a machine credential; section 7. |

Role as identity provider to third parties: none.

### Routes that change the address

After the Cutover, the address changes only at the Broker (ADR-0005). Read on `federation` at
`4cc36e5`.

The profile form at `/user-profile/edit/` does not edit the address, and no API route writes it.

| Route | What closes it |
|---|---|
| allauth's `/accounts/email/`. No page links to it, but its URL works | The switch. Not built: the switch does not exist yet. |
| Django admin: the user form, and allauth's email addresses | The switch (spec, "The address after the Cutover"). Not built. |

**Stale confirmations** (spec, "The address after the Cutover"): not needed, if the local guard
reads the `EmailAddress` row of the present address. A confirmation here is allauth's
`EmailAddress.verified`, one row for each address.

**The `email` claim at each sign-in:** copied only when the sign-in creates the account. The copy at
each sign-in is not built.

## 2. Populations

Described by what each kind of account **has**, because that is what decides its steps:

- **A password and a verified address.** The ordinary case. Links on arrival after the
  Cutover.
- **A password and an address nobody ever confirmed.** Whether it links at the Cutover is the
  production measurement's (spec). Until then, the guard (R1) refuses it with the switch on or off,
  and a test asserts the refusal. If the measurement lets these accounts link, the change is one
  condition in the guard, the `verified` check, and it lands before the date, because the link opens
  on that date. If the measurement keeps them out, the spec's protocol for a refused Account Link
  handles them.
- **A Google provider account and no usable password.** Created through the app's own Google button;
  Django records an unusable password for a social-only signup. **These accounts have no other way
  in**, so they depend on the per-application step being in place on the date.
- **A Google provider account and a password.** Holds two ways in; both close on the date. No
  special handling.
- **Staff and superuser accounts.** They arrive through the Broker like anyone else. One emergency
  account survives (spec). Staff also hold the export token above.

## 3. Requirements

Beyond what the spec requires of every application.

- **R1** — The local guard (spec, "The Account Link") reads `EmailAddress.verified`. Sign-in here is
  allauth's own browser flow, so the per-application step is a page in this site's own templates. The
  guard offers an account only when all of these hold:
  - the `email_verified` claim on the ID token is true;
  - `auth_user` and `EmailAddress` each have exactly one row whose address differs from the
    `email` claim at most in letter case, and both rows belong to the same user;
  - that `EmailAddress` row is verified;
  - the user is active and has no `ibercivis` `SocialAccount` yet.

  The guard runs again, under a lock on the user, when the Person accepts.
- **R3** — No two accounts share an address, compared case-insensitively. If that ever stops being
  true, linking has to choose, and it must not choose on its own.
- **R4** — Each linked account keeps its `UserProfile`, its attempts and its statistics. The Person
  Identifier is added beside the existing user; nothing is re-keyed.
- **R5** — Anonymous participation is untouched and still reaches no Broker route.
- **R6** — Staff reach `/admin/` and the export API after the Cutover through the Broker, or through
  the emergency account.

## 4. Order

The order of the day is the spec's. What is particular here:

- **The security fixes this app needs first** (tracked privately; not Cutover work): one of them
  signs every user out when it is applied, and invalidates outstanding password-reset links.
  Deployed before the date, it is announced rather than discovered. Deployed on the day, it is part
  of the revocation and costs nothing extra.

## 5. Irreversible steps

None known beyond the spec's.

## 6. Who acts

The team performs every step. These touch the production database:

| Step | Kind |
|---|---|
| The counts in section 7 | read |
| Resolving a shared address (R3) | write, authorised when taken |
| Revocation on the day: ending every session and marking every `ApiToken` revoked | write, authorised when taken |

**Last sign of use**, when it is measured: the latest of `last_login`,
`GeoAttempt.assignedDateTime` and `finishedDateTime`, skips, tutorial steps, diploma downloads,
challenge enrolment, team membership and creation, review votes, `ApiToken.last_used`, cookie
consent, newsletter unsubscription, the `SocialAccount`, the admin log, and sessions. `last_login`
misses requests to the API and export tokens. Not `GeoAttempt.createdDateTime`, the empty slot's
creation.

## 7. Open questions

- **Is the app's own Google client deleted at Google, or kept and left unused?** Deleting it is one
  fewer secret to hold, but it cannot be undone quickly if the Cutover is reversed. Settled by the
  spec's pending question on reversal.
- **Does anything outside the web front end authenticate against this app?** No mobile client is
  known. Settled by searching for API consumers before the date.
- **Does anything automated hold an export token?** Settled by `last_used` on the rows not yet
  revoked. If something does, it is a machine credential and the spec's pending question applies.
- **How does `/admin/` recognise a staff member who arrives through the Broker?** Settled by trying
  it against the local environment with the switch closed.

## 8. Status

`not started` — nothing has been agreed with the maintainer. Written 2026-11-11 against
`Ibercivis/gdalface` at commit `99c560a09` on `main`. The inventory was read at `e347808` on
`federation`. `gdalface` PR #49 put the Account Link (`issue #462`) on `federation`, merged as
`807353d`.

Two of the security findings recorded privately for this app hold its Cutover date: they are fixed
before the date is set. They do not block building the Account Link or the closure.

The spec's per-application checklist:

- [ ] **Inventory.** Drafted in section 1; the export token is open.
- [ ] **The closure is a switch.** Not built. Registration is closed by its adapter at all times,
  not by a switch.
- [x] **The per-application step.** A page of the site's own, behind `IBERCIVIS_ACCOUNT_ONLY`
      (section 1). It shows the terms of use and the privacy policy. Accepting records the
      acceptance, and the version of the text, in `user_profile.IbercivisAccountConnection`. A first
      arrival with no account here still gets a new account with no step. Wording awaits the shared
      template. The composition's assertion (ADR-0029) waits until LostAtNight enables the link.
      Until then the cases are in the application's own suite.
- [x] **The local guard** (R1). In the same step.
- [ ] **The address changes only at the Broker** (ADR-0005). Section 1 lists two routes and the
      claim copy. None built.
- [x] **Stale confirmations cleared.** Not needed, if the guard reads the row of the present address
      (section 1).
- [ ] **The admin action of the protocol.** Not built.
- [ ] **Measured in production.** Waits until it is settled whether reading a production database
      is lawful.
- [ ] **Duplicates resolved** (R3). Waits on the measurement.
- [ ] **Revocation is ready.** Not built.
- [ ] **Staff reviewed** (R6). Open.
- [x] **Mobile.** None known.
- [ ] **Machine credentials.** Waits on the export-token question.
- [x] **Third-party clients.** Not an identity provider.
- [ ] **Verified.** Waits on the switch.

**What the Cutover does not remove.** Every password hash stays until the deletion step the spec
schedules after the date.
