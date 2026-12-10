# The Broker holds Local Credentials

Not everyone who takes part in citizen science has a Google or GitHub account, and the accounts that
already exist in the applications are email-and-password accounts. The Broker therefore offers a
**Local Credential** — an email address and a password it holds itself — as one Identity Source among
the others, with self-service registration, mandatory email verification, Broker-owned password
recovery and a declared password policy.

This is also what makes the eventual migration possible rather than merely imaginable: an existing
application account can only move into the Broker if the Broker can hold that kind of Identity at
all.

## Considered Options

- **Social sources only, no password anywhere in the Broker.** This was the previous decision, and the
  spec's goal of *storing no passwords for new accounts* is withdrawn with it. Rejected for
  two reasons: it excludes everyone without one of three commercial accounts, from a foundation whose
  purpose is participation; and it would force the future migration to invent an Identity Source for
  itself, at the worst possible moment.
- **Leave passwords where they are, one store per application.** Rejected: that is the problem the
  project exists to shrink. Every application that keeps its own registration keeps its own password
  store (ADR-0007).

## Consequences

The foundation does now hold password hashes. The honest form of the original goal is *one store
instead of one per application*, not *none*.

**Assurance stops being uniform.** "Google affirms this address" and "somebody registered and clicked
a link in that mailbox" are not the same thing, and no Brokered App can tell them apart — the
promise that an app never learns the Identity Source is kept, and it now hides a real difference.
That is accepted for now; ADR-0003 already leaves a per-action assurance check available later
without changing the model.

Keycloak's **Account Console** becomes the Person's own place to change a password, change an email
address and see their own Identities. It is the only user-facing surface of the Broker, and the one
to point at when somebody proposes building a profile screen. The operations exist as an API behind
it, so nothing here forecloses automating them.

Password policy, password recovery and email verification are now ours to own and to declare. They
are no longer out of scope.

## The address is the username

**The Broker never asks a Person for a username**: not at registration, not on arrival from an
Identity Source. The realm signs in with the address as the username (`registrationEmailAsUsername`),
so the username changes only when the address does, and `editUsernameAllowed` stays off. An Identity
whose source brings no address, as ORCID does, is asked for one, and the Person reaches no Brokered
App until the Broker has confirmed it. A Person the Broker withholds an address from carries their
Person Identifier as username until they confirm one (ADR-0004).

What this rules out is a username column fed from elsewhere — a GitHub handle, a `preferred_username`,
a name typed at sign-up. Keycloak matches an arrival on the username as well as the address, so such
a column would be a second join key with no mail behind it, and ADR-0004 joins on a Verified Email
alone.

## Recovery at an address nobody confirmed

**At an address nobody confirmed, recovery asks for the confirmation first and the password
after.** A registration nobody confirmed still holds its address, so a Person can ask to recover a
password they never set. The recovery link does not confirm the address. Keycloak puts the
registration's own email verification first and mails the address again, and only that mail's link
leads to the password form. The Person gets three mails: registration, recovery, verification.

Confirming the address on the recovery link was rejected. That link proves the same mailbox, but
confirming on it needs a step of our own in Keycloak's recovery flow, carried across every upgrade,
to save one mail. Either order sets no password at an address nobody confirmed, and ADR-0004 relies
on that. Until the verification link is followed, the address is still unconfirmed, and an Identity
whose own source affirms it takes it off that registration (ADR-0004, `issue #148`).

Revisit this if the extra mail becomes a real support cost, or if Keycloak starts confirming the
address on a recovery link itself.

## Signed in with Google, and now wanting a password

**A Person who arrived through an Identity Source adds a Local Credential through "Forgot
password?"** on the sign-in page. They type the address the Broker holds for them, follow the mailed
link and choose a password. Signed in already, they can use the Account Console's "Set up password"
instead, which asks for their session rather than their mailbox. Either way the Person Identifier
stays the same and every Identity stays joined to it. Registration is no way in: the address is
already a username, and it refuses it.

What this accepts: a mailbox is enough to give a password to a Person who never chose one. ADR-0004
already makes the mailbox the root of recovery, so the reach is not new. What is new is that a Local
Credential is no longer only an Identity Source somebody chose; any Person with an address can be
handed one. The Broker's pages and its recovery mail say so, in realm `localizationTexts`, so that
recovery reads as setting a password as well as changing one.

A Person holding no address reaches neither path. Their source is their only way in until they
confirm one (ADR-0004).

Rejected:

- **`reset-password` on CONDITIONAL.** Recovery then signs a passwordless Person in from the mail link
  with no page and nothing written to their record, at the same mailbox reach. The Admin Console
  cannot show that requirement, so saving the flow there would lose it.
- **`resetPasswordAllowed: false`.** Realm-wide: it takes recovery from Local Credential holders too,
  which this ADR promises them.
- **A condition or required action of our own.** Java carried across every upgrade, and a forked
  recovery flow, without narrowing what a mailbox can do.

The measurements are in `docs/notes/2026-11-23-adding-a-local-credential-to-a-brokered-person.md`,
`docs/notes/2026-11-24-what-would-turn-off-adding-a-local-credential.md` and
`docs/notes/2026-11-25-a-conditional-reset-password-turns-recovery-into-a-mail-link-sign-in.md`.

Revisit this if a per-action assurance check (ADR-0003) needs to tell a chosen Local Credential from
one handed over by recovery, or if Keycloak starts treating a first password differently from a
reset one.
