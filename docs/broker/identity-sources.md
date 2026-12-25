# The Identity Sources

## The launch sources: Google and GitHub

Both are in the base, because a real deployment ships them. A source added
later decides its own `trustEmail` (ADR-0004).

- **Both have `trustEmail` on.** Google sends `email_verified`. GitHub sends
  no such claim: what it says about an address is the `verified` field of its
  `/user/emails` list, which Keycloak's GitHub provider never reads. So GitHub
  runs through a provider of ours (below), and on our condition an address
  GitHub did not verify is mailed before it joins anybody or becomes a Person.
- **GitHub's `providerId` is `github`, the stock one, and ours is what answers
  to it.** The login theme draws GitHub's mark only for that id, and reads the
  id rather than the alias, so an id of our own cost the button its mark —
  which act 2 of `docs/demo-script.md` presses in front of people
  (`issue #225`). Nothing lighter reaches the mark: `social-providers.ftl`
  switches on a hardcoded list of stock ids and writes `default.svg` for
  anything else, so there is no file to drop in, and `displayIconClasses`
  swaps the whole button for a span `keycloak.v2` loads no icon font for. The
  one route left is a login theme of our own, maintained against every move of
  the Keycloak pin, for one icon: refused, and the id moved
  instead.
- **Their credentials are `${NAME:not-configured}`.** The value comes from
  outside the repository (`.env.example` names them). A name nobody valued
  would otherwise be imported as the literal `${NAME}`. The default makes the
  request a Person is sent with say `client_id=not-configured`, and Google or
  GitHub refuses it on their own page. The buttons stay, so a stack without
  credentials is still the declared one. The default applies only to a name
  that is unset: `NAME=` with nothing after it is set to the empty string,
  and that source's button fails at the Broker. So `.env.example` names
  them commented out.
- **Each source's callback is `${BROKER_ISSUER}/broker/<alias>/endpoint`.** That
  is the redirect URI registered with Google and GitHub, so renaming an alias
  breaks every sign-in through it until the registration follows. Locally,
  Google's is `https://broker.localtest.me:8443/realms/citsci/broker/google/endpoint`:
  Google refuses `.localhost` and plain HTTP for any other host, which is why
  the Broker is served where it is (`issue #239`).
- **Only the address is asked for**: `openid email` from Google, and
  `user:email` from GitHub. Keycloak's default for Google adds `profile`, and
  names are optional here.
- **PKCE on Google, not on GitHub.** Nothing here has shown GitHub accepting it.
  A real sign-in that does is the reason to turn it on.

## GitHub through a provider of ours

The condition reads `email_verified` from what the source sent, and GitHub
sends none. Keycloak's GitHub provider takes the primary address from GitHub's
`/user/emails` list and never reads the `verified` field beside it. With
`trustEmail` on, that leaves the condition finding no verdict, so every GitHub
arrival counts as unaffirmed. And Keycloak would store whatever Person it
creates as verified, whatever GitHub had said.

`verified-email/`'s provider is the stock one with GitHub's `verified` put into
the brokered context as `email_verified`, and read back on the create path as
the OpenID provider reads the claim. Both paths then rest on what GitHub said,
and whatever cannot be established counts as unverified.

It registers under the stock id, `github`, so the button keeps GitHub's mark.
Which of the two factories then answers to that id is settled rather than
raced, and `docs/notes/2026-11-25-two-provider-factories-under-one-id.md` holds
the rule and the measurements. Keycloak reports the collision at debug level and
nowhere else, so nothing announces a build that resolved it the other way: one
case in `tests/github-source.test.ts` fails against the stock provider, and that
is the whole guard.

What the id rules out is the stock provider itself. Every realm in this image
that declares `github` gets ours, including one somebody adds later, and no id
is left to ask for Keycloak's by. A realm that wants GitHub's `verified`
unread has to come off this image.

## The Mock Identity Source

A test Identity Source this repository runs itself (`mock-identity-source/`), so
that what a source says about an address can be decided by hand: per Identity,
and separately for the ID token and for userinfo. Every registration is in the
testing layer. Each is declared with a display name that says it is not for
launch, because that name is what a Person reads on the sign-in page.

**Six of them, over one server.** `federated_identity` holds one link per
source per Person, so a second Identity from the *same* source is refused by
the schema — and ADR-0004 is entirely about what happens when a Person's
second Identity arrives. One source cannot stage either half of it.

- **`mock-identity-source` affirms nothing**: `trustEmail` off, which is how a
  source arrives whose word on an address the Broker has not been told to trust.
  Everything through it is unverified, whatever its claims say.
- **`mock-identity-source-affirming-a` and `mock-identity-source-affirming-b`
  affirm addresses**: `trustEmail` on. Two, so that one Person can hold an
  Identity from each — which is what both halves of the join need, the silent
  one and the one that waits for the mail. `trustEmail` is set per source and
  never on the realm (ADR-0004).
- **`mock-identity-source-affirming-named` affirms addresses and asks for
  `profile`**: the only one that does, so an Identity can carry a name in its ID
  token. A and B ask for `openid email`, which is all issue #28 asks Google for,
  so the cases built on them see what a launch source sends.
- **`mock-identity-source-sending-no-address` is asked for `openid` alone**: so
  it releases neither the address nor a verdict about one, and an Identity
  arriving through it reaches `idp-review-profile` with the one required field
  empty. That is the page issue #182 reports, and nothing else in the
  declaration reaches it with no address at all. `trustEmail` is on, so a case
  through it cannot pass merely because the Broker distrusts the source.
- **`mock-identity-source-github` imitates GitHub**, at
  `${MOCK_IDENTITY_SOURCE_ISSUER}/github`, through the same provider with
  `trustEmail` on, as `github` is in the base. The same one on purpose: it is
  what carries what those cases prove onto the launch button, which no test can
  sign in through. `derive.ts` refuses a realm that splits the two, because
  nothing further on would: two working sources import, and the cases stay
  green while the button serves stock Keycloak again. It is not an OpenID source:
  what it says about an address is the `verified` field of its `/user/emails`
  list (`mock-identity-source/README.md`).
- **Userinfo is on**, because the reported advisory this source exists to
  stage is about the address being read from userinfo. On is enough: Keycloak
  calls it on every sign-in that returns an access token, names or not
  (`docs/notes/2026-11-23-trust-email-and-userinfo.md`).
- **Its endpoints are `${MOCK_IDENTITY_SOURCE_ISSUER}/…`**, written in by the
  image build, so the address is declared once, in `.env`, and a testing build
  without it fails.
