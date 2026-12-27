# What an integration is held to

Scope: adding a Brokered App, and any change to the Broker that we make because of a Brokered App.
Read this document **before** you write the integration, not while you review it.

## Three criteria, and the order they are weighed in

1. **Security.** The Broker keeps refusing what it refuses now. It requires the code flow with
   PKCE S256. It refuses the implicit grant. It authenticates every confidential client. It requires
   consent on every client (`docs/specs/spec-shared-identification.md`, "Protocol"). No integration
   relaxes one of these rules to make its own work easier.
2. **Extensibility.** Adding the fourth Identity Source or the fourth Brokered App takes no more
   work than adding the third did. Argue against a change that adds a step for each application, or
   for each source.
3. **The cost to the application.** The spec promises that adding a Brokered App is *adding
   declared configuration here*, in this repository. Code that we write in somebody else's
   production repository is what makes an integration expensive. That code is
   security-sensitive. People who did not ask for it maintain it. And every application that
   follows pays that cost again.

We weigh the criteria in that order, and we never weaken (1) to gain anything else. ADR-0022 is the
only exception: it accepts one gap in the mobile sign-in, and it gives the conditions that reopen
the decision. But (2) and (3) are not only tie-breakers. If only hand-written protocol code in every
application can satisfy a rule of ours, that is evidence against the rule. We made that argument in
ADR-0016, and it won.

## No shared library for the sign-in

**Do not propose a shared library for the server half of the sign-in.** We write it separately for
each application. Geonity, OpenRed and CitSciSort pin three generations of `django-allauth`, and we
may not raise those pins (`docs/agents/external-repos.md`, "Pins"). Only the newest one, 65.15.0,
verifies the ID token itself. So a library would be three implementations behind one import, and it
would help least where the integration is already small. The other two applications would not use
it: LostAtNight takes the identity from `userinfo`, and the Observatorio signs in with
`python-social-auth`. A library for only the part that the three share is not worth a new dependency
in production. That part is small, and each application writes it in its own words.

**We reopen this when the pins converge**: when those three applications run a release of
`django-allauth` that verifies the ID token itself. Then there is one implementation to share.

**The browser half already shares a library**, `oauth4webapi`, as the existing front ends do. Use
it, and do not write PKCE by hand.

