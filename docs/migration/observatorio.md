# Migration — Observatorio de la Ciencia Ciudadana

What the Observatorio's existing accounts would need in order to move onto the Broker. Migration is
outside the committed scope; this record exists so that it is cheap if time allows. It is not a
commitment. See `docs/agents/migration-requirements.md` for how to read and extend it.

No figure here was measured. Section 7 names the measurements that would decide the populations
below.

This application is read from one side only so far: its code, on the `federation` branch, and a
local environment seeded from public sources. Nothing here comes from its production database.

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
  ever reached through the Broker. Two things hold that and not one — the pipeline it runs, and
  the named-backends tuple above, which still refuses if that pipeline setting is ever changed.
  The sign-in page says it before the button, which is what ADR-0007 asks of the point of choice
  (`issue #327`). An account it makes is a
  `UserSocialAuth(provider='ibercivis', uid=<Person Identifier>)` on a new user row with **no
  usable password**, and with `extra_data` empty.
- **The site is itself an OpenID Connect and OAuth 2 provider**, through `django-oidc-provider`
  0.8.3 at `/openid/` and `django-oauth-toolkit` 3.0.1 at `/o/`. Whatever is registered there
  authenticates **against this account store**, so those clients are downstream of any move and are
  not listed in the code. Section 7 names the measurement.
- **Argon2 first** in `PASSWORD_HASHERS` in production, so a password that moves nowhere still has
  to be rehashed by nothing: the store is not being removed (ADR-0007).
- A person's work hangs off the user row: projects they created or edit, organisations, platforms,
  resources, reviews, community posts and messages, events, blog posts, follows, bookmarks and the
  digest subscriptions. None of it is keyed on an address.
- **Anonymous use produces no account**, and the integration did not change that (ADR-0006). The
  catalogue, the map, the chat assistant and the community feed are all readable without signing
  in; there are anonymous rate limits and an anonymous visit counter to prove the public paths are
  meant to be public. There is no Anonymous Contribution here to migrate.

## 2. Populations

Described by what each kind of account **has**, because that is what decides its steps.

- **A password and a confirmed address.** The form path, activated. These are the accounts the link
  in ADR-0018 is written for: the evidence is already on the row.
- **A password and an address this site never confirmed.** Registered and never activated, so
  `is_active` is false and `Profile.email_verified` is false. ADR-0007's amendment of
  2026-11-24 is this population: the account holds the address, so an arrival at it is refused,
  and closing registration removes the only way it could be made again. Nobody in this state has a
  self-service way forward beyond the activation mail they were already sent.
- **No password, an address a provider affirmed.** Made by the Google or JOGL button. Its
  `Profile.email_verified` is set by the shared pipeline on the provider's word. Closing that
  button before the link exists locks these accounts out of their own contributions.
- **A password, and an address another account also holds.** Not possible: the address is unique at
  the database. ADR-0018's "an address the application holds on more than one account" is therefore
  empty here, and this is the only one of the five applications where that is a structural
  guarantee rather than a count.
- **Staff accounts.** They reach the Django admin, which authenticates with
  `ModelBackend` against this same store. A move that removed a password would remove an
  administrator's way in; nothing here proposes removing one.

## 3. Requirements

- **R1 — the shared pipeline's join is not the link.**
  `themes.netherlands.auth.pipeline.associate_by_email` joins on an address alone, with nothing
  verified on either side. It is **not** ADR-0018's link and must not be reached for as one. The
  Broker's backend runs a pipeline that leaves it out; a migration that enabled linking adds the
  guard ADR-0018 requires rather than pointing the Broker's route at this function.
- **R2 — a link needs this site's own confirmation of the address.** `Profile.email_verified` on
  the account being linked, and the Verified Email claim on the arriving Identity. Neither alone
  (ADR-0018).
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
- **R6 — whatever is registered at `/openid/` and `/o/` is inventoried before anything closes.**
  Those clients authenticate against this account store. An account whose password is removed stops
  working for them, and nothing in this repository knows what they are.

## 4. Order

- **Link before closing this site's own Google and JOGL buttons.** Closing them first locks out
  every account that has no password — they have no other way in, and no reset mail will give them
  one, because a reset sets a password on an account that never had one only if the address is
  reachable, which for this population it is.
- **Count the unconfirmed-address population before the closure is deployed, and decide.** Confirm,
  disable or leave them. Deploying first strands them: the address is taken, so the Broker refuses,
  and the account cannot be made again. The activation link already mailed still works; an expired
  one needs an administrator. ADR-0007's amendment.
- **Inventory the downstream clients (R6) before removing any password.** Afterwards the breakage
  arrives as somebody else's application failing to sign anybody in, with nothing naming this site
  as the cause.

## 5. Irreversible steps

- **Removing a password.** Not proposed; ADR-0007 keeps this site's sign-in with no sunset date.
  Named here because it is the only step that cannot be walked back, and because the arithmetic
  that would justify it is the one decision this record does not take.
- **Closing the Google or JOGL button.** Reversible as configuration, but an account locked out
  meanwhile may have asked for support, or given up, and neither is undone by reopening it.
- **Deleting an unconfirmed account to free its address.** The address becomes available and the
  row's history does not come back. A human's decision per account, never a pass.

## 6. Who acts

| Step | Who |
| --- | --- |
| Register the client, mint its secret | the Broker operator |
| Append the backend, declare the three settings | the app maintainer (done, `issue #326`) |
| Close the three registration paths | the app maintainer (done, `refactored_platform` PR #118) |
| Count the unconfirmed accounts before that is deployed | a human with database access (`issue #328`) |
| Check the closure by hand on the deployed site | Francisco Sanz (`issue #328`) |
| Enable the link, with ADR-0018's guard | the app maintainer |
| Confirm or disable an unconfirmed account | a human with database access |
| Inventory `/openid/` and `/o/` clients | a human with database access |
| Detach a link | an administrator, and only once the account has another way in |

## 7. Open questions

- **How many accounts hold no usable password?** `SELECT count(*) FROM auth_user WHERE password =
  '' OR password LIKE '!%'` against production. It decides whether the Google and JOGL buttons can
  be closed at all before linking exists. Measured locally the seed has none, which says nothing
  about production.
- **How many accounts are registered and never activated, and how old are they?**
  `is_active = false`, joined to `profiles_profile.email_verified`. It decides the size of the
  population with no self-service way forward.
- **How many addresses differ only in case?** Lower-case the column and group. R3 says why; it is
  cheap and nobody has run it.
- **What is registered at `/openid/` and `/o/`?** `oidc_provider_client` and
  `oauth2_provider_application`. Empty in the local environment, which is a property of the seed.
  R6 depends on the answer and no step that removes a password can be planned without it.
- **Does anything read `UserSocialAuth.extra_data` for the Google or JOGL routes?** Nothing found
  in the code. The Broker's route stores none either way; the question matters only if a migration
  ever rewrites those rows.

## 8. Status

`not started` — nothing has been agreed with the maintainer. Read 2026-12-04 against
`Ibercivis/refactored_platform` at `a5e4efb` on `federation`, which is where `issue #326`'s and
`issue #327`'s work has landed. The registration paths were read again at `0d85487`, after
`issue #328`'s. Section 1 describes what they add.

**What migration does not remove**: this site's own password store, which ADR-0007 keeps with no
sunset date, and the two provider buttons it holds of its own. An account that links keeps its
password, and the admin keeps authenticating against the same rows. The decision that would remove
any of it is not taken here.
