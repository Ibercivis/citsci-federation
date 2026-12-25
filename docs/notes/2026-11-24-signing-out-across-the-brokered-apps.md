<!-- Research note, not a decision. Read and measured 24 November 2026: `gdalface` at `a70f435`,
`citsci-api` at `24de7ac` and `Geonity` at `aede9ae`, each on `federation`; `django-allauth` 65.15.0
and `dj-rest-auth` 7.2.0 from PyPI; Keycloak at the tag of the pinned image
(`broker/Dockerfile:129`); and the live Broker of `pnpm broker:up`. OpenRed read and measured
1 December 2026: `OpenRed` at `758c41c` and `openred-react` at `28d29e1`, both on `federation`, with
`django-allauth` 65.0.2 and `dj-rest-auth` 7.2.0 as installed in the running `openred-api`
container. CitSciSort read and measured 1 December 2026: `citscisort` at `0e4a3e8` on `federation`,
with Django 4.2.7, `django-allauth` 0.57.0, `dj-rest-auth` 5.0.2 and PyJWT 2.9.0 as installed in the
running `citscisort-local-api` container. The `LogoutTokenMapper` route built and measured
1 December 2026, at the Broker of the running composition, on the branch
`issue-158-logout-token-mapper` (`PR #279`, closed unmerged). The Observatorio read and measured
7 December 2026: `refactored_platform` at `5481bea` on `federation`, with Django 5.2.16,
`social-auth-core` 4.5.4 and `social-auth-app-django` 5.6.0 as installed in the running local `web`
container. Its half 1 run the same day in Chromium, `refactored_platform` at `76d9491` on
`federation`, against the Broker of the running composition. CitSciSort's half 1 run the same day
in Chromium, `citscisort` at `cbfdbb0` on `federation`, against that Broker, its local environment
pointed at the Broker's HTTPS address as `Ibercivis/citscisort` branch
`local-sign-in-service-over-https` describes. -->

# What signing out costs, application by application

**Verdict.** Story 17 needs both halves — RP-initiated logout and back-channel logout — and neither
is available to a relying party at any version the applications pin. `django-allauth` 65.15.0
implements RP-initiated logout only as an **OpenID Provider**
(`allauth/idp/oidc/internal/flows.py:7`); its relying-party OpenID Connect provider exposes two
URLs, `login/` and `login/callback/`
(`allauth/socialaccount/providers/openid_connect/urls.py`), and nothing else. OpenRed pins 65.0.2,
which has no `allauth/idp/` at all and the same two URLs, so the older pin offers less and never
more. CitSciSort pins 0.57.0, older again: no `allauth/idp/`, the same two URLs, and no
`socialaccount/internal/` at all. `dj-rest-auth` 7.2.0's `LogoutView` deletes a DRF token and knows
nothing of a provider; 5.0.2's does the same in the same lines. So every logout path is written by
hand, per application, at all four pins.

The Observatorio signs in through `social-auth-core` 4.5.4 rather than allauth, and that library
offers no more. Its generic OpenID Connect backend has no logout at all, `social_django` routes
`login/`, `complete/` and `disconnect/` and nothing else, and the only logout in the package is
SAML's (`social_core/backends/saml.py:360`).

ADR-0016's test does not discharge story 17, and the difference is worth stating: that rule weighs a
**rule of ours** against the bespoke code it would force, and story 17 is a story the spec commits
to, not a rule we may drop on cost. What the measurements below bear on is which shape of the build
is cheapest, and one of them moves work out of the applications and into this repository.

**Three things change what that build is.**

**The ID token cannot be kept by setting a flag.** `SOCIALACCOUNT_STORE_TOKENS` governs
`SocialToken`, and `SocialToken` has no field for an ID token: `token` is the access token,
`token_secret` the refresh token (`allauth/socialaccount/models.py:157`), and the model is those
same three fields at OpenRed's 65.0.2 (`:156`) and at CitSciSort's 0.57.0 (`:155`). Turning the
setting on stores no `id_token_hint`.
The raw compact JWT exists for the length of one function call, as
`kwargs["response"]["id_token"]` inside `complete_login`
(`allauth/socialaccount/providers/oauth2/views.py:148`), and the OpenID Connect adapter keeps only
its decoded claims (`.../openid_connect/views.py:52`). 0.57.0 hands the same dict to the same call
(`oauth2/views.py:153`) and its adapter does not read the token at all: it asks `userinfo`
(`.../openid_connect/views.py:50`). An application that wants the token must intercept that call.

