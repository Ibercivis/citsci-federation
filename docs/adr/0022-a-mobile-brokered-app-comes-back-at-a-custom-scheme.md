# A mobile Brokered App comes back at a custom scheme, and we accept the impersonation gap

A mobile Brokered App uses its web app's client, with one more redirect URI: a custom scheme, not a
verified HTTPS link. The app signs in with the **split flow** (`docs/mobile-sign-in.md`): it receives the
code, and the application's API redeems it with the client secret. Neither the secret nor the
Broker's tokens reach the phone. Any app can catch the code, but cannot use it: the PKCE verifier
stays in the app that started the sign-in.

**We accept one gap.** After a Person's first visit, an impersonating app can start a sign-in with
its own PKCE pair. The Broker remembers the grant and sends the code without a page, and the API
redeems it for any caller. RFC 8252 §8.6 asks for an interaction there every time. The attacker needs
that app on the Person's phone and a live Broker session, and gets only one application's token for
one Person.

We accept it because of the schedule: with a custom scheme, the one mobile release before the Cutover
can include the Broker button (ADR-0034), and nobody has to publish another after the team leaves
on 2027-01-15. This is the only exception to the rule that we never give up security (`AGENTS.md`).
Verified links are the planned replacement. Any of these reopens the decision:

- A second iOS release is necessary (ADR-0034).
- A mobile Brokered App has a public client, or does not belong to Ibercivis.
- Somebody uses the gap.
- Geonity or OpenRed stores data more sensitive than contributions and profile.
- Every iOS version the apps support accepts an `https` callback.

## Considered Options

- **Verified links now.** Rejected: they depend on the app's signing keys, and older iOS versions
  refuse an `https` callback.
- **Play Integrity or App Attest.** Rejected: they need code in the app and the API, store setup, and
  an answer for phones without Google Play.
- **A mobile-only client whose flow ignores the browser session.** Not pursued: nobody has shown that
  Keycloak can do it.
