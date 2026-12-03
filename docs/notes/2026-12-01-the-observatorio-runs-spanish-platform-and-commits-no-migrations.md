<!-- Research note, not a decision. Read against Ibercivis/refactored_platform on 1 December 2026:
     branch `spanish-platform` at 938e4a8 (30 November 2026) and `main` at 0b99a8b (28 September
     2026), cloned to a scratch directory; social-core at the tags 4.5.4, 4.6.0, 4.6.1, 4.7.0,
     4.8.0, 5.0.0, 6.0.0, 7.0.0, 7.3.0; social-app-django at 5.6.0; keycloak/keycloak at main;
     Django 5.2.16 in a throwaway virtualenv; and the public site over HTTPS. It answers the two
     checkboxes of `issue #243` and the third question they imply. Amended the same day with two
     read-only readings taken on the host: the deployed checkout's git state, and the two client
     counts section 2 had left open. Nothing was written anywhere, and no row was changed. -->

# The Observatorio runs `spanish-platform`, which commits no migrations and pins a `social-core` that sends no PKCE

**Verdict.** Both of `issue #243`'s open checkboxes are **answered from readable evidence**, and
neither needed a human. The deployed branch is **`spanish-platform`**: the live site serves an
OpenAPI 3 document whose title exists nowhere on `main`, and five independent sources agree. The
application **is** an OpenID provider — two of them, `django-oidc-provider` at `/openid/` and
`django-oauth-toolkit` at `/o/` — its discovery document is public, and **nothing has ever signed in
through either**: every client table is empty and no signing key was ever generated, which is why
the JWKS is an empty set. Measured, not inferred. Nothing in the `Ibercivis` org names it as an
issuer, and there is no question left for anybody here.

**On 1 December the branch was not what production ran.** The deployed checkout was **one commit
ahead of the branch tip on GitHub, and that commit was not on GitHub at all**, alongside
uncommitted edits to six tracked files — the one thing the research pass could not have found by
reading GitHub. The maintainer pushed all of it on 3 December 2026, so `federation` is cut from the
tip after all: `f530d688`. The measurement is kept because it says how this branch is written —
committed on the server, pushed later or not at all — which will happen again.

Walking the acceptance criteria against the source turned up two facts that cost more than either
checkbox. **The branch commits no migration files** — `.gitignore` has excluded them since April
2025 — so from a clean checkout `manage.py migrate` creates no application table and the whole test
suite errors on the first query. And **the pinned `social-auth-core==4.5.4` has no PKCE on its
generic OpenID Connect backend**, while every client in `broker/realm/base.json` enforces S256. A
local environment and the CI workflow both wait on the first, which is why the maintainer's leave to
commit the migration files was the answer that mattered; the second is why this integration is not
"mostly configuration".

**Read on only if** you are starting `issue #243`, cutting its `federation` branch, committing those
migration files, or costing a `python-social-auth` application against this Broker.

## 1. Which branch the service runs — ANSWERED FROM EVIDENCE

`spanish-platform`. Five sources, any two of which would do.

**The live site.** `GET https://ciencia-ciudadana.es/swagger.json` returns `"openapi": "3.0.3"` and
the title `Observatorio de la Ciencia Ciudadana en España — API`. That title is set in
`src/core_code/settings/spain.py:118-125` on `spanish-platform` and appears nowhere on `main`, whose
`src/core_code/urls.py:41-49` builds the schema with `drf_yasg` and the title `Platform API` — a
Swagger 2.0 document. `GET /api/chat/quota/` returns `200` with
`{"used":0,"limit":8,"remaining":8,"authenticated":false}`; the `embeddings` app that serves it
exists only on `spanish-platform`.

**The settings name the host.** `spain.py:59-63` lists `https://ciencia-ciudadana.es` in
`CSRF_TRUSTED_ORIGINS`; `base.py:258-259` explains a referrer policy in terms of that origin;
`base.py:128-130` and `141-149` reserve one Redis database and one RQ queue under the name
`observatorio`. On `main` the equivalent files name `citizenscience.nl` and
`analytics.citizenscience.eu`, and `main` carries a `membership` app and a `declarations` app the
Observatorio does not serve.