**`client_id` instead of `id_token_hint` cannot buy its way out of the confirmation page.**
RP-Initiated Logout 1.0 §2: *"the OP MUST ask the End-User this question if an `id_token_hint` was
not provided"*. It is a requirement on any conformant provider, not a Keycloak choice, and Keycloak
honours it unconditionally while a Broker session exists (`LogoutEndpoint.java:177`, and measured
below).

**The logout token's `sub` is not the Person Identifier.** Measured on the live Broker: the ID token
carried `sub = 1e05074f-…-d429832a91cd@ibercivis.es`, the logout token for the same sign-in carried
`sub = 1e05074f-…-d429832a91cd`. `DefaultTokenManager.initLogoutToken` sets the subject from
`user.getId()` and then applies only mappers implementing `LogoutTokenMapper`
(`services/.../jose/jws/DefaultTokenManager.java:371,377`); `PersonIdentifierMapper` implements four
interfaces and not that one. So no application can look up the arriving `sub`: what it stored is the
scoped form. `sid` is the only claim in the token an application can already match, and it costs one
realm attribute per client. The fifth interface was then written and measured on a branch, and it
moves this cost out of the applications: see the end of *The hand-written code*. It is not on
`main`, so the Broker still sends the bare id.

**Read on only if** you are writing the ADR for story 17, opening its build tickets, costing a
Brokered App's sign-out, deciding the realm's session lifetimes, or reopening silent sign-in
(`issue #157`, rejected 30 November 2026).

## What the realm permits today, and what it refuses

No client declares `backchannel.logout.url`, so the Broker POSTs nothing. None declares
`backchannel.logout.session.required`, and `isBackchannelLogoutSessionRequired()` is
`Boolean.parseBoolean(attribute)` (`OIDCAdvancedConfigWrapper.java:424`), so the default is `false`
and no `sid` is emitted — matching Back-Channel Logout 1.0 §2.2, where the metadata's default is
false. `frontchannelLogout` is `false` on every client.

One thing the realm file does not say is nevertheless true of the running Broker: the import writes
`post.logout.redirect.uris = "+"` on every client. `+` means *the client's `redirectUris`, plus any
listed* (`OIDCAdvancedConfigWrapper.java:503`), and an unset attribute falls back to the same list
(`:491`). So a post-logout redirect is already permitted — to the redirect URIs and nowhere else.
Measured against the live Broker, with no browser session:

| Request | Answer |
|---|---|
| `client_id=lostatnight`, `post_logout_redirect_uri` under `/accounts/oidc/` | 302 to it |
| `client_id=lostatnight`, `post_logout_redirect_uri` = the site root | 400, `Invalid redirect uri`, `LOGOUT_ERROR` in the log |

That is the realm-side cost of half 1: not "add a post-logout redirect URI" in the abstract, but a
declared one, because the only address each client already permits is a callback. Geonity's is
exactly `${GEONITY_WEB_BASE_URL}/auth/ibercivis/callback`, a page that expects a `code`, and
OpenRed's is that same address under `${OPENRED_WEB_BASE_URL}` (`broker/realm/base.json:231`), and
CitSciSort's the same again under `${CITSCISORT_WEB_BASE_URL}` (`:292`). What CitSciSort's page does
on arrival without a code is read: it finds the `sessionStorage` entry its sign-in removed, and says
*This sign-in did not start in this browser*
(`react-code/src/pages/IbercivisCallback.jsx:25`, `services/ibercivisAccountService.js:128`).

The spec allows Keycloak's reuse of the redirect URIs: §3 forbids post-logout redirection without
`id_token_hint` *"unless the OP has other means of confirming the legitimacy"*, and a pre-registered
URI is that means.

## What the Broker sends, measured

With `backchannel.logout.url` pointed at a listener on the host and the attribute pair set by the
admin API — then removed, leaving the client byte-identical to its declared state:

| `backchannel.logout.session.required` | Logout token payload |
|---|---|
| absent | `aud`, `events`, `exp`, `iat`, `iss`, `jti`, `sub`, `typ: Logout` — **no `sid`** |
| `true` | the same plus `sid`, equal to the ID token's `sid` |

Header `typ` is `logout+jwt`. `exp` is `iat + 120`, which is
`DefaultTokenManager.initLogoutToken:359` following Back-Channel Logout 1.0 §4's *"preferably at
most two minutes"*.

