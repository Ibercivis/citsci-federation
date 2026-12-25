<!-- Research note, not a decision. Read 10 December 2026 from this repository at commit 182b264,
     from Keycloak's source and guides at tag 26.8.1, from RFC 8252, RFC 9700 and OpenID Connect
     Core 1.0, and from Ibercivis/citsci-api at a5db9db (branch ibercivis-account-mobile-callback).
     The registration policies were read off the local testing Broker with kcadm; one anonymous
     registration request was sent to it and refused. -->

# Dropping the grant screen for first-party Brokered Apps

**Verdict.** `consentRequired: false` opens no new hole for a client whose every redirect URI is an
`https` page on the application's own server. It widens an existing one for a client that also
carries a custom scheme, which today is Geonity and OpenRed. Keycloak remembers a grant per Person
per client, so the screen is seen once per application and never again. It has never been what
stops an impersonator from the second visit on. What it does stop is a silent code for an
application the Person has **never** used, while their Broker session is open. For a web client the
secret and the exact callback make that code worthless to anyone but the application. For a mobile
redirect neither holds: Geonity's API redeems a code and a verifier from any caller, so an app that
claims the scheme and brings its own PKCE pair gets a Geonity token. RFC 8252 §8.6 says not to
auto-approve exactly that client. Dynamic registration is not a way in: anonymous registration is
refused by Keycloak's default Trusted Hosts policy, which the realm only has because nothing
declares another. The spec keeps the screen on every client
(`docs/specs/spec-shared-identification.md`, "Protocol"). "What would reopen the decision", at the
end of this note, has the conditions.

**Read on only if** you are changing `consentRequired`, adding a redirect URI or a public client,
moving the Keycloak pin, opening client registration, or putting a mobile client in scope.

## What the screen does in this realm

- Every Brokered App client is generated with `consentRequired: true`
  (`brokeredAppClient` in `broker/realm/derive.ts`), confidential, PKCE S256, with the default
  scopes `acr`, `basic`, `email`, `web-origins` and no optional scope. So the screen
  lists one thing: the address.
