# Identities join into one Person by Verified Email

When an Identity arrives for the first time with a Verified Email that a Person already has, the
Broker joins it to that Person and asks nothing. With any other address, the Identity becomes a new
Person. The Broker reads the address only at that first arrival. An address is verified when the
Identity Source affirms it, or when the Broker confirms it by mail. We decide for each source, with
`trustEmail`, whether we accept its word. We never accept it from a source that passes on what many
other providers say, as AUTHENIX does (`docs/notes/authenix-research.md`): nobody can judge all of
them. So every address on a token is verified, and a Brokered App does not check it again.

We accept one risk: whoever controls a mailbox can become its Person. We also accept that somebody
who uses two addresses is two Persons. A future merge must add an alias and never reassign a Person
Identifier (ADR-0002).

Keycloak does not enforce this decision. Its join, `idp-auto-link`, compares the address and never
reads whether somebody verified it. With that alone, anybody could take the account of another person:
they register that person's address at a source that verifies nothing. So the rule is our own code, in
`broker/verified-email/`, and `docs/broker/verified-email.md` explains it. The Keycloak version is
pinned, and `tests/verified-email-join.test.ts` holds the cases where no join may happen. We would
reopen this if something writes to the Broker's database without going through Keycloak, because our
code does not see that write.

## Considered Options

- **Join only after the Person proves control of both accounts.** Rejected for its delivery date, not
  on merit: it is safer, because a mailbox alone is not enough, but it could not ship by the end of
  January.
- **The ORCID iD as a second key.** Rejected: no other Identity Source affirms an ORCID iD, so it
  would join nothing new.
- **Refuse a verified arrival when somebody else took its address first.** Rejected: the real owner
  could then never sign in with their own address.
