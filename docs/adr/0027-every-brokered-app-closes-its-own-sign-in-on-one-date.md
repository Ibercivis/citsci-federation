# Every Brokered App closes its own sign-in on one date

On one date, the day the Broker opens to the public, every Brokered App closes **every way in
of its own**: registration, sign-in, password reset and its own provider buttons, on every client:
web, mobile, API and admin. It also revokes every session and token it issued to a person. From that
moment the Broker is the only way in. GLOSSARY.md calls that moment the **Cutover**.

**Before the day, both halves are already in production.**
- **Every application** runs its Broker integration with the switch open (ADR-0033). To the public it
  looks and behaves as it does today.
- **The Broker** serves production for the team only. The barrier is at the Broker, never only a
  hidden button: whoever reaches it from outside the team is refused.

On the day, one configuration change in each application closes its ways in, and one at the Broker
lifts the barrier. Nothing is deployed and no pull request is merged on the day.

This is the answer ADR-0024 waited for. It is one answer, for every integrated application, taken
before production.

## Why strict, and why at once

ADR-0007 closes registration because of arithmetic: an application that keeps registering people
keeps a password store. The same arithmetic says that keeping sign-in keeps the
store forever. The Cutover is the step that brings the count down.

Coexistence also leaves two kinds of person in one application: those who arrive through the Broker
and those who never do. A Person exists to be the same across applications (ADR-0009). An
application that kept its own sign-in would keep a population the claim does not reach.

All five cut at once because a Person crosses all of them. If they cut on different dates, a Person
is linked in one application and locked into the old sign-in in the next, and the order of
integration decides which. That is the failure ADR-0024 was written to avoid.

## What a Person meets

- **At the Broker, once, when the Person is created:** the terms of the sign-in service. A Person
  can be created without passing through any application, so this screen cannot move into one. It
  is presented as terms, never as consent: an acceptance with no alternative is not free consent.
  `docs/notes/2026-12-10-what-the-law-asks-of-a-strict-sign-in-cutover.md` holds the reasoning.
- **At each application, once, on first arrival:** one step holding the application's own terms
  and the Account Link of the account it already held at that address. This is the page ADR-0018
  requires, carrying the application's terms as well.

Accepting is the only way back into an existing account. What happens to the account of someone who
declines, and how long it is kept, is set by `docs/specs/spec-legal-basis.md`.

## The Account Link after the Cutover

- **On arrival, one application at a time, never in bulk.** The evidence is control of a mailbox,
  and only an arrival shows it. Creating Persons in advance from the applications' addresses would
  invent Persons nobody vouched for, and would write to Keycloak's database without going through
  Keycloak, which ADR-0004 rules out.
- **An address the application never confirmed links too.** ADR-0018 excluded it because whoever
  registered at somebody else's address still held a working password when the real owner arrived.
  After the Cutover that password opens nothing and that session is revoked. What is left is that
  the arriving Person inherits whatever the squatter wrote. A production measurement of these
  accounts, per application, comes first. If it shows the residue is worse than stranding them, they
  stay excluded.
- **An address held by more than one account is still a human's to resolve** (ADR-0018), before the
  Cutover. After it, every unresolved pair is somebody locked out on the first day.
- **There is no detaching.** No way into an application remains except the Broker, so an Account
  Link ends only when the account is **deactivated** or **deleted**.

## What stays reversible

The closure is configuration, and the stored password hashes are not touched, so an application can
be reopened. Deleting the hashes is a later, separate step that cannot be undone. Until it is taken,
whoever reaches an application's database holds every password the application ever stored. Whether a
reversal is per application or for all five is not decided.

## Considered Options

- **Keep each application's own sign-in indefinitely** (ADR-0007). Rejected: the password stores
  never go away, and two classes of person remain.
- **A voluntary linking window, then the Cutover, application by application.** Rejected: it runs
  every application through a period in which the Person exists in some of them and not others,
  and it defers the value the Broker is meant to show. The team expects most people to want single
  sign-on once they are told what it is.
- **Cut each application on its own date.** Rejected for the reason in "why at once". It also writes
  the procedure five times.
- **Create Persons in bulk ahead of the Cutover.** Rejected above.

## Consequences

- **A future Brokered App integrates straight into this state.** Its integration release is its
  Cutover: there is no coexistence period, and its record in `docs/migration/` holds only what
  differs from the procedure.
- **The procedure is `docs/specs/spec-cutover.md`.** It holds the checklist each application passes
  or fails. The Cutover happens only when all five pass.
- **The legal work comes first.** `docs/specs/spec-legal-basis.md` is a precondition of setting the
  date: a legal basis for every purpose, a DPIA, review by a DPO or a lawyer, and new privacy
  notices.
- **Mobile builds older than ADR-0034's release stop working.** A build that calls an application's
  own endpoints is refused by them after the Cutover, and installed builds cannot be withdrawn. Some
  people will be locked out until they update, and some will not come back. Each application's
  record holds what its server shows them.
- **A person reachable at two unrelated addresses** still finds the second account unreachable.
  Moving an old account to a new Person is out of scope. Using a different address at the Broker is
  the route for anyone who wants separate Persons, and it starts that application from empty.
- **ADR-0007, ADR-0018 and ADR-0024** point here.
