# The rules for a Verified Email

ADR-0004 decides that an Identity joins a Person by Verified Email. This file explains how the
Broker does it, and the rules that keep an address that nobody affirmed away from a Person. The code
is in `broker/verified-email/`.

## The first broker login flow, and the three rules in it

An **arrival** is a sign-in with an Identity that the Broker does not know yet. For each arrival,
the Broker creates a Person, or joins the Identity to a Person that it already knows. The email
address decides, and the Broker asks nothing (ADR-0004). The built-in flow of Keycloak asks the
Person to confirm the link, so this realm declares its own flow.

The three rules read one question: did the source of this Identity affirm the address that is
**now** in the flow? The word *now* matters because of the review page, where a Person can type
another address: an address typed over the one that arrived was affirmed by nobody, whatever the
source said about the first one (issue #182).

1. **Before a join**, if nobody affirmed the address, the Broker mails it and waits for the answer.
2. **When there is nobody to join**, if nobody affirmed the address, the Broker takes it off the new
   Person.
3. **When the source affirmed the address but the Person who has it did not**, the address moves to
   the arrival, and nobody joins that Person. The Broker stored on that Person whether they affirmed
   it.

```text
citsci first broker login
  idp-review-profile                                REQUIRED
  citsci-open-to-arrival                            REQUIRED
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

`broker/realm/base.json` declares this tree as a flat list of flows. `renderFlowTree` in
`broker/realm/flows.ts` draws it, and a case in `tests/realm-derivation.test.ts` fails when the
drawing here is different.

`idp-auto-link` performs the join. If the source has `trustEmail` on, it joins even when that source
said that the address is not verified, and every launch source has it on. Without our rules, somebody
could register the address of another person at a source that checks nothing, and wait for that
person to arrive (issue #75). So a conditional subflow comes **before** it: our condition, and then
a mail to the address. Whoever answers the mail controls the mailbox, and ADR-0004 asks no more than
that.

These parts of the flow are decisions:

- **The condition is ours, because no condition of Keycloak can do it.** The only one that could
  read such a flag reads the attributes of a user, and at this point there is no user yet.
  `docs/notes/conditional-subflow-and-brokered-email-verified.md` has the measurements, and the two
  other ways that we rejected.
- **The condition comes before the join, not after it.** Keycloak writes nothing to
  `federated_identity` until the flow finishes, so an arrival that never answers the mail leaves no
  trace. After the join, we would have to undo it.
- **The mail is behind the condition, not where the built-in flow has it.** There, every address
  that a Person already has gets a mail, verified or not. So the silent join of ADR-0004 would not
  exist.
- **The mail is `citsci-confirm-address-by-mail`, which is ours.** It is Keycloak's
  `idp-email-verification` without one branch. The original declines to mail an address changed on
  the review page, and reports `attempted()`. The built-in flow then offers a second way to
  authenticate. Our subflow has none, so the sign-in failed with "Invalid username or password"
  (issue #182). Our version also handles the click on the link (the next section).
- **After the click, our authenticator records that the address is affirmed.** `idp-auto-link`
  refuses to join when the address was typed on the review page. It also refuses when the source has
  `trustEmail` off and did not verify the address. In both cases somebody has just answered
  the mail. So our authenticator removes the notes that the review page left, and marks the address
  of the arrival as verified.
- **The realm names the flow, not each source.** Every Identity Source uses `firstBrokerLoginFlow`.
  So nobody has to remember this rule when they add a source.

**The Person who has the address gets mails that they did not ask for**: one for each unverified
arrival at their address. Keycloak limits the repeated mails inside one sign-in, and nothing limits
the others.

`citsci-open-to-arrival` refuses an address that `BROKER_OPEN_TO` does not list
(`docs/broker/open-to.md`). The rest is the same as in the built-in flow, including
`idp-review-profile`. The realm keeps the built-in flows of Keycloak too.

## The rule on the join path's other side: the Person holding the address

The condition above asks what the source of the **arrival** affirmed. But the Person who has the
address may not have affirmed it either. The Broker's own registration does this: it creates the
Person at the typed address before anybody answers the mail. Without this rule, the real owner of
the address arrives with a verified address and joins that abandoned registration. They then see
"verify your email", and an `UPDATE_PASSWORD` that they never asked for (`issue #148`). It is not a
takeover: whoever registered cannot choose a password without the mail.

`citsci-free-an-unaffirmed-address` prevents this. The Person of the arrival gets the address,
because the source affirmed it. The Broker asks the Person who had it for another one. Then the flow
starts again from its first execution, so Keycloak itself creates the Person of the arrival.
ADR-0004 rejects refusing the arrival. Two Persons cannot have one address, because the realm signs
in with the address.

Two parts of the declaration are decisions:

- **It is an authenticator, not a conditional subflow.** The decision needs two facts together, and
  a condition gives one yes or no. Also, the realm cannot negate our conditions, because they have
  no configuration.
- **It comes after the mail subflow, not before it.** The arrivals of that subflow then reach it
  after the click, and it does nothing to them.

**The mail subflow does the same work for its own arrivals, and the tree cannot show it.** Those
arrivals join the same abandoned registration when they click. So `citsci-confirm-address-by-mail`
affirms the address and removes every pending action of that Person (`issue #316`). Only
`tests/verified-email-join.test.ts` checks this.

- **Why every pending action goes.** In this realm, a Person at an address that nobody affirmed is a
  registration that nobody finished. Nobody who can still arrive asked for its pending actions. If
  they stayed, whoever answered the mail would have to confirm the same address again, and then
  choose a password for a registration that somebody else abandoned.
- **What would change this rule**: an administrator who writes an unaffirmed address on a Person
  whose pending actions matter.
- **The address does not move to these arrivals.** The flow would start again, and the rule below
  would take the address off them, because their source did not affirm it. The Broker would then ask
  somebody who has just proved a mailbox for another address.

## The rule on the create path: no Person keeps an address nobody affirmed

The same attack works for somebody who arrives **first**, on a path that never reaches
`idp-auto-link`. They use the address of another person at a source that affirms nothing, and the
Broker creates a Person there. When the real owner arrives with that address verified, Keycloak
joins them to that Person.

So a second conditional subflow, at the **end** of the flow, has the same condition and then
`citsci-withhold-unverified-email`. It takes the address off the Person that the flow has just
created. Keycloak's `UPDATE_EMAIL` then asks that Person for an address, and confirms it by mail.
The comment in `WithholdUnverifiedEmail.java` says why it is not `VERIFY_EMAIL`.

**It is at the end and not inside the create path**, because `idp-create-user-if-unique` has to stay
`ALTERNATIVE` beside the join subflow. So the rule runs after the decision, and acts only on a
Person that this flow has just created.

**`registrationEmailAsUsername` stays on.** Keycloak takes the username from the address, and
creates nobody without a username. So the rule takes the address off the Person after Keycloak
creates them. Until the Person confirms an address, their username is their user id. With the
setting off, Keycloak could create a Person with no address. We rejected that (`issue #156`):

- Registration would still create a Person at an address that nobody confirmed.
- The username would come from the source. Keycloak also joins on the username, and sends no mail
  first.
- Registration would ask for a username, which ADR-0005 rejects.

We would reopen this if Keycloak confirms an address before it creates the user.

`docs/notes/2026-11-20-withholding-an-unaffirmed-address.md` has the measurements, and two results
of this rule. The Broker asks a Person whose source affirms no address for one twice. An arrival
that never answers the mail does not create a second Person when it comes back.

## Outside the flow: no session outlives an affirmed address

The three rules above work when somebody signs in, and a token refresh is not a sign-in. An
administrator can write an address that nobody affirmed on a Person who is signed in. The next
refresh would then give that address to the application, with `email_verified: false` (`issue
#255`).

`citsci-end-sessions-of-an-unaffirmed-address` is a listener of admin events, and it ends every
session of such a Person. When the session ends, userinfo and introspection refuse its access token
too. Three parts of it are decisions:

- **The realm declares it in `eventsListeners`. It is not global.** A global listener needs no
  declaration, and the declaration has to be the whole configuration. The list replaces Keycloak's
  default, so it also names `jboss-logging`.
- **It is in the base, not in the testing layer**, because a real deployment has administrators.
- **If it cannot end the sessions, the write is undone.** Keycloak calls the listener after the
  write, in the same transaction, even if the realm does not store admin events. Keycloak only logs
  what a listener throws, and commits the write. So the listener marks the transaction
  rollback-only. Nobody has checked what the administrator then sees.

`tests/verified-email-join.test.ts` checks which sessions it ends, and which it leaves.
