<!-- Research note, not a decision. Read 9 December 2026 from upstream source, specifications,
     release notes and issue trackers, and from this repository at commit 5f4c813. The staging
     handshake was probed from outside the same day. Checks every claim in issue #372. -->

# Post-quantum readiness of the Broker and the Brokered Apps

**Verdict.** Nothing changes in the Broker or in any Brokered App now. Key exchange is the only part
exposed to "harvest now, decrypt later". The staging host's proxy already negotiates
`X25519MLKEM768`. Production's TLS terminator, still undecided (ADR-0023), has to do the same. The
trap there is certbot, whose Apache options file pins classical groups from certbot 5.0. No Keycloak
release can sign with ML-DSA. When one can, none of the five Brokered Apps will verify it: all five
accept RS256 alone. So the realm's signing algorithm is pinned by the applications, not by Keycloak.
`issue #372` has the right direction. Six of its details are wrong, and the table below corrects
them.

**Read on only if** you are designing production's TLS termination, moving the Keycloak pin or the
JDK under it, changing the realm's signature algorithm or adding a key to it, or a new advisory
reopens the question.

## The issue's claims

| Claim | Verdict | Source, and the correction |
| --- | --- | --- |
| keycloak#43690, PQC readiness epic | Confirmed | Open, milestone `27.0 Release`. |
| keycloak#45168, readiness review | Confirmed | Open, milestone `27.0 Development Milestone`. |
| keycloak#43692, ML-DSA for OAuth and OIDC | Confirmed | Open, **no milestone**. |
| keycloak#52814, PQC for authentication flows | Confirmed | Open, milestone **`Future`**, not 27. |
| keycloak#50679 is "26.8 groundwork" | **Wrong** | Closed 2 December 2026 by PR #55395, labelled `release/27.0.0`. No 26.8.x has it. |
| 26.8.x adds JCE mappings and ML-DSA keystore loading on JDK 24+ | **Wrong** | 26.8.1 has `KeyType.AKP`, the ML-DSA names in `Algorithm`, and AKP parsing in `JWKParser` (PR #44203). `JavaAlgorithm` maps no ML-DSA name. `JavaKeystoreKeyProvider` throws for one. On `main`, ML-DSA keys load through Bouncy Castle behind the experimental `OAUTH_ML_DSA` feature (`Profile.java`), with no JDK check. The Vert.x/Netty client did ship in 26.8.0 (keycloak#49968), and is unrelated to PQC. |
| 26.8 supports JDK 17, 21 and 25; the image uses 21 | Confirmed | `docs/guides/server/supported-configurations.adoc` and `quarkus/container/Dockerfile` at tag 26.8.1. |
| ML-DSA token signing targets Keycloak 27 | Unverifiable | Only the epic is on 27. The signing issue and its signature provider (keycloak#43684) have no milestone, and PR #50358 is open. What is on 27 is two experimental key providers, generated keys (PR #55099) and keystore keys. |
| "RFC 9964" is the ML-DSA JOSE spec | Confirmed | RFC 9964, Standards Track, May 2026, formerly `draft-ietf-cose-dilithium`. It defines `kty: "AKP"` and ML-DSA-44/65/87. |
| JEP 527 brings hybrid TLS in Java 27 | Confirmed | "Post-Quantum Hybrid Key Exchange for TLS 1.3", Closed / Delivered, Release 27. |
| Not in JDK 21 or 25, so the Broker's outbound calls stay classical until JDK 27 | **Wrong** | Backported. In `openjdk/jdk25u` from `jdk-25.0.5-ga`. In `openjdk/jdk21u` at `jdk-21.0.14+5`, which had no GA build on 9 December. Both put `X25519MLKEM768` first in the default `NamedGroup` list. |
| `caddy:2.11-alpine` negotiates `X25519MLKEM768` by default | Confirmed | Caddy sets its own list: `defaultCurves` in `modules/caddytls/values.go` puts it first, from 2.11.0 to 2.11.9. Go has done the same when `CurvePreferences` is nil since 1.24 (`go1.24.md`). |
| Apache needs OpenSSL 3.5 **and** `X25519MLKEM768` in `SSLOpenSSLConfCmd Groups` | **Wrong** | OpenSSL 3.5.0's default list puts `X25519MLKEM768` first (`CHANGES.md`). mod_ssl leaves that list alone unless a directive changes it, or the certificate file carries EC parameters (`ssl_engine_init.c`). A `Groups` line only undoes another line, such as certbot's, below. |
| PyJWT, django-allauth and social-auth-core lack `AKP`/ML-DSA | Confirmed | No ML-DSA in PyJWT 2.15.1 (jpadilla/pyjwt#1277, open). Nothing in allauth or social-core. |
| An `AKP` key in the JWKS can break the applications' parsers | **Wrong** for these five | See "What to watch". |
| ML-DSA-65 signature is ~3.3 KB, ~4.4 KB base64url; ES256 is 64 bytes | Confirmed | 3309 bytes in FIPS 204, Table 2, and RFC 9964. That is 4412 base64url characters. |
| All five Brokered Apps are confidential clients with S256 PKCE | Confirmed | `brokeredAppClient` in `broker/realm/derive.ts`, with five entries in `base.json`. ADR-0026's three are the composition. The realm registers five. |
| The applications receive ID tokens server to server | Confirmed | ADR-0016. The mobile clients use the split flow, where the API redeems the code (ADR-0007, ADR-0022). |
| Keycloak never terminates TLS | Confirmed | `KC_HTTP_ENABLED: "true"` in `compose.yaml`. On staging, HTTPS ends at the host's proxy (`deploy/Caddyfile.staging`). |
| ADR-0017 reserves the auth library pins to each application | Confirmed | It has one exception: a move the integration's own correctness needs. ML-DSA verification would be such a move. |
| OpenSSH 9.9+ defaults to `mlkem768x25519-sha256` | **Wrong** | 9.9 added it. **10.0** made it the default. 9.0 had already made the hybrid `sntrup761x25519-sha512` the default (openssh.com release notes). |
| December 2026 NSA/CISA advisories on RSA and ECC | Partly | The ONCD, NSA and CISA joint statement of 2 December 2026 (whitehouse.gov) says AI companies disclosed "discoveries that impact the security of some cryptography currently in use". It judges them no "immediate and widespread threat", and **names no algorithm**: RSA and ECC are the issue's reading. NSA's advisory PP-26-4956, "Immediate Actions to Push Toward Post-Quantum", is listed on media.defense.gov. Its host refused the fetch, so its content is unverified. |
| Late-November lattice papers did not break ML-KEM or ML-DSA | Confirmed | `anthropics/formal-math`, `lattices/`, added 30 November 2026. Its README says the four papers' results "are asymptotic, and the algorithms are not practical for the parameter sets of ML-KEM and ML-DSA". |

## Before production

**The TLS terminator negotiates `X25519MLKEM768` on TLS 1.3.** Check it from outside with OpenSSL
3.5 or later: `openssl s_client -connect <host>:443 -tls1_3 -groups X25519MLKEM768` has to print
`Negotiated TLS1.3 group: X25519MLKEM768`. The staging Broker's public address did on 9 December.

- **certbot turns it off.** From certbot 5.0, its `options-ssl-apache.conf` carries
  `SSLOpenSSLConfCmd Curves X25519:prime256v1:secp384r1`. That came in certbot commit `5c30a180a2`,
  and 5.11.0 still carries it. `Curves` is OpenSSL's synonym for `Groups`, so the hybrid is dropped.
  certbot#10840, which is open, would remove the line for OpenSSL 3.5 and later.
- **An upgrade can turn it off later.** certbot replaces an unmodified copy of that file when it is
  upgraded. A host that negotiates the hybrid today can stop after a certbot upgrade. Run the check
  again after one.
- **Only browser traffic is at stake if the back channel never leaves the host.** On staging,
  containers reach the Broker through `host-gateway`, so the back channel never crosses a network
  (`deploy/compose.staging.yaml`). If production's back channel does cross one, it gets the hybrid
  only when the application's TLS client offers it. OpenSSL 3.5 offers it by default. Debian bookworm
  ships OpenSSL 3.0 (sources.debian.org), so an image on bookworm does not, such as Geonity's
  `python:3.11-slim-bookworm` (ADR-0017).

## What to watch

**ML-DSA signing in Keycloak.** The trigger is a Keycloak release that supports ML-DSA signing,
experimental no longer, together with a reason to sign with it. Classical signatures are not exposed
to harvest-now-decrypt-later. Before switching, every verification path has to change, and today
each one accepts RS256 alone:

- allauth's `lookup_kid_jwk` builds an RSA key from the matching JWK, whatever its `kty`, in 65.0.2
  and 65.15.0. LostAtNight and Geonity verify through allauth's provider. OpenRed calls
  `verify_and_decode` directly.
- CitSciSort's own verification names RS256 alone.
- social-core 4.5.4 defaults `JWT_ALGORITHMS` to `["RS256"]`.

Moving even to ES256 would break all five. allauth's `main` picks the algorithm through PyJWT's
`get_default_algorithms`, so it will follow PyJWT once jpadilla/pyjwt#1277 lands. Lifting that pin is
ADR-0017's exception, argued in each application's words.

**An `AKP` key published beside the RSA key** breaks none of the five while nothing signs with it.
allauth and social-core look a key up by the token's `kid` and never parse the others. CitSciSort is
the one path through `PyJWKClient`. Its `PyJWKSet` skips an unknown `kty` from PyJWT 2.7.0, and
CitSciSort's pin is above that. In 2.5.0 to 2.6.x the `InvalidKeyError` escapes an
`except PyJWKError` and fails the whole set. Before 2.5.0 any unknown key fails it.

**The size limit a token meets is at sign-out.** The application sends `id_token_hint` in the URL
(ADR-0025), so the request line carries the whole ID token. Apache's `LimitRequestLine` defaults to
8190 bytes (`DEFAULT_LIMIT_REQUEST_LINE` in `httpd.h`). Keycloak allows 32779 (its
`application.properties`). The signature is 342 base64url characters under RS256, 4412 under
ML-DSA-65 and 6170 under ML-DSA-87. Measure the sign-out URL before switching.

**Hybrid on the Broker's own outbound calls**, to Google and GitHub. The Keycloak image ships OpenJDK
21. The Broker offers the hybrid once the image it pins carries 21.0.14 or later, which means a
Keycloak release built after that JDK update. JDK 27 is not needed. This assumes that Keycloak's
Vert.x client uses the JDK's TLS without naming groups. That is unverified. keycloak#50674 tracks
the server side, which Keycloak never uses here.

**A cheaper module-lattice attack.** Paper 1 in `formal-math` is a quantum algorithm against
module-LWE, which ML-KEM and ML-DSA rest on. "Not practical" is the claim to recheck if a follow-up
cuts its cost. `X25519MLKEM768` still holds classically through X25519 if ML-KEM falls.

## What needs nothing

- **Deploy SSH.** Any pair of OpenSSH 9.0 or later already exchanges keys post-quantum. The ed25519
  key in `deploy/README.md` signs, and signatures cannot be harvested.
- **Mail.** A confirmation or recovery link has expired long before anyone could decrypt it. The
  issue's advice about the relay costs nothing to follow, and there is nothing in it to verify.
- **The local composition.** Caddy offers the hybrid by default, and no traffic there crosses a
  network anyone records.
