# The Broker holds Local Credentials, and a Person changes their address only there

The Broker offers a **Local Credential** as one Identity Source among the others, with registration
and password recovery by mail. Many people have no Google or GitHub account, and the accounts in the
applications need a Local Credential to move to the Broker. The foundation does store password
hashes, but in one place and not in each application. The address is the only username: any other
would be a second key to join Identities, with no mail behind it (ADR-0004). A Person who arrived
through another source can add a password with the recovery mail. So we accept that a mailbox is
enough to give a password to a Person who never chose one. We also accept that a Brokered App cannot
tell whether a source or our own mail confirmed an address. We would reopen both if the assurance
check of ADR-0003 has to tell these cases apart.

From the Cutover, a Person changes their Verified Email only in the Account Console, and the Broker
confirms it. Each application copies the `email` claim at each sign-in (`docs/specs/spec-cutover.md`).
No application builds its own confirmation of a new address, before or after the Cutover. The reason
is the mail, not the sign-in, which uses the Person Identifier. If one application changed the
address, it would mail an address that nobody confirmed, and the others would still mail the old one.
We would reopen this if an application needs a second field, for a contact address that differs from
the sign-in address.

## Considered Options

- **Only social sources, with no password in the Broker.** Rejected: it excludes everybody who has no
  account at one of them, and the existing accounts could not move.
- **Each application changes the address through the Admin REST API, with a service account.**
  Rejected: with a password reset after the change, that credential takes over any Person.
- **Each application keeps its own contact address.** Rejected: the mail goes to two addresses, and
  each application has to build its own confirmation.
