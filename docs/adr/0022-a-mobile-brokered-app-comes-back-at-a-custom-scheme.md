# A mobile Brokered App comes back at a custom scheme, and we accept the impersonation gap

A mobile Brokered App uses its web app's client, with a custom scheme as one more redirect URI, not
a verified HTTPS link. The app signs in with the split flow (`docs/mobile-sign-in.md`): it receives
the code, and the application's API redeems it. Neither the client secret nor the Broker's tokens
reach the phone. Another app can catch the code, but cannot use it, because the PKCE verifier stays
in the app that started the sign-in.

**We accept one gap.** After a Person's first visit, an impersonating app on their phone can start
its own sign-in, and the Broker sends the code without a page. The attack needs a live Broker
session, and gets one application's token for one Person. The reason is the schedule: the one mobile
release before the Cutover can then include the Broker button (ADR-0034), and nobody has to publish
another after the team leaves on 2027-01-15. This is the only exception to the rule that we never
give up security (`AGENTS.md`). Verified links are the planned replacement. We reopen this decision
if:

- A second iOS release is necessary.
- A mobile Brokered App has a public client, or does not belong to Ibercivis.
- Somebody uses the gap.
- Geonity or OpenRed stores data more sensitive than contributions and profile.
- Every iOS version that the apps support accepts an `https` callback.

## Considered Options

- **Verified links now.** They need the app's signing keys, and older iOS versions refuse them.
- **Play Integrity or App Attest.** They need code in the app and the API, store setup, and an
  answer for phones without Google Play.
- **A mobile client whose flow ignores the browser session.** Nobody has shown that Keycloak can do
  it.
