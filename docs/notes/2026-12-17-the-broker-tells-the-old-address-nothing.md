<!-- Research note, not a decision. Measured 17 December 2026 against the local Broker, `quay.io/keycloak/keycloak:26.8.1` as `broker/Dockerfile` builds it, with the realm that `broker/realm/` declares. -->

# When a Person changes their address at the Broker, the old address gets no mail

**Verdict.** The Broker sends no mail to the old address: not when the Person asks for the change,
and not when they confirm it. The one mail goes to the new address, with the subject "Verify new
email".
The realm declares no event listener that mails anybody (issue #576).

Read on only if somebody proposes a notice to the old address, or after a change to the Keycloak pin
or to `eventsListeners` in the realm.

## What was measured

A temporary case in `tests/local-credential.test.ts`, run twice, beside "keeps the Person Identifier
once the new address is confirmed". It used the same helpers as that case:

1. It registers a Person with a Local Credential at a new address, and counts the mails that this
   address has already received.
2. It signs the Person in to the Account Console, and asks for a change to a second new address
   (`kc_action=UPDATE_EMAIL`).
3. It counts the mails of the old address again.
4. It follows the link in the mail to the new address, waits 5 seconds, and counts the mails of the
   old address again.
5. It signs in with the new address, which works, and with the old address, which the Broker
   refuses. So the change was complete.

Both runs had the same result. The old address received 0 mails after step 2 and 0 mails after
step 4. The new address received 1 mail, "Verify new email". The case was removed after the runs.

## Why no mail goes to the old address

Keycloak records an `UPDATE_EMAIL` event with the previous and the new address. Nothing in this
realm reads that event to send a mail. The realm lists only two event listeners in
`eventsListeners`: `jboss-logging` and `citsci-end-sessions-of-an-unaffirmed-address`.
