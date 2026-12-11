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
  - The web form, `POST /signup/`, which created the account **inactive** and mailed an activation
    link (`accounts/views.py`). `GET /signup/` now answers with a page pointing at the Ibercivis
    button, because mailed invitations still link there.
  - djoser's `POST /api/auth/users/`, with `SEND_ACTIVATION_EMAIL = True`.
  - A first arrival through Google or JOGL at an address the site does not hold, which made an
    account. An arrival at an address it holds still signs in.
  One setting, `REGISTRATION_OPEN`, closes all three; the spain theme sets it false
  (`accounts/registration.py`, `refactored_platform` PR #118). The one way a new account is made
  is the Broker's backend. Closing one path and leaving the others open would close nothing.
- **Sign-in**: the web form at `/login/`, rate-limited to 5 POSTs a minute per IP; and djoser's
  token endpoint, `POST /api/auth/token/login/`, answering with a DRF token.
- **Two providers of its own, both through `python-social-auth`**, and both reached under
  `/oauth2/`: **Google** (`google-oauth2`) and **JOGL** (`jogl`, the Netherlands theme's backend,
  listed in the Spain theme's backends as well). Neither passes through the Broker.
- **Its shared pipeline associates by email, on the address alone.**
  `themes.netherlands.auth.pipeline.associate_by_email` takes any arriving address, looks for a
  local account holding it, and attaches the arriving identity to that account. It checks neither
  that the arriving source affirmed the address nor that this site ever confirmed it. That
  behaviour predates the Broker and governs the Google and JOGL routes. R1 below is about it.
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
  The sign-in page says it before the button, which is what ADR-0007 asks of the point of choice
  (`issue #327`). An account it makes is a
  `UserSocialAuth(provider='ibercivis', uid=<Person Identifier>)` on a new user row with **no
  usable password**, and with `extra_data` empty.
- **The site is itself an OpenID Connect and OAuth 2 provider**, through `django-oidc-provider`
  0.8.3 at `/openid/` and `django-oauth-toolkit` 3.0.1 at `/o/` (`settings/base.py`,
  `core_code/urls.py`). Whatever is registered there authenticates **against this account store**,
  so those clients are downstream of any move. A client is a database row — `oidc_provider_client`
  or `oauth2_provider_application`, with the codes, tokens, grants and consents issued to it in the
  tables beside each — and nothing in the code, a fixture or a migration creates one. Nothing else
  in the code calls either library. `/openid/jwks` publishes no key, so no client can verify an
  RS256 ID token from it; a client signing with its own secret (HS256) still could. The toolkit's
  OpenID half is off (`OIDC_ENABLED` unset); its OAuth 2 endpoints are live.
- **`/o/token/` checks a password** for a client registered with the resource-owner password grant:
  the toolkit calls `authenticate()`, so `ModelBackend` answers it as it answers the sign-in form.
  It is a way in of its own.
- **Argon2 first** in `PASSWORD_HASHERS` in production. The hashes stay in the store after the
  Cutover, until the deletion step the spec schedules.
- A person's work hangs off the user row: projects they created or edit, organisations, platforms,
  resources, reviews, community posts and messages, events, blog posts, follows, bookmarks and the
  digest subscriptions. None of it is keyed on an address.
- **Anonymous use produces no account**, and the integration did not change that (ADR-0006). The
  catalogue, the map, the chat assistant and the community feed are all readable without signing
  in; there are anonymous rate limits and an anonymous visit counter to prove the public paths are
  meant to be public. There is no Anonymous Contribution here to migrate.

### Inventory for the Cutover

Read from this record's own sources at the commits in section 8.

| Way in | Clients | What closes it |
|---|---|---|
| Registration: `POST /signup/`, `POST /api/auth/users/`, a first provider arrival | web, API | `REGISTRATION_OPEN`, false in the spain theme (R4). |
| Password sign-in, `/login/` | web | Nothing yet. |
| djoser token sign-in, `POST /api/auth/token/login/` | API | Nothing yet. |
| Password reset | web, API | Nothing yet. |
| Google and JOGL, under `/oauth2/` | web | Nothing yet. |
| Django's admin, through `ModelBackend` | staff | Nothing yet. |
| Password grant, `POST /o/token/` | third-party clients | Nothing yet. Retiring the role (R6) removes it. |
| DRF tokens, and tokens issued at `/openid/` and `/o/` | API, third-party clients | Revocation: every row deleted. |

Machine credentials: none known. Role as identity provider to third parties: **yes**, at `/openid/`
and `/o/`. R6 recommends retiring it; the decision is pending in the spec.

## 2. Populations

Described by what each kind of account **has**, because that is what decides its steps.

- **A password and a confirmed address.** The form path, activated. These are the accounts the link
  in ADR-0018 is written for: the evidence is already on the row.
- **A password and an address this site never confirmed, inactive.** Registered and never
  activated, so `is_active` is false and `Profile.email_verified` is false. ADR-0007's amendment of
  2026-11-24 is this population: until the Cutover the account holds the address, so an arrival at
  it is refused, and closing registration removes the only way it could be made again. Whether it
  links at the Cutover is the production measurement's (spec, R2).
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
  case-sensitive (R3), so ADR-0018's "an address the application holds on more than one account" is
  not empty here once addresses are compared as a link must compare them. Where one row of such a
  pair is confirmed and the other is not, a link lands on the confirmed row, and the other is the
  unconfirmed population above.
- **Staff accounts.** They reach the Django admin, which authenticates with `ModelBackend`
  against this same store. After the Cutover they arrive through the Broker like anyone else, and one
  emergency account survives (spec, R7).

## 3. Requirements

- **R1 — the shared pipeline's join is not the link.**
  `themes.netherlands.auth.pipeline.associate_by_email` joins on an address alone, with nothing
  verified on either side. It is **not** ADR-0018's link and must not be reached for as one. The
  Broker's backend runs a pipeline that leaves it out; a migration that enabled linking adds the
  guard ADR-0018 requires rather than pointing the Broker's route at this function.
- **R2 — what a link needs from this site.** Until the Cutover, `Profile.email_verified` on the
  account being linked, and the Verified Email claim on the arriving Identity (ADR-0018). After it,
  an account this site never confirmed links too, unless the production measurement keeps it
  excluded (ADR-0027). The unconfirmed active population is where that measurement matters most.
- **R3 — the address comparison is case-insensitive or it is wrong.** `authtools`'s manager
  normalises only the domain part of an address (`BaseUserManager.normalize_email`), so
  `A@example.org` and `a@example.org` are two rows the database will accept. Any lookup that
  decides a link compares case-insensitively; the refusal written for `issue #326` already does.
- **R4 — every registration path closes, or none does.** Met on `federation`: the three in section 1
  read one setting. A migration that reopens one reopens all three, by that setting.
- **R4b — the one link this application could already have offered is refused, and this record is
  where it would be asked for.** `python-social-auth` associates an arriving Identity with whatever
  account the session holds, because `social_django` passes `user=request.user` into the pipeline,
  so "sign in with the password, then arrive through the Broker" needed no code at all — it needed
  code to *stop*. ADR-0018 rejects that as the rule and says an application may still require it,
  in its migration record, with the reason. Nothing in section 2 argues for it: the population that
  most needs linking is the one with no usable password, which this route cannot serve. So
  `issue #326` refuses it, at the matching address too, and a case asserts that. Raising it later
  costs one branch in `refuse_an_existing_account` plus the page ADR-0018 asks for, and it does not
  reopen anything closed here.
- **R5 — retired: nothing picks a backend by position.** `accounts/views.py` names `ModelBackend`
  outright (`refactored_platform` PR #110); it used to read `AUTHENTICATION_BACKENDS[1]`, and the
  Broker's backend being appended rather than inserted was all that kept an activation link from
  signing activated accounts in as `JOGLAuth`. A migration may reorder that tuple.
- **R6 — the provider role at `/openid/` and `/o/` is retired on the date, unless the inventory
  finds a client that uses it.** A recommendation, for the maintainers to decide (spec, Pending).
  - **Registered clients known: none.** Read from the code at `0d85487` and from the public
    endpoints: no client is created anywhere in the code, nothing calls either library, no
    repository in the organisation names either issuer
    (`docs/notes/2026-12-01-the-observatorio-runs-spanish-platform-and-commits-no-migrations.md`),
    and `/openid/jwks` publishes no key (2026-12-10). This rules out an RS256 client. It does not
    rule out a client registered in the running site, which only the database read in section 7
    settles.
  - **Keeping it costs** a sign-in page that must become the Broker's, two more sets of token tables
    to revoke, and a password check at `/o/token/` that the closure of the sign-in form does not
    close.
  - **Retiring it** is removing `oidc_provider` and `oauth2_provider` from `INSTALLED_APPS` and their
    two mounts from `core_code/urls.py`, on `federation`. The tables stay, unread.
  - **What would change it:** a row in either provider's client table with a code, token, grant or
    consent issued to it, or a request to either provider's endpoints that is not this project's own
    probe. Then that client's owner is asked before the date, and the role stays until they move.
- **R7 — staff reach the Django admin after the Cutover.** The admin authenticates with
  `ModelBackend`; a staff member arriving through the Broker needs a session the admin accepts.
- **R8 — an import command's account is neither linked nor erased.** Nobody arrives for it, so the
  spec's erasure of accounts nobody links would reach it. `Project.creator` and
  `Organisation.creator` are `CASCADE` (`projects/models.py:162`, `organisations/models.py:21`), so
  every imported project and organisation would go with it. It is excluded from that erasure by
  name, or its entries are given another creator first.

## 4. Order

The order of the day is the spec's. What is particular here:

- **Decide on the unconfirmed-address population before the date** (R2, `issue #328`). The count is
  taken; without a decision on it, the Cutover either strands working accounts or links them blind.
- **Inventory the downstream clients (R6) before the date.** Otherwise the breakage arrives as
  somebody else's application failing to sign anybody in, with nothing naming this site as the cause.
- **Google, JOGL and the password form close together**, by the same switch. Closing the providers
  alone leaves the form as a way in, and the form alone leaves the providers.

## 5. Irreversible steps

- **Deleting an unconfirmed account to free its address.** The address becomes available and the
  row's history does not come back. A human's decision per account, never a pass.
- **Retiring the provider role (R6)**, if that is decided. A third-party client that loses it has to
  integrate anew.

## 6. Who acts

The team performs every step. These touch the production database:

| Step | Kind |
|---|---|
| The counts in section 7 | read |
| Inventory of `/openid/` and `/o/` clients | read |
| Resolving a case-variant pair (R3) | write, authorised when taken |
| Revocation on the day: DRF tokens and the provider's tokens | write, authorised when taken |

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
- **Is anything registered at `/openid/` and `/o/`, and has it been used?** Counts of
  `oidc_provider_client` and `oauth2_provider_application`, and the latest row of
  `oidc_provider_code`, `_token` and `_userconsent` and of `oauth2_provider_grant`, `_accesstoken`
  and `_refreshtoken`, read-only against production. The toolkit's `cleartokens` is the only purge
  and nothing in the code schedules it, and `django-oidc-provider` deletes a code once it is exchanged but keeps its
  token, so an empty table means nothing was issued while the client existed. A client deleted
  earlier takes its rows with it, which only the application server's request log for those paths
  can show. Empty in the local environment, which is a property of the seed. R6's recommendation
  stands or falls on it.
- **Does anything read `UserSocialAuth.extra_data` for the Google or JOGL routes?** Nothing found
  in the code. The Broker's route stores none either way; the question matters only if a migration
  ever rewrites those rows.

## 8. Status

`not started` — nothing has been agreed with the maintainer. Read 2026-12-04 against
`Ibercivis/refactored_platform` at `a5e4efb` on `federation`, which is where `issue #326`'s and
`issue #327`'s work has landed. The registration paths were read again at `0d85487`, after
`issue #328`'s. Section 1 describes what they add. The identity providers (R6) were read at
`0d85487` on 2026-12-10.

The spec's per-application checklist:

- [ ] **Inventory.** Drafted in section 1.
- [ ] **The closure is a switch.** Registration only (R4); the rest not built.
- [ ] **The per-application step.** Not built.
- [ ] **The local guard** (R2). Not built; the refusal from `issue #326` compares case-insensitively.
- [ ] **Measured in production.** Waits until it is settled whether reading a production database
      is lawful.
- [ ] **Duplicates resolved** (R3). Waits on the measurement.
- [ ] **Revocation is ready.** Not built.
- [ ] **Staff reviewed** (R7). Open.
- [x] **Mobile.** None.
- [x] **Machine credentials.** None known.
- [ ] **Third-party clients** (R6). None in the code or the public endpoints; the database read
      waits until it is settled whether reading a production database is lawful.
- [ ] **Verified.** Waits on the switch.

**What the Cutover does not remove.** Every password hash stays until the deletion step the spec
schedules after the date, and so does the provider role at `/openid/` and `/o/` unless it is retired,
with the password check at `/o/token/`.