`sid` is `clientSession.getUserSession().getId()` (`:366`) — the Broker session's id, so every
client of one Broker session receives the **same** `sid`. An application therefore indexes its own
session by that string; it does not have to be unique per application.

Without `sid` the spec's instruction is to end everything: §2.4, *"If a `sid` Claim is not present,
the intent is that all sessions at the RP for the End-User … be logged out."* That is more than
story 17 asks and signs the Person out on their phone too. With `sid` the reach is exactly story
17's.

Discovery already advertises both halves unconditionally
(`OIDCWellKnownProvider.java:215-216`): `backchannel_logout_supported` and
`backchannel_logout_session_supported` are `true`, and `end_session_endpoint` is published.

## RP-initiated logout at a live Broker session

Signed in as the declared `demo` Person through the `lostatnight` client, then:

| Logout request | Answer |
|---|---|
| `client_id` + `post_logout_redirect_uri` | 200, the *Logging out* page, a `logout-confirm` form |
| `id_token_hint` + `post_logout_redirect_uri` | 302 straight to the redirect |

`confirmationNeeded` starts `true` and is cleared only by an `id_token_hint` whose `azp` resolves to
a client, or by there being no browser session at all (`LogoutEndpoint.java:177,202,216,260`).

## Where each application would intercept the ID token

**LostAtNight.** The adapter is constructed inside allauth's own module-level views
(`.../openid_connect/views.py:96,107`), so overriding `complete_login` means shadowing the
`openid_connect_callback` URL with the application's own view. Then
`AccountAdapter.get_logout_redirect_url` (`allauth/account/adapter.py:246`) returns the
`end_session_endpoint` URL — and it is read **before** the session is flushed
(`allauth/account/views.py:849-850`), so the stashed token is still there. gdalface already has that
adapter class, and already POSTs to `account_logout` (`templates/account/logout.html:187`).

**Geonity.** citsci-api already owns the interception point: `IbercivisAccountAdapter.complete_login`
(`users/ibercivis_account.py:48`) reads the decoded `id_token` out of `extra_data` and throws the
rest away. Keeping the raw JWT is a line there. Giving it to the browser is the hard part: the
browser never holds a Broker token on purpose (`react/src/lib/ibercivis-account.ts`, header
comment), so either the API hands the ID token out, or it keeps it against the DRF token and answers
a sign-out request with the URL to visit. The second keeps the comment true.

**OpenRed does not need to intercept: it already intercepts.** Its own
`IbercivisAccountAdapter.complete_login` does not call allauth's, and reads the raw compact JWT out
of `kwargs["response"]["id_token"]` into a local before verifying it with that same
`verify_and_decode` and keeping four claims
(`users/ibercivis_account.py:86`). Keeping it is one
assignment — less than at citsci-api, which takes the decoded claims back out of `extra_data`
(`users/ibercivis_account.py:51`) and would have to reach into `kwargs` first. Handing it to the
browser is the same hard part for the same stated reason: the web app never holds a token of the
Broker's on purpose either (`src/services/ibercivisAccount.ts`, header comment). So the two ways out
are Geonity's two.

**CitSciSort intercepts, and verifies the token itself.** Its `IbercivisAccountAdapter.complete_login`
reads the raw compact JWT out of `response['id_token']` into a local
(`api/apps/authentication/ibercivis_account.py:176`) and gives it to its own `verify_id_token`, which
checks the signature against `jwks_uri` with `PyJWKClient`, then the issuer, the audience, the expiry
and the nonce (`:107-129`) — allauth 0.57.0 having nothing that does this. Keeping the JWT is one
assignment, as at OpenRed. Two things it does not have to acquire: `self.openid_config` is the
discovery document the adapter has already fetched and cached
(`.../openid_connect/views.py:21`), so `end_session_endpoint` costs no new setting and no new
request; and the browser half fetched and validated that same document itself with `oauth4webapi`
(`react-code/src/services/ibercivisAccountService.js:72`), as OpenRed's web app does
(`src/services/ibercivisAccount.ts:48`). The URL is in both halves' hands already. What is missing is
`id_token_hint` alone, so the two ways out are Geonity's two.

**The Observatorio stores the ID token only through a step its pipeline leaves out on purpose.** The
generic backend's `EXTRA_DATA` is `["id_token", "refresh_token", ("sub", "id")]`
(`social_core/backends/open_id_connect.py:49`), so `load_extra_data` would write the raw compact JWT
into `UserSocialAuth.extra_data`. The Ibercivis pipeline omits that step
(`src/core_code/settings/spain.py`), because it would keep the refresh token in clear too, and the
suite asserts `extra_data` stays `{}`. It would be the wrong place anyway: `extra_data` is one row
per Person and provider, so it holds the latest sign-in's token, OpenRed's problem again.