**The repository says so itself.** `docs/convergence-review-2026-08-12.md:9` is a two-column table
headed `origin/main (EU / ECSA)` and `spanish-platform (ciencia-ciudadana.es)`.

**The deploy configuration is committed on that branch.** `src/gunicorn.conf.py` hard-codes the
Unix socket path of the running service under the deployment account's home directory — the same
path the proxy in front of the site is configured against. `main` has no such file; it has a
Dockerfile and a Kamal-shaped deployment whose `config/deploy.*.yml` is gitignored.

**Recency and divergence.** `spanish-platform` last moved on 30 November 2026, `main` on
28 September 2026. They diverged at `d8c6ae4` (4 September 2025); since then `main` has 409 commits
`spanish-platform` does not have and `spanish-platform` has 121 `main` does not, across 710 files
(+107,375 / −54,335). `main` is a live line of development for a different deployment, not a stale
trunk — which is what makes this different from OpenRed, where `main` could simply be re-pointed
(`docs/notes/openred-live-branch.md`, `docs/agents/external-repos.md`).

`docs/private/` records the same branch for this service in its inventory, independently, and that
record is where the host details stay.

### The deployed tree had diverged from the branch — measured on the host

Read-only, 1 December 2026, in the service's checkout:

| Reading | Result |
| --- | --- |
| checked-out branch | `spanish-platform` |
| deployed `HEAD` | `2f9f9aa6`, 30 November 2026 10:45 +01:00 |
| `origin/spanish-platform` as the host has it | `938e4a80` — the same tip GitHub serves |
| `HEAD...@{u}` | **1 ahead, 0 behind**; merge base is the tip |
| `2f9f9aa6` on GitHub | **absent** — the REST API answers `422 No commit found` |
| tracked files modified | 6 (+28 / −9) |
| untracked paths | 4 |

So production runs one commit that exists on no remote, plus edits that are in no commit anywhere.
The host's last `fetch` was 3 October, while its remote-tracking ref holds a 30 November commit —
the ref moved on a push, so the branch is written from the server, which is how a commit comes to
live there and nowhere else.

**Asked, and closed at the source.** Cutting `federation` from the GitHub tip would have built
something the Observatorio does not run, which is the exact failure the first acceptance criterion
exists to prevent. Pushing was the maintainer's to do and they did it on 3 December 2026:
`f530d688` carries `2f9f9aa6`, the six modified files and three of the four untracked paths, and
`docs/difusion/` is deliberately left out as mail sent by hand. What survives the fix is the
mechanism — this branch is committed on the server and pushed afterwards, so its tip can lag what
runs. Check `HEAD` against the tip before cutting from it, here and on any host written the same
way.

**Read again on 3 December 2026, after the push.** The deployed checkout is on `spanish-platform`
at `f530d688`, `HEAD...@{u}` is **0 ahead, 0 behind**, and `git status --porcelain` holds one line:
`?? docs/difusion/`. So the tip GitHub serves and the code the service runs are now the same thing,
and the only untracked path left is the one the maintainer keeps out on purpose.

The host-side detail — paths, the file names, the last-fetch date — stays in `docs/private/`.

## 2. Is it a provider, and does anything sign in through it? — ANSWERED, AND NOW MEASURED

**It is a provider twice over, and one of the two is public.** `base.py:98` and `base.py:102` install
`oidc_provider` (`django-oidc-provider==0.8.3`) and `oauth2_provider`
(`django-oauth-toolkit==3.0.1`); `urls.py:123` mounts the first under `/openid/` and `urls.py:52`
the second under `/o/`. `base.py:324-326` sets `OIDC_SESSION_MANAGEMENT_ENABLE` and points
`OIDC_USERINFO` at `src/core_code/oidc_provider_settings.py`, an eleven-line function that copies
`email` and `name` into the claims and prints the user to standard output.

Measured on the live site, 1 December 2026:

