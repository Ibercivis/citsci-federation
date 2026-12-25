# The Identity Sources

This file explains the external Identity Sources that the realm declares. The Local Credential is in
`docs/broker/registration.md`. What the Broker does with the address that a source sends is in
`docs/broker/verified-email.md`.

## The launch sources: Google and GitHub

Both are in the base, because a real deployment includes them. For each new source, somebody decides
its own `trustEmail` (ADR-0004).

- **Both have `trustEmail` on.** Google sends `email_verified`. GitHub does not, so it runs through
  a provider of ours (the next section).
- **GitHub's `providerId` is `github`, the id of Keycloak's own provider, and our provider answers
  to it.** The login theme draws GitHub's mark only for that id (`issue #225`). The template
  `social-providers.ftl` has a fixed list of ids, and shows `default.svg` for any other. Our theme
  would need a copy of that template, which somebody compares at every Keycloak upgrade
  (`docs/broker/themes.md`, "The login theme"). That is too much work for one icon.
  `displayIconClasses` does not help either: it needs an icon font that `keycloak.v2` does not load.
- **Their credentials are `${NAME:not-configured}`.** The values come from outside the repository.
  With the default, a stack where nobody set them still has both buttons, and Google or GitHub
  refuses `client_id=not-configured` on their own page. So a stack with no credentials is still the
  realm that we declare. The default applies only to a name that is unset: `NAME=` with nothing
  after it is an empty string, and the button of that source then fails at the Broker. So
  `.env.example` has the names in comments.
- **Each source's callback is `${BROKER_ISSUER}/broker/<alias>/endpoint`.** Register that redirect
  URI with Google and GitHub. If you rename an alias, every sign-in through it fails until you
  change the registration. Locally, Google's is
  `https://broker.localtest.me:8443/realms/citsci/broker/google/endpoint`. Google refuses
  `.localhost`, and plain HTTP for any other host. For this reason, the Broker has that address
  (`issue #239`).
- **We ask only for the address**: `openid email` from Google, and `user:email` from GitHub.
  Keycloak's default for Google adds `profile`, and names are optional here.
- **PKCE on Google, not on GitHub.** Nothing here has shown that GitHub accepts it. Turn it on when
  a real sign-in shows that.

## GitHub through a provider of ours

Our condition reads `email_verified` from what the source sent. GitHub gives that fact only as the
`verified` field of its `/user/emails` list. Keycloak's own provider takes the primary address from
that list, and never reads the field. So with that provider, the condition would treat every GitHub
arrival as unaffirmed. Also, with `trustEmail` on, Keycloak would store each new Person as verified,
whatever GitHub had said.

Our provider, in `broker/verified-email/`, is Keycloak's own with one addition. It puts GitHub's
`verified` in the brokered context as `email_verified`, and reads it again when it creates a Person.
When it cannot find the answer, the address counts as unverified.

Two factories now have the id `github`. Keycloak has a rule to choose one, and
`docs/notes/2026-11-25-two-provider-factories-under-one-id.md` explains it. Keycloak reports the
collision only at debug level. So one case in `tests/github-source.test.ts` is the only thing that
fails if Keycloak chooses its own provider.

Every realm in this image that declares `github` gets our provider, and no id leads to Keycloak's
own one. A realm that needs Keycloak's own one needs another image.

## The Mock Identity Source

A Mock Identity Source lets us decide what a source states about an address, for each Identity, and
separately for the ID token and for userinfo. This repository runs it (`mock-identity-source/`). The
testing layer declares all of them. Their display names say that they are not for launch, because a
Person reads those names on the sign-in page.

**There are six, on one server**, because `federated_identity` accepts only one link for each source
and Person. ADR-0004 is about the second Identity of a Person, so one source cannot test it.

- **`mock-identity-source` affirms nothing**: `trustEmail` is off. Every address through it is
  unverified, whatever its claims state.
- **`mock-identity-source-affirming-a` and `mock-identity-source-affirming-b` affirm addresses**:
  `trustEmail` is on. There are two, so that one Person can have an Identity from each. They ask for
  `openid email`, as Google does here.
- **`mock-identity-source-affirming-named` affirms addresses and asks for `profile` too.** It is the
  only one that does, so an Identity can have a name in its ID token.
- **`mock-identity-source-sending-no-address` asks for `openid` alone.** So it sends no address and
  no verdict about one, and the arrival stops at `idp-review-profile` with the required field empty
  (issue #182). Nothing else in the declaration gets there with no address. `trustEmail` is on, so a
  case cannot pass only because the Broker distrusts the source.
- **`mock-identity-source-github` imitates GitHub**, at `${MOCK_IDENTITY_SOURCE_ISSUER}/github`,
  with the same provider and `trustEmail` as `github` in the base. No test can sign in through the
  real GitHub, so the cases are evidence about it only while the provider is the same. `derive.ts`
  refuses a realm where the two are different, because every case would still pass.
- **Userinfo is on**, because the published advisory that this source imitates is about an address
  read from userinfo. Keycloak then calls userinfo on every sign-in that returns an access token
  (`docs/notes/2026-11-23-trust-email-and-userinfo.md`).
- **The image build writes `${MOCK_IDENTITY_SOURCE_ISSUER}` in the realm.** So only `.env` declares
  the address, and a testing build without it fails.