Where the token exists is `request_access_token` (`open_id_connect.py:248`): it verifies the token
endpoint's `id_token` and keeps only the decoded claims, in `self.id_token`. The pipeline's
`response` also carries an `id_token`, but `BaseOAuth2.do_auth` has merged the userinfo body over
the token response by then (`social_core/backends/oauth.py:434-436`), so reading it there trusts a
body nobody checked a signature on. Overriding `request_access_token` in the application's backend
subclass keeps the verified string. A pipeline step puts it in the session, which is per sign-in and
server-side.

`end_session_endpoint` costs no setting and no request. `oidc_config()` is cached per class for a
day (`social_core/utils.py:284`), and the sign-in has already fetched it in the process that
completes the sign-in, for the token endpoint. So the whole sign-out address is built at sign-in, as
LostAtNight builds it, and signing out asks the Broker nothing.

## Session teardown, application by application

**LostAtNight ends real sessions.** Measured in the running container: `SESSION_ENGINE` is
`django.contrib.sessions.backends.db`, the Django 4.2.16 default, unset in both settings modules. It
is server-side, so it can be invalidated — the signed-cookie backend, which could not, is not in
play.

Turning a `sid` into the sessions to delete needs an index, and allauth ships it unused:
`allauth.usersessions` keeps a `UserSession` row per `(user, session_key)` with a `data` JSONField,
and `UserSession.end()` deletes the session from the store and the row
(`allauth/usersessions/models.py:85,96,124`). Rows are created by a receiver on allauth's own
`user_logged_in` signal, so installing the app and running its migration is enough — the middleware
is only for last-seen tracking (`allauth/usersessions/apps.py:22`, `middleware.py:9`). gdalface
does not install it today. The `sid` goes in `UserSession.data` at sign-in; the back-channel view
looks it up there.

**Geonity has nothing per-session to end.** `REST_AUTH` overrides neither `TOKEN_MODEL` nor
`USE_JWT` (`citsci-api/settings.py:235`), so dj-rest-auth's defaults apply:
`rest_framework.authtoken.models.Token` and no JWT (`dj_rest_auth/app_settings.py`). That model's
`user` is a **`OneToOneField`** with no expiry column at all — `key`, `user`, `created`
(`rest_framework/authtoken/models.py:13-18`) — and `default_create_token` does
`get_or_create(user=user)` (`dj_rest_auth/utils.py:4`). One token per Person, handed out again to
every client, valid until something deletes it.

So the answer to the issue's question is **yes, and not only the Flutter app**. Deleting the token
signs out every holder of it. The Flutter client stores it under `auth_key` in
`SharedPreferences` and sends `Authorization: Token …`
(`flutter/lib/services/auth_service.dart:33,81`); on a 401 its `handleUnauthorized` clears the key
and fires the redirect to the login screen (`:25`). The web app does the same in an axios response
interceptor (`react/src/lib/axios.ts:26`). Neither notices at once — each finds out on its next
request. That is the reach story 17 would get at Geonity, and it is wider than story 17 asks.

This already happens, in the other direction and without the Broker: the Flutter client's `logout()`
POSTs to the API's logout endpoint (`auth_service.dart:95`), `geonity-admin`'s `clearAuth` does the
same (`admin/src/features/auth/hooks/useAuth.ts:161`), and dj-rest-auth's `LogoutView` deletes
`request.user.auth_token` (`dj_rest_auth/views.py:159`). Signing out of the phone signs out the
browser. The one client that does **not** call it is the Geonity web app: its navbar sign-out only
drops `localStorage` (`react/src/store/auth.ts:27`, `components/shared/Navbar.tsx:38`).

Honouring `sid` at citsci-api would mean recording `sid → token` at sign-in, which is a new model,
because the DRF token carries no session identity. Without that record the only teardown available
is the whole token.

citsci-api does also create a Django session on every sign-in — `SESSION_LOGIN` defaults to `true`
and `SocialLoginView.process_login` calls allauth's `adapter.login`
(`dj_rest_auth/registration/views.py:170`) — but `SessionAuthentication` is commented out of
`DEFAULT_AUTHENTICATION_CLASSES` (`citsci-api/settings.py:215`), so that session authenticates
nothing and ending it achieves nothing.

