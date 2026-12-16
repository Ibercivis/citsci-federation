# What an integration is held to

Scope: adding a Brokered App, and any change to the Broker made because of one. Read it **before**
writing the integration, not while reviewing it.

## Three criteria, and the order they are weighed in

1. **Security.** The Broker's refusals hold: code flow with PKCE S256, no implicit grant, every
   confidential client authenticated, consent on every client (ADR-0028). No integration relaxes
   one of these for its own convenience.
2. **Extensibility.** The fourth Identity Source and the fourth Brokered App cost what the third
   did. A change that adds a step per application, or per source, is the thing to argue against.
3. **The cost to the application.** The spec's promise is that adding a Brokered App is *adding
   declared configuration here*. Code we write in somebody else's production repository is the
   expensive currency: it is security-sensitive, it is maintained by people who did not ask for it,
   and it is paid again by every application that follows.

They are weighed in that order, and (1) is not traded away. But (2) and (3) are not tie-breakers
either — when a rule of ours can only be satisfied by hand-written protocol code in every
application, that is evidence against the rule, and ADR-0016 is where that argument was made and
won.

**Do not propose a shared library for the sign-in.** ADR-0021 answers it: the server half is written
per application, because the three applications pin three generations of `django-allauth` and the
pin is not ours to raise (ADR-0017); the browser half uses `oauth4webapi`, which is what the
existing front ends do, so reach for it rather than hand-writing PKCE. That ADR also names where
each application's module lives, which is what to read before writing the next one.

## The questions an integration answers, in its pull request

- **Every line of code we added to their repository, and why configuration could not do it.** A
  provider entry, a settings block and a template are configuration. A subclass that implements
  part of a protocol is not, and needs this answer.
- **What the application stores**: the Person Identifier and nothing about the Identity Source.
- **How it signs out.** ADR-0025's half 1 is part of the integration: signing out of the application
  ends the Broker session. Half 2 is not built: the sign-out reaches no other application.
- **What it verifies**, and what it does not. A server-rendered application that takes the identity
  from `userinfo` over the back channel verifies no signature; say so rather than citing the
  criterion.
- **What it does with the address the Broker sends**: takes it, and name the setting that makes the
  library take it. The address was affirmed by the arriving Identity's source or confirmed by the
  Broker (ADR-0004), so an application that checks it again, or confirms it a second time, is
  writing code for a case no flow produces.
- **What the integration closes, and what it leaves alone.** With the switch closed, every way in
  of the application's own is refused (ADR-0027), shown by the Conformance Suite's closed-state part.
  With it open, an account from before the Broker signs in with its password as it did before the
  integration, and its own registration is still offered (ADR-0007), shown by the existing-accounts
  part until the Cutover. Anonymous
  use allows what it did. All measured, not assumed (ADR-0006).
- **Which Conformance Suite release its CI passes**, and each part its descriptor declares absent,
  with the reason.
- **How long the application's own credential lives in a browser.** The next section is the rule.

## Every integration passes the Conformance Suite in its own CI

An application outside the composition runs the Conformance Suite in a workflow on its `federation`
branch, at an exact `conformance-vX.Y.Z`, before its integration is finished (ADR-0031). The workflow
starts the application and uses `Ibercivis/citsci-federation/conformance` at that release with the
application's descriptor. The descriptor gives each part the application has, and declares absent
each one it has not, with the reason. The suite reports a part it neither ran nor saw declared absent
as a failure.

The descriptor and the workflow are named in the application's words (`external-repos.md`). The
application signs in through its own client in the realm, never a generic candidate client. The
Broker's certificate authority exists only once the Broker is up, so the application starts through
the Action's `start`, which runs between the two and hands it the authority's folder.

## The application's own sign-in expires

The Broker's session and the application's are independent clocks. Once the application has issued
its own session or token, it does not ask the Broker again until the next sign-in. A Person who walks
away from a shared computer without signing out, in a library or a cybercafé, stays signed in until
the longer-lived of the two expires, and that is the application's. Shortening the Broker's session
changes nothing a Person can see.

