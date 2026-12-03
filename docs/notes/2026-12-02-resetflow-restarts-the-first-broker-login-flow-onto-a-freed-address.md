<!-- Research note, not a decision. Measured 2 December 2026 over real sign-ins against the pinned
     Keycloak 26.8.1 in the running composition, with a throwaway authenticator standing in for
     `idp-auto-link`; the Keycloak classes read at tag 26.8.1. It feeds issue #148; the decision
     belongs to ADR-0004. -->

# `resetFlow()` reaches `idp-create-user-if-unique` again, once the brokered context is put back

**Verdict.** The shape `issue #148` names is reachable, and it costs one line more than
`resetFlow()`. From the join path of `citsci first broker login`, `context.resetFlow()` restarts
**that same flow from its first execution, in the same request and the same authentication
session** — the arrival is not sent back to its Identity Source and sees no page. The address freed
a moment earlier **is** gone as far as the restarted run can see, with nothing flushed or
committed, so `idp-create-user-if-unique` creates a Person instead of finding a duplicate: no loop.

What the plain call cannot survive is its own clearing. `AuthenticationProcessor.resetFlow` calls
`authSession.clearAuthNotes()`, which takes the brokered context with it, and the restarted run dies
on its first `AbstractIdpAuthenticator`. `context.resetFlow(Runnable)` is the way through: the
listener runs after the clearing and before the restart, and re-saving the serialized context there
is the whole of what has to be restored. Measured end to end on the #148 scenario, the arrival is
then signed in as a **new** Person Identifier holding the address with `email_verified: true` and no
pending action, the abandoned registration's Person is left with no address and `UPDATE_EMAIL` added
to what it already carried, and **no mail is sent to anybody**.

**Read on only if** you are building `issue #148`'s fix, or you need something inside a first broker
login flow to restart it.

## Where the restart lands

`FlowStatus.FLOW_RESET` is handled in `DefaultAuthenticationFlow.processSingleFlowExecution`:
`processor.resetFlow(); return processor.authenticate();`. The processor's `flowId` is the one
`LoginActionsService.brokerLoginFlow` resolved from the Identity Source, so `authenticate()` runs
the same first broker login flow again, inside the request that was already running it.

Driven, at trace level (`KC_LOG_LEVEL: info,org.keycloak.authentication:trace`), the whole restart is
four milliseconds of one thread:

```
21:10:41,307 CITSCI-PROBE pass=1 variant=p1 tab=ogegwnKkjIA flowPath=first-broker-login …
21:10:41,310 CITSCI-PROBE pass=1 resetFlow with a listener that only looks
21:10:41,310 DEBUG [AuthenticationProcessor] RESET FLOW
21:10:41,310 DEBUG [DefaultAuthenticationFlow] invoke authenticator.authenticate: idp-review-profile
```

Same `tab` before and after, same `executor-thread-1`, no redirect to the Identity Source, nothing
in the browser between the two passes. The restart re-runs `idp-review-profile`, then
`idp-create-user-if-unique`, which is what `issue #148` needs it to reach.

A counter kept in a **client note** — those survive `resetFlow`, auth notes do not — showed the
authenticator entered once per sign-in on every successful variant: the restarted run takes the
create path, so the join subflow it came from is never entered again.

## The freed address is visible to the restarted run

The write that frees it is `setUsername(getId())`, `setEmail(null)`, `addRequiredAction(UPDATE_EMAIL)`
on the Person who held it — what `WithholdUnverifiedEmail` already does to a Person it has just
made. Both lookups `IdpCreateUserIfUniqueAuthenticator.checkExistingUser` would make answer nothing
immediately afterwards, in the same request, with no flush:

```
CITSCI-PROBE pass=1 freed the address from d909244f-…: username=d909244f-… email=null actions=[UPDATE_EMAIL, UPDATE_PASSWORD, VERIFY_EMAIL]
CITSCI-PROBE pass=1 after the write: getUserByEmail=none getUserByUsername=none
```

And the restarted run agrees:

```
DEBUG [IdpCreateUserIfUniqueAuthenticator] No duplication detected. Creating account for user
  'verified-newcomer-probe-p2-…@mock.test' and linking with identity provider
  'mock-identity-source-affirming-a' .
```

Against the same Person on the pass before the write, the same authenticator had logged
`Duplication detected. There is already existing user with email …`. So the loop the ticket feared —
a reset that re-reads the Person before the write lands — is not what happens.

## The brokered context is dropped, and only the listener can put it back

`AuthenticationProcessor.resetFlow(authSession, flowPath)` clears the authenticated user, the
execution statuses, the user session notes, the authentication session's required actions, and
**every auth note**. `BROKERED_CONTEXT` is an auth note, so it goes; `EXISTING_USER_INFO` goes with
it, which is wanted. Read from inside the listener:

```
CITSCI-PROBE pass=1 afterReset: brokeredContext=gone authNotes=[] clientNotes=[iss, response_type,
  citsci-probe-passes, scope, state, code_challenge, BROKER_CODE_CHALLENGE, BROKER_NONCE, …]
```

