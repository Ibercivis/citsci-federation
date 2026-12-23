# A mobile Brokered App comes back at a custom scheme, and we accept the impersonation gap

A mobile Brokered App registers a redirect URI with a custom scheme, such as
`es.ibercivis.geonity:/oauth2redirect`, and not a verified HTTPS link (Android App Links, iOS
Universal Links). The scheme is a domain that Ibercivis has, reversed. It is not the identifier of
the app in the store, which for Geonity on iOS is `com.ibercivis.geonity`. The app signs in with the
**split flow**: it starts the code flow with PKCE and receives the code, and the application's API
redeems the code with the client secret and answers with a token of its own. So the client is
confidential, and neither the secret nor the Broker's tokens reach the phone. The app uses the
client of the web app, with one more redirect URI. The backend decides this, not the phone: an app
whose application has no API to redeem the code would need a public client with PKCE. Any app on the
phone can claim a custom scheme. But an app that only catches the code cannot use it, because the
PKCE verifier stays in the app that started the sign-in.

**One gap stays open, and we accept it.** After a Person's first visit, an app that impersonates a
Brokered App can claim the scheme and start a sign-in with a PKCE pair of its own. The Broker
remembers the grant, so it sends the code without showing a page, and the API redeems a code for any
caller. RFC 8252 §8.6 asks for an interaction there every time. The attacker gets one application's
token for one Person, and nothing at the Broker or at another application. The attack needs an app
built against that one application, installed on the Person's phone, and a live Broker session in its
browser. We accept the gap because of the schedule: with this redirect, the one mobile release before
the Cutover can include the Broker button (ADR-0034), and nobody has to publish another one after the
team leaves on 2027-01-15. This is the only exception to the rule that we never give up security
(`AGENTS.md`). The Broker still refuses everything that it refused before. Verified links are the
planned replacement. We reopen this decision when one of these is true:

- A second iOS release is necessary. App Review can force one (ADR-0034).
- A mobile Brokered App has a public client, or does not belong to Ibercivis.
- Somebody uses the gap.
- Geonity or OpenRed stores data more sensitive than a Person's contributions and profile.
- Every iOS version that the apps support accepts an `https` callback in
  `ASWebAuthenticationSession`. This is reported to arrive in iOS 17.4.

## Considered Options

- **Verified links now, or the callback page of the web app, which is the same thing.** Rejected for
  this release. They need two files on each production domain, tied to the keys that sign the app. If
  somebody signs it with another key, sign-in stops working on the phones that stored the old
  association. A local environment has no domain with TLS to serve the files from. On iOS, an `https`
  callback excludes the older versions that the installed builds still run on.
- **Platform attestation** (Play Integrity, App Attest), which the API checks before it redeems.
  Rejected: it needs code in the app and in the API, setup in both store accounts, and an answer for
  phones without Google Play.
- **A client only for the mobile app, whose flow ignores the browser session.** Not pursued: nobody
  has shown that Keycloak can do it. The API would have to accept a second `aud`, and Google's own
  session can still approve a Person without a page.
