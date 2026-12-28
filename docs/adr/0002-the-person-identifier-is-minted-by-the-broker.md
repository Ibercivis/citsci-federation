# The Person Identifier is minted by the Broker

The Broker creates one opaque UUID for each Person, and scopes it with the domain of the
organisation: `<uuid>@ibercivis.es`. It sends this Person Identifier in `sub` and in `voperson_id`,
and never reassigns or recycles it. A Brokered App stores nothing else about how the Person arrived.
So no application changes when we add an Identity Source, when a second Identity joins a Person, or
when we federate with another organisation.

The identifier is opaque, so we may keep it after we delete the data of a Person, and a deletion
never forces us to reuse one. Tokens include no Profile data, so we can move the Profile to a
service of its own later. The `issuer` is configuration, not data: nobody stores it or builds it
from parts, although the usual design stores it in the key of each identity. So we can change the
hostname at the cost of new configuration in each Brokered App and one forced sign-in, with no data
migration.

## Considered Options

- **Pass on the `sub` of the Identity Source.** It ties every application to one source.
- **A bare UUID.** Nothing would keep it apart from an identifier of another organisation, and the
  only repair is a new identifier for every Person.
- **An external broker, such as AUTHENIX, creates it.** A third party would control it, and AUTHENIX
  derives it from the Identity, not from the Person (`docs/notes/authenix-research.md`).