So the application's credential in a browser expires no later than the Broker's session would: the
realm's `ssoSessionMaxLifespan`, counted from sign-in. A credential with no expiry, such as a DRF
`Token`, does not meet this. It is also the only bound on an application the Person entered and
never signed out of, because a sign-out elsewhere does not reach it (ADR-0025).

In a Django application that uses server-side sessions, `SESSION_COOKIE_AGE` does not hold the limit.
Django sets a session's expiry again each time it saves the session, so a session in use outlives
the setting. allauth's password form and `social_django` set their own expiry after signing in, so
one fixed from a `user_logged_in` receiver is overwritten. The limit takes code: a middleware right
after `AuthenticationMiddleware` that keeps in the session the moment it was signed in, and calls
`logout()` on a request that arrives after the limit. The Observatorio's `accounts/middleware.py` and
CitSciSort's `session_lifetime.py` are the shape.

The middleware writes that moment on the first request that sees the session signed in. That request
is the sign-in, whichever way it came, so no signal is connected, and a session from before the
deploy gets its moment at its next request. Signing in again as the same account then keeps the
clock running. LostAtNight also writes it from a `user_logged_in` receiver, which restarts it.
`SESSION_COOKIE_AGE` set to the same limit still ends a session nobody uses, and every anonymous
session with it; the pull request says what that costs the application.

An application that authenticates its API with a token may hold a Django session as well. allauth's
social sign-in calls `login()` whatever dj-rest-auth's `SESSION_LOGIN` says, so look for a
`sessionid` cookie after each way of signing in before leaving the session out.

A DRF `Token` needs code too, an authentication class that refuses a token older than the limit, and
the pull request says so.

A mobile client on the Person's own phone may keep a longer credential, because the shared computer
is not its case. Where web and mobile share one credential, the shorter lifetime governs both. That
happens with dj-rest-auth's default, one `Token` per Person. Mobile keeps a longer credential only if
the application issues each client its own.

That longer credential ends after 30 days without use, and each use renews it. One that never
expires stays valid on a lost or sold phone, which cannot sign itself out, and every sign-in never
signed out leaves one alive for good. A limit counted from sign-in instead signs out the people who
use the app every day, in the field and offline. Thirty days is a choice, not a measurement: a
longer gap between field campaigns would argue for more.

The shape, at Geonity and OpenRed (issue #546, issue #547):
- **The token records which client it went to** when it is created. The Broker's sign-in knows from
  its `redirect_uri`. The application's own sign-ins know from the request: the mobile release's
  header (ADR-0034), or a `User-Agent` starting with `Dart/`, which every installed Flutter build
  sends. Anything else is a browser. A forged header buys its sender a longer token of their own and
  nothing else.
- **A `last_used` field, written at most once a day**, so a request does not cost a write.
- **The authentication class deletes the token it refuses.** No periodic task deletes the rest: a
  row nobody presents again grants nothing.
- **The refusal is the 401 a revoked token gets**, so an installed build reads nothing new.
- **Tokens that exist at deploy become phone tokens.** Nothing says which client holds them, and a
  browser mark would sign out every phone at once.

Signing out is ADR-0025's, not this section's: it ends the application's credential and the Broker
session.

## The criteria are asserted, not only written

A hardening suite that asserts only refusals cannot tell that what is refused is unsafe requests
rather than ordinary ones. So `tests/hardening.test.ts` carries, beside each refusal, **the request
a mainstream library actually sends** — and asserts it is accepted. When a new application family
arrives with a different library, its request shape joins those cases.

That is what turns "our hardening does not lock out ordinary clients" into something CI answers,
instead of something the next integration discovers.

## Where the vocabulary rule sits

`external-repos.md` governs what we may call things in their repository, and it binds the pull
request body as much as the code. Nothing here overrides it: an integration that meets all three
criteria in our words still has to be explained in theirs.
