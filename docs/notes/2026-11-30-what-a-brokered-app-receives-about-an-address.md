<!-- Research note, not a decision. Measured on the local Broker against the pinned Keycloak 26.8.1,
30 November 2026, over the real OIDC protocol, reading every place a Brokered App can read a Person
from. It feeds issue #119; the rule itself belongs to ADR-0004. -->

# No sign-in hands a Brokered App `email_verified: false`, and a refresh does

**Verdict.** The question issue #119 left unmeasured — what a Brokered App actually receives — has
two answers, and they point opposite ways. **No authentication flow emits `email_verified: false`:**
nine paths through the Broker were driven, and every one that reached the application carried
`true`, in the ID token, the access token, userinfo and introspection alike. Every path at an
address nobody affirmed stopped on a page of the Broker's, so no authorization code was issued at
all. **The refresh grant does emit `false`**, because no authentication flow and no required action
stands in front of it: flip a signed-in Person's stored flag and their application's next refresh
carries `email_verified: false` with the address still attached.

**Read on only if** you are deciding what a Brokered App checks about an arriving address
(`issue #119`), costing the fix for `issue #148`, or about to rely on an application-side check to
cover what a token can say.

## The nine paths, and what reached the application

Each ran as a newcomer at an address of its own. "Held" means the dialogue stopped on a page of the
Broker's: no code, so nothing reached the application.

| Path | What the application got |
| --- | --- |
| A source that affirms the address | `email_verified: true` |
| A source that affirms nothing, before the Broker's mail | held |
| The same, after the mail was answered | `email_verified: true` |
| A source sending no address, one typed on the review page | held |
| A Local Credential, registered and confirmed | `email_verified: true` |
| An unconfirmed registration, then the verified arrival at that address | held |
| GitHub, primary address verified | `email_verified: true` |
| GitHub, primary address not verified | held |
| GitHub, email list unreadable, or address not in it | held |

The claim was present in every token measured — never absent, never null. Where it is `true` it is
`true` in all four places at once, so no place is safer to read than another.

So an application-side check on the arriving address is **covering a case no flow can currently
produce**. That is the measurement `issue #119` asked for.

## What the refresh grant does instead

A Person registered, confirmed and signed in; their stored `emailVerified` was then set to `false`
with `VERIFY_EMAIL` pending, which is what an address edit by an administrator does. Then:

- **A new authorization request on the same live session is held.** The required action is evaluated
  on every authentication, SSO cookie or not, and the Person meets "verify your email" instead of a
  code.
- **The refresh grant succeeds, and carries `email_verified: false`.** Status 200, the address still
  on the token, `false` in the ID token, the access token, userinfo and introspection. Keycloak
  evaluates no required action on a refresh.

The window is the SSO session: 30 minutes idle, 10 hours at most, and an application that refreshes
every few minutes holds it open for the whole of that. The clients register no `offline_access`
scope, so there is no 30-day version of it.

## What the #148 path showed on the way past

The registration nobody confirmed, then the genuine holder arriving verified through a trusted
source: held, as the table says, and a second mail went to the address. What #148's body does not
say is where answering it leaves them. **They land on "Update password — you need to change your
password to activate your account".** That is the abandoned registration's pending
`UPDATE_PASSWORD`, imposed on somebody who arrived through Google and never asked for a password.

So the squatted registration costs the genuine holder two things, not one: the extra confirmation
#148 already names, and a pending action inherited from an account they did not start. One cause,
two symptoms, and a fix has to clear both.

## Why that matters to the decision rather than only to the inventory

The two spellings `issue #119` weighs both sit in an application's social-login path, which runs
when somebody signs in. **A refresh never goes near it.** So the option that asks each application
to refuse an unaffirmed arrival buys nothing on the one path that can carry one, and the option that
asks for nothing leaves the same path uncovered. Neither is an answer to this; a check that covers
it reads the token on every request, which is a different thing to ask of an application.

## What flips the flag today, and what would

The Person's own actions do not. The Account Console's `UPDATE_EMAIL` mails the new address and
writes nothing until the link is followed — measured: the stored address, the flag and the pending
actions were all unchanged afterwards, and a refresh taken straight after still said `true`.
`broker/verified-email/` takes an address off a Person only in the request that creates them.

So the trigger today is an administrator writing to a Person who holds a live session. The one that
would widen it is **`issue #148`'s own fix**: "the verified arrival takes the address, and the
registration that never finished is asked for another one" means taking an address off a Person who
already existed, and such a Person can hold sessions. Build that without clearing their sessions and
this stops needing an administrator.

Three issues closed these cases after the measurement. `issue #148` removed the inherited
`UPDATE_PASSWORD` for an arrival whose own Identity Source affirmed the address, and `issue #316` for
an arrival that the Broker has to mail. `issue #255` closed the refresh case by ending the session.

## How to repeat it

The harness has everything but the admin write: `everyPlace` in `tests/brokered-app.ts` reads all
four places for one sign-in, and `tests/mock-identity-source.ts` mints a newcomer per path. The flag
was flipped through the admin API at `/admin/realms/citsci/users/<id>`, and the refresh taken with
`postToken`. Nothing here needs the composition — `pnpm broker:up` is enough, and the apps stack has
to be stopped first because both projects publish port 8080.
