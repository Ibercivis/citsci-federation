# Publishing the composition on a shared host

This puts the Broker and the Brokered Apps on one Linux host, as a demo for the team (ADR-0023). The
accounts are invented and no mail leaves the host.

CitSciSort and the Observatorio are outside the composition (ADR-0026). Each runs beside it from the
compose file of its own `federation` branch, with an overlay from `deploy/` on top. The proxy
reaches them on one Docker network, `citsci-staging-edge`, which `deploy.sh` makes. Their mail stays
in an inbox of their own that nothing serves, so it is not in Mailpit.

Real hostnames and addresses go in `docs/private/`, never here.

## What the host needs

- **Docker Compose 2.24.4 or newer.** Older ones do not know `!override`.
- **Memory to spare.** OpenRed's front end alone takes over 2 GB while it compiles. When memory runs
  out, containers of other services can be killed too.
- **Port 443 reachable from containers.** The applications reach the Broker through the host's Apache,
  so a firewall must let Docker's networks in. Otherwise sign-in fails.

## Before the first deploy

1. **DNS.** Point these names at the host: `broker`, `lostatnight`, `geonity`, `geonity-api`,
   `geonity-admin`, `openred`, `openred-api`, `citscisort`, `observatorio` and `mail`.
2. **Google and GitHub.** Register these callbacks, with your real Broker address:
   - `${BROKER_ISSUER}/broker/google/endpoint`
   - `${BROKER_ISSUER}/broker/github/endpoint`
3. **A deploy user.** Create one without `sudo` and add it to the `docker` group. That group is as
   powerful as root, so only trusted people get this login.
4. **The checkout.** Clone this repository, over HTTPS, anywhere under that user's home. Some Docker
   installations (Snap) cannot read files outside it.
5. **Read access to the Observatorio.** `Ibercivis/refactored_platform` is private, and
   `scripts/checkout-apps.sh` clones it with no credential of its own. Make a fine-grained token on
   GitHub with access to that one repository and Contents read-only. As the deploy user:

   ```sh
   (
     umask 077 && mkdir -p ~/.config/git
     read -rs TOKEN    # paste it; it stays out of the shell history
     git config --file ~/.config/git/private-apps \
       http.https://github.com/Ibercivis/refactored_platform.git.extraheader \
       "AUTHORIZATION: basic $(printf 'x-access-token:%s' "$TOKEN" | base64 -w0)"
   )
   git config --global include.path ~/.config/git/private-apps
   ```

   The header is sent to that address and no other. It lives in its own file because
   `~/.gitconfig` is readable by every login on the host. The subshell keeps `umask 077` from
   reaching a deploy run later in the same shell, whose checkouts the containers have to read.
6. **The env file.** Copy `deploy/env.staging.example` to `.env.staging`, run `chmod 600` on it, and
   fill it in.
7. **HTTPS.** Follow `apache-staging.conf.example`, then run `certbot --apache --redirect`. Certbot
   leaves the proxy in the plain-HTTP virtual host as well as the HTTPS one; the comment at the top
   of that file says what to delete, and why leaving it there sends secure cookies in clear.

## Deploying by hand

```sh
deploy/deploy.sh                # the latest main; the data stays
deploy/deploy.sh --ref <sha>    # an older commit on main
deploy/deploy.sh --reset        # deletes every database and starts again
```

Only commits on `main` are accepted. Applications are always the latest `federation`.

It ends by checking every address and printing the commits it deployed. The full output is in
`deploy/logs/`, on the host.

## When to use `--reset`

Use it after changing any of these, because they are only read on the first start:

- a database password, the Keycloak admin password, a client secret, or `SEED_PASSWORD`;
- a Google or GitHub credential, or an address;
- the realm declaration in `broker/realm/`.

It deletes every account made on staging.

## Deploying from GitHub

Run the **Deploy staging** workflow by hand. It is offered once its file is on `main`. Set it up once:

1. Make a key pair for CI only. In the deploy user's `~/.ssh/authorized_keys`, limit what it can run:

   ```
   restrict,command="/home/<user>/<checkout>/deploy/ssh-command.sh" ssh-ed25519 <public key>
   ```

2. Create a GitHub environment named `staging` and allow only the `main` branch.
3. Add its secrets: `STAGING_HOST`, `STAGING_USER`, `STAGING_SSH_KEY` and `STAGING_KNOWN_HOSTS` (the
   output of `ssh-keyscan`, checked against the host's real key).

Logs of this workflow are public. They show names, commits and pass or fail.

## Who can do what

- **Mailpit's password** is for the team only. Its holder can read every reset mail, and so take over
  any account, including one that signs in with Google or GitHub.
- **The Keycloak admin login** is open to the internet. `KEYCLOAK_ADMIN_PASSWORD` is what protects it.
- **Each application's Django admin** answers at `/admin/` on its own address, so each one is
  another login page on the internet. `SEED_PASSWORD` is all that is in front of them, it is the same
  password for every seeded account, and the seeded superusers' handles are in those applications'
  repositories. The seeds of CitSciSort and the Observatorio set a password of their own, which the
  deploy replaces with `SEED_PASSWORD` as soon as they finish.
- **The `main`-only rule** stops mistakes. It does not stop somebody with a shell and Docker.
- **Each application's `federation` branch** is built from its latest commit on every deploy. Protect
  those branches like `main`, because a push there runs under Docker on this host.
- **The addresses** are public. The team is simply who knows them.

## If a deploy stops

- **"not at origin/federation":** an application has local changes. Containers write some files as
  root, so remove them with a container or ask the host's administrator.
- **"another deploy is running":** if none is, remove `deploy/logs/lock`.
- **"the applications could not be checked out":** if the full output shows a 403 or an
  authentication failure for `refactored_platform`, its token has expired or lost access. Make a new
  one and repeat step 5 of the first deploy.
- **"publishes a port":** an application's own compose file has gained a port that its overlay in
  `deploy/` does not remove. Add a `ports: !reset []` for that service there.
