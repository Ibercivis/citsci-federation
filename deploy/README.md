# Publishing the composition on a shared host

This puts the Broker and the Brokered Apps on one Linux host, as a demo for the team (ADR-0009). The
accounts are invented and no mail leaves the host.

OpenRed, CitSciSort and the Observatorio are outside the composition (ADR-0009). Each runs beside it
from the compose file of its own `federation` branch, with an overlay from `deploy/` on top. The
project directory is the application's checkout, so a relative path in an overlay starts there. The
overlay removes every port. The proxy reaches them on one Docker network, `citsci-staging-edge`,
which `deploy.sh` makes. Their mail stays in an inbox of their own that nothing serves, so it is not
in Mailpit.

Real hostnames and addresses go in `docs/private/`, never here.

## What the host needs

- **Docker Compose 2.24.4 or newer.** Older ones do not know `!override`.
- **Memory to spare.** Keycloak and the Vite dev servers have a limit in `compose.staging.yaml`. The
  builds of OpenRed's and CitSciSort's front ends, on every deploy, have none. When memory runs out,
  containers of other services can be killed too.
- **Python 3.** The deploy reads the mobile callbacks from `broker/realm/base.json` with it.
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
   `scripts/checkout-apps.sh` clones it with no credential of its own. Give the host a read-only
   deploy key: it reads that one repository, belongs to nobody's account, and does not expire. As
   the deploy user:

   ```sh
   (
     umask 077 && mkdir -p ~/.ssh
     ssh-keygen -q -t ed25519 -N '' -C 'staging, read-only' -f ~/.ssh/refactored_platform
     printf '%s\n' 'Host github-refactored-platform' '  HostName github.com' '  User git' \
       '  IdentityFile ~/.ssh/refactored_platform' '  IdentitiesOnly yes' \
       '  HostKeyAlias github.com' >> ~/.ssh/config
   )
   git config --global \
     url.git@github-refactored-platform:Ibercivis/refactored_platform.git.insteadOf \
     https://github.com/Ibercivis/refactored_platform.git
   ```

   The rewrite applies to that one address, so `deploy/outside-apps` keeps its HTTPS URL and no
   other clone uses the key. The subshell keeps `umask 077` from reaching a deploy run later in the
   same shell, whose checkouts the containers have to read.

   Put GitHub's host keys in the deploy user's `~/.ssh/known_hosts`, taken from
   `gh api meta --jq '.ssh_keys[] | "github.com " + .'` rather than accepted on first connection.
   Then somebody with admin on `refactored_platform` copies `~/.ssh/refactored_platform.pub` off the
   host and registers it, read-only, wherever they are signed in to `gh`:

   ```sh
   gh repo deploy-key add refactored_platform.pub --repo Ibercivis/refactored_platform \
     --title 'citsci-federation staging (read-only)'
   ```

   `git ls-remote https://github.com/Ibercivis/refactored_platform.git federation`, run as the
   deploy user, prints a commit when it works.
6. **The env file.** Copy `deploy/env.staging.example` to `.env.staging`, run `chmod 600` on it, and
   fill it in.
7. **HTTPS.** Follow `apache-staging.conf.example`, then run `certbot --apache --redirect`. Certbot
   leaves the proxy in the plain-HTTP virtual host as well as the HTTPS one; the comment at the top
   of that file says what to delete, and why leaving it there sends secure cookies in clear.

## Adding a name later

A new application's name goes in four places on the host: DNS, the `ServerAlias` lines of both
virtual hosts, and the `RewriteCond` lines certbot wrote into the plain-HTTP one. Those conditions
list each name, and a name missing from them is served over plain HTTP while `X-Forwarded-Proto`
says HTTPS. Then reissue the certificate with every name, the new one included:

```sh
sudo certbot certonly --apache --cert-name <name> -d broker.<domain> -d <every other name>
sudo systemctl reload apache2
```

`certonly` leaves the virtual hosts as they are. `sudo certbot certificates` gives the name and the
current list.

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

At the end, the deploy asks the Broker for each mobile callback in `broker/realm/base.json`. This
check fails when the realm on the host is older than `base.json`, for example after someone adds a
callback. Then deploy with `--reset`, or add the callback to that client in the Keycloak admin
console. The second way keeps the accounts.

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
  A Basic Auth password in front of it would break the console, because both use the `Authorization`
  header. We also do not block the console or limit it by address: for a demo, the password is enough.
- **`DEBUG` is on, and development servers answer most requests.** The seed commands refuse to run
  without `DEBUG`. Caddy hides the error 500 pages, which show settings. Django's detailed 404 pages
  stay visible.
- **Django's HTTPS settings** are in `deploy/settings/`, one module for each application, so no
  `federation` branch changes for staging. Each module imports `behind_https.py`, which has the
  settings that all of them share. A module breaks if its application renames its settings.
- **Each application's Django admin** answers at `/admin/` on its own address, so each one is
  another login page on the internet. `SEED_PASSWORD` is all that is in front of them, it is the same
  password for every seeded account, and the seeded superusers' handles are in those applications'
  repositories. The seeds of OpenRed, CitSciSort and the Observatorio set a password of their own, which the
  deploy replaces with `SEED_PASSWORD` as soon as they finish.
- **The `main`-only rule** stops mistakes. It does not stop somebody with a shell and Docker.
- **Each application's `federation` branch** is built from its latest commit on every deploy.
  Protect those branches like `main`, because a push there runs under Docker on this host. We pin no
  commit until we harden this deploy.
- **The addresses** are public. The team is simply who knows them.

## If a deploy stops

- **"not at origin/federation":** an application has local changes. Containers write some files as
  root, so remove them with a container or ask the host's administrator.
- **"another deploy is running":** if none is, remove `deploy/logs/lock`.
- **"the applications could not be checked out":** if the full output shows `Permission denied
  (publickey)` or "Repository not found" for `refactored_platform`, its deploy key is gone from the
  repository or from the host. Repeat step 5 of the first deploy.
- **"publishes a port":** an application's own compose file has gained a port that its overlay in
  `deploy/` does not remove. Add a `ports: !reset []` for that service there.
