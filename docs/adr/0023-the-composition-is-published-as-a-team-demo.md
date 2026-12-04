# The composition is published as a demo for the team

The Brokered Composition runs on a shared Linux host as a demo for the team. It uses
`BROKER_MODE=demo`: real Google and GitHub sign-in, invented accounts, and Mailpit catching every
message. Everything needed is in `deploy/`, which holds no hostname, address or secret.

**The host's own proxy handles HTTPS.** It already serves other sites on ports 80 and 443. Caddy stays
behind it as the composition's router (ADR-0012), on one port only the host itself can reach.

**Caddy asks for a password on Mailpit.** Whoever reads that inbox can take over any account, so this
rule travels with the composition instead of depending on the host.

**Caddy hides error 500 pages.** `DEBUG` stays on, and Django's own 500 page shows its settings. A
plain message replaces it.

**Only commits on `main` are deployed**, from SSH as well as from CI. The script refuses any other. It
prevents mistakes; it cannot stop somebody who has a shell and Docker. Applications are deployed at
the latest `federation`.

## What this accepts

- **Anybody can open the addresses.** "Team only" means who we tell. Only Mailpit has a password in
  front of it.
- **Anybody can reach the Keycloak admin login.** A long generated password protects it. Basic Auth in
  front would clash with the console, because both use the `Authorization` header.
- **Every application's Django admin is on the internet too.** One more login page per application,
  behind one `SEED_PASSWORD` shared by every seeded account. The seeded superusers' handles are in
  those applications' repositories, so that password is the whole of it.
- **`DEBUG` is on and development servers do the serving.** The seed commands refuse to run without
  `DEBUG`. Django's detailed 404 pages stay visible.
- **Django's HTTPS settings live in `deploy/`**, one module per application, so no `federation` branch
  changes. They break if an application renames its settings module.
- **Applications follow their floating `federation` branches.** Whoever can push to one of those
  branches controls what builds and runs on the host, so they share the same trust boundary as `main`
  here and need matching branch protection. Pinning commits waits for hardening.

## Considered Options

- **Block the admin console, or allow it by address.** Rejected for the demo: the password is enough.
- **Build production containers first.** Rejected: five repositories would have to change before
  anybody could try a sign-in. The same deploy can be hardened later.

## When to revisit

When real people's data goes in, when real mail goes out, or when somebody outside the team is
invited.