**`geonity-admin` does not reach the Broker.** Read on the `federation` branch: its only ways in are
email and password, and Google, both against citsci-api's own endpoints
(`admin/src/lib/api/auth.ts:72,107`). There is no Ibercivis button and no reference to the Broker in
`admin/src`. It is out of scope for half 1 and in scope for half 2 by accident: it holds the same
per-Person token under `geonity.authKey`, so a token deleted for the web app signs the panel out too.

**OpenRed has nothing per-session to end, and creates nothing to end.** `REST_AUTH` reads
`USE_JWT: False`, `TOKEN_MODEL: rest_framework.authtoken.models.Token` and `SESSION_LOGIN: False`
(`openred/settings.py:221-228`), and `SESSION_LOGIN` is the flag that gates `process_login`
(`dj_rest_auth/views.py:74`) — so unlike citsci-api, no Django session is created at sign-in at all.
The running database bears it out: no `django_session` row at all, against six tokens. The token is
`rest_framework.authtoken`'s again — read from the live table, `key`, `created` and `user_id` under
a UNIQUE constraint, no expiry column — so `LogoutView`'s `request.user.auth_token.delete()` is the
whole of the teardown available without a `sid` record, and it reaches the phone as Geonity's does.
`allauth.usersessions` is not installed here either.

One thing OpenRed's web app does that Geonity's does not: **it ends the API credential.**
`AuthContext.logout` calls `apiService.logout()`, which POSTs `/dj-rest-auth/logout/`
(`src/services/api.ts:209`), and both the navbar and the profile page sign out through it
(`src/components/Navbar.tsx:73`, `src/pages/ProfilePage.tsx:128`). So signing out of OpenRed already
deletes the server-side token. What it does not do is end the Broker session.

**CitSciSort has nothing per-session to end, and no session to end either.** `REST_AUTH` reads
`USE_JWT: False` and `SESSION_LOGIN: False` and overrides no `TOKEN_MODEL`
(`api/config/settings.py:327-330`), so dj-rest-auth 5.0.2's default applies and the credential is
`rest_framework.authtoken`'s a third time — read from the live model: `key`, `created`, a
`OneToOneField` user, no expiry column, five rows. Deleting it signs out every holder, and here that
is one holder: the repository is an API and a React app and there is no phone client. The live
database holds one `django_session` row, and it belongs to a user id that no longer exists: nothing in
the project's code calls Django's `login`, and allauth's own views are not routed
(`api/config/urls.py:27-29`). That matters here and nowhere else, because unlike citsci-api this
project leaves `SessionAuthentication` in the DRF defaults (`api/config/settings.py:269-272`) — a
session would authenticate the API if one were made.

`allauth.usersessions` is not installed, and at 0.57.0 there is nothing to install: the package has no
`usersessions/`. Raising the pin to get it is not ours (ADR-0017), and it buys nothing here anyway —
there is no session to index. It is the reason LostAtNight's half 2 is not the shape this application
can copy.

**Its web app already ends the API credential, and does not wait for it.** `authService.logout` fires
`POST /api/auth/logout/`, awaits nothing and swallows every failure, then clears `localStorage`
(`react-code/src/services/authService.js:84-88`); the navbar awaits only that clearing
(`src/components/Navbar.jsx:48`). `LogoutView` deletes `request.user.auth_token` as 7.2.0's does. So
the token usually goes — and a redirect to the Broker fired in the same breath would race it, which is
work half 1 needs here and at no other application. The 401 path is the other two's: an axios response
interceptor clears `localStorage` and sends the browser to `/login`
(`react-code/src/services/api.js:66-71`), so another tab finds out on its next request.

**The Observatorio ends real sessions.** Measured in the running container: `SESSION_ENGINE` is
`django.contrib.sessions.backends.db`, the default, unset in every settings module.
`SESSION_COOKIE_AGE` is 36000, and `accounts.middleware.SessionLifetimeMiddleware` holds it from
sign-in, not from the last save. Its sign-out is Django's `LogoutView` with a template
(`src/accounts/views.py`), POST only, with no `next_page` and no `LOGOUT_REDIRECT_URL`. So it ends the
Django session and renders `accounts/logged_out.html`, which refreshes to the home page after three
seconds. The Spain theme posts a form to it. The Netherlands and EU themes link to it with a GET,
which Django 5 answers 405, but that is not the Spanish deployment.

