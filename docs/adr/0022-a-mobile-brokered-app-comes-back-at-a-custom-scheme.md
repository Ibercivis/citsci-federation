# A mobile Brokered App comes back at a custom scheme, not at a verified link

A Brokered App's mobile client registers a redirect URI whose scheme is the application's own
reversed domain name, and the Broker is told that URI beside the web one. Geonity's is
`es.ibercivis.geonity:/oauth2redirect`. The alternative — a verified HTTPS link, Android's App Links
and Apple's Universal Links — is rejected.

**What the verified link buys is exclusivity.** Only an application that has proved it owns the
domain receives the redirect; a custom scheme is claimable by any application on the device, so
another one can be installed to catch the code.

**What the split flow leaves for an interceptor is nothing redeemable.** The mobile client starts
the code flow and receives the code; the API redeems it with the client secret (ADR-0007). So an
application that catches the redirect holds a code it cannot exchange: the secret is on the API and
the PKCE verifier never left the application that generated the challenge. Both would have to be
obtained as well, and neither is on the device's URL bus.

**That covers interception, not impersonation.** An app that starts a request of its own, with the
application's client and its own PKCE pair, has a verifier and gets its code redeemed. ADR-0032
accepts that gap and names what reopens it.

**What it costs is two files on a production domain, in step with the signing keys.** Android reads
`/.well-known/assetlinks.json` for the signing certificate's SHA-256 fingerprint, Apple reads
`apple-app-site-association` for the team and bundle identifiers. Both are served by the
application's own web server, and both go stale the day somebody re-signs the application with a
different key — at which point sign-in stops working on devices that had already cached the
association, for a reason nothing in this repository names.

**A reversed domain, not an application id.** RFC 8252 asks for a scheme under the application's own
control, and the two platforms disagree about what Geonity is called: `es.ibercivis.geonity` on
Android, `com.ibercivis.geonity` on iOS. Only the first reverses a domain Ibercivis holds, so it is
the scheme on both platforms — free on Android, where it is already the application id, and declared
in `Info.plist` on iOS.

## Considered Options

- **A verified HTTPS link.** Rejected on the above: it pays two files on a production domain, and a
  coupling to the signing keys, for an exclusivity the split flow has already made worthless.
- **A verified HTTPS link for a public client, a custom scheme for a confidential one.** Rejected as
  a rule to write now: no mobile Brokered App has a public client, so the rule would be written
  against a shape nothing here has. The condition below is the same thing stated as a trigger.
- **Reusing the web app's callback page**, with the operating system handing it to the application.
  Rejected: that is the verified link above with its registration hidden, and on a device without
  the application installed it opens a web page that cannot finish a sign-in the application started.

## Consequences

**The local environment can exercise it.** A verified HTTPS redirect lands on the application's own
domain, and in a local composition Geonity is at `http://geonity.localhost:8080` — a name with no
TLS and no domain under it, so there is nowhere to serve an association file from and nothing for a
platform to verify. A reference integration nobody can run on a laptop is not a reference, which is
the second reason this decision goes the way it does rather than only the security one.

**One client, two redirect URIs.** The mobile URI joins the web one on the existing client, so the
Broker gains no client and no setting. `tests/declaration.test.ts` drives each declared URI
separately, because an authorization request naming an address a client is not registered at is
refused and nothing else in the suite would notice.

**The condition that reopens this is a public mobile client** — a mobile Brokered App with no
backend of its own to redeem the code. Then PKCE alone stands between an interceptor and a token,
the exclusivity is worth having, and the application pays the two files. ADR-0007 already says
which shape an application takes depends on whether its API redeems. ADR-0032 names the conditions
that reopen it for impersonation.
