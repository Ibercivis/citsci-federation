<!-- Research note, not a decision. Read 21 December 2026 in the source of Keycloak 26.8.1 (tag `26.8.1`, commit 24ed1da), the version `broker/Dockerfile` pins. The mail counts come from the local Broker, with the realm that `broker/realm/` declares. -->

# A mail when a Person's password changes

**Verdict.** Keycloak's `email` event listener cannot send the "password changed" mail of issue #551
in this realm. It also mails every new Person, and it mails twice for each change. Our own event
listener can do it. It ignores `UPDATE_PASSWORD`, which Keycloak 26 keeps only for compatibility. It
mails on `UPDATE_CREDENTIAL` with `credential_type=password`. It sends nothing while the Person
still has the `UPDATE_PASSWORD` required action that the registration put on them. With this
realm's password policy, nothing in Keycloak records whether the Person had a password before the
change. So the one rule that needs more than a listener is "mail only when a password replaces
another one".

Read on only if you change which events send a mail to a Person, change `eventsListeners`, or move
the Keycloak pin.

## What Keycloak's `email` listener does here

The listener mails six event types by default: `LOGIN_ERROR`, `UPDATE_PASSWORD`, `REMOVE_TOTP`,
`UPDATE_TOTP`, `UPDATE_CREDENTIAL` and `REMOVE_CREDENTIAL`
(`EmailEventListenerProviderFactory.java:46`). Measured on the local Broker:

- **One change of password sends two mails.** The `UPDATE_PASSWORD` required action records
  `UPDATE_CREDENTIAL` and a copy of it, `UPDATE_PASSWORD`, which Keycloak calls deprecated
  (`UpdatePassword.java:111-113`). `include-events=UPDATE_PASSWORD` leaves one mail.
- **Every registration sends the mail.** In this realm, a new Person chooses the first password
  after confirming the address, through the same required action
  (`docs/broker/registration.md`, "The password is chosen after the address is confirmed"). For the
  listener, that first password is a change.
- **No setting separates the two cases.** A first password, a recovery and a change in the Account
  Console record events with the same type and the same details.

## Why nothing records the password before the change

- **Keycloak updates the password row in place.** When the Person already has a password, the new
  hash goes into the same credential, with the same id and a new `createdDate`
  (`PasswordCredentialProvider.java:116-125`).
- **The old password is kept only for a history policy.** Keycloak writes a `password-history`
  credential only when `passwordHistory` is more than 1 or `passwordAge` is set
  (`PasswordCredentialProvider.java:128`). The realm's policy is `length(12)` alone.
- **The event comes after the write.** `processAction` calls `updateCredential` and then records the
  event (`UpdatePassword.java:148-150`).

## What a listener can still see

A listener receives the event in the same request and the same transaction as the change
(`EventBuilder.java:280`, `:293-295`). At that point, a Person who is registering still has the
`UPDATE_PASSWORD` required action on their account:

1. The registration form adds `UPDATE_PASSWORD` to the Person, because the address is not yet
   confirmed (`RegistrationPassword.java:118-120`).
2. The Person confirms the address, then chooses a password. `processAction` records
   `UPDATE_PASSWORD` (`UpdatePassword.java:150`).
3. `LoginActionsService` records `UPDATE_CREDENTIAL` (`LoginActionsService.java:1270`).
4. Only after that does it remove the required action from the Person
   (`LoginActionsService.java:1274`).

Recovery puts `UPDATE_PASSWORD` on the authentication session, not on the Person
(`ResetPassword.java:38`). So does the Account Console, through `kc_action`. So in those paths, the
Person has no such required action when the event arrives.

An administrator who sets a temporary password also puts `UPDATE_PASSWORD` on the Person
(`UserResource.java:827`). So with the second option below, the password that the Person then
chooses sends no mail. The administrator's own change records an admin event, not a user event.

## The options

| Option | Who gets a mail | Cost |
| --- | --- | --- |
| Keycloak's `email` listener | every new Person, and two mails for each change | none: a setting |
| **Our listener, which skips a Person who still has the `UPDATE_PASSWORD` required action** | every Person who sets a password, except at registration. This includes a Person who signs in with an Identity Source and adds a first password | one listener. It depends on the order in steps 3 and 4 above, so a test must cover it |
| Our `UPDATE_PASSWORD` required action, with the same id as Keycloak's, which notes whether a password existed before it calls Keycloak's code | only a Person whose password replaced another one | a replaced Keycloak provider (`ProviderManager.java:136-141` prefers it). Somebody must compare it with Keycloak's at every Keycloak upgrade |
| A history policy, `passwordHistory(2)`, so that the listener sees the old password | only a Person whose password replaced another one | the Person can no longer choose their previous password again |
| A marker that our listener writes on the Person at the first password | only a Person whose password replaced another one | Persons who arrive at the Cutover with a password have no marker. Their first change sends nothing |

Rejected after reading the code:

- **A password policy that records instead of checking.** Keycloak calls the policies before the
  write (`PasswordCredentialProvider.java:90`). But the realm's policy would then list a rule that
  checks nothing.
- **A second credential provider for passwords, which looks and lets Keycloak's provider write.**
  Keycloak stops at the first provider that accepts (`UserCredentialManager.java:108-110`). Nothing
  says which provider comes first.

## What our listener needs

- Keycloak's `email` listener stays out of `eventsListeners`.
- To send, our listener does what Keycloak's listener does. It waits until the transaction is
  committed (`EmailEventListenerProvider.java:60`). It mails only an address that is confirmed
  (`:95`). It calls `EmailTemplateProvider.sendEvent`. That call renders
  `event-update_credential.ftl` with the realm's `eventUpdateCredentialSubject`,
  `eventUpdateCredentialBody` and `eventUpdateCredentialBodyHtml`
  (`FreeMarkerEmailTemplateProvider.java:117`). So the mail gets the email theme.
- `broker/verified-email/` already contains an event listener,
  `EndSessionsOfAnUnaffirmedAddress`.
