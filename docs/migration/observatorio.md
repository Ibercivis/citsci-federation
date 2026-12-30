# Migration — Observatorio de la Ciencia Ciudadana

The Observatorio's half of `docs/specs/spec-cutover.md`: what differs for this application at the
Cutover (ADR-0027), and the state of its checklist. What the spec already says is not repeated here.
See `docs/agents/migration-requirements.md` for how to read and extend it.

No figure appears here, and no finding read from a production database; section 7 names the
measurements still to take.

## 1. Identity today

- **One account store, several front doors.** `Ibercivis/refactored_platform` is a Django 5.2.16
  site serving HTML templates and a DRF API from one process, with **`djoser` 2.3.1** for the API's
  account endpoints and **`social-auth-app-django` 5.6.0 / `social-auth-core` 4.5.4** for sign-in
  through another provider. There is no separate front end and no mobile client.
- **`authtools.User`**, whose `USERNAME_FIELD` is `email` and which has **no `username` column** at
  all. The address is therefore unique at the database, and it is the sign-in identifier. Nothing
  about an account is keyed on anything but its primary key, which is what makes a move possible.
- **A `Profile` row per account**, created by a `post_save` receiver on the user model
  (`profiles/signals.py`), holding `email_verified`, `activated_at` and `signup_source` among much
  else. `email_verified` is a gate rather than a record: the community pages check it before
  letting somebody post or be mailed.
- **Three registration paths, closed together.**
  - The web form, `POST /signup/`, which creates the account **inactive** and mails an activation
    link (`accounts/views.py`). With the switch on, `GET /signup/` answers with a page pointing at
    the Ibercivis button, because mailed invitations still link there.
  - djoser's `POST /api/auth/users/`, with `SEND_ACTIVATION_EMAIL = True`.
  - A first arrival through Google or JOGL at an address the site does not hold, which makes an
    account.
  All three are open until `IBERCIVIS_ACCOUNT_ONLY` is on, and all three close with it
  (`accounts/registration.py`, R4). With the switch on, the Google and JOGL buttons are closed
  outright, so they make no account and reach none. The Broker's backend is then the one way a new
  account is made. Closing one path and leaving the others open would close nothing.
- **Sign-in**: the web form at `/login/`, rate-limited to 5 POSTs a minute per IP; and djoser's
  token endpoint, `POST /api/auth/token/login/`, answering with a DRF token.