| Request | Result |
| --- | --- |
| `/openid/.well-known/openid-configuration` | `200`, issuer `https://ciencia-ciudadana.es/openid` |
| `/openid/jwks` | `200`, `{"keys": []}` |
| `/openid/authorize` | `200`, "The client identifier (client_id) is missing or invalid" |
| `/openid/token`, `/openid/userinfo` | `405`, `401` — mounted and live |
| `/o/.well-known/openid-configuration` | `404` |

**The empty JWKS is the finding.** The discovery document advertises `RS256` and `HS256`, and
`django-oidc-provider` serves `/openid/jwks` from its own `RSAKey` rows. An empty set means
`creatersakey` has never been run, so the provider cannot sign an ID token with a public key. An
`HS256` client — one signing with its own secret — would still work, which is why this is evidence
and not proof.

**The OAuth toolkit's OIDC half is off.** `404` on its discovery path is what
`django-oauth-toolkit` 3.0.1 serves when `OIDC_ENABLED` is unset, and no `OAUTH2_PROVIDER` block
exists anywhere in the settings. Its OAuth2 endpoints are live.

**No code anywhere in the repository uses either library** beyond installing and mounting it: no
`Client`, no `Application`, no fixture, no data migration. `gh search code --owner Ibercivis` finds
nothing in the organisation that names this issuer, and none of the five locally checked-out
Brokered Apps points at it.

**The counts were read, and all three are zero.** Against the production database, read-only, under
`core_code.settings.production`, 1 December 2026:

```
oidc_provider_client:         0
oidc_provider_rsakey:         0
oauth2_provider_application:  0
```

`oidc_provider_rsakey` is the table `/openid/jwks` is served from, so the empty key set seen from
outside is explained from inside: `creatersakey` was never run. **No relying party has ever been
registered with either provider, and no ID token has ever been signed.**

So the consequence `issue #243` was worried about does not arise: the Observatorio does not sit on
both sides of the Broker. Two mounted providers with no clients and no keys are scenery. Whether
they should be unmounted as part of the integration is a question the integration may raise; it is
not a blocker, and it is not a `needs-info`.

The counts are a point in time. Nothing stops a client being registered later, which is the usual
reason a measurement goes in a dated note rather than into an ADR.

## 3. What the acceptance criteria need, and where the repository answers

### Answered from the source

**ID token verification is library code, and all four refusals are in it.**
`social_core/backends/open_id_connect.py` at 4.5.4 verifies the signature against the JWKS
(`find_valid_key`, lines 176-202, reloading the key set once on an unknown `kid`), then
`jwt.decode` with `audience=client_id` and `issuer=self.id_token_issuer()` (219-226) — covering
another key, another audience, another issuer and an expired token. `validate_claims` (154-174)
rejects a missing or unknown `nonce`, rejects `iat` older than `ID_TOKEN_MAX_AGE` (600 s) and
honours `nbf`; `at_hash` is checked when present (239-242). The nonce is minted in `auth_params`
(129-133) and stored through the `Association` model, which `social_django` already migrates. No
code of ours is needed for any of this.

**The pinned version sends no PKCE.** `requirements.txt:94-95` pins
`social-auth-app-django==5.6.0` and `social-auth-core==4.5.4`. At 4.5.4 the class is
`OpenIdConnectAuth(BaseOAuth2)` — and it is still `BaseOAuth2` at 4.6.0, 4.6.1, 4.7.0 and 4.8.0.
`BaseOAuth2PKCE` exists in that same file (`social_core/backends/oauth.py:467-530`) and the generic
backend does not inherit it until **5.0.0**, where it becomes
`OpenIdConnectAuth(BaseOAuth2PKCE)`. Every client in `broker/realm/base.json` sets
`pkce.code.challenge.method: S256`, and Keycloak's `PkceUtils.checkParamsForPkceEnforcedClient`
refuses an authorization request with no `code_challenge_method` at all
("Missing parameter: code_challenge_method"). So the pinned library cannot complete a sign-in
against a client declared like the four that exist.

