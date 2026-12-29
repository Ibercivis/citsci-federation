# Who the Broker is open to

Before the Cutover, the Broker runs in production for the team only (ADR-0027). This file explains
the setting that decides who signs in, and how to change it. The code is in `broker/open-to/`.

`BROKER_OPEN_TO` is `everyone`, or a list of email addresses separated by commas. The Broker reads it
when it starts. If the setting is empty, or an entry is not an address, the Broker does not start: a
mistake in the setting never opens the Broker. A domain is not an entry, because each address on the
list is a decision.

The addresses are personal data and this repository is public. So the list goes in the environment
file of the production host, which git does not track.

## What the Broker refuses

A Person or a new Identity whose address is not on the list sees a page that sends them back to the
application. The check is at the Broker, so it does not depend on the application, or on the button
or mobile gesture that started the sign-in. Three checks do it:

| Check | When it runs | Why the others are not enough |
|---|---|---|
| `citsci-open-to-registration` | before Keycloak creates the Person of a registration | Without it, the Broker would store the address of somebody whom it refuses |
| `citsci-open-to-arrival` | before the first broker login flow creates or joins a Person | The same, for an Identity from Google or GitHub |
| `citsci-open-to-sign-in` | at each sign-in, after the Person is known | It covers a Person who already exists: with a password, a browser session or a recovery mail |

- **The list is not a proof of the address.** Somebody can type a listed address, but the rules of
  `docs/broker/verified-email.md` still ask them to confirm it by mail.
- **A Person with no address confirms one first.** The Broker then refuses them if that address is not
  on the list.
- **The registration form shows whether an address is on the list.** We accept this.
- **The setting is not in the realm.** The import never changes a realm that is already in the
  database, so a new value there would not reach a running Broker.

## Change the list, or open the Broker

1. Change `BROKER_OPEN_TO` in the environment file. To open the Broker to the public, set `everyone`.
2. Run `docker compose up -d --wait --no-deps keycloak`, with the files and options of that
   deployment. This starts the container again with the same image and the same database. Nobody can
   sign in until the command ends.
3. Read the log of the container. It says `The Broker is open to everyone`, or `The Broker is open to
   3 addresses`.
4. Register at an address that was never on the list. An open Broker sends a mail. A closed one
   refuses the address.

**To reverse it**, put the list back and do the same steps. The Persons created in between stay in the
database, and the Broker refuses their next sign-in.

**A shorter list ends no session.** An application keeps its own session, and it can use the refresh
token that it already has. To end the Broker session of one Person, use "Sign out" on that Person in
the admin console. To end all of them, use "Sign out all active sessions" in "Sessions".

## The account of the store reviewers

The list has the address of this account from the submission of a mobile release until both stores
approve it. Register the account at the Broker before the submission, because a reviewer cannot
answer the confirmation mail. After the approval, take the address off the list and end the sessions
of that Person.

## The tests

`pnpm test:open-to` needs the Broker of `pnpm broker:up`. It closes that Broker, tries each way in,
and opens it again. It is apart from `pnpm test` because it starts Keycloak again, and then
`tests/stack.test.ts` fails until `pnpm broker:reset`.