- **Two providers of its own, both through `python-social-auth`**, and both reached under
  `/oauth2/`: **Google** (`google-oauth2`) and **JOGL** (`jogl`, the Netherlands theme's backend,
  listed in the Spain theme's backends as well). Neither passes through the Broker.
- **Its shared pipeline associates by email.**
  `themes.netherlands.auth.pipeline.associate_by_email` takes an arriving address, looks for a
  local account holding it, and attaches the arriving identity to that account if it is active.
  For Google it also requires that Google confirmed the address (`refactored_platform` PR #120).
  It never checks that this site confirmed the address. That behaviour predates the Broker and
  governs the Google and JOGL routes. R1 below is about it.
  Since `issue #327` it runs for **named backends only** — a tuple beside it holding
  `google-oauth2` and `jogl`, which is every backend either theme configures — so those two are
  unchanged and anything else, the Broker's backend included, is declined by name. A migration that
  wanted this function to run for some new route would have to add it there.
- **The Broker arrives as a fourth backend**, `accounts.ibercivis_account.IbercivisAccountOpenIdConnect`
  (`issue #326`), appended to the **spain** theme's `AUTHENTICATION_BACKENDS` and in no other
  theme's. It runs its own pipeline, which leaves `associate_by_email` out: an arrival at an
  address the site already holds is refused rather than joined, so today no existing account is
  reached through the Broker before the Cutover. Two things hold that and not one — the pipeline it runs, and
  the named-backends tuple above, which still refuses if that pipeline setting is ever changed.
  The sign-in page says it before the button, as the spec asks in "Before the day"
  (`issue #327`). An account it makes is a
  `UserSocialAuth(provider='ibercivis', uid=<Person Identifier>)` on a new user row with **no
  usable password**, and with `extra_data` empty.
- **The link is built and switched off.** With `IBERCIVIS_ACCOUNT_ONLY` on, an arrival the
  guard admits (R2, R3) is asked first instead of refused, and accepting attaches the same
  `UserSocialAuth` row to the existing user (`issue #461`). The question waits in the session,
  not in `social_auth_partial`, so no token is written for an arrival that walks away. With it
  on, the sign-in page's notice says an existing account is reached, and a refusal names a person
  rather than a password.
- **No identity provider to third parties on `federation`.** `spanish-platform`, the branch
  ciencia-ciudadana.es runs, still mounts one at `/openid/` and one at `/o/` (R6).
- **Argon2 first** in `PASSWORD_HASHERS` in production. The hashes stay in the store after the
  Cutover, until the deletion step the spec schedules.
- A person's work hangs off the user row: projects they created or edit, organisations, platforms,
  resources, reviews, community posts and messages, events, blog posts, follows, bookmarks and the
  digest subscriptions. None of it is keyed on an address.
- **Anonymous use produces no account**, and the integration did not change that. The catalogue,
  the map, the chat assistant and the community feed are all readable without signing
  in; there are anonymous rate limits and an anonymous visit counter to prove the public paths are
  meant to be public. There is no Anonymous Contribution here to migrate.

### Inventory for the Cutover

Read from this record's own sources at the commits in section 8.
`accounts/ibercivis_account_only.py` names every route that the switch closes. A test beside it,
`TheInventory`, fails on a route that is neither closed nor listed with the reason it stays open.
It does not check the modules that it lists as content, such as `profiles`, nor the admin pages of
the models that keep no credential.

| Way in | Clients | What closes it |
|---|---|---|
| Registration: `POST /signup/`, `POST /api/auth/users/`, a first provider arrival | web, API | The switch (R4). The API answers 403 with the code `ibercivis_account_only`. |
| Password sign-in, `POST /login/` | web | The switch. `GET /login/` stays open, and shows only the Ibercivis button. |
| djoser token sign-in, `POST /api/auth/token/login/` | API | The switch, through `DJOSER['PERMISSIONS']`: 403 with the code. |
| The sign-in of DRF's browsable API, `/api-auth/login/`, which opens a session | web | The switch. |
| Password reset and its mailed link | web, API | The switch, on the pages and on djoser's two routes. |
| The activation link, which signs the account in, and djoser's activation and resend | web, API | The switch. |
| Password change | web, API | The switch. A password set while it is on would work once it is off. |
| Google and JOGL, under `/oauth2/` | web | The switch. The Ibercivis button, under `/oauth2/` too, stays open. |
| Django's admin password form | staff | The switch sends it to `/login/` (R7). |
| The admin's forms that add an account, set another account's password, mark an email confirmed or connect a sign-in | staff | The switch: adding an account, setting a password and connecting a sign-in answer 403. The email confirmation and a sign-in already connected become read-only. |
| The admin's form that makes a DRF token for an account, or gives a token to another account. The API accepts that token as a sign-in. | staff | The switch: both forms are refused. Deleting a token stays open. |
| DRF tokens, sessions, half-done sign-ins, and any token left in the retired providers' tables (R6) | API, web | Revocation: `manage.py end_every_sign_in` deletes every row. |

**Mailed reset and activation links are not revoked.** Nothing stores them, so nothing can delete
them. The switch refuses the routes that take them. If somebody turns the switch off again, a link
already mailed can work until it expires, three days after it was sent (`PASSWORD_RESET_TIMEOUT`).

Machine credentials: none known. Role as identity provider to third parties: none; retired (R6).
`djangorestframework-simplejwt` is installed, and no route issues a token with it.

### Routes that change the address

After the Cutover, the address changes only at the Broker (ADR-0005). Read on `federation` at
`4ff9ef2`.

| Route | What closes it |
|---|---|
| The profile form, `users/me/edit/` | The switch makes the field read-only, with a link to the Account Console (`SOCIAL_AUTH_IBERCIVIS_OIDC_ENDPOINT` + `/account`). A form that changes the email gets a form error and saves nothing. |
| djoser's `set_email/`, `reset_email/` and `reset_email_confirm/`, under `/api/auth/users/` | The switch: a 403 with the code `ibercivis_account_only`. `PATCH users/me/` never writes the address, because djoser keeps it read-only. |
| Django admin, the user form | The switch makes the address of an existing account read-only. |
| Django admin, the action of the protocol for a refused Account Link | Stays open, for staff with the permission to change accounts. It sets the Verified Email of the Person as the address of an account (row 5, below). |

**Stale confirmations** (spec, "The address after the Cutover"): needed. `Profile.email_verified`
survives a change of address in the profile form, so `accounts.ConfirmedEmail` stores the confirmed
address (R2). Staff run `manage.py clear_stale_email_confirmations` on the day, after the switch
is on. It refuses to run while the switch is off, because the profile form can still change the
address then. It skips each account that stores a Person Identifier, because an account that the
Ibercivis sign-in creates has no `ConfirmedEmail` row. It does not find an address that changed before the migration that added
`ConfirmedEmail`, because that migration recorded each address at that moment as the confirmed one.
The command does not record which accounts it changed, so take a copy of the database before the
run if the run must be reversible.

**The `email` claim at each sign-in:** `social-core`'s `user_details` step does not write `email`.
With the switch closed, a later step, `accounts.ibercivis_email.copy_the_email`, copies the claim
from the signed ID token, if `email_verified` is true. The step compares addresses
case-insensitively. If another account has the address, the step changes nothing and logs a line
with the ids of both accounts. If another account takes the address during the sign-in, the step
changes nothing and logs a line with the id of this account. A copied address also sets `Profile.email_verified` and the
`accounts.ConfirmedEmail` row, so the local guard still sees the two agree. The step runs only for
an account that signs in through the Broker, so the command for stale confirmations, which turns
the mark off on the other accounts, is not affected.

### The protocol for a refused Account Link

The spec's table, "When the application refuses the Account Link", gives the rows. Staff correct an
account with the admin action "Corregir para el inicio de sesión con Ibercivis" on the accounts list
(`accounts/corrections.py`, `issue #579`, `refactored_platform` PR #142). The action never creates an Account Link, and it refuses
an account that already has a Broker identity. What is particular here:

- **The record.** Each correction writes an `accounts.AccountCorrection` row for each account that
  it changes: who, when, the row, the proof, the reason, and the values before and after. The admin
  shows the rows and lets nobody write, change or delete one. The correction is also an entry in the
  history of each account in the admin.
- **Row 1** applies only where a `ConfirmedEmail` row exists and differs from the present address.
- **Row 2 accepts only the team's judgement as its proof.** An inactive account becomes active only
  if nobody ever activated it: it never signed in, `Profile.activated_at` is empty, and the admin
  history has no entry for it except a correction. `activated_at` exists only since October 2026,
  so `activated_at` alone does not show an earlier activation. Any other inactive account is row 4,
  and the correction refuses it.
- **Row 3 changes the guard.** A deactivated account still has the address, so the guard would still
  count two holders. So the guard does not count an inactive account that a row-3 correction
  deactivated. If somebody makes that account active again, the guard counts it again. No
  correction makes it active. Row 3 refuses to deactivate an account that has a Broker identity.
- **Row 5 is the one way staff change an address** while the switch is on. The new address must not
  be the address of another account, in any letter case.

The action works with the switch on or off.

## 2. Populations

Described by what each kind of account **has**, because that is what decides its steps.

- **A password and a confirmed address.** The form path, activated. These are the accounts that the
  Account Link is meant for: the evidence is already on the row.
- **A password and an address this site never confirmed, inactive.** Registered and never activated,
  so `is_active` is false and `Profile.email_verified` is false. Until the Cutover the account has
  the address, so the site refuses an arrival at it. Closing registration removes the only way to
  make the account again. Whether it links at the Cutover is the production measurement's (spec,
  R2).
- **An address this site never confirmed, active.** `Profile.email_verified` is false but
  `is_active` is true, so a never-confirmed address does not imply an inactive account. Unlike the
  inactive kind they can sign in, so excluding them from the link at the Cutover locks out working
  accounts. R2 is what decides it. Three paths in the code make them:
  - activation by the mailed link before `fe56c27` (2026-05-24), which set `is_active` and not
    `email_verified`;
  - the Django admin, because `authtools.User.is_active` defaults to true and
    `Profile.email_verified` to false;
  - `import_fecyt` and `import_candidatos`, below.
- **An import command's account.** `import_fecyt.py:181` and `import_candidatos.py:87` each create
  one, active, with an unusable password and no provider link, as the `creator` of every entry they
  import. No Person stands behind it. R8 is about it.
- **No password, an address a provider affirmed.** Made by the Google or JOGL button. Its
  `Profile.email_verified` is set by the shared pipeline on the provider's word, so it links on
  arrival. **It has no other way in**, so it depends on the per-application step being in place on
  the date.
- **An address another account also holds, in a different case.** The unique constraint is
  case-sensitive (R3), so this population is not empty here once addresses are compared as a link
  must compare them. Where one row of such a pair is confirmed and the other is not, a link lands on
  the confirmed row, and the other is the unconfirmed population above.
- **Staff accounts.** They reach the Django admin, which authenticates with `ModelBackend`
  against this same store. After the Cutover they arrive through the Broker like anyone else, and one
  emergency account survives (spec, R7).

## 3. Requirements

- **R1 — the shared pipeline's join is not the link.**
  `themes.netherlands.auth.pipeline.associate_by_email` joins on an address that this site never
  verified, and that only Google's route checks at the source. It is **not** the Account Link of
  ADR-0027, and nobody may use it as one. The Broker's backend runs a pipeline that leaves it out.
  The link is a step of that pipeline, `accounts.existing_account.offer_to_connect` (`issue #461`),
  and never calls this function.
- **R2 — what an Account Link needs from this site.** Two halves (spec, "The Account Link").
  The arriving half is the `email_verified` claim from the ID token, whose signature was checked,
  and not from the userinfo body merged over it. This site's half is `Profile.email_verified` on
  the account, at the address it was confirmed at. `email_verified` survives a change of address
  in the profile form, so `accounts.ConfirmedEmail` stores the confirmed address. The migration
  that adds it fills it from every account already verified. The guard also asks that the account
  is active and has no Broker identity already.
  After the Cutover, an account this site never confirmed links too, unless the production
  measurement keeps it out (spec, "The Account Link"). The unconfirmed active population is where
  that measurement matters most. Until then, the guard refuses such an account whether the link is
  on or off. If the measurement lets these accounts link, that change lands before the date,
  because the link opens on that date (section 4). If the measurement keeps them out, the spec's
  protocol for a refused Account Link handles them. For an active account, two conditions in
  `account_to_connect` refuse it: `email_verified`, and the `ConfirmedEmail` row. For an inactive
  account, `is_active` refuses it as well.
- **R3 — the address comparison is case-insensitive or it is wrong.** `authtools`'s manager
  normalises only the domain part of an address (`BaseUserManager.normalize_email`), so
  `A@example.org` and `a@example.org` are two rows the database will accept. Any lookup that
  decides a link compares case-insensitively, and both the refusal written for `issue #326` and
  the guard do.
- **R4 — every registration path closes, or none does.** The three in section 1 close with
  `IBERCIVIS_ACCOUNT_ONLY`, and stay open until the Cutover (ADR-0027). A migration that reopens
  one reopens all three, by that setting.
- **R4b — the one link this application could already have offered is refused, and this record is
  where it would be asked for.** `python-social-auth` associates an arriving Identity with whatever
  account the session holds, because `social_django` passes `user=request.user` into the pipeline,
  so "sign in with the password, then arrive through the Broker" needed no code at all — it needed
  code to *stop*. ADR-0027 rejects that as the rule and says an application may still require it,
  in its migration record, with the reason. Nothing in section 2 argues for it: the population that
  most needs linking is the one with no usable password, which this route cannot serve. So
  `issue #326` refuses it, at the matching address too, with the link switched off and on, and a
  case asserts each. Raising it later costs one branch in `offer_to_connect` and the condition in
  `existing_account.connect` that refuses a signed-in session, and it does not reopen anything
  closed here.
- **R5 — retired: nothing picks a backend by position.** `accounts/views.py` names `ModelBackend`
  outright (`refactored_platform` PR #110); it used to read `AUTHENTICATION_BACKENDS[1]`, and the
  Broker's backend being appended rather than inserted was all that kept an activation link from
  signing activated accounts in as `JOGLAuth`. A migration may reorder that tuple.
- **R6 — retired: the provider role at `/openid/` and `/o/`.** The maintainer decided it on
  2026-12-11 (`issue #453`). The European platform, which runs `main`, set the role up so that its
  Moodle signs people in with their accounts there; this platform never used it. Removed on
  `federation` by `refactored_platform` PR #119: `django-oidc-provider` at `/openid/`,
  `django-oauth-toolkit` at `/o/`, their settings and their pins. Reverting it brings the role back.
  - **Nothing on `main` changes.** The European deployment keeps both libraries on its own branch.
  - **Reading the code and the public endpoints could not have found that client.** It lived in
    another deployment's database and in Moodle's own configuration.
  - **The tables stay, and their tokens are revoked on the date with the rest**, as the spec asks.
    Nothing reads them once the role is gone; revoking them is what keeps a revert from reviving one.
- **R7 — staff reach the Django admin after the Cutover.** The site and the admin share one origin
  and one session. The admin accepts the session of an active staff account, whatever backend
  signed it in. So a staff member signs in on `/login/` through the Broker, and then opens
  `/admin/`, and the admin's password form sends staff to `/login/`. Signing out of the admin
  also ends the session at the Broker, as signing out of the site does. Otherwise, on a shared
  computer, the next person could open the admin with that session. If the Broker cannot be
  reached, a shell on the server prints a single-use link with `manage.py admin_sign_in_link
  <email>`, the same command as in CitSciSort, OpenRed and Geonity. The link starts with `HOST`,
  the setting that holds this site's address. `docs/private/` says how to use it, and will name the
  emergency account once somebody chooses it (`issue #698`).
- **R8 — an import command's account is neither linked nor erased.** Nobody arrives for it, so the
  spec's erasure of accounts nobody links would reach it. `Project.creator` and
  `Organisation.creator` are `CASCADE` (`projects/models.py:162`, `organisations/models.py:21`), so
  every imported project and organisation would go with it. It is excluded from that erasure by
  name, or its entries are given another creator first.

## 4. Order

The order of the day is the spec's. What is particular here:

- **Decide on the unconfirmed-address population before the date** (R2, `issue #328`). The count waits
  on the same question as the measurement in section 8; without a decision on it, the Cutover either strands working accounts or links them blind.
- **Google, JOGL and the password form close together**, by the same switch. Closing the providers
  alone leaves the form as a way in, and the form alone leaves the providers.
- **The link opens as the switch closes.** The switch is `IBERCIVIS_ACCOUNT_ONLY`, the name in every
  application (spec, "The closure is a switch"). It is off on `federation`. It closes every way in
  of section 1, and it turns on the link. It moves the link the other way
  from registration (R4): turning the switch on turns registration off and the link on, so that the
  link is on from the moment every other way in is shut. One setting means the closure can never
  run with the link off. In that state, every arrival at an account here would be refused and
  sent to a way in the closure has just shut, and an account with no usable password would have no
  way in at all.

## 5. Irreversible steps

- **Deleting an unconfirmed account to free its address.** The address becomes available and the
  row's history does not come back. A human's decision per account, never a pass.

## 6. Who acts

The team performs every step. These touch the production database:

| Step | Kind |
|---|---|
| The counts in section 7 | read |
| Resolving a case-variant pair (R3) | write, authorised when taken |
| Revocation on the day, `manage.py end_every_sign_in`: tokens, sessions, half-done sign-ins and the retired providers' tokens | write, authorised when taken |
| Clearing the stale confirmations on the day, after the switch is on, `manage.py clear_stale_email_confirmations` (section 1) | write, authorised when taken |

**Last sign of use**, when it is measured: the latest of `last_login`,
`profiles_loginevent.created_at`, `profiles_profile.last_activity`, `profiles_activeday` rows with
`source = 'middleware'`, `comunidad_visitadia`, community posts, likes, messages and reads,
`embeddings_chatusage`, social links, and catalogue entries created. `last_activity` covers a
remembered session, which runs up to 30 days without a sign-in. Not `activeday` rows of another
`source`, which a command rebuilds from other columns, nor an import command's entries (R8).

## 7. Open questions

- **How many accounts hold no usable password?** `SELECT count(*) FROM auth_user WHERE password =
  '' OR password LIKE '!%'` against production. It sizes the population that depends entirely on
  the per-application step. Measured locally the seed has none, which says nothing about
  production.
- **Which of the three paths in section 2 made the accounts that exist?** Settled by comparing the
  dates these accounts joined against 2026-05-24 and the admin log.
- **Does anything read `UserSocialAuth.extra_data` for the Google or JOGL routes?** Nothing found
  in the code. The Broker's route stores none either way; the question matters only if a migration
  ever rewrites those rows.

## 8. Status

`not started` — nothing has been agreed with the maintainer. Read 2026-12-04 against
`Ibercivis/refactored_platform` at `a5e4efb` on `federation`, where the work of `issue #326` and
`issue #327` is merged. The registration paths were read again at `0d85487`, after
`issue #328`'s, and the shared pipeline at `751c320`, after `refactored_platform` PR #120. Section 1 describes what they add.
The link (`issue #461`) is on `federation` at `714461a` (`refactored_platform` PR #122). The
work of `issue #556` on the address is on `federation` at `4ff9ef2` (`refactored_platform` PR #123).
The closure (`issue #467`) is on `federation` at `50df924` (`refactored_platform` PR #132).

The spec's per-application checklist:

- [x] **Inventory.** Section 1. A test in the application fails on a new sign-in route that is
      neither closed nor listed, within the limits that section 1 gives.
- [x] **The closure is a switch.** `IBERCIVIS_ACCOUNT_ONLY` closes every way in of section 1, and
      registration follows it (R4). On `federation` at `50df924` (`refactored_platform` PR #132).
- [ ] **The per-application step.** Built for an arrival at an account this site holds: a page of
      the site's own, at `/login/ibercivis/connect/`, behind `IBERCIVIS_ACCOUNT_ONLY`,
      off (`issue #461`). It shows the terms, and accepting records the acceptance and the version
      of the text in `accounts.IbercivisAccountConnection`. A first arrival with no account here
      still gets a new account with no step, no terms and no record. Wording awaits the shared
      template.
- [x] **The local guard** (R2, R3). In the same step (`issue #461`).
- [x] **The address changes only at the Broker** (ADR-0005). The three routes, the claim copy
      and the profile page (section 1).
- [ ] **Stale confirmations cleared.** Needed (section 1). The command is built (`issue #578`).
      It runs on the day of the Cutover (`issue #476`).
- [ ] **The admin action of the protocol.** Built (section 1, `refactored_platform` PR #142). It
      counts once it is on `federation`.
- [ ] **Measured in production.** Waits until it is settled whether reading a production database
      is lawful.
- [ ] **Duplicates resolved** (R3). Waits on the measurement.
- [x] **Revocation is ready.** `manage.py end_every_sign_in`, on `federation` at `50df924`
      (`refactored_platform` PR #132). Mailed links are the exception in section 1.
- [ ] **Staff reviewed** (R7). Staff reach the admin through the Broker, and the emergency account
      through the single-use link. The maintainer has not reviewed this, and nobody has named the
      emergency account yet (`issue #698`).
- [x] **Mobile.** None.
- [x] **Machine credentials.** None known.
- [x] **Third-party clients** (R6). None: the provider role is retired.
- [x] **Verified** against the local environment and the Broker on 2026-12-26, at `50df924` on
      `federation`. With the switch `IBERCIVIS_ACCOUNT_ONLY` on, the site refused every way in of
      section 1 that a visitor can try, on the web and on the API, and `/login/` offered only the
      Ibercivis button. The application's tests cover the admin's forms. A Person registered at the
      Broker with the confirmed address of a staff account here. Sent from `/admin/` to `/login/`,
      the Person accepted on `/login/ibercivis/connect/`, and came back to `/admin/` in that
      account. In the same browser, the Person then signed in to LostAtNight, and the Broker asked
      for no password. LostAtNight showed the same Person Identifier. The Conformance Suite passed
      in the Observatorio's CI at `50df924` with the switch `IBERCIVIS_ACCOUNT_ONLY` off. Since
      `2de2a1c` (`refactored_platform` PR #133), which changes only the CI and the suite's files, it
      runs with the switch off and on, and both passed (ADR-0029). Revocation refused an API token issued
      before it, and ended the session. Signing out of the admin ended the session at the Broker:
      the next sign-in asked for the password. The single-use link opened the admin once. With the
      switch off, `/login/` showed the password form and Google again, the API's token sign-in
      worked, and the password reset and sign-up forms opened. Nobody tried a sign-in with Google or
      JOGL, because the local environment does not have their credentials.

**What the Cutover does not remove.** Every password hash stays until the deletion step the spec
schedules after the date.