This settles ADR-0025's condition: the Observatorio holds a credential per sign-in, so half 2 ends the
one session whose `sid` matches. Unlike LostAtNight it has no ready index. allauth is not installed,
so there is no `allauth.usersessions`, and `social_django` keeps no record of sessions. Half 2 needs
a `sid → session_key` record of its own. The verification can reuse `find_valid_key`
(`open_id_connect.py:176`) and `jwt.decode`, but not `validate_and_return_id_token` (`:204`): that
calls `validate_claims` (`:154`), which refuses a token with no `nonce`, and a logout token must not
carry one.

## The hand-written code

Grounded in the files above, in the register these repositories are written in — gdalface spent 334
lines of tests on the sign-in alone (`gdalface/tests_ibercivis_account.py`), and CitSciSort 845 in
its API and 273 in its web app on theirs.

- **LostAtNight, half 1** — a view shadowing the callback URL, an adapter subclass, a
  `get_logout_redirect_url` override. Three files, 60–80 lines.
- **LostAtNight, half 2** — a back-channel view, `allauth.usersessions` installed, its `sid` written
  at sign-in. Two files and a migration, 100–140 lines.
- **citsci-api, half 1** — keep the raw JWT, and an endpoint answering with the end-session URL. One
  file, 40–60 lines, plus somewhere to keep the token.
- **citsci-api, half 2** — a back-channel view, and a `sid → token` record if `sid` is honoured. Two
  files and a migration, 80–120 lines.
- **Geonity web app** — call that endpoint and follow the URL instead of clearing `localStorage`.
  About 20 lines. Half 2 is none of its business: the API holds the credential.
- **OpenRed, half 1** — citsci-api's shape, cheaper by the read it does not need: keep the JWT
  `complete_login` already holds, and an endpoint answering with the end-session URL. One file,
  40–60 lines, plus somewhere to keep the token.
- **OpenRed, half 2** — citsci-api's shape exactly: a back-channel view and a `sid → token` record,
  its token model being the same one. Two files and a migration, 80–120 lines.
- **OpenRed web app** — follow that URL after the logout it already POSTs. Under Geonity's 20 lines,
  because the call is there.