Two routes, and the choice is the pull request's:

- **Mix the shipped mixin in.** `class <Name>(OpenIdConnectAuth, BaseOAuth2PKCE)` resolves
  correctly at 4.5.4: `OpenIdConnectAuth.auth_params` calls `super().auth_params`, which is the
  mixin's and adds `code_challenge`; `auth_complete_params` is only the mixin's and adds
  `code_verifier`. Roughly five lines in their repository — code, not configuration, so it answers
  to `docs/agents/brokered-app-integration.md`.
- **Raise the pin to 5.0.0 or later.** ADR-0017: not ours to raise.

**One trap either way.** `PKCE_DEFAULT_CODE_CHALLENGE_METHOD` is the lower-case string `"s256"` at
4.5.4; it becomes `"S256"` at 5.0.0. Keycloak compares the parameter to the client's configured
method with `codeChallengeMethod.equals(pkceCodeChallengeMethod)` — exact string match — so
`s256` is refused with "code challenge method is not matching the configured one". On 4.5.4,
`SOCIAL_AUTH_<BACKEND>_PKCE_CODE_CHALLENGE_METHOD = "S256"` is required, and
`generate_code_challenge` lower-cases the method for its own comparison, so the upper-case value
works and is sent as written.

**Where the Person Identifier goes.** `social_django.models.UserSocialAuth` stores `provider` and
`uid`, unique together, `uid` a `CharField(max_length=255)` (`models.py:33`, `:75`). `ID_KEY =
"sub"`, so `uid` is the Person Identifier, and `provider` is the backend's own name — ours to
choose, and not a name for the Identity Source. `EXTRA_DATA = ["id_token", "refresh_token",
("sub", "id")]` means `load_extra_data` writes the raw ID token into `extra_data` by default; the
pull request says whether it keeps that. (Contrast `allauth`, which has no field for it —
`docs/notes/2026-11-24-signing-out-across-the-brokered-apps.md`.)

**The user model takes an arrival without a settings change.** `AUTH_USER_MODEL = "authtools.User"`
(`base.py:203`), whose username field is the email address and which has no `username` column.
`social_django.storage` handles exactly that: `create_user` moves `username` onto the real username
field, and drops it when the model has no such field (`storage.py:72-91`). So `USER_FIELDS` needs
nothing. `USERNAME_KEY` is `preferred_username`, which this Broker fills from the address.

**Email association is their own function, and no setting switches it off.** The pipeline
(`spain.py:44-56`) puts `themes.netherlands.auth.pipeline.associate_by_email` fourth, ahead of a
`social_user` of theirs that honours whatever it returned. It is not `social_core`'s function:
`SOCIAL_AUTH_ASSOCIATE_BY_EMAIL` is never read, and it filters on no backend
(`pipeline.py:11-24`). The criterion "an arrival through the Broker never
connects to an existing account by email" therefore needs code — a guard on `backend.name` — not a
setting. The same file's `create_or_update_profile` (`:34-54`) branches on `backend.name`
explicitly, so the shape is already there to copy.

**`AUTHENTICATION_BACKENDS` is read by position.** `src/accounts/views.py:199` does
`user.backend = settings.AUTHENTICATION_BACKENDS[1]`, with a comment asserting that index 1 is
`ModelBackend`; under the `spain` theme index 1 is the JOGL backend (`spain.py:34-38`). Where a new
backend is inserted in that tuple changes which backend the activation link signs a new account in
with. Append, and say so in the pull request.

**Registration paths: two, both open.** The web form is `/signup/` →
`accounts.views.SignUpView` (`views.py:62-113`), with a reCAPTCHA field (`forms.py:108`), a 5/hour
per-IP limit (`views.py:75`), `is_active = False` and an activation mail. The API path is djoser,
mounted at `urls.py:115-116`: `POST /api/auth/users/` creates an account, with no reCAPTCHA, and
`DJOSER` in `base.py:210-218` leaves `user_create` at its default. A `GET` of that route returns
`401`, confirming it is mounted; nothing was posted to it. Both have to close, or ADR-0007's escape
clause has to be argued for one of them. Social sign-in enters at `/oauth2/`
(`src/themes/spain/urls.py:80`), and the one live social backend is Google.

