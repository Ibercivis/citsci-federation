# Who the Broker is open to

Before the Cutover, the Broker runs in production for the team only (ADR-0027). This file explains
the setting that decides who signs in, and how to change it. The code is in `broker/open-to/`.

`BROKER_OPEN_TO` is `everyone`, or a list of email addresses separated by commas. The Broker reads
it when it starts. A domain is not an entry, because each address on the list is a decision.

**A mistake stops the Broker, and does not open it.** The Broker does not start if an entry is not
an address. In the mode `production`, it does not start without a value either. In `testing` and
`demo`, no value means everyone. So no tracked file gives a value: it would replace a missing one
in production.

The addresses are personal data and this repository is public. Put the list in an environment file
that git does not track, and give that file to Compose with `--env-file`. `.env.local` is not that
file: Compose gives the empty value of `compose.yaml` priority over it.

## What the Broker refuses

A Person or a new Identity whose address is not on the list sees a page that sends them back to the
application. The check is at the Broker, so it does not depend on the application, or on the button
or mobile gesture that started the sign-in. Three checks do it:

| Check | When it runs | Why the others are not enough |
|---|---|---|
| `citsci-open-to-registration` | before Keycloak creates the Person of a registration | Without it, each refused registration would leave a Person in the database |
| `citsci-open-to-arrival` | before the first broker login flow creates or joins a Person | The same, for an Identity from Google or GitHub |
| `citsci-open-to-sign-in` | at each sign-in, after the Person is known | It covers a Person who already exists: with a password, a browser session or a recovery mail |

- **The list is not a proof of the address.** Somebody can type a listed address, but the rules of
  `docs/broker/verified-email.md` still ask them to confirm it by mail.
- **A Person with no address confirms one first.** The Broker then refuses them if that address is
  not on the list. For example, somebody claims a listed address at a source that does not affirm
  it. The Broker creates a Person with no address, asks for one, and refuses that Person after they
  confirm their own.
- **The registration form shows whether an address is on the list.** We accept this, because the
  list lasts only until the Cutover and has only the team and the store reviewers. A list of other
  people would need the same page for both answers.
- **The setting is not in the realm, but the three checks are.** The import never changes a realm
  that is already in the database. A Broker whose realm is older than the checks logs the length of
  the list and refuses nobody, until its realm is imported again.

## Change the list, or open the Broker

1. Change `BROKER_OPEN_TO` in the environment file. To open the Broker to the public, set
   `everyone`.
2. Run `docker compose up -d --wait --no-deps keycloak`, with the files and options of that
   deployment. This starts the container again with the same image and the same database. Nobody
   can sign in until the command ends.
3. Read the log of the container. It says `The Broker is open to everyone`, or `The Broker is open
   to 3 addresses`.
4. Register at an address that was never on the list. An open Broker sends a mail. A closed one
   refuses the address.

**To reverse it**, put the list back and do the same steps. The Persons created in between stay in
the database, and the Broker refuses their next sign-in.

**A shorter list ends no session.** An application keeps its own session, and it can use the
refresh token that it already has. To end the Broker session of one Person, use "Sign out" on that
Person in the admin console. To end all of them, use "Sign out all active sessions" in "Sessions".

## The account of the store reviewers

The list has the address of this account only while the stores review a mobile release. In this
order:

1. Add the address to the list. Until then, the Broker refuses the registration.
2. Register the account at the Broker, and answer its confirmation mail. A reviewer cannot answer
   it.
3. Submit the release.
4. When both stores have approved it, take the address off the list and end the sessions of that
   Person.

## When you raise the Keycloak version

- `citsci registration` in `broker/realm/base.json` has our check, and then the steps that are on
  in Keycloak's built-in `registration` flow. Compare it with the new version of that flow.
- `RefuseSignIn` depends on how Keycloak treats a request with `kc_action`. `pnpm test:open-to` has
  a case for it.
