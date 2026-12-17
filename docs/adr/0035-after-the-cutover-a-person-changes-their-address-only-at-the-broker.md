# After the Cutover, a Person changes their address only at the Broker

From the Cutover, no Brokered App changes the address of an account itself. The Person changes their
Verified Email in the Account Console, and the Broker confirms it (ADR-0005). Each application copies
the `email` claim at each sign-in. `docs/specs/spec-cutover.md` gives the procedure.

The reason is the mail, not the sign-in. After the Account Link, an application finds the Person by
the Person Identifier, never by address, so a change of address does not break the sign-in. Mail is
different. For example, a Person changes the address in application A. Application A then mails the
new address. The Broker and application B still mail the old one. Nobody confirmed the new address.
With one owner, one place confirms the address, and every application learns it at the next sign-in.

This excludes any confirmation of a change of address that an application builds itself, before or
after the Cutover. Change this decision if an application needs a contact address that differs from
the address the Person signs in with. That would be a second field, not a second owner of this one.

## Considered Options

- **Each application changes the address through the Broker's Admin REST API, with a service
  account.** Rejected: each application would have a credential that changes the address of any
  Person. With a password reset after the change, that credential takes over every Person in every
  application.
- **The application changes the address through the account REST API, with the Person's own
  token.** This API cannot change an address:
  `docs/notes/2026-11-18-account-rest-api-credential-operations.md`.
- **Each application keeps its own contact address.** Rejected: the mail goes to two addresses, and
  each application has to build its own confirmation.