**Anonymous use produces no account and never reaches the Broker.** DRF's project-wide default is
`IsAuthenticatedOrReadOnly` (`base.py:280-282`), the catalogue pages are public, and the chat
answers an unauthenticated caller against a per-IP daily quota — `/api/chat/quota/` returns
`"authenticated": false`. Nothing anonymous creates a user. The criterion is satisfiable by leaving
it alone, and measurable.

**PostGIS yes, Redis no — for the test suite.** The database engine is
`django.contrib.gis.db.backends.postgis` (`base.py:262-271`) and `pgvector` is pinned
(`requirements.txt:72`), so PostGIS and the `vector` extension are required. Redis is not: the
caches come from `django_redis` in `base.py` and `production.py` but `development.py:20-24` replaces
them with local memory, and Django's test runner swaps the RQ-backed mail backend for the in-memory
one. `manage.py` defaults to `core_code.settings.development` (`src/manage.py:9-11`), so that is
what `manage.py test` runs under — there is no `settings/test.py` on this branch, though `main` has
one. The workflow `issue #243` asks for needs PostGIS, GDAL and GEOS; Redis is optional and worth
dropping.

**The workflow already there never runs.** `.github/workflows/django.yml:4-7` triggers on pushes
and pull requests against `master`, and the repository has no `master` — only `main` and
`spanish-platform`. The same is true of the workflow on `main`. So "the workflow already in the
repository is not this one, and is left alone" costs nothing; and the 411 test functions across
22 files have no automation behind them today.

**The local environment's required settings.** `SECRET_KEY` and `PLATFORM_NAME` have no defaults
(`base.py:46-47`), and the `spain` theme additionally requires `FROM_EMAIL`,
`EMAIL_RECIPIENT_LIST` and `EMAIL_CONTACT_RECIPIENT_LIST` (`spain.py:90-93`). `DJANGO_THEME=spain`
selects the theme. Environment variables are read from `src/core_code/settings/local.env` and
nowhere else (`base.py:17-19`); `local.sample.reference.env` beside it is stale — it names neither
`PLATFORM_NAME` nor `DJANGO_THEME`. The Observatorio is absent from `docs/local-development.md`, so
it has no local environment at all.

### The migrations are not in the repository

`.gitignore:16-18` on `spanish-platform`:

```
# Migration files:
src/**/migrations/*.py
!src/**/migrations/__init__.py
```

16 files under `src/*/migrations/` are tracked and every one is an `__init__.py`. They were tracked
once — 277 files at `01a8ea7` — and removed deliberately at `5c0fffe`, "Remove tracked migration
files", 29 April 2025. `main` undid it at `ccb5b37`, "rebuild migrations and remove the blocker from
.gitignore", 17 July 2026, and tracks 68 migration files today. `spanish-platform` kept the blocker.

**An empty migrations package is worse than no package**, and this is the part worth measuring
rather than reasoning about. Django treats an app whose `migrations/` directory exists and contains
an `__init__.py` as *migrated, with zero migrations*: `migrate` has nothing to apply, and the test
runner's `run_syncdb` only covers apps it considers unmigrated, so it builds no tables either.
Reproduced with Django 5.2.16 on SQLite in a throwaway project — one app, one model, one test,
`migrations/` holding only `__init__.py`:

```
$ python manage.py showmigrations
demoapp
 (no migrations)
$ python manage.py test demoapp
django.db.utils.OperationalError: no such table: demoapp_thing
FAILED (errors=1)
```

So from a clean checkout of the branch the service runs: no local environment, no CI workflow, and
no test run of any kind.

