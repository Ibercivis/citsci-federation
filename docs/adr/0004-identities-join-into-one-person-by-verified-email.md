# Identities join into one Person by Verified Email

The project exists to make one human one Person across the applications, and an explicit linking flow
was not going to ship by the end of January. So the Broker joins automatically: an Identity arriving
with a **Verified Email** that matches one already held becomes an Identity of that same Person, and
an Identity arriving with any other email becomes a new Person. The email is read **once**, when that
Identity first arrives, and never consulted again.

The word *Verified* carries the whole decision. Google and GitHub affirm the address themselves. A
source that affirms nothing — ORCID affirms no email at all — or that offers an unverified one causes
the Broker to **ask for an address and confirm it by mail**, which is also what ORCID's own
integration guide tells integrators to do. An unverified email joins nothing on its own word: either
the source affirmed the address, or the Broker confirms it by mail before the join.

## Considered Options

- **No automatic linking; linking requires proving control of both accounts.** This was the previous
  decision and it is the safer one: it is the only option under which controlling someone's mailbox
  does not hand over their Person. It was rejected on delivery, not on merit — we would have
  shipped with no linking at all, leaving the one thing it exists to demonstrate undemonstrated. The
  risk is **accepted knowingly**: whoever controls a mailbox can become that Person. What keeps it
  tolerable is that nothing but a *verified* address counts, and that is now a security property with
  a test over it rather than a setting somebody could flip.
- **A second join key on the ORCID iD.** Tempting, because an ORCID iD is globally unique, stable and
  non-reassignable, which an email is not. Rejected because it joins nothing new: no other Identity
  Source asserts an ORCID iD, so an ORCID iD can only ever match another ORCID login, which the
  Identity already resolves on its own. It would buy a second key, a second path to test and a second
  way to be wrong, for zero additional joins.
- **Any email, verified or not, as the key.** Refused outright. It is a one-minute account takeover:
  register with a password under somebody else's address and wait for them to arrive.

## Consequences

The Broker owns an email verification flow, and therefore SMTP, in every environment. The spec's
earlier claim to have no such flow to own is withdrawn.

The mailbox becomes the Person's recovery root, since the same address also recovers a Local
Credential (ADR-0005). Both consequences point at the same place on purpose.

One human reachable at two unrelated addresses is **two Persons**, and the applications will have
keyed data against both identifiers. A future merge must therefore **add an alias** and never
reassign, because ADR-0002 promises that a Person Identifier is never reassigned and never recycled.
A merge flow that reassigned would break every application that trusted that promise.

Setting `trustEmail` per Identity Source has a limit worth stating before it is met: **a source that
is itself a proxy over many providers cannot carry it.** `trustEmail` says "this source affirms the
address", which is one trust decision about one operator. A broker federating thousands of upstream
providers passes through whatever each of them asserted, so trusting it is not one decision but as
many as it has providers, taken sight unseen. AUTHENIX is the concrete case — it fronts the whole
eduGAIN aggregate, 6,709 providers, and documents `email_verified` as whatever the upstream identity
management said (`docs/notes/authenix-research.md`). Were we ever to add such a source, `trustEmail`
stays off and the Broker asks for an address and confirms it, as it already does for ORCID.

The Keycloak version is pinned, `trustEmail` is set per Identity Source rather than globally, and
seam 1 asserts the **negative** property: an Identity presenting an unverified email does not join an
existing Person on the strength of that address — it is mailed, and joins only if the mail is
answered. That inverted test is the only thing standing between this decision and account takeover,
so it is a first-class assertion and not a nice-to-have.

## What enforces the negative direction

