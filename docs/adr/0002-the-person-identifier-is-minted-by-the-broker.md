# The Person Identifier is minted by the Broker

The Broker creates one opaque UUID for each Person and scopes it with the domain of the organisation:
`<uuid>@ibercivis.es`. It sends that Person Identifier in both `sub` and `voperson_id`, and never
reassigns or recycles it. A Brokered App stores the Person Identifier and nothing else about how the
Person arrived. So no application changes when we add an Identity Source, when a second Identity joins
a Person, or when we federate with another organisation. Because the identifier is opaque, it leads to
no personal information, and we may keep it after we delete the data of a Person (OGC 21-068, in
`docs/notes/cos4cloud-research.md`). So a deletion never forces us to reuse an identifier, which would
break every application that uses it as a key. Tokens do not transport Profile data: if an application
read the Profile from a token, we could not move the Profile to a service of its own later.

The `issuer` is configuration, not data: nobody stores it in a database or builds it from parts. So we
can choose the production hostname later, at the cost of a coordinated configuration change in the
Brokered Apps and one forced sign-in, with no data migration. The usual design stores
`<sub>@<issuer>` as the key of each identity. We rejected it because the hostname could then never
change without that migration.

## Considered Options

- **Pass on the `sub` of the Identity Source.** Rejected: it ties every application to one Identity
  Source, and a second source would need a data migration in each application.
- **A bare UUID with no scope.** Rejected: when our identifiers sit beside those of another
  organisation, nothing keeps them apart, and the only repair is a new identifier for every Person.
- **Let an external broker, such as AUTHENIX, create the identifier.** Rejected: a third party would
  then control the identifier, and AUTHENIX derives it from the Identity and not from the Person
  (`docs/notes/authenix-research.md`).
