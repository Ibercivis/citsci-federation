# Identities join into one Person by Verified Email

When an Identity arrives for the first time with a Verified Email that a Person already has, the
Broker joins it to that Person and asks nothing. With any other address, it becomes a new Person.
The Broker reads the address only at that first arrival.

An address is verified when a source that we trust affirms it, or when the Broker confirms it by
mail. We decide for each source whether to trust it, and never trust one that passes on what other
providers state, as AUTHENIX does: nobody can judge them all. Every address on a token is verified,
so a Brokered App does not check it again.

We accept that whoever controls a mailbox can become its Person, and that a human with two addresses
is two Persons. A future merge must add an alias, and never reassign a Person Identifier (ADR-0002).
Keycloak's own join never reads whether an address is verified. So our own code enforces this rule
(`docs/broker/verified-email.md`), and the Keycloak version is pinned. We would reopen this if
something writes to the Broker's database without going through Keycloak, because our code would
miss that write.

## Considered Options

- **Join only after the Person proves control of both accounts.** It is safer, because a mailbox
  alone is not enough, but could not ship by the end of January.
- **The ORCID iD as a second key.** No other Identity Source affirms one.
- **Refuse a verified arrival when somebody else took its address first.** The real owner could
  never sign in with their own address.