With nothing put back, the restarted `idp-review-profile` throws
`AuthenticationFlowException(IDENTITY_PROVIDER_ERROR)` — `AbstractIdpAuthenticator.authenticate`
refuses a flow with no serialized context — and that exception is **swallowed twice over**. The
outer flow catches it as an `ALTERNATIVE` failing (`DefaultAuthenticationFlow`, "consuming the error
is not good here from an administrative point of view"), ends with no authenticated user, and
`authenticateOnly` throws `UNKNOWN_USER` instead. `UNKNOWN_USER` reaches no named branch of
`handleBrowserException`, so what a Person is shown is:

> We are sorry… Invalid username or password.

and what the log holds is `KC-SERVICES0013: Failed authentication:
org.keycloak.authentication.AuthenticationFlowException` with no message and no cause. The real
reason is on no surface at all.

**Re-saving the context after calling `resetFlow()` does not work**, and is the dead end to know
about: `context.resetFlow()` only sets `status = FLOW_RESET`, so a note written in the lines after it
is written *before* the clearing. Measured — same refusal, same page. The listener is the only hook
whose timing is right.

## What the arrival is shown, and how many mails are sent

The scenario, staged as `issue #148` describes it: register a Local Credential at an address, never
answer the mail, then arrive at that address through `mock-identity-source-affirming-a` as an
Identity whose source affirms it.

The arrival is shown the three pages any arrival through an Identity Source is shown — the source
choice, the source's own sign-in form, consent — and then the application, with a Person Identifier
that is not the registration's. Afterwards:

| | username | address | `email_verified` | Identities | pending | passwords |
| --- | --- | --- | --- | --- | --- | --- |
| the registration's Person | its own id | withheld | f | – | `UPDATE_PASSWORD`, `VERIFY_EMAIL`, `UPDATE_EMAIL` | 0 |
| the arrival's Person | the address | the address | t | `mock-identity-source-affirming-a` | – | 0 |

**One mail, and it is the registration's own.** The address had received 1 before the arrival and
held 1 after it. Repeated with 35 seconds between the registration and the arrival, so that
Keycloak's 30-second per-Person cooldown
(`docs/notes/2026-11-24-keycloak-withholds-a-second-confirmation-mail.md`) cannot be what hid a
second one: still 1. Nothing on this path mails anybody — `addRequiredAction(UPDATE_EMAIL)` sends
when the Person next authenticates, not when it is set — so ADR-0004's one mail per bad arrival is
not exceeded, and the genuine holder pays nothing for the restart.

## What a failed restart leaves behind

Nothing. On every variant that ended on the error page, the Person still held the address, the
username and the two required actions they started with: the request's transaction rolls back and
the freeing write goes with it. So a fix that gets the restart wrong fails closed — the arrival is
refused and the registration is untouched — rather than leaving an address on nobody.

## The shape that needs no reset

Also driven, in case the listener had not been there: free the address, create the Person in the
authenticator (`session.users().addUser(realm, address)`), set the `BROKER_REGISTERED_NEW_USER` auth
note, rewrite `EXISTING_USER_INFO` to point at the new Person, `context.setUser(created)`,
`context.success()`. Same end state, same page count, same one mail. `IdentityBrokerService`
`afterFirstBrokerLogin` reads that note in the next request and runs `importNewUser` and
`updateBrokeredUser`, so the address, the verdict on it and the Identity link all land on the new
Person without the flow being restarted.

What it costs is that the create stops being Keycloak's: the username rule, the attributes copied
out of the brokered context, the `REQUIRE_PASSWORD_UPDATE_AFTER_REGISTRATION` config and the
`runIfUserVerified` branch of `IdpCreateUserIfUniqueAuthenticator` are all bypassed, and
`idp-review-profile` never looks at the arrival a second time. `resetFlow` with the listener keeps
every one of them, which is why this is the fallback and not the recommendation.

## Two more things `issue #148` can take from here

**Clearing the Person's sessions from that point works.** Staged with one Identity arriving twice
through two sources, so that the Person whose address is freed is signed in:
`session.sessions().removeUserSessions(realm, existing)` logged `removed 1 session(s)`, and the reset
and the create still completed in the same request. The registration's Person has none to remove,
which is why it took a different staging — `issue #255` is the ticket that cares.

**Freeing the address does not clear `email_verified`.** The Person signed in above kept `t` with
the address gone. For an abandoned registration it is `f` already, so #148's own scenario does not
show it, but the fix is what makes a Person with no address and the flag set reachable, and a
refresh grant reads both (`docs/notes/2026-11-30-what-a-brokered-app-receives-about-an-address.md`).

**No new condition is needed to decide whether to act.** Whether the Person holding the address had
it affirmed, and what they are already pending, are both readable from the authenticator at that
point — logged per run as `existingVerified=false existingActions=[UPDATE_PASSWORD, VERIFY_EMAIL]`.
So the decision does not have to be a conditional subflow, which is what
`docs/notes/conditional-subflow-and-brokered-email-verified.md` would otherwise make expensive.

## How it was measured

A throwaway authenticator, built into the Broker's image and registered under Keycloak's own
`idp-auto-link` with `order()` of 1, which is settled rather than raced
(`docs/notes/2026-11-25-two-provider-factories-under-one-id.md`). That put it on the join path of
`citsci first broker login`, after the conditional mail subflow, with the arriving context and the
Person who holds the address both in hand — the position `issue #148`'s own execution would take —
and needed no change to `broker/realm/`, so the realm was never re-imported and no Person was lost.
It acted only on an address carrying `-probe-pN-` and delegated to the stock behaviour otherwise, and
the composition's own Broker was rebuilt from the declaration afterwards.

What it did, by variant: `p0` reset without freeing anything; `p1` freed and reset plainly; `p2`
freed and reset with the restoring listener; `p3` the same plus the Person's sessions; `p4` created
the Person itself and never reset; `p6` wrote the context back after calling `resetFlow`. A driver
under `tests/` staged the registration, drove the arrival with `attempt`, and read both Persons back
out of the Broker's database.

**What was not measured.** Whether an application holding a live token keeps reading the freed
address off a refresh — `issue #255` measured that, and the sessions are gone here before the
restart. And the probe stood in *as* `idp-auto-link` rather than ahead of it, so what is measured is
the position in the flow, not a declaration in `broker/realm/`.
