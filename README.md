# Citizen Science Federation

The **Broker** is one place where a **Person** proves who they are. Every **Brokered App** delegates
authentication to the Broker. A Person signs in through an **Identity Source**. Every Brokered App
recognises the Person by one **Person Identifier**, and keeps no password of its own.

- What it is for, and what it does not do: [`docs/specs/spec-shared-identification.md`](docs/specs/spec-shared-identification.md)
- The decisions, and what they cost: [`docs/adr/`](docs/adr/)
- The words, used in one sense each: [`GLOSSARY.md`](GLOSSARY.md)
- The tools that check the code, and the checks we do not have yet:
  [`docs/verification.md`](docs/verification.md). The two rules that no tool enforces are in
  [`CODING_STANDARDS.md`](CODING_STANDARDS.md)

## Running the Broker

The Broker needs Docker. The checks and the test suite also need Node with pnpm.

```sh
pnpm install
pnpm broker:up      # Keycloak, its PostgreSQL, the reverse proxy in front,
                    # and the Mock Identity Source the tests steer
pnpm test           # drives the real OIDC protocol against it
pnpm broker:down    # and removes the volume
```

The Broker then responds at the issuer that [`.env`](.env) declares, including the realm path. You
need nothing else. This repository declares the realm, the clients, the one demo Identity and the
mock Identities, and the Broker applies them when it starts.

### From a git worktree

The stack runs from the main checkout, which keeps the certificate authority in `proxy/data/`. Do
not start the stack from a worktree. The proxy there makes a new certificate authority, and the
applications stop trusting the Broker. In a worktree, `pnpm test` runs against the stack of the main
checkout and uses its certificate authority.

Two cases of `tests/stack.test.ts` then fail, because the stack was started from another directory.
A third fails if your branch changes `broker/realm/`. If a third fails and your branch does not
change it, the running stack is out of date: run `pnpm broker:reset` in the main checkout, which
deletes the data of the Broker.

The pre-push hook runs the suite, so the hook fails too. When the expected cases are the only
failures, push with `LEFTHOOK_EXCLUDE=tests git push`, and say so in the pull request. CI runs the
whole suite.

To try the Broker image of a branch, keep the main checkout as the project directory. Add a compose
file, outside the repository, that changes only where Keycloak is built from:

```yaml
services:
  keycloak:
    build:
      context: /absolute/path/to/the/worktree/broker
```

```sh
# In the main checkout
docker compose --profile "*" down -v --remove-orphans
docker compose -f compose.yaml -f /path/to/that/file.yaml up -d --wait --build
```

This reset deletes the data of the Broker, including the test accounts of the applications. While
the stack runs this way, `tests/stack.test.ts` also fails in the main checkout. `pnpm broker:reset`
in the main checkout starts the stack that `compose.yaml` declares again.

## Running the Brokered Composition

The **Brokered Composition** (ADR-0009) is one set of containers: the Broker, the proxy, the mail
catcher and two Brokered Apps. The two applications show the crossing: a Person signs in to one,
then opens the other as the same Person, without signing in again. People try single sign-on by hand
here.

```sh
pnpm clean-slate  # every stack down first, and this repository's data with them
pnpm apps:up      # checks the applications out, builds, seeds, and says
                  # what answered
pnpm test:e2e     # single sign-on and the rest, mostly in a real Chromium
pnpm apps:logs    # add a service name for one of them
pnpm apps:down    # keeps the data; `pnpm apps:reset` throws it away
```

**The walkthrough is [`docs/trying-it-by-hand.md`](docs/trying-it-by-hand.md)**. It gives the
addresses, the seeded accounts and what to click. It also tells you what to prepare before you show
the Brokered Composition to people, and what does not work yet.

The Brokered Composition needs Docker, `git` and `curl`. The scripts are POSIX shell and run
without Node. On a machine without pnpm, run
[`scripts/apps-up.sh`](scripts/apps-up.sh) directly.

The applications are **not** in this repository.
[`scripts/checkout-apps.sh`](scripts/checkout-apps.sh) clones each application into `apps/`, which
git ignores, at its `federation` branch. That branch contains the container recipe of the
application (`docs/agents/external-repos.md`). [`compose.apps.yaml`](compose.apps.yaml) builds
each application from that clone.

Everything in the Brokered Composition is reached **by hostname through the proxy**. Nothing in it
publishes a port of its own. [`.env`](.env) declares the addresses:

| | |
|---|---|
| `https://broker.localtest.me:8443` | the Broker, at the issuer, including the realm path |
| `lostatnight.localhost:8080` | LostAtNight |
| `geonity.localhost:8080` | Geonity's web app; `geonity-admin` is its admin panel, and `geonity-api` is its API |
| `mail.localhost:8080` | every message that any of them sends |

In a browser, each of these names resolves to the loopback address without a line in `/etc/hosts`:
browsers resolve every `.localhost` name to the loopback address, and public DNS resolves
`localtest.me` to it. Inside the Brokered Composition, `broker.localtest.me` resolves to the proxy,
through a network alias in `compose.yaml`. If your router drops public names that resolve to
127.0.0.1, or if you have no network, add `127.0.0.1 broker.localtest.me` to `/etc/hosts`.