- A grant is remembered per Person per client (`docs/broker/clients.md`, "Consent required
  on every client", `tests/consent.test.ts:10-13`, spec line 186). Every flow after the first is auto-approved today.
- With consent off, Keycloak ignores `prompt=consent` and sends the Person straight back
  (the same section). An application cannot ask for the screen back per request.
- `prompt=none` returns an error when consent was never granted (OIDC Core §3.1.2.1: an error "if
  ... the Client does not have pre-configured consent"). With consent off, any client gets a code
  silently from anybody holding a Broker session.
- A granted consent is what refresh is checked against: `TokenManager.verifyConsentStillAvailable`
  (`TokenManager.java:887`, 26.8.1) returns early when the client requires none. So revoking an
  application in the Account Console ends its refresh tokens only while consent is on. Signing out
  still ends the Broker session (ADR-0025).

## 1. Client registration

- The registration endpoint is advertised in discovery and reachable through the proxy, locally
  (`proxy/Caddyfile:35-38`) and on staging (`deploy/Caddyfile.staging:37-39`), which forward the
  whole host.
- The realm declares no registration policy. `derive` in `derive.ts` refuses `components` in the
  base and writes only the user profile. Keycloak adds its defaults on import. The local realm holds
  them all: anonymous Trusted Hosts (no hosts, host and client URIs must match), Consent Required,
  Max Clients 200, Full Scope Disabled, Allowed Client Scopes, Allowed Protocol Mapper Types; and
  the authenticated ones.
- Trusted Hosts with an empty list matches no address (`TrustedHostClientRegistrationPolicy.java:
  93-129`). The 26.8.1 guide says it plainly: "By default, there is not any whitelisted host, so
  anonymous client registration is de-facto disabled." The anonymous Consent Required policy forces
  the screen on any client registered that way, and refuses an update that turns it off.
- The probe was refused before the policies ran: `code-flow-only` (`base.json:283-328`) rejected
  metadata with no `code_challenge_method`.
- An authenticated registration needs an initial access token or a bearer token with
  `create-client` or `manage-client`. The realm declares no initial access token. So a client
  exists only if a realm administrator makes one.
- These guarantees are Keycloak's defaults, not our declaration. Nothing in the test suite asserts
  them. A trusted host or an initial access token added later would make registration a way in,
  and a client registered with a token is not held to the anonymous Consent Required policy.

## 2. Public clients and custom schemes

- There is no public Brokered App client. The testing layer has public stand-ins, all
  `consentRequired: true`, imported only in `testing` (`broker/realm/testing.json`, `publicClient` at lines 9, 131 and 150).
- PKCE S256 is enforced on every client by the `code-flow-only` policy, whatever the client says
  (`base.json:283-328`). `tests/hardening.test.ts:19-70` drives a refusal for no challenge,
  `plain`, an unknown method, a wrong verifier and no verifier on every registered client.
- Geonity and OpenRed register `es.ibercivis.<app>:/oauth2redirect` beside the web callback
  (`base.json:113-126`). RFC 8252 §8.1: "multiple apps can typically register the same scheme".
- ADR-0022 holds that an interceptor of the **real** app's code has nothing redeemable. That is
  true, and consent plays no part in it.
- Impersonation is a different attack, and RFC 8252 §8.6 is about it: the AS "SHOULD NOT process
  authorization requests automatically without user consent or interaction, except when the
  identity of the client can be assured", even after a previous approval, unless the client's
  identity "can be proven". A malicious app opens its own request with Geonity's `client_id`, the
  custom scheme and its own PKCE pair. It receives the code, then posts code, verifier and
  `redirect_uri` to Geonity's API. `IbercivisAccountLoginSerializer` takes all three from the
  request (`users/ibercivis_account.py:78,83` in citsci-api at a5db9db) and the view redeems them
  with the secret (`:109-119`). The secret proves the API, not the app holding the verifier.
- So for the custom-scheme URI the client is public in effect. RFC 9700 §4.1.1 calls automatic
  approval "not recommended for public clients". Keycloak's remembered grant already breaks §8.6
  after the first visit. Dropping consent removes the first-visit barrier as well.
- The attack needs a malicious app on the device and a Broker session in the browser that the
  Custom Tab or `ASWebAuthenticationSession` shares. It yields that application's token for that
  Person, nothing at the Broker. ADR-0021 says OpenRed's server half is the same four classes, so
  the same holds there. Only Geonity's code was read.
- A client of its own for the mobile URI would keep consent where §8.6 asks for it. The cost: a
  second client id, so a second `aud` the API has to accept. ADR-0022's reopening condition (a
  public mobile client) is met in substance by the open redeem endpoint, not in form.

## 3. Silent authentication and redirect URIs

- Exact strings for Geonity, OpenRed, CitSciSort and the Observatorio (`base.json:113-140`).
- **LostAtNight's is a wildcard**, `${LOSTATNIGHT_BASE_URL}/accounts/oidc/*` (`base.json:106`).
  RFC 9700 §2.1: "authorization servers MUST utilize exact string matching", with localhost ports
  as the only exception. OIDC Core §3.1.2.1 asks for simple string comparison.
- The wildcard does not hand a token to an attacker's page. The token request must repeat the
  authorization request's `redirect_uri`, and redemption needs the secret and the verifier. Its
  risk is a code landing on a path under the prefix that leaks it: an open redirect, a `Referer`.
  Without consent that code is minted silently for every Person with a Broker session, not only
  those who already used LostAtNight. Make it the one callback django-allauth serves first.
- No `webOrigins` (`brokeredAppClient` in `derive.ts`), so no browser script reads a token
  cross-origin.

## 4. What else the screen guards

- **Scopes.** Only `email` shows on the screen. Clients have no optional scopes, and a scope a client
  was not granted is refused (`tests/hardening.test.ts:234-245`). Nothing beyond the address is
  released by skipping it.
- **`offline_access`.** Not a scope of any Brokered App client, so it cannot be requested. If one is
  ever added, consent is where Keycloak would show it; without consent it is issued on request.
- **Refresh tokens.** Per-application revocation by the Person goes (see above). Session end does
  not.
- **Spec and tests.** Spec stories 6 and 7 (lines 60-61) and line 186 rest on the screen, and
  `tests/consent.test.ts` asserts it on every client type. The application's own terms screen comes
  **after** `sub` and the address were released to it, so it meets story 6 and 7 in a weaker form.
  The cutover note's verdict, that the Broker's terms are contract rather than consent, means the
  screen was never the GDPR basis.

## What would reopen the decision

The decision is that every client keeps the screen. One thing would reopen it: evidence that the
screen at the first arrival turns people away. Even then, a client loses the screen only if all of
these are true:

- Its redirect URIs are exact `https` pages of its own.
- It has no custom scheme, and no other redirect whose owner the Broker cannot verify.
- It is not a public client.
- `pkce-enforcer` still applies to every client (`any-client`).
- The Broker refuses anonymous client registration, and a test asserts it.
- It has neither `offline_access` nor an optional scope.

On 10 December 2026, CitSciSort, the Observatorio and LostAtNight could lose the screen safely.
Geonity and OpenRed could not, because of their custom scheme. We still rejected consent only for the
clients that need it: then somebody has to classify every client, and keep that right, to save one
click for each Person at each application.
