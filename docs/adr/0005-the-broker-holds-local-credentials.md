# The Broker holds Local Credentials, and a Person changes their address only there

The Broker offers a **Local Credential** as one Identity Source among the others, with registration
and password recovery by mail. Many people have no Google or GitHub account, and the existing
accounts need one to move to the Broker. The address is the only username: any other would join
Identities with no mail behind it (ADR-0004).

We accept that a mailbox is enough to give a password to a Person who never chose one. We also
accept that a Brokered App cannot tell whether a source or our own mail confirmed an address. We
would reopen both if the assurance check of ADR-0003 has to tell these cases apart.

From the Cutover, a Person changes their Verified Email only in the Account Console, and the Broker
confirms it. Each application copies the `email` claim at each sign-in. No application builds its
own confirmation of a new address, before or after the Cutover. If one application changed the
address, it would mail an address that nobody confirmed, and the others would still mail the old
one. We would reopen this if an application needs a separate contact address.

## Considered Options

- **Only social sources.** People with no account at one of them could not enter.
- **Each application changes the address through the Admin REST API.** With a password reset after
  the change, that credential could take over any Person.
- **Each application keeps its own contact address.** The mail would go to two addresses, and each
  application would have to build its own confirmation.