Only the Broker is served over HTTPS, and not under `.localhost`.
[`proxy/Caddyfile`](proxy/Caddyfile) gives the reasons. The proxy's own certificate authority signs
the certificate of the Broker. Each machine makes its own certificate authority on the first `up`,
and keeps it in `proxy/data/`. No two machines share a certificate authority. Trust the certificate
authority once, after the first `up`:

```sh
# macOS: Safari and Chrome read this; Firefox has its own store
sudo security add-trusted-cert -d -r trustRoot \
  -k /Library/Keychains/System.keychain proxy/data/ca/root.crt
# Linux: Chrome and Chromium read this NSS database
certutil -d "sql:$HOME/.pki/nssdb" -A -t C,, \
  -n "citsci-federation local CA" -i proxy/data/ca/root.crt
```

Firefox: Settings → Privacy & Security → Certificates → View Certificates →
Authorities → Import, and tick "trust this CA to identify websites". If you delete `proxy/data/`,
the next `up` makes a new certificate authority, and you must trust it again. A reset does not
change the certificate authority. The containers and the test suite trust it automatically.
The test suite adds it to the certificates that Node trusts. Never turn verification off: a test
against a Broker whose certificate nobody checked proves nothing that a Brokered App can rely on.

Every map is blank.
[`docs/trying-it-by-hand.md`](docs/trying-it-by-hand.md) explains why, and lists what
else does not work yet.

The `seed_local` command of each application seeds it with accounts that **existed before the
Broker**. These accounts are invented, and they have `.invalid` addresses. They exist so that you
can try both halves by clicking, and not only read a claim about them. Until the Cutover, such an
account signs in with its password. After the Cutover, a Person reaches that account through the
Broker. There is no production data and no personal data in any of it.

**The Brokered Composition, as it is now, is the development build** (ADR-0009). It has development
constants that anyone can read, DEBUG on, the Django development server, and parts that are missing
on purpose. The team's demo runs it in this state. Nothing in this state goes to production.
Hardening it is later work on this same Brokered Composition, not on a rewrite.

## What is declared here, and what is not

`compose.yaml` declares the Broker: the reverse proxy, the OpenID provider behind the proxy, and the
database of that provider. It also declares the Mock Identity Source, which is outside the Broker,
in [`mock-identity-source/`](mock-identity-source/). The Mock Identity Source exists so that the
tests can decide what a source reports about an address. No part of it is a launch source. In the
Mock Identity Source, one server acts as several Identity Sources. The reason is that a Person
cannot have two Identities from the same source, and the rule that the tests check is about the
second Identity of a Person. The proxy is in front of the OpenID provider **in every environment,
including local**. So the issuer has the same shape in every environment. Otherwise, the cookie,
TLS, redirect-URI and CORS failures that depend on that shape appear for the first time in
production (`docs/specs/spec-shared-identification.md`, "The Broker").

`compose.apps.yaml` declares how each Brokered App runs **in the Brokered Composition**. That is not
the same as declaring the infrastructure of that application. The development environment, the
Dockerfile and the production deployment of the application all stay in its own repository. About an
application, this repository declares only two things: how the Brokered Composition runs it, and the
client by which the Broker knows it.

The Keycloak version is **pinned**, and it does not change by itself. A security property of the
design depends on how this version treats a verified email address (ADR-0004). The extension that
enforces this property is [`broker/verified-email/`](broker/verified-email/). It does not join an
Identity at an address that nobody verified until the Person follows the link in a mail from the
Broker. It also takes the address off a Person whose source did not affirm it. Nothing reports an
error if an upgrade moves one of these three Keycloak fields, so run `pnpm test` first:

- **The `email_verified` of the source:** the Broker asks for confirmations that nobody needs.
- **The note for a Person just registered:** they keep an address that their source did not affirm.
- **The note for an address changed on the review page:** somebody who types the address of another
  Person can sign in as that Person, without a mail.

## How this is tested

The tests go through the whole sign-in over HTTPS, exactly as a Brokered App would. A stand-in app
in [`tests/brokered-app.ts`](tests/brokered-app.ts) generates a PKCE pair and builds the
authorization request. It keeps the cookies across the Broker's own pages, signs in, accepts the
terms of the sign-in service and grants consent. Then it redeems the code and verifies the ID token
against keys fetched from discovery.

No case reads Keycloak's database, calls its Admin API to make an assertion, or asserts the shape
of its configuration in place of behaviour. There is one exception: a record that the Broker keeps
for itself and gives to no application, such as the version of the sign-in terms that a Person
accepted. Only an administrator can read such a record, so a test reads it as an administrator.
The rule for the tests: **they would still be meaningful if another provider replaced
Keycloak.**

The suite never skips a test when the Broker is down. A silent skip reports a pass for behaviour
that nothing tested.

## Licence

The code is licensed under the [EUPL-1.2](LICENSE), and the documentation —
the ADRs, the spec, the glossary, the notes and every Markdown file — under
[CC BY 4.0](LICENSES/CC-BY-4.0.txt). [`REUSE.toml`](REUSE.toml) says which
covers each file, and `pnpm check` runs `reuse lint` against it.

The OpenID Federation plugin for Keycloak, once it exists, is licensed under
Apache-2.0 and carries its own licence in its own directory, so that it can
become a project of its own (ADR-0013).