**There are 373 of these files, not 15.** `docs/convergence-review-2026-08-12.md:14` says the branch
has "15 files (own history, matches production DB)"; counted on the deployed host on 3 December
2026, `find src -path "*/migrations/*.py" ! -name "__init__.py"` returns **373**, across 14 apps —
126 in `src/projects`, 75 in `src/resources`, 37 in `src/profiles`, 34 in `src/events`, 31 in
`src/organisations`, and a tail. `git check-ignore -v` confirms each is held out by `.gitignore:17`.
The names carry dates from 2020 onwards (`0002_auto_20200124_0956`), so this is six years of
incremental history, not a set anybody could regenerate: `makemigrations` from the models produces
one initial migration per app, matching neither the file names nor the rows in the production
`django_migrations`. **373 files that exist on that host and in the maintainer's working copies, and
nowhere else.**

This blocks four of `issue #243`'s criteria: the local environment, the `LOCAL-DEV.md`, migrate-and-
seed in `scripts/apps-up.sh`, and the GitHub Actions workflow. It is the only item on this list
that cannot be settled by reading or by our own code.

### Committing them overwrites the host's copies, silently — measured 3 December 2026

`git` refuses to clobber an untracked file, but an **ignored** one it treats as expendable and
replaces without a word. Reproduced in a throwaway pair of repositories: a clone holds
`app/migrations/0001_initial.py`, ignored by the same rule shape and invisible to `git status`;
upstream commits a **different** file at that path and lifts the rule in the same commit; the clone
pulls.

```
$ git pull
Updating b4932c9..1e360bd
Fast-forward
 .gitignore                     | 2 +-
 app/migrations/0001_initial.py | 1 +
 create mode 100644 app/migrations/0001_initial.py
$ cat app/migrations/0001_initial.py
# migracion generada con makemigrations, DISTINTA
```

No conflict, no "would be overwritten by merge", no mention of the file it destroyed.

So the deploy pull that follows this commit **replaces production's migration files with whatever we
committed**. If those were generated rather than copied, the `django_migrations` rows in the
production database then name migrations whose files no longer exist, and the next `migrate` runs
against a history it cannot reconstruct. The constraint is therefore stronger than "do not
regenerate": the committed files must be **byte-identical to the host's**, which is only achievable
by taking them from the host. Copied, the pull writes the same bytes and nothing happens.

Two rules follow, and neither is a preference:

1. **Take the files from the deployed checkout. Never `makemigrations`.** `main`'s own
   `ccb5b37` did rebuild them and tracks 68, which is precedent for the other deployment and not for
   this one — `spanish-platform`'s 15 match a different database.
2. **Never merge or cherry-pick that commit into `main`.** Two live deployments, two migration
   histories, and the branch whose `.gitignore` still blocks them is the one that would be
   corrupted.

### WHAT NEEDED A HUMAN, AND WHAT CAME BACK

Asked on 3 December 2026 and answered the same day. `issue #243` carries the answers; this note
keeps the measurements behind them.

1. **The migration files.** Granted, **on `spanish-platform` itself**, not only on `federation` —
   the maintainer's words. They come from the deployed checkout, which holds the only copy of the
   history `django_migrations` records in production; `makemigrations` would invent a different one.
   The `.gitignore` rule is lifted on that branch alone, so `main`'s second live deployment keeps
   its own.
2. **The pin stays where it is.** The subclass over `BaseOAuth2PKCE`, which `4.5.4` already ships,
   was never the maintainer's to approve and needed no asking — ADR-0017 only reserves raising the
   pin, which nothing here needs.
3. **Who hand-checks the registration closure** is still unnamed, and is due when the integration
   lands rather than before it starts.
4. **The unpushed commit was pushed.** The branch tip `f530d688` carries `2f9f9aa6`, the six
   modified files and three of the four untracked paths; `docs/difusion/` stays off the branch by
   the maintainer's decision, being mailing lists sent by hand. `federation` is therefore cut from
   the branch tip, and section 1's measurement is what the deployed host held before that push.

`docs/migration/observatorio.md` can be written from this note: the populations are legible from
the code — a local password, a Google account, a verified address on the profile — and the
`authtools` user model keys an account on its email. Any count behind that stays in `docs/private/`
(`docs/agents/migration-requirements.md`).
