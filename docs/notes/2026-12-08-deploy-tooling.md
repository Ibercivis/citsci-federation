<!-- Research note, not a decision. Read on 8 December 2026 from deploy/, scripts/check-deploy*,
     .github/workflows/deploy-staging.yaml and deploy/README.md, at commit dd7923e. -->

# Ansible, Terraform, or the scripts we have, for the staging deploy

**Verdict.** No deploy tool for the team demo. Terraform has nothing to provision. Ansible conflicts
with three things the deploy chose on purpose, and saves about a third of `deploy.sh` at best. What
made the scripts expensive was the list of applications, written out in about eight places. The
remedy is to rewrite `deploy/deploy.sh` in TypeScript, run by Node on the host with built-ins only.
One module, `deploy/apps.ts`, lists the applications. The containers to recreate are read off the
rendered configuration instead of a hand-kept list, and the checks are tested in vitest. The tool
for a production deploy is chosen when ADR-0023's "When to revisit" fires, not before.
`issue #421` carries the work.

**Read on only if** somebody proposes Ansible, Terraform, Kamal or a remote `docker --context` for
the deploy, or a production deploy is being designed.

## Where the lines were

| File | Lines | What they do |
| --- | --- | --- |
| `deploy/deploy.sh` | 436 | env file checks (~80), only commits on `main` and the re-exec (~30), applications at `origin/federation` (~20), Compose build, rm and up (~60), migrations and seeds (~60), smoke checks (~60), lock and private log (~40) |
| `scripts/check-deploy.sh` | 440 | renders the configuration (~150); drives `deploy.sh` in a sandbox with stub `docker`, `curl` and `git` and greps their call log (~250); `ssh-command.sh` (~20) |
| `scripts/check-deploy.mjs`, `check-deploy-outside.mjs` | 307 | rules on the rendered `docker compose config` |

Adding CitSciSort and the Observatorio (`issue #374`) touched `deploy.sh`, `check-deploy.sh`, both
`.mjs` files, two overlays and the Caddyfile. The application names were repeated in
`checkout-apps.sh`, `deploy/outside-apps`, the `rm --stop` list, one shell function per outside
application, the smoke-check markers, the stand-ins, the expected proxy addresses and the two
`.mjs` files.

## Terraform

It provisions infrastructure. The host is shared and already exists, with its own Apache and other
people's sites. Its Docker provider would duplicate Compose. DNS and the identity providers'
callbacks are the only candidates, and each is set once by hand.

## Ansible

- **The CI key may run `deploy <ref>` and nothing else** (`deploy/ssh-command.sh`, a forced
  command). Ansible needs a remote shell and Python, so the key would become a `docker` group login
  on a shared host. That is root. Running Ansible on the host with `-c local` from the forced
  command keeps the key narrow. But it puts Python, `ansible-core` and `community.docker` on the
  shared host, and trades `sh` for YAML.
- **The workflow log is public.** Ansible prints each task's arguments and results. Every task that
  touches a secret needs `no_log`, and then its failure says nothing.
- **The checks still need tests**, and in Ansible that is Molecule.
- **About 400 lines stay whatever the tool**: the rules on the rendered Compose configuration.
- Estimated, not measured: `deploy.sh` would become 250 to 300 lines of YAML, plus an inventory and
  a `requirements.yml`. Ansible's overhead per deploy is seconds, against builds that take minutes.

Its one good fit is the host's first setup in `deploy/README.md`. That is done once, on one host,
and touches an Apache that serves other sites.

Kamal and `docker --context` fall to the first point too. Kamal also brings its own proxy and wants
images in a registry.

## Node on the host

It is a new host requirement, accepted on these conditions:

- **Somebody with `sudo` installs it once.** The deploy user stays without `sudo`. Use Ubuntu's own
  `nodejs` if it meets `engines.node` in `package.json`, otherwise NodeSource's apt repository, so
  security updates arrive through `apt`.
- **No npm dependency on the host.** Node built-ins only, no `pnpm install`, run as
  `node deploy/deploy.ts`. Node 24 strips the types itself. A package installed there would run as
  the `docker` group.
- **The re-exec stays.** The checkout can replace the script that made it.
- **`deploy/ssh-command.sh` stays in `sh`.** It is small and it is the CI key's boundary.

What Node buys: the env file checks become pure functions, tested without stubs. The deploy reads
`docker compose config --format json` on the host and applies there the same rules CI applies to a
stand-in. The stub sandbox shrinks to ordering: build before anything stops, `--reset` after the
build, no secret in the public output, the seed password on stdin.

A hand-kept list of containers to recreate fails silently when an application is left off it.
`--force-recreate` on every service avoids the list, and restarts the databases and Keycloak on
every deploy: sign-in is down for as long as Keycloak takes to start. Only a container that
bind-mounts a file from the checkout has to be made again, since a running one keeps the file the
checkout replaced. The rendered configuration names those services, so the deploy recreates them by
name and leaves the rest to a plain `up`.
