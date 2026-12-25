# The rules for a Verified Email

## The first broker login flow, and the three rules in it

The first time somebody arrives from an Identity Source, the Broker either
creates a Person for them or decides they are a Person it already knows. It
decides that by email address, and it asks them nothing (ADR-0004). The
built-in flow asks them to confirm the link instead, which is why this realm
declares a flow of its own.

All three read one question — did the source this Identity came from affirm the
address now in the flow? — from the same place in `verified-email/`. **Now in**
carries the review page: an address typed over the one that arrived was
affirmed by nobody, whatever the source said about the one it sent
(issue #182). The first holds the join back until the address itself answers.
The second withholds the **address**, on the path where there is nobody to
join. The third reads it beside a second question the condition cannot answer —
did the Person **already holding** the address affirm it, which is the verdict
the Broker stored on them — and where the two differ it moves the address
rather than joining anybody to them.

```text
citsci first broker login
  idp-review-profile                                REQUIRED
  citsci create a Person, or join one               REQUIRED
    idp-create-user-if-unique                       ALTERNATIVE
    citsci join the Person holding this address     ALTERNATIVE
      citsci confirm an unverified address by mail  CONDITIONAL
        citsci-condition-unverified-email           REQUIRED
        citsci-confirm-address-by-mail              REQUIRED
      citsci-free-an-unaffirmed-address             REQUIRED
      idp-auto-link                                 REQUIRED
  citsci withhold an unverified address             CONDITIONAL
    citsci-condition-unverified-email               REQUIRED
    citsci-withhold-unverified-email                REQUIRED
```

`realm/base.json` declares that as a flat list of flows joined by `flowAlias`
and ordered by `priority`, so the block above is a reconstruction. It is not a
hand-drawn one: `renderFlowTree` in `realm/flows.ts` makes it, and a case in
`tests/realm-derivation.test.ts` fails when the two disagree, with the render
on one side of the diff.

**The risk this flow exists to handle.** `idp-auto-link`, the authenticator
that performs the join, compares the address and nothing else. It never checks
whether the arriving source said it had verified that address. On its own it
therefore gives away an account: register somewhere that never checks
addresses, using somebody else's, and wait for its owner to arrive (issue #75).

So a conditional subflow sits **ahead** of `idp-auto-link`: a condition of ours
from `verified-email/`, and the mail behind it. Unverified address, no join
until the mail the Broker sends to the address that Person holds is answered —
and whoever answers it holds the address, which is all ADR-0004 asks of a join.

Five things about that shape are decisions rather than taste:

- **The condition is ours because none of Keycloak's can do it.** The only one
  that could name such a flag reads a user's attributes, and at this point in
  the flow there is no user yet. The measurements, and the two routes that were
  refused, are in
  `docs/notes/conditional-subflow-and-brokered-email-verified.md`.
- **Ahead of the join, not after it.** Nothing is written to
  `federated_identity` until the flow finishes, so an arrival that never
  answers the mail leaves no trace at all. Holding it back afterwards would
  mean undoing a decision already taken.
- **The mail behind the condition rather than in the built-in flow's own
  slot.** There it is reached by every duplicate address, verified or not, so
  it would put a mail in front of the silent join ADR-0004 is about. Behind the
  condition it is reached only by the arrivals that would otherwise be given
  away.
- **The mail is `citsci-confirm-address-by-mail`, ours, and it is
  Keycloak's `idp-email-verification` with one branch taken out.** That one
  declines to mail an address **changed** on the review page and reports
  `attempted()`; the built-in flow has a re-authentication alternative to
  absorb that, and a subflow holding a condition and one authenticator has
  nothing. The sign-in died on "Invalid username or password" instead
  (issue #182). It also owns the click, which the section below is about.
- **Bound on the realm, not on each source.** `firstBrokerLoginFlow` is what
  every Identity Source uses, and no source names a flow of its own, so one
  added later cannot miss this rule by nobody remembering to attach it.

**The Person who has the address pays for this mail.** Each unverified arrival at
their address sends them one that they did not ask for. Keycloak limits a resend
inside one sign-in, and nothing limits the rest.

Everything else is the built-in flow's shape, `idp-review-profile` included:
the only step that decides differently is the join. Declaring these flows does
not cost the realm its built-in ones — the note says what that was measured
against.

## The rule on the join path's other side: the Person holding the address

The condition above asks what the **arrival's** source affirmed. The Person it
would be joined to can hold an address nobody affirmed either, and the Broker's
own registration is how: it creates the Person at the typed address before the
mail is answered, so a registration nobody confirmed absorbs the genuine
holder's verified arrival — stopped on "verify your email", carrying an
abandoned `UPDATE_PASSWORD` they never asked for (`issue #148`).

`citsci-free-an-unaffirmed-address` is what answers it: the address goes to the
arrival whose source affirmed it, the Person who held it is asked for another
one, and the flow restarts from its first execution so that Keycloak creates
the arrival's Person itself. Refusing the arrival would lock the real owner out
(ADR-0004). Two Persons at one address are not possible, because the realm signs
in with the address.

Two things about the **declaration** are decisions rather than taste:

- **An authenticator rather than a conditional subflow.** The decision needs
  two facts read together, and a condition answers with one bit. No condition
  of ours can be negated from the realm either: none of them is configurable.
- **Behind the mail subflow rather than ahead of it.** The position is the whole
  of what keeps it off the arrivals that subflow owns, which reach it with the
  click already behind them — and the authenticator says what it would cost to
  act on one of those.

**What that subflow's own arrivals need is done inside it, and the tree above
cannot show it.** They join the same abandoned registration on the click, so
`citsci-confirm-address-by-mail` affirms the address there and clears every
action pending on the Person (`issue #316`). There is no execution to read it
off — the authenticator that sends the mail is the one that sees it answered —
so what holds it up is `tests/verified-email-join.test.ts` and nothing static.

- **Why every pending action goes.** In this realm, a Person at an address nobody
  affirmed is a registration that nobody finished. Nobody who can still arrive
  asked for its pending actions. If they stayed, whoever answered the mail would
  have to confirm the same address again, and then choose a password for a
  registration that somebody else abandoned.
- **What would change this rule**: an administrator who writes an unaffirmed
  address on a Person whose pending actions matter.
- **The address does not move to these arrivals.** The flow would restart, and the
  rule below would take the address off them, because their source did not affirm
  it. Somebody who had just proved a mailbox would be asked for another address.

## The rule on the create path: no Person keeps an address nobody affirmed

The rule above guards the join, and the same takeover works by arriving
**first**, on a path that never reaches `idp-auto-link`. Somebody takes the
address of another person at a source that affirms nothing, and the Broker
creates a Person there. When the real owner arrives with that address verified,
Keycloak joins them to that Person, because it matches on the address alone.

What the realm does about it: a second conditional subflow at the **end** of
the flow, the same condition, and `citsci-withhold-unverified-email` from
`verified-email/` behind it. The address comes off the Person who was just
created, and Keycloak's `UPDATE_EMAIL` asks them for one it confirms by mail
itself.

**At the end of the flow rather than inside the create path**, because
`idp-create-user-if-unique` has to stay `ALTERNATIVE` beside the join subflow:
there is nowhere inside the create path to put it. So the rule runs after the
decision and reads which way it went — which is also why it only ever reaches
a Person this flow has just made.

**`registrationEmailAsUsername` stays on**, so the address is taken off the
Person and not left unwritten: Keycloak takes the username from the address, and
creates nobody without one. Until the Person confirms an address, their username
is their user id. With the setting off, Keycloak could create a Person
with no address, but we refused that (`issue #156`):

- Registration would still create a Person at an address nobody confirmed.
- The username would come from the source. Keycloak also joins on the username,
  and sends no mail first.
- Registration would ask for a username, which ADR-0005 rules out.

We would look at this again if Keycloak confirms an address before it creates the
user.

The authenticator says why it asks for `UPDATE_EMAIL` and not `VERIFY_EMAIL`.
`docs/notes/2026-11-20-withholding-an-unaffirmed-address.md` has the
measurements, and two results of this rule: a Person whose source affirms no
address is asked for one twice, and an arrival that never answers the mail does
not create a second Person when it comes back.

## Outside the flow: no session outlives an affirmed address

The three rules above guard authentication flows, and a refresh enters none.
An administrator's write can leave a signed-in Person holding an address
nobody affirmed, and their next refresh would hand it on with
`email_verified: false` (`issue #255`). Once the session ends, userinfo and
introspection refuse its access token too.

`citsci-end-sessions-of-an-unaffirmed-address`, from `verified-email/`, is an
admin event listener that ends every session of such a Person. Three things
about it are decisions:

- **Declared in the realm's `eventsListeners`, not global.** A global listener
  needs no declaration, and that is the reason against it: the declaration is
  the whole configuration. `jboss-logging` is listed beside it because the list
  replaces Keycloak's default rather than adding to it.
- **Base, not testing.** A real deployment has administrators.
- **A removal that fails undoes the write.** Keycloak calls the listener in the
  transaction of the admin request, after the write, whether or not the realm
  stores admin events. So a write that rolls back takes the removal with it.
  Keycloak only logs what a listener throws, and commits the write anyway. So
  the listener marks the transaction rollback-only, and the write is undone.
  That rollback is silent, and nobody has checked what the administrator sees.

`tests/verified-email-join.test.ts` holds both what it ends and what it leaves
alone.