- **CitSciSort, half 1** — built (`Ibercivis/citscisort` PR #3): the JWT `complete_login` already holds,
  kept in an `IbercivisIdToken` row that hangs off the API token and is deleted with it, and a
  `LogoutView` subclass that adds the end-session URL to its answer. It fetches the discovery
  document again with a 5-second limit, because allauth's own fetch has none. Run against the
  Broker: the sign-out answers 200 with the URL, the Broker answers 302 straight to
  `http://localhost:3020` with no confirmation page, the API token and its ID token are gone, and
  the next press of the Ibercivis button gets the Broker's password form. A password account's
  sign-out deletes its token and lands on `/login`, as before.
- **CitSciSort, half 2** — citsci-api's shape: a back-channel view and a `sid → token` record. Two
  files and a migration, 80–120 lines, and the cheapest verification of the four, for the reason
  below.
- **CitSciSort web app** — built: `authService.logout` awaits the sign-out, clears `localStorage`,
  then follows the URL and leaves its promise pending. The sidebar's sign-out calls it without
  awaiting and navigates to `/login`, and the redirect still wins, because it is assigned after the
  answer arrives.
- **Observatorio, half 1** — built: a `request_access_token` override and a method on the backend
  subclass, one pipeline step, a reader that follows the address only for a session this backend
  signed in, and a `post` on `LogoutView`. The reader closes a hole the other applications do not
  have. An account disabled on the site that returns through the Broker passes the pipeline and is
  then refused, so its address stays in an anonymous session, and a password sign-in in that browser
  takes the session over with its contents. Run against the Broker: the sign-out POST answers 302 to
  `end_session_endpoint`, the Broker answers 302 straight to the site root with no confirmation
  page, and the next press of the Ibercivis button gets the Broker's password form.
- **Observatorio, half 2** — a back-channel view, a `sid → session_key` model written at sign-in,
  and the verification above. Two files and a migration, LostAtNight's size plus the index it got
  for free.

One cost is avoidable. `allauth.socialaccount.internal.jwtkit.verify_and_decode` already checks a
JWT's signature against a `keys_url`, its issuer, its audience and its expiry — the four of
Back-Channel Logout 1.0 §2.6's eleven steps that are real cryptography. CitSciSort's 0.57.0 ships no
`socialaccount/internal/` to import it from, and does not need to: `verify_id_token` is those same
four checks, written with PyJWT in the application
(`api/apps/authentication/ibercivis_account.py:107-129`). A logout token needs them with two
subtractions — `nonce` is *"PROHIBITED"* (§2.4) where that function requires one, and
`email_verified` is no part of a logout token — so a sibling function, not a second verification.
What stays bespoke is steps 5 to 7: `sub` or `sid` present, the `events` member, and no `nonce`
(*"PROHIBITED"*, §2.4), then the teardown, then 200 on success and 400 on failure (§2.8).

The other cost is not avoidable in any application, and is removable in **this** repository:
`PersonIdentifierMapper` implementing `LogoutTokenMapper` puts the Person Identifier in the logout
token's `sub`, so no application has to reason about the shape of an identifier it was told to treat
as opaque (ADR-0002). **Measured**, the mapper having been written: one interface, one method and the
subject setter Keycloak's own pairwise mapper uses. It lives on `PR #279`, closed unmerged because
half 2 is not built (ADR-0025), and lands with half 2.

| The mapper | The logout token's `sub` |
|---|---|
| implementing four interfaces | `9bdcf43f-…-18c6f1a6c566` |
| implementing `LogoutTokenMapper` too | `9bdcf43f-…-18c6f1a6c566@ibercivis.es` |

Equal, in the second case, to the `sub` of the ID token for the same sign-in, with `sid` unchanged
and matching too. So an application that honours `sid` gains nothing from it — but one that has to
answer *which Person* ends up with the string it stored, rather than one it cannot look up. The
measurement is a sign-out driven through the browser, confirmation page included, at the Broker of
the running composition; nothing about it is the admin API's doing.

Two things it leaves standing. The mapper writes the subject only where its claim name is `sub`, so
a client carrying it twice — for `sub` and for `voperson_id`, as every client in the realm does —
writes the subject once. And the logout token's other identity claim is `sid`, which this changes
not at all: Back-Channel Logout 1.0 §2.4 admits no third place to put an identifier, so an
application that wants per-session reach still asks for `sid`.

## Reliability: one attempt, then silence

Measured, with a listener standing in for the application:

| The application | What the Broker does |
|---|---|
| answers 500 | nothing is logged at the default level; the Person is still redirected; one POST, no retry |
| is unreachable | one `WARN KC-SERVICES0057: Logout for client 'lostatnight' failed: … Connection refused`; exactly one attempt |

Either way `setClientLogoutAction(…, LOGGED_OUT)` runs after the call returns, whatever the status
(`AuthenticationManager.java:583`), and the Broker session ends. The browser path throws the
per-client answer away in a `forEach` (`AuthenticationManager.java:765`) and fires `EventType.LOGOUT`
as a success (`OIDCLoginProtocol.finishBrowserLogout:536`). The per-client outcome is consumed in
exactly one place: the endpoint where Keycloak is itself a relying party receiving a logout token
from upstream, which answers 504 when a downstream logout failed (`LogoutEndpoint.java:635`).
Nothing surfaces it for a Person's own sign-out.

Nor would the admin console: the realm has `eventsEnabled` and `adminEventsEnabled` both `false`,
with `jboss-logging` as the only listener, so a successful `LOGOUT` is not even in the log at the
default level — `LOGOUT_ERROR` is, at `WARN`.

Keycloak is conformant here. Back-Channel Logout 1.0 §2.5: *"In all other cases, the OP SHOULD NOT
retransmit a Back-Channel Logout Request."* RP-Initiated Logout §2 says the quiet part: *"some
logout notification methods from the OP to the RP are unreliable and therefore the notification
might not be received."*

A short application session is therefore not a mitigation at any of the applications, because none
has one.

## Lifetimes, and which one actually binds

The realm declares no SSO lifetime. `SessionExpirationUtils` falls back to
`Constants.DEFAULT_SESSION_IDLE_TIMEOUT` and `DEFAULT_SESSION_MAX_LIFESPAN` when the realm's value
is `<= 0` (`SessionExpirationUtils.java:157,173`; `Constants.java:71-72`), and the import stores
those same numbers. Read from the live realm: `ssoSessionIdleTimeout = 1800`,
`ssoSessionMaxLifespan = 36000`. The issue's 30 minutes and 10 hours are right.

They are also not the binding constraint. Measured in the running LostAtNight container,
`SESSION_COOKIE_AGE = 1209600` — 14 days, the Django default, with
`SESSION_EXPIRE_AT_BROWSER_CLOSE` false and `SESSION_SAVE_EVERY_REQUEST` false, so it is 14 days
absolute from sign-in. Geonity's DRF token has no expiry column at all. On a shared computer the
Person's longest-lived credential is the application's: 14 days against the Broker's 10 hours at
LostAtNight, and without limit at Geonity, at OpenRed and at CitSciSort — whose `SESSION_COOKIE_AGE`
is Django's 14 days too and reaches nobody, because its sign-in creates no session. Shortening the
Broker's SSO max moves none of them.

That is the interaction with story 18 worth recording: the Broker's expiry and an application's are
independent clocks, and the one a Person meets first is the application's. An ADR that shortens the
Broker's session and says nothing about the applications' has changed nothing a Person can see.

## Issue #157: the ordering constraint is spent

`prompt=none` returns a code whenever a Broker session exists, so an application that ended its own
session while leaving the Broker's alive would be signed straight back in by the next visit to its
sign-in page. That is one of the three reasons `issue #157` rejected silent sign-in and kept the
explicit sign-in click. Nothing orders half 1 early, and nothing bounds where an RP-initiated logout
may redirect either: a sign-in page that does not ask silently cannot loop on its own sign-out.

Reopening silent sign-in brings the constraint back per application rather than globally: **no
application ships it before its own sign-out ends the Broker session.**

## The design of half 2, for when it is built

Written 23 December 2026. ADR-0025 gives the condition for building half 2. This is the design that we
decided together with half 1. It is newer than the rest of this note in one point: Geonity's
`citsci-api` (issue #388) and OpenRed (issue #547) now issue one API token for each sign-in, not one
for each Person.

- **One application at a time, each after its own half 1.** The endpoint exists first. Then the
  `brokeredApps` entry of the application declares its `backchannelLogoutUrl`.
  `docs/broker/clients.md`, "Signing out: the Broker session, and no other application's", describes
  the settings of the client.
- **The `LogoutTokenMapper` of PR #279 is merged with half 2**, so that `sub` has the Person
  Identifier. No application has to know the bare Keycloak id.
- **What the application ends depends on the credential it has:**
  - **One credential for each sign-in** (LostAtNight, `citsci-api`, OpenRed, the Observatorio): the
    application ends the one whose `sid` matches, and no other. LostAtNight gets the index from
    `allauth.usersessions`, and the Observatorio needs a `sid → session_key` record of its own.
    OpenRed can find the tokens of a Person by `sub`, but there can be several, so it needs a way to
    find the one whose `sid` matches.
  - **One API token for each Person** (CitSciSort): the application finds the token by `sub` and
    deletes it. This signs out every client that has the token, as the sign-out of the application
    already does. We rejected a `sid → token` record there: it adds a model and a migration, and
    there is only one token to delete. To end less, the application needs one token for each sign-in,
    and that change belongs to the application.
- **The endpoint checks the logout token** as "The hand-written code" describes. It reuses the check
  that the sign-in already has, without the `nonce`.
- **We accept that it is best effort**, and we build no retries. The Broker sends one POST. An
  application that is down at that moment keeps its session until its own credential expires, and
  nobody tells the Person.

The plan of each application is in an issue that we closed as not planned: LostAtNight issue #363,
Geonity issue #364, OpenRed issue #365, CitSciSort issue #355 and Observatorio issue #356. Reopen them
when half 2 is built. Issue #364 and issue #365 still describe one token for each Person.

We rejected two other orders of work. If both halves start now, people are signed out of applications
before they know that these share one account. If one application gets both halves before the next one
starts, the larger risk stays open for longer at the others: a sign-in with no password after a
sign-out.

## What this leaves open

- **Nothing in the suite asserts the logout token.** The capture above is a script, run by hand: the
  composition has no stand-in Brokered App to receive a back-channel POST, and the test process
  cannot be one, because a listener on the host is not an address a container reaches in every
  environment. Issue #376, closed with half 2, builds that stub and the case.
- **Nothing was measured under load or across two applications at once.** The capture used one
  client and one Broker session.
- **The Flutter client was read, not run.** That its 401 path reaches a production build, and which
  API host a release talks to, is deployment and was not read.
- **`docs/notes/veridas-technical-questions.md` (Q4, §3.4) already asks a supplier how reliable
  back-channel logout is in practice, and what fails silently.** This note answers the second half
  from the source: a non-2xx fails silently. It does not answer how often that happens in a real
  deployment, which is what the question was for.
- **`openred-flutter` was not read.** It has only a `main` branch, so no Ibercivis sign-in reaches
  it; that deleting the token signs it out follows from the token model, not from its code.
