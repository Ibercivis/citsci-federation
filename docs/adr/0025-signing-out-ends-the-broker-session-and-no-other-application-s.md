# Signing out of an application ends the Broker session, and no other application's

When a Person signs out of a Brokered App, the application ends its own session and then the Broker
session (half 1). Otherwise, the next person at a shared computer presses the Ibercivis button and
enters as the first one. No library that the applications pin does this, so each application has
code for it (`docs/agents/brokered-app-integration.md`, "What a sign-out does at every
application"). The argument of ADR-0016 against such code does not apply, because the spec promises
this sign-out (story 17).

Every other application stays signed in. Half 2, back-channel logout, would end those sessions too,
and we do not build it. Many people do not know that the applications share one account, so a
session that ends elsewhere looks like a fault. We build it when we can expect a Person to know it
(`docs/notes/2026-11-24-signing-out-across-the-brokered-apps.md`).

**A web sign-out leaves the Person's phone signed in**, because the phone is not the shared
computer. So an application with a phone app issues one token for each sign-in, and a sign-out
deletes only its own. CitSciSort has no phone app, and keeps one token for each Person. So a
sign-out in one browser can also end the Broker session of another. We accept this until CitSciSort
has one token for each sign-in, because that sign-out already signs the Person out of CitSciSort in
both.

## Considered Options

- **Front-channel logout.** It needs third-party cookies, which browsers block.
- **One API token for the web and the phone.** A web sign-out would sign the phone out, and protect
  nobody.