**Not the provider, which this decision read as though it would.** Keycloak performs the merge with
`idp-auto-link`, and that authenticator compares the address and never reads `email_verified`. So the
configuration that delivers the paragraph above also delivers the takeover this ADR refuses: a
verified address, then the same address unverified from a second source, one Person Identifier, no
page and no error (issue #75). Configuration cannot stop it either — no condition Keycloak ships sees
what the arriving source claimed.

So the rule is **our code**: a condition in `broker/verified-email/`, which the realm puts in a
conditional subflow ahead of the join. It reads the two facts Keycloak itself reads when it creates a
Person — this source is trusted on addresses, and it said it verified this one — so the join path
cannot drift away from the create path. Whatever it cannot establish counts as unverified.

On a source that sends no verdict of its own, that fact has to be put into the brokered context
first, or the condition finds nothing and reads the arrival as unaffirmed. GitHub states it in its
email list rather than in a token, so the GitHub provider in `broker/verified-email/` reads the
list and puts the answer where the condition looks (`issue #145`). It answers to Keycloak's own
provider id, which is what keeps GitHub's mark on the button (`issue #225`).

**A verdict is about the address its source sent, and about no other.** Keycloak shows an arrival
the profile its source sent whenever a required field is missing or will not validate, and the address can be
edited on that page. Nothing there edits `email_verified`. So an arrival that types a different
address carries a trusted source's `true` about an address that has left the flow, and reading that
`true` on its own affirms whatever was typed: somebody else's address, if somebody else's was typed.
That was a join with nothing asked, and on the create path a Person made at an address nobody
affirmed — both of them reachable without a claim being false anywhere (`issue #182`). So the
condition reads a third fact, the note Keycloak leaves when the address in the flow is not the one
it received, and an address changed there is affirmed by nobody.

An Identity it holds back is **mailed at the address it is arriving at**, the one that Person already
holds, and joins them when the link is followed (`issue #149`). That is the top of this record
applied to the join: the Broker asks for nothing the arrival could simply claim, and takes the
mailbox's word instead. It adds no risk this decision has not already taken — whoever controls a
mailbox can become that Person.

**Nothing in the flow is a closed door, and that rests on the mail being ours.** Keycloak's own
`idp-email-verification` declines to send for exactly the case above — the address was typed on the
review page — and reports ATTEMPTED. The built-in flow has a re-authentication alternative beside it
to absorb that; a subflow holding a condition and one authenticator has nothing, so the subflow
failed and the sign-in died. This record claimed the door was open while that page still read
"Invalid username or password" — an arrival blamed for its credentials over an address that was
somebody else's. What stands there now is `citsci-confirm-address-by-mail`, that authenticator with
the one branch taken out. **The claim is only as good as the case that holds it**: it is an arrival
driven through the review page, in `tests/verified-email-join.test.ts`, and nothing read off the
realm can take its place — the shape that failed was a declaration everything static agreed with.

**It is paid for by the Person who holds the address.** They get a mail nobody asked them for
whenever somebody arrives badly at it, one per attempt: Keycloak's guard against resending covers a
repeat inside one sign-in and nothing more, and nothing here rate-limits the rest. The refusal sent
none. That is the price of the door being open, and it is the Person's price rather than the
arrival's.

## An Identity does not bring an address its source did not affirm

Holding the join back is not enough on its own, because the takeover works by arriving **first**:
take an address at a source that affirms nothing — ORCID affirms none — and the Broker hands the
genuine holder's verified arrival to the Person you made. Nothing asks whether the Person being
joined holds that address affirmed, and no configuration can: `idp-create-user-if-unique` matches on
the address alone, exactly as `idp-auto-link` does.

Refusing the verified arrival instead was rejected. It trades a takeover for a lockout of the same
victim, who could then never sign in at their own address. Giving that arrival a Person of its own
needs two Persons at one address, which the realm forbids by signing in with email.

So what is refused is the **address**, not the Person: an Identity whose source did not affirm its
address does not keep it. The Person created for it holds none, and the Broker asks for one and
confirms it by mail — the sentence at the top of this record, applied where a Person is made and not
only where one is joined. Every Person's address is then affirmed by their Identity Source or by the
Broker, which is what makes the address safe to join on at all.

**The address is removed rather than never written, and that is the weaker form of the claim.** This
realm signs in with the address as the username (ADR-0005), so Keycloak reads the username off the
address and will not create a Person at all without one. So the Person is created holding the
address and `broker/verified-email/` takes it off them in the same request, before anything is
committed: no Person who *exists* holds an address nobody affirmed, which is what the join needs,
rather than no Person ever being created at one.
`docs/notes/2026-11-20-withholding-an-unaffirmed-address.md` has that measurement and the rest.

Turning `registrationEmailAsUsername` off would buy the stronger form on this path, and was weighed
and refused (`issue #156`). Keycloak would take the username from the arriving Identity instead, and
a Person could be created holding no address at all. But registration would still create a Person at
a typed address nobody has confirmed, so the stronger claim would hold nowhere as a whole. What it
closes is an instant inside one uncommitted transaction that no other request can read. What it opens
is a username column fed by handles, which Keycloak joins on with no mail, and a sign-up that asks
for a username, which ADR-0005 rules out. Only one thing reopens this: Keycloak confirming an address
before the user it would hang the action token on exists.

**What the rule costs a Person**, which is a price rather than a defect: an Identity whose source
affirms no address at all is asked for one twice in a single sign-in, once to give Keycloak a
username and once to have it confirmed. ORCID is that shape (`issue #19`).

**A Person who never answers is not stranded.** Keycloak writes the Identity's link whether or not
the flow finished, so the next arrival through the same source reaches that same Person and is put
back on the page asking for an address. No second Person is made, so an abandoned arrival accumulates
nothing. Until an address is confirmed that Person reaches no Brokered App.

**The Broker's own registration is the third place this rule is applied, and the address moves there
rather than being withheld.** Registration creates the Person at the typed address before the mail
is answered — Keycloak hangs the action token on a user, so there is no registration without one —
so a Person can exist holding an address nobody affirmed. What they cannot do is keep it against an
Identity whose own source affirmed it: the address comes off them, they are asked for another one,
and the flow restarts so that the arrival becomes a Person of its own there. Withholding the
arrival's address instead would need two Persons at one address, which signing in by email forbids;
refusing the arrival is the lockout rejected above.

So the sentence an application rests on holds in the only form it can: **an address on a token the
Broker issues was affirmed by the arriving Identity's own source or confirmed by the Broker.** A
Person holding an unaffirmed address still exists — an abandoned registration is one — and reaches
no Brokered App themselves, because they hold no credential and cannot be given one without the
mailbox.

**What such a Person absorbs is an arrival the Broker has to mail, and the join stands.** An
Identity whose own source affirmed nothing is joined to whoever holds the address once the Broker's
mail to it is answered, which is this record's own rule. What that Person was already carrying is
not the arrival's, and **the confirmation clears it**: answering the Broker's mail affirms the
address and takes off the Person every action pending on them. In this realm a Person holding an
address nobody affirmed never finished being made — registration confirms the address before it
sets a password, and both of the Broker's other ways to a Person leave the verdict true — so
nothing pending on one was asked for by anybody who could still arrive. Naming the two that
registration leaves instead would be this rule agreeing with Keycloak's registration flow about what
that flow adds. Without the clearing, whoever answered was asked to confirm the address the Broker
had just confirmed and then to choose a password for a registration somebody else abandoned
(`issue #316`). An administrator's write is the one way to make a Person this is wrong for, and it is
the condition that would change the rule. The realm makes one other — a Person this rule freed in
between — and what keeps the click away from them is the server's own check on the action token
rather than anything here, so it is a case and not a line of ours.

Freeing the address for that arrival instead stays refused: it takes the create path on the restart,
where its own unaffirmed address is withheld, and the Person who just proved a mailbox is asked for
another address.

## What a Brokered App does with the address it receives

**Nothing.** An address on a token the Broker issues was affirmed by the arriving Identity's own
source or confirmed by the Broker itself, and an application that checks it again buys nothing: an
arrival the Broker cannot affirm is stopped before an authorization code exists, so no
authentication flow hands one over to be checked.
`docs/notes/2026-11-30-what-a-brokered-app-receives-about-an-address.md` drove nine paths and read
all four places an application can read a Person from.

The rule is written here rather than left to be inferred, because the opposite spelling has a cost
and nothing to show for it. A check in each application's social-login path is hand-written code in
every one of them, which ADR-0016 reads as evidence against a rule, guarding a case no flow
produces (`issue #119`). So an application configures its library to take the Broker's word —
`django-allauth`'s `SOCIALACCOUNT_EMAIL_VERIFICATION`, where that is the shape — and sends no
confirmation of its own. The setting is global in that library rather than per provider, so an
application that has it off for one source has it off for ours.

**This is not the local guard of ADR-0027, which stays.** That guard reads the application's own
account rows before an existing account is linked, and the Broker can neither see them nor hold
them. What is refused here is an application re-checking the Broker's own claim; what ADR-0027
requires is the half only the application has.

**The refresh is held by ending the session, not by a check.** No required action is evaluated on a
refresh, so a refresh carries whatever the Person's stored flag says, `false` included. So a Person
whose address stops being affirmed keeps no session: an administrator's write that leaves one is
followed, in the same transaction, by the end of every session they hold, and the Broker's own path
that takes an address off a Person who already existed does the same (`issue #255`). Userinfo and
introspection then refuse the access token that session issued, rather than read the Person as they
now are. A write that reaches Keycloak's database without going through Keycloak is outside this,
and is the condition that would reopen it.

Closing it asks nothing new of an application. The rule above stands: a Brokered App reads the
address it is handed and checks nothing.
