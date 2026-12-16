# Brokered Apps close their own registration at the Cutover

Each Brokered App sends new people to the Broker and closes its own registration at the Cutover,
behind the same switch that closes its other ways in (ADR-0027). Until then its registration stays
as it is today. The integration reaches production weeks before the Cutover (ADR-0033) and the
Broker there serves only the team, so a registration closed at the integration would leave a
newcomer with no way in at all.

The reason for closing it is arithmetic. An application that keeps taking registrations of its own
keeps a password store, and the foundation ends with as many as it started with, plus one more in
the Broker. Registration and sign-in close together because either one left open keeps the store.

The cost is that each application's own password store grows until the Cutover. Those accounts
are linked or carried over like every other account that existed on the day.

## Considered Options

- **Keep application registration open after the Cutover.** Rejected: the project could then not
  honestly claim to reduce the foundation's exposure, which is one of the things it exists to show.
- **Close registration at the integration.** Rejected: the integration reaches production weeks
  before the Cutover (ADR-0033), and the Broker there serves only the team (ADR-0027). A newcomer
  would find no way in at all. The `federation` branches that closed it this way reopen it behind
  the switch.
- **Close local sign-in at the integration too.** Rejected: breaking what people already rely on
  while the Broker is being rolled out is the fastest way to have it judged on the wrong thing.
  ADR-0027 closes it on one date instead, with the Account Link in place.

## Consequences

This is a change to each application **beyond the authentication hook**, which the spec had promised
would be the only change. The amended promise is "the authentication hook and the registration link".
It is one link, and it follows the switch rather than disappearing. It has to be asked for rather
than assumed, and the spec says so.

**Registration closes on every client at once.** Two of the integrated applications are a Django
API serving both a React front end and a Flutter client. The web page and the endpoint both
clients call close on the same day, by the same switch. What an installed mobile build shows then
is in that application's migration record.

**Which client shape a native app takes depends on its backend, not on being mobile.** An application
whose API already authenticates its users, as Geonity's does, uses the split flow: the client starts the
code flow with PKCE and receives the code, and the API redeems it with the secret, so the client is
confidential and the secret never reaches the phone. An application with no such backend uses a public
client with PKCE. The Broker serves both already, so **nothing in it has to change** for a Flutter
client: only a redirect URI for the application's own scheme. With the split flow the application pays
one more thing: its API redeems with one redirect URI, and has to accept the mobile one as well.

A person who already had an account and signs in through the Broker instead is **refused** wherever
the application holds one account per address, as `django-allauth` does by default and Geonity keeps.
Nobody ends up with a second, empty account they take for their own. Only someone arriving with an
address the application does not hold gets a separate Person, with none of their old contributions. The
applications have to say so at the point of choice, in the order it happens, because the alternative is
somebody discovering it afterwards.

Making the separate account anyway costs one of two things, depending on where the application keeps
that uniqueness, and neither is paid. Where its own address column is unique, the second account is
stored without its address or under a mangled one: both break password reset and mail, and both are
hand-written code in the application (ADR-0016). Where the column is not unique — Django's stock
`auth.User`, which CitSciSort keeps — nothing in the database forbids a second row, and the guard is
`django-allauth`'s `ACCOUNT_UNIQUE_EMAIL` at its default. That one is a setting rather than code, and
**global**: it governs the application's own sign-up and its own social sign-in too, which this ADR
keeps working until the Cutover. Nothing scopes it to arrivals through the Broker.

The cost: someone with an existing account cannot use the Broker at that application until the
Account Link joins the two at the Cutover (ADR-0018, ADR-0027).

## Amended on 2026-11-24

OpenRed's integration (issue #30) turned up a population the ADR had not named: an account
**registered and never confirmed**. It holds its address, so the refusal above applies to it, and
the closure above removes the only way it could have been registered again. Nobody in that state has
a self-service way forward — the confirmation mail they were already sent still works, and otherwise
it is an administrator. The closure is still right; it is the combination that strands them, and an
application with such accounts should know the number before it closes anything
(`docs/migration/openred.md`, section 7).
