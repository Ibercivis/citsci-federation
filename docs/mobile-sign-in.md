# How a mobile Brokered App signs in

ADR-0022 decides that the callback of a mobile app is a custom scheme and not a verified HTTPS link,
and says which gap that leaves open. This file explains how the sign-in works, and what the planned
replacement needs.

## The split flow

A mobile app starts the code flow in the system browser, with PKCE, and receives the code at its
custom scheme. It sends the code and the PKCE verifier to the application's API. The API redeems the
code with the client secret, and answers with a token of its own. So neither the secret nor the
Broker's tokens reach the phone.

The mobile app uses the client of the web app, with one more redirect URI, and that client is
confidential. The backend decides this, not the phone: if an application had no API to redeem the
code, its app would need a public client with PKCE.

## The custom scheme

The redirect URIs are `es.ibercivis.geonity:/oauth2redirect` and
`es.ibercivis.openred:/oauth2redirect`. The scheme is a domain that Ibercivis has, reversed. It is not
the identifier of the app in the store, which for Geonity on iOS is `com.ibercivis.geonity`. Any app
on the phone can claim the same scheme.

## What a verified link would need

Verified links (Android App Links, iOS Universal Links) are the planned replacement. Using the
callback page of the web app as the redirect URI of the mobile app needs the same things:

- Two files on each production domain, tied to the keys that sign the app. A phone stores the link
  between the domain and the app. So if somebody signs the app with another key, sign-in stops
  working on the phones that stored the old link.
- A domain with TLS to serve the files from. A local environment has none.
- On iOS, a version whose `ASWebAuthenticationSession` accepts an `https` callback. This is reported
  to arrive in iOS 17.4.
