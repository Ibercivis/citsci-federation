# Signing out of an application ends the Broker session, and no other application's

When a Person signs out of a Brokered App, the application ends its own session and then the Broker
session. We call this half 1. The next sign-in with Ibercivis, at any application, asks for
credentials. Without it, the next person at a shared computer presses the Ibercivis button and
enters as the first one. The application sends `id_token_hint`, so the Broker asks nothing. No
library that the applications pin does this, so we write it by hand. The argument of ADR-0016 does
not apply: it is about a rule of ours, and the spec promises this sign-out (story 17).
`docs/agents/brokered-app-integration.md`, "What a sign-out does at every application", has the
requirements.

Half 2 is back-channel logout: the Broker would also end the session at the other applications that
the Person entered. We do not build it. Each session stays until the Person signs out there or it
expires. Many people do not know that the applications share one account, so a session that ends at
a second one looks like a fault. We build half 2 when we can expect a Person to know it.
`docs/notes/2026-11-24-signing-out-across-the-brokered-apps.md` has the design.

**A web sign-out leaves the Person's phone signed in.** The phone is not the shared computer of
story 17. So an application with a phone app issues one token for each sign-in, and a sign-out
deletes only its own token. CitSciSort has no phone app. It keeps one API token and one ID token for
each Person, so a sign-out in one browser can also end the Broker session of another browser. We
accept this, because that sign-out already signs the Person out of CitSciSort in both. To change it,
CitSciSort first needs one token for each sign-in.

## Considered Options

- **Front-channel logout.** Rejected: it needs third-party cookies, which browsers block, so it
  would work under `.localhost` and fail in production.
- **One API token for the web and the phone, which a web sign-out deletes.** Rejected: it signs the
  phone out and protects nobody.
