# A mobile Brokered App keeps its custom scheme, and the impersonation gap is accepted

Geonity and OpenRed keep `es.ibercivis.<app>:/oauth2redirect` (ADR-0022). That leaves one attack
open. After a Person's first visit, an app that claims the scheme and brings its own PKCE pair gets
a code, and the application's API redeems it. The remembered grant approves the request without a
screen (ADR-0028), and the API takes the code, the verifier and the redirect URI from any caller. The
impersonating app ends up with that application's token for that Person. RFC 8252 §8.6 asks for an
interaction there every time.

**Why it is accepted.** The attack needs an app built against that one application, installed on
the Person's device, and a live Broker session in the browser the sign-in tab shares. It yields one
application's token for one Person, and nothing at the Broker or at another application. Keeping the
redirect lets the first mobile release include the Broker button, hidden until the server says to
show it. Nothing then has to be published to the stores after the team leaves on 2027-01-15. This trades a
security gap for the schedule, and `docs/agents/brokered-app-integration.md` puts security first and
says it is not traded away. The Broker's refusals all hold. What is accepted is a gap they do not
close, and it is written down here rather than argued away.

**What reopens it.** Verified links (Android App Links, iOS Universal Links) are the planned path, taken
when one of these holds:

- a public mobile client, or a mobile Brokered App that is not Ibercivis's;
- an abuse of the gap is detected;
- Geonity or OpenRed comes to hold data more sensitive than a Person's contributions and profile;
- every iOS version the apps support accepts an `https` callback in `ASWebAuthenticationSession`,
  reported to arrive in iOS 17.4.

## Considered Options

- **Verified links now.** Rejected for this release. They cost two files on each production domain,
  tied to the signing keys held with the store accounts. The local environment has no TLS domain to
  serve them from (ADR-0022). An `https` callback on iOS would also exclude devices below the version
  that accepts it, against PR #529's proposal that the release install wherever the old builds run.
- **Platform attestation** (Play Integrity, App Attest) checked by the redeem endpoint. Rejected: code
  in the app and in the API, setup in both store accounts, and devices without Google Play to handle.
- **A mobile client of its own whose flow skips the browser session.** Not pursued. Nobody has shown
  that Keycloak can do it, it adds a second client id and a second `aud` the API must accept, and a
  Person who signs in with Google may still be approved by Google's own session without a screen.