**If every application needs the same security check, write it once as a rule, and implement it in
each application.** The local guard is the example (`docs/specs/spec-cutover.md`, "The Account
Link"). It is not protocol code, so the argument of ADR-0016 does not apply to it. The risk is not
that the code repeats. The risk is that the copies become different, because a copy with a mistake
can give an account to the wrong person.

This table says where the module of each application is, so that a fix can reach all of them. Read
those modules before you write the next one. Each path is on the `federation` branch, and the code
search of GitHub reads only the default branch, so it does not find them.

| Application | Repository | The module |
| --- | --- | --- |
| Geonity | `citsci-api` | `users/ibercivis_account.py` |
| OpenRed | `OpenRed` | `users/ibercivis_account.py`, settings in `openred/ibercivis_account_settings.py` |
| CitSciSort | `citscisort` | `api/apps/authentication/ibercivis_account.py` |
| LostAtNight | `gdalface` | `gdalface/adapters.py` |
| Observatorio | `refactored_platform` | `src/accounts/ibercivis_account.py`, settings in `src/core_code/settings/spain.py` |

## The questions an integration answers, in its pull request

- **Every line of code we added to the application's repository, and why configuration could not
  do the same job.** A provider entry, a settings block and a template are configuration. A
  subclass that implements part of a protocol is not configuration, so it needs this answer.
- **What the application stores**: the Person Identifier, and no data about the Identity Source.
- **How it signs out.** Half 1 of ADR-0025 is part of the integration: when a Person signs out of
  the application, the Broker session ends too. Half 2 is not built: signing out of one
  application does not sign the Person out of any other application. The section "What a sign-out
  does at every application" below gives the requirements.
- **What it verifies**, and what it does not verify. If a server-rendered application gets the
  identity from `userinfo` over the back channel, it verifies no signature. Say so, and do not
  cite the criterion in place of that statement.
- **What it does with the Verified Email the Broker sends**: it accepts it. Name the setting that
  makes the library accept it. Its Identity Source affirmed this address as verified when the
  Identity first arrived, or the Broker confirmed it (ADR-0004). So if an application checks the
  address again, or confirms it a second time, it is writing code for a case that no flow
  produces. In `django-allauth` the setting is `SOCIALACCOUNT_EMAIL_VERIFICATION`. It is global, so it
  has the same value for the application's other providers. This does not replace the local guard
  (`docs/specs/spec-cutover.md`, "The Account Link"), which reads the application's own accounts.
- **What the integration closes, and what it leaves unchanged.** When the switch is closed, the
  application refuses every way in of its own (ADR-0027). The closed-state part of the Conformance
  Suite shows this. When the switch is open, an account from before the Broker signs in with its
  password, as it did before the integration. The application also still offers its own
  registration (ADR-0027). The existing-accounts part of the suite shows this until the Cutover.
  Anonymous use still allows what it allowed before. Measure all of this, and do not assume it
  (`docs/specs/spec-shared-identification.md`, "Anonymity and visibility").
- **Which Conformance Suite release its CI passes**, and each part that its descriptor declares
  absent, with the reason for each one. Until its CI runs the suite, a person checks its closed
  registration by hand, and the pull request names that person.
- **How long the application's own credential stays valid in a browser.** The section "The
  application's own sign-in expires" below gives the rule.

## What an application outside the Brokered Composition gets

Every new Brokered App is outside the Brokered Composition (ADR-0009). Its integration adds:

- **A client in `broker/realm/base.json`**, under the same refusals as every other client. The
  application has nothing in `compose.apps.yaml`, `proxy/Caddyfile` or `scripts/apps-up.sh`. The
  description of the client says that the application is outside the composition.
- **A local environment** on its `federation` branch, listed in `docs/local-development.md`. The
  redirect URI of the client is the address of that environment: a port on localhost, which `.env`
  declares. The environment uses a Broker that `pnpm broker:up` starts from a checkout of this
  repository.
- **Its own tests**, in its own repository (ADR-0029).
- **A place on staging**, beside the composition: an overlay `deploy/compose.<app>.yaml` and a block
  in `deploy/Caddyfile.staging`. `deploy/README.md` explains how they work. If an integration does
  this in another way, its pull request says why.

## Every integration passes the Conformance Suite in its own CI

An application outside the Brokered Composition runs the Conformance Suite before its integration
is finished (ADR-0029). It runs the suite in a workflow on its `federation` branch, at an exact
release `conformance-vX.Y.Z`. The workflow starts the application. It then uses
`Ibercivis/citsci-federation/conformance` at that release, with the descriptor of the application.
The descriptor lists each part that the application has. It declares absent each part that the
application does not have, and gives the reason. If the descriptor neither gives a part nor declares
it absent, the suite reports the part as a failure.

Give the descriptor and the workflow names in the words that the application uses
(`external-repos.md`). The application signs in through its own client in the realm, never through
a generic candidate client. A generic candidate client is only for an application that has no
client in the base yet. That application gives the Action `candidate-base-url` and
`candidate-redirect-uri` (`docs/broker/clients.md`, "Two clients for a Candidate not yet
integrated"). `Ibercivis/citsci-federation-example` is a candidate of that kind, and the pattern
to copy: its workflow, its descriptor and its start script. The certificate authority of the Broker exists only after the Broker is
running. So the application starts through the Action's `start` input. The Action runs it after the
Broker is up and before the suite runs, and gives it the folder of the certificate authority as
`CONFORMANCE_CA`.

The workflow runs the suite twice: once with the Action's `switch` input `open`, and once with
`closed`. The Action gives that value to `start` and to the suite as `CONFORMANCE_SWITCH`, so
`start` opens or closes the application's switch to match. The existing-accounts part runs only
with the switch open, and the closed-state part runs only with it closed. Each run reports the cases
of the other part as skipped. An application with no switch runs the suite once, with `switch`
`open`. A second run would check the same crossing again.

## When an outside application also runs here

An application outside the Brokered Composition can also run in this repository before a merge. No
application does this today. We add one only when both of these are true:

- **It differs from LostAtNight and Geonity in something that the Broker sees**: the client type,
  the OpenID Connect library, the flow, the sign-out mechanism, or where the application checks the
  identity (the ID token in the browser, or `userinfo` over the back channel). The language, the
  framework and the database do not count.
- **A dated note records a breakage**: a change in the Broker made the CI of an outside application
  fail on the pull request that raises its pin, and the tests here did not find the problem.

We prefer a public example repository of ours, with the same kind of sign-in, to the real
application. The pull request that adds such an application also corrects this section and ADR-0029.

## Releasing the Conformance Suite

CI cuts a `conformance-vX.Y.Z` release whenever a merge into `main` changes `broker/`,
`conformance/` or `tests/`. No person pushes a tag. A merge that does not touch those paths cuts no
release.

Each pull request that touches those paths declares its change kind with one label, never with a
version number:

- **`conformance:minor`**: in `0.x`, a Brokered App may have to change to pass the suite.
- **`conformance:patch`**: in `0.x`, a Brokered App should pass without changes.

We use a pull request label instead of a change file per pull request. Changing `patch` to `minor`
during review, or labelling a Dependabot pull request that updates `broker/`, needs no new commit
and re-runs only the pull request check.

On merge, CI computes the next version from the highest existing `conformance-v*` tag and pushes
the tag with `GITHUB_TOKEN`. A tag pushed with `GITHUB_TOKEN` triggers no workflow, so CI calls
`.github/workflows/conformance-release.yaml` as a reusable workflow to publish the release. If a
pending tag job was cancelled when another merge arrived, the next merge scans every untagged
release commit since the latest tag and bumps `minor` when any of them carries `conformance:minor`.

After the release is published and checked from outside, the `ibercivis-sign-in-checks` GitHub App
opens or updates one rolling bump pull request on each repository listed in
`scripts/conformance-apps.ts`. The pull request targets `federation` on a Brokered App, and `main`
on `Ibercivis/citsci-federation-example`. When a new Brokered App adopts the suite, add it to
`scripts/conformance-apps.ts` and install that GitHub App on its repository. A person merges each
bump pull request; no agent and no auto-merge does.

## The application's own sign-in expires

The Broker's session and the application's session expire independently of each other. After the
application has issued its own session or token, it does not ask the Broker again until the next
sign-in. If a Person leaves a shared computer in a library or a cybercafé without signing out, that
Person stays signed in until the longer of the two lifetimes ends. The longer one is the
application's. If we make the Broker's session shorter, a Person sees no difference.

So the application's credential in a browser expires no later than the Broker's session would
expire. That limit is the realm's `ssoSessionMaxLifespan`, counted from sign-in. A credential with
no expiry, such as a DRF `Token`, does not meet this rule. This expiry is also the only limit for an
application that the Person signed in to and never signed out of. The reason is that signing out
anywhere else does not end the Person's session in this application (ADR-0025).

In a Django application that uses server-side sessions, `SESSION_COOKIE_AGE` does not enforce the
limit. Django sets the expiry of a session again each time it saves the session. So a session that
is in use stays valid longer than the setting says. allauth's password form and `social_django` set
their own expiry after the sign-in. So they overwrite an expiry that a `user_logged_in` receiver
sets. The limit needs code: a middleware placed right after `AuthenticationMiddleware`. The
middleware stores the time of the sign-in in the session. When a request comes after the limit, the
middleware calls `logout()`. The Observatorio's `accounts/middleware.py` and CitSciSort's
`session_lifetime.py` are the pattern.

The middleware writes the sign-in time on the first request in which the session is signed in. That
request is the sign-in, whichever way the Person signed in. So we connect no signal. A session that
existed before the deploy gets its sign-in time at its next request. If the Person then signs in
again as the same account, the middleware keeps the time it already stored, so the limit does not
start again. LostAtNight also writes the sign-in time from a `user_logged_in` receiver, so in
LostAtNight a new sign-in starts the count again. If `SESSION_COOKIE_AGE` is set to the same limit,
it still ends a session that nobody uses. It also gives every anonymous session that same lifetime.
The pull request says what that costs the application.

An application that authenticates its API with a token may also have a Django session. allauth's
social sign-in calls `login()` whatever the value of dj-rest-auth's `SESSION_LOGIN` is. So check
for a `sessionid` cookie after each way of signing in, before you decide that there is no session
to limit.

A DRF `Token` also needs code: an authentication class that refuses a token older than the limit.
The pull request says so.

A mobile client on the Person's own phone may keep a longer credential, because the problem of the
shared computer does not apply to it. If the web client and the mobile client share one credential,
the shorter lifetime applies to both. This happens with the default of dj-rest-auth, which is one
`Token` for each Person. The mobile client keeps a longer credential only if the application issues
a separate credential to each client.

That longer credential expires after 30 days without use, and each use starts the 30 days again. A
credential that never expires stays valid on a phone that is lost or sold, and that phone cannot
sign itself out. Also, each sign-in that is never followed by a sign-out leaves a valid credential
forever. A limit counted from the sign-in, in place of one counted from the last use, signs out the
people who use the app every day, in the field and offline. Thirty days is a choice, not a
measurement. A longer gap between field campaigns would be a reason for a longer limit.

The pattern at Geonity and OpenRed (issue #546, issue #547):
- **The token records which client it was issued to**, when the application creates it. For a
  sign-in through the Broker, the application knows the client from the `redirect_uri`. For the
  application's own sign-ins, the application knows the client from the request: the header that the
  mobile release sends (ADR-0034), or a `User-Agent` that starts with `Dart/`. Every installed
  Flutter build sends that `User-Agent`. The application treats any other request as a browser. If
  someone forges the header, that person only gets a longer token of their own, and nothing more.
- **A `last_used` field, written at most once a day**, so that a request does not need a database
  write.
- **The authentication class deletes the token it refuses.** No periodic task deletes the other
  expired tokens: a token row that nobody sends again gives no access.
- **The refusal is the same 401 that a revoked token gets**, so an installed build receives no new
  kind of response.
- **Tokens that exist at the deploy become phone tokens.** No data shows which client has each of
  these tokens. If the deploy marked them as browser tokens, every phone would be signed out at
  once.

## What a sign-out does at every application

ADR-0025 decides that a sign-out ends the application's own session and the Broker session. Every
application does it in this way:

- **The application ends its own credential first**, and then sends the browser to the Broker. So if
  the Broker does not answer, the Person is still signed out of the application.
- **The application sends `id_token_hint`**, which is the raw ID token of the sign-in. Without it,
  RP-Initiated Logout 1.0 §2 requires every provider to ask the Person "Do you want to log out?".
  `client_id` does not replace it.
- **The application keeps the raw ID token on its server**, and takes it from its own callback. No
  setting stores it: the `SocialToken` model of `django-allauth` has no field for an ID token.
- **The browser never gets a Broker token.** If an API redeems the code, that API ends its own
  credential and answers the sign-out with the URL to visit. The web app then goes to that URL.
- **The Person returns to the base URL of the application.** It is the only address that the Broker
  accepts after a sign-out. `docs/broker/clients.md`, "Signing out: the Broker session, and no other
  application's", gives the reason.

The sign-out of a phone app deletes the token of that phone. We do not ask it to end the Broker
session in the browser of the phone.

## The criteria are asserted, not only written

A hardening suite that asserts only refusals cannot show whether the refused requests are unsafe
requests or ordinary ones. So, next to each refusal, `tests/hardening.test.ts` also contains **the
request a mainstream library actually sends**, and asserts that the Broker accepts it. When we add
a new family of applications that uses a different library, we add the shape of its request to
those cases.

With these cases, the claim "our hardening does not lock out ordinary clients" is something that CI
checks. Without them, the next integration would be the first to find out whether the claim is
true.

## Where the vocabulary rule sits

`external-repos.md` sets the rules for the names that we may use in the application's repository.
Those rules apply to the pull request body as much as to the code. Nothing in this document
overrides them. An integration that meets all three criteria in our words must still be explained in
the application's words.
