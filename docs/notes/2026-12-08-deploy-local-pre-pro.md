<!-- Research note, not a decision. Read on 8 December 2026 from main at 9733772 (compose.yaml,
     compose.apps.yaml, scripts/apps-up.sh, scripts/app-steps.sh, scripts/checkout-apps.sh) and from
     PR #424's branch issue-421-deploy-ts at dd3d962 (deploy/, .github/workflows/deploy-staging.yaml),
     and section 5 again at 6634bca. Every web source was fetched on 8 December 2026. -->

# Deploying the composition to laptops, PRE and PRO

**Verdict.** Keep Docker Compose, driven by `deploy/deploy.ts`, in all three environments. Kamal,
Ansible and k3s each replace part of what deploy.ts does, and none of them removes the outage PRO
cannot avoid: Keycloak allows a rolling update only between patch releases, and any other upgrade
shuts every node down.[^kc-update] For PRE and PRO, build once and promote by digest. Our own CI
builds each application from its `federation` checkout and pushes to our registry, so no
application repository is asked for anything. PR #424 already gives a laptop the deploy's list of
applications and its steps, so `scripts/app-steps.sh` is gone. What `scripts/apps-up.sh` still does
itself, the deploy.ts can take with a laptop target that builds instead of pulling. Most of what
PRO needs that staging lacks does not depend on the tool: production images, backups with a tested
restore, realm changes without `--reset`, real mail. Two unknowns can flip this. If PRO is a
dedicated or cloud host, Ansible earns a place for provisioning it. If no registry is allowed,
promote recorded commits instead of images.

**Read on only if** you are choosing how PRE or PRO is deployed, moving the laptop onto deploy.ts,
or somebody proposes Kamal, Ansible or Kubernetes for a production deploy.

## What still holds of the deploy-tooling note

`2026-12-08-deploy-tooling.md` rejected Ansible, Terraform and Kamal for the shared demo host on
three constraints.

| Constraint | Holds for PRE and PRO? |
| --- | --- |
| The CI key runs one forced command (`deploy/ssh-command.sh`) | **On a shared host, yes.** The docker group is root there, and other people's sites live on it. On a dedicated host it is still the narrowest boundary, but by choice: nothing forces it. |
| The workflow log is public | **Yes, wherever the workflow lives in this repository.** GitHub says its redaction "is not guaranteed".[^gh-redact] Ansible is weaker on this point than the note said: from `ansible-core` 2.22 it masks individual secret values without `no_log`.[^ans-nolog] |
| There is no host to provision | **Only if PRE and PRO run on the shared staging host.** A dedicated or cloud host has to be provisioned, and that is where Terraform and Ansible fit. |

## 1. Where the images are built

| Option | What it costs | What it rules out | What it asks of an application repository |
| --- | --- | --- | --- |
| **On the host, from the floating `federation` branch** (staging today) | Build minutes on the PRO host. | Knowing that PRO runs what PRE ran. A push to `federation` between the two deploys changes PRO (ADR-0023 accepts this for the demo only). | Nothing. |
| **On the host, from commits recorded at PRE** | deploy.ts records each application's SHA at PRE and checks the same SHAs out at PRO. | Byte-identical images. Base-image tags and unpinned resolution can move between the two builds. | Nothing. |
| **Our CI builds from their `federation` checkout and pushes to our registry; PRE and PRO pull `image@sha256:…`** | One workflow here with `packages: write` for `GITHUB_TOKEN`.[^ghcr-publish] Packages start private.[^ghcr-vis] The host needs a read credential to pull them. The private Observatorio repository needs a read credential in our CI, the cost ADR-0026 already names. Its image must stay private, or its code is published. | Nothing that the host build allowed. | **Nothing.** The Dockerfile is already on their `federation` branch (ADR-0009). Nothing new lands there, and no pin moves (ADR-0017). |
| **Each application's CI builds on `federation` and pushes to its own package** | A workflow per repository, landed by pull request and merged by a human. `docs/agents/external-repos.md` warns that a workflow nobody ran costs iterations, not one fix. Their `GITHUB_TOKEN` reaches only packages linked to their own repository.[^ghcr-token] Our host or CI has to be granted read access. | Our control over when an image is built. | A workflow on `federation` in each of five repositories. |

Compose accepts `image: name@sha256:…`,[^compose-image] and GHCR serves pulls by digest.[^ghcr-digest]
A release then is a small override file that pins each service to a digest. deploy.ts writes it at
PRE, and PRO applies it unchanged. `build()` becomes `pull`. The rules on the rendered
configuration still run, against that override. The Broker's image is ours whichever row wins.

## 2. Which runner

| Runner | What it replaces of deploy.ts | What survives unchanged | Registry | Zero downtime | What a team of three pays |
| --- | --- | --- | --- | --- | --- |
| **Compose, driven by deploy.ts** | Nothing. | Everything: `apps.ts`, `rules.ts`, `env.ts`, the smoke checks, the lock and the private log. | Optional. | None built in. `up` handles a changed service "by stopping and recreating the containers".[^compose-up] Compose's production page redeploys one service the same way, with `up --no-deps`.[^compose-prod] `deploy.update_config` describes rolling updates, but the Compose docs never say `docker compose` honours it, and its default order is `stop-first`.[^compose-deploy] The workaround is two services behind Caddy, which balances across upstreams and skips one that fails an active health check.[^caddy] | What exists. One tool. |
| **Kamal 2.12** | Build, push and start of the web roles, and the proxy: kamal-proxy replaces Caddy at least in part, which is a change to ADR-0012. | `apps.ts` as input for generating configs, and the smoke checks as a step after the deploy. The rules on the rendered Compose configuration go: there is no Compose configuration. | Yes. Docker Hub by default, or a local registry Kamal starts itself.[^kamal-reg] | For apps whose roles answer 200 on a health path: kamal-proxy starts the new container, switches traffic to it, then stops the old one.[^kamal-proxy] Accessories, meaning databases, "do not have zero-downtime deployments" and are not updated on deploy.[^kamal-acc] | One `service` per config,[^kamal-cfg] so five or six configs. It connects as root by default and installs Docker over SSH.[^kamal-ssh] kamal-proxy "runs on ports 80 and 443".[^kamal-proxy] It offers port options, but the docs do not say whether it can sit behind a host proxy that already owns those ports. A forced command does not fit either. |
| **Ansible, driving Compose** (`community.docker.docker_compose_v2`) | The orchestration lines: checkout, `up`, `exec` for migrations. The module "directly calls the Docker CLI program", with `state`, `pull`, `recreate` and `wait`.[^ans-compose] | `rules.ts`, `env.ts` and the smoke checks, called as scripts, since Ansible has no equivalent. | Optional. | Exactly Compose's. It runs `docker compose up`. | Python and the module on the managed host, or on the runner with secrets there. YAML to test with Molecule. It pays off only for provisioning a host: packages, users, backup jobs, the firewall. |
| **k3s** | Compose, Caddy and the start step. Traefik ingress, ServiceLB and local-path storage come bundled.[^k3s] | The smoke checks. The rules would have to be rewritten against manifests. | Yes. Nodes pull images. | Deployments roll by default ("RollingUpdate" is the default value).[^k8s] That covers the Django apps, not Keycloak across a minor upgrade. | Manifests for about twenty services. kompose converts them "not always 1-1".[^kompose] local-path volumes live "only … on the node where it was provisioned",[^localpath] so one node is no more resilient than Compose. The server needs at least 2 cores and 2 GB.[^k3s-req] A cluster for three people to keep alive. |

Compose wins on a single host. Its one gap is zero downtime. For the Django apps, a second replica
behind Caddy closes it. For Keycloak no runner closes it (section 4, first row).

## 3. Secrets in PRO

The workflow sends `deploy <ref>` and nothing else. So a secret reaches the public log only if a
runner pulls it into CI. Every option below keeps it on the host, and Ansible run from CI is the
only shape here that would not.

| Option | How deploy.ts reads it | What it costs | What it rules out |
| --- | --- | --- | --- |
| **chmod-600 env file on the host** (today) | `parseEnv`, as data, refused unless private. | One copy, kept by hand, with no history. The values sit in Compose's `environment`, so the docker group can read them. On a shared host that group is root anyway. | Reproducing the file without the host. |
| **Compose `secrets:`, file-backed** | Files mounted at `/run/secrets/<name>`, kept out of the environment.[^compose-secrets] | The reader has to read a file. The Django settings modules in `deploy/settings/` are ours, so they can, without touching any `federation` branch. Keycloak's realm import substitutes `${NAME}` from the environment (compose.yaml), so the client secrets stay env vars. | Nothing. It is a layer on top of the env file. |
| **sops with age** | `sops exec-env` hands the decrypted values to a child process "never written to disk".[^sops] | A `sops` binary on the host. An age key per host. The encrypted file can live in git, ideally `docs/private/`'s repository, not this public one. | The lone copy. History and review come with git. |
| **A provider's secret manager** | Through the provider's CLI. Kamal has adapters for AWS, GCP, Doppler, 1Password and others.[^kamal-secrets] | Exists only if PRO is on that provider. | A host that is not theirs. |
| **Vault** | Through its CLI or API. | Not researched beyond this: one more stateful service to run, unseal and back up. | Not considered for three people. |

The env file wins on the shared host. sops with age wins as soon as two people must be able to
rebuild PRO's secrets without logging in to it.

## 4. What PRO needs that staging does not

| Need | What the sources say | Tool choice or our work? |
| --- | --- | --- |
| **Sign-in survives a deploy** | Under PR #424, Keycloak is recreated only when its image or configuration changes. That change still stops it first.[^compose-up] Two Keycloak nodes share caches over `jdbc-ping` through the database, with ports 7800 and 57800 open between them.[^kc-cache] A rolling update is allowed only for patch releases in the same `major.minor` stream, and `kc.sh update-compatibility check` exits 3 when "the deployment must be shut down".[^kc-update] | **Our work.** Two Keycloak services behind Caddy for patch releases. An announced window for any other upgrade. |
| **The applications survive a deploy** | Compose recreates stop-first.[^compose-up] | **Tool choice.** Two replicas behind Caddy, or kamal-proxy, or a Deployment. |
| **Production images** | Today every Django service runs `runserver`. Every front end runs a dev server from a bind-mounted checkout. `DEBUG` is on (ADR-0023). | **Our work**, on each `federation` branch by pull request: a WSGI server, built static assets, `DEBUG` off. The `FROM` pins stand (ADR-0017). |
| **Backups of Keycloak and every application database** | pg_dump is a consistent snapshot of one database and leaves out roles.[^pg-dump] A base backup plus a continuous WAL archive restores "to its state at any time since your base backup", but only for a whole cluster.[^pg-pitr] Keycloak's export "has limitations to be used as a backup", so its database is the backup.[^kc-export] | **Our work**, unless a managed database provides it. The restore is the proof. PostgreSQL asks you to "set up and test" WAL archiving before the first base backup.[^pg-pitr] A rehearsed restore into PRE is ours to add. |
| **Migrations that can be walked back** | Django reverses with `migrate <app> <previous>`, and a `RunPython` or `RunSQL` without reverse code is irreversible.[^dj-mig] The applications' migrations are theirs, so we cannot require reverse code. Keycloak migrates its schema on first start, "does not support rolling back the database changes", and its rollback means restoring the backup taken before the upgrade.[^kc-upgrade] | **Our work.** The deploy dumps every database just before it migrates. Walking back is a restore, not a reverse migration. |
| **No `--reset`, and realm changes on a live realm** | Today a change to `broker/realm/` needs `--reset` (deploy/README.md). At startup, `--import-realm` skips a realm that already exists.[^kc-import] `kc.sh import --override true` replaces the realm.[^kc-import] Whether its Persons survive that was not checked, so assume they do not. | **Our work**, whatever the tool: a way to apply a realm change incrementally. Not researched here. |
| **Mail that really sends** | Google requires every sender to have SPF or DKIM, valid forward and reverse DNS, and TLS. Above 5,000 messages a day to Gmail it requires SPF, DKIM and DMARC.[^google-mail] Today every application and Keycloak send to Mailpit. | **Our work**: a relay, DNS records, and each application's mail settings in `deploy/settings/`. |
| **Admin surfaces off the internet** | Keycloak's proxy guide exposes `/admin/` "only internally" and never port 9000.[^kc-proxy] ADR-0023 accepted the opposite for the demo. | **Our work**, in Caddy. That is a second access rule, the trigger ADR-0012 names for revisiting Caddy. |

## 5. How a laptop shares the same code

Under PR #424 a laptop already shares the list and the steps. `checkout-apps.sh` reads
`deploy/apps.ts`, and `scripts/app-steps.ts` runs the migrate, seed and address checks of
`deploy/steps.ts`. `scripts/app-steps.sh` and the second list are gone. What `apps-up.sh` still does
itself is the orchestration: read `.env`, wipe on `--reset`, `up`. Here is each deploy.ts step and
whether a laptop can run it.

| deploy.ts step | Runs on a laptop? | What differs |
| --- | --- | --- |
| Read and check the env file | Yes, with `.env` | The "no development secret" rule has to be skipped for the laptop target. So does `chmod 600`. |
| Check out at a ref, then re-exec | No | A laptop runs its own working tree. |
| Check out the applications | Yes | `checkout-apps.sh` leaves a changed checkout alone. The deploy refuses one. That refusal stays PRE/PRO only. Both read the folders and remotes from `apps.ts` already. |
| Render, then apply the rules | Partly | The staging rules compare against the laptop configuration, so they do not apply to it. The rules that hold everywhere (issuer, ports) can. |
| Build, or pull by digest | Build | PRE and PRO pull. One switch. |
| `up` | Yes | Without `--force-recreate`. The bind mounts are live. |
| Migrate and seed | Yes, already | The same `migrateAndSeed`. A laptop prints the seed password. PRO has no seed: real accounts are never seeded. |
| Smoke checks from `apps.ts` | Yes, already | The address and the CA. A laptop goes through `127.0.0.1:8080` and trusts `proxy/data/ca/root.crt`. The host goes through its proxy with `--resolve`. One parameter. |

What stays laptop-only lives in `compose.yaml` and `compose.apps.yaml`, not in code: bind mounts
and dev servers for live reload, Mailpit, the Mock Identity Source, and Caddy's local authority. A
laptop also runs the composition's three applications, never the two outside it (ADR-0026). Node
24 is a laptop requirement under PR #424, so the built-ins-only rule costs a laptop nothing.

## What flips the verdict

| Unknown | Answer | What wins | What it flips |
| --- | --- | --- | --- |
| **Where PRE and PRO run** | The shared staging host | Compose with deploy.ts, the forced command, and the env file | Nothing. Kamal is out: its proxy runs on ports 80 and 443, and it connects as root by default. |
| | A dedicated host of ours | Compose with deploy.ts. Ansible for the host's first setup and its backup jobs. | Constraint 3 falls. sops with age beats the lone env file. |
| | A cloud provider | Compose with deploy.ts on a VM. A managed PostgreSQL if one is allowed. | The backup row becomes the provider's, but the restore test stays ours. Secrets move to the provider's manager. Terraform has something to provision. |
| **Who operates and who is on call** | The three of us, with nobody on call | Fewest tools: Compose, announced windows, no k3s | Nothing. |
| | An operations team with its own platform (Ansible, Kubernetes) | Their platform | `rules.ts`, `env.ts` and the smoke checks survive as a check before and after the deploy. deploy.ts's orchestration goes. |
| **Whether applications may publish images from their CI** | No, or not asked | Our CI builds from their checkout into our registry | Nothing. This is the verdict. |
| | Yes | Still ours, unless they want to own the build | Their CI builds and our host pulls. That is five workflows to keep green instead of one. |
| | No registry at all | Recorded commits, built on the host | Promotion becomes "same source", not "same bytes". |
| **What PRO contains** (not in the brief, and it decides the most) | The Broker alone. The applications keep their own production hosts (ADR-0009, ADR-0012). | Compose with deploy.ts for Keycloak, its PostgreSQL and Caddy | Question 1 shrinks to the Broker's image. The production-image and mail rows apply to Keycloak alone. |
| | The whole composition | This note as written | Nothing. |

## Prerequisites for PRO outside this note

- **Existing accounts.** ADR-0024's one decision, and `issue #351`'s procedure, come before
  production.
- **What PRO contains.** See the last rows above. ADR-0009 also says the composition "has to meet
  standards it does not meet yet" before it is how anything is deployed.
- **Pin currency.** ADR-0017 says a deployment "owes currency as well as parity", so the mirrored
  pins need a rule of their own for PRO.
- **ADR-0023's "When to revisit"** fires on every condition: real people's data, real mail, and
  people outside the team. Data protection duties for real people's data are not researched here.
- **Realm changes without a reset.** See section 4. It decides whether the realm in `broker/realm/`
  can stay the source of truth once it holds real Persons.
- **Production identity-provider clients and DNS**, set once by hand, as on staging.

[^kc-update]: https://www.keycloak.org/server/update-compatibility and https://www.keycloak.org/docs/latest/upgrading/ (26.8.2): "Rolling updates of patch releases are supported"; exit code 3, "Rolling Update is not possible. The deployment must be shut down before applying the new configuration"; "A recreate update is not compatible with zero-downtime and requires downtime to be applied."
[^gh-redact]: https://docs.github.com/en/actions/concepts/security/secrets: "this redaction is not guaranteed", and "the runner can only redact secrets used within the current job."
[^ans-nolog]: https://docs.ansible.com/ansible/latest/reference_appendices/faq.html: `no_log` "does not prevent data from being shown when debugging Ansible itself"; "Starting with `ansible-core` 2.22, Ansible also masks individual secret values in its output."
[^ghcr-publish]: https://docs.github.com/en/actions/publishing-packages/publishing-docker-images
[^ghcr-vis]: https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry: "When you first publish a package, the default visibility is private." A linked package inherits the repository's access permissions "but not the visibility": https://docs.github.com/en/packages/learn-github-packages/configuring-a-packages-access-control-and-visibility
[^ghcr-token]: https://docs.github.com/en/packages/managing-github-packages-using-github-actions-workflows/publishing-and-installing-a-package-with-github-actions: "The token's permissions are limited to the repository that contains your workflow."
[^compose-image]: https://docs.docker.com/reference/compose-file/container-spec/: `[<registry>/][<project>/]<image>[:<tag>|@<digest>]`.
[^ghcr-digest]: https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry: `docker pull ghcr.io/NAMESPACE/IMAGE_NAME@sha256:…`.
[^compose-up]: https://docs.docker.com/reference/cli/docker/compose/up/: "picks up the changes by stopping and recreating the containers (preserving mounted volumes)."
[^compose-prod]: https://docs.docker.com/compose/how-tos/production/: `docker compose up --no-deps -d web` "stops, destroys, and recreates just the `web` service."
[^compose-deploy]: https://docs.docker.com/reference/compose-file/deploy/: `update_config` is "Useful for configuring rolling updates"; order "`stop-first` (old task is stopped before starting new one)". No page read says `docker compose` applies it on one host.
[^caddy]: https://caddyserver.com/docs/caddyfile/directives/reverse_proxy: load balancing across upstreams, "Active health checks perform health checking in the background on a timer", and `lb_try_duration` for a host that is down.
[^kamal-reg]: https://kamal-deploy.org/docs/configuration/docker-registry/: "The default registry is Docker Hub"; "If the registry server starts with `localhost`, Kamal will start a local Docker registry on that port."
[^kamal-proxy]: https://kamal-deploy.org/docs/installation/ and https://kamal-deploy.org/docs/configuration/proxy/: "It runs on ports 80 and 443"; traffic moves "once it is responding with `200 OK` to `GET /up`", then Kamal stops the old container.
[^kamal-acc]: https://kamal-deploy.org/docs/configuration/accessories/: "they are not updated when you deploy, and they do not have zero-downtime deployments."
[^kamal-cfg]: https://kamal-deploy.org/docs/configuration/overview/ and https://kamal-deploy.org/docs/configuration/proxy/: proxy options "are not shared when multiple applications run on the same proxy." Docs version 2.12.0.
[^kamal-ssh]: https://kamal-deploy.org/docs/configuration/ssh/: "By default, it will attempt to connect to the root user on port 22."
[^kamal-secrets]: https://kamal-deploy.org/docs/commands/secrets/: adapters `1password`, `lastpass`, `bitwarden`, `bitwarden-sm`, `aws_secrets_manager`, `doppler`, `gcp`, `passbolt`.
[^ans-compose]: https://docs.ansible.com/ansible/latest/collections/community/docker/docker_compose_v2_module.html (community.docker 5.4.1).
[^k3s]: https://docs.k3s.io/ and https://docs.k3s.io/networking/networking-services: "Traefik is deployed by default when starting the server."
[^k3s-req]: https://docs.k3s.io/installation/requirements
[^k8s]: https://kubernetes.io/docs/concepts/workloads/controllers/deployment/#strategy
[^kompose]: https://kompose.io/: "Our conversions are not always 1-1 from Docker Compose to Kubernetes."
[^localpath]: https://github.com/rancher/local-path-provisioner. The k3s storage page, https://docs.k3s.io/storage, came back empty when fetched.
[^compose-secrets]: https://docs.docker.com/compose/how-tos/use-secrets/: "Secrets are mounted as a file in `/run/secrets/<secret_name>` inside the container."
[^sops]: https://getsops.io/docs/usage/advanced/: `exec-env` and `exec-file` "ensure that the decrypted contents are available only to this process and never written to disk." Backends: https://getsops.io/docs/
[^kc-cache]: https://www.keycloak.org/server/caching: "caches use the `jdbc-ping` stack", which "uses the configured database to track nodes joining the cluster."
[^pg-dump]: https://www.postgresql.org/docs/current/backup-dump.html: "pg_dump does not block other operations"; "it does not dump information about roles or tablespaces."
[^pg-pitr]: https://www.postgresql.org/docs/current/continuous-archiving.html: "this method can only support restoration of an entire database cluster"; "set up and test your procedure for archiving WAL files before you take your first base backup."
[^kc-export]: https://www.keycloak.org/server/importExport: "Exported data does not include user and admin events, persisted sessions, workflow state or revoked tokens."
[^dj-mig]: https://docs.djangoproject.com/en/stable/topics/migrations/ and https://docs.djangoproject.com/en/stable/ref/migration-operations/: "If `reverse_code` is `None` (the default), the `RunPython` operation is irreversible."
[^kc-upgrade]: https://www.keycloak.org/docs/latest/upgrading/: "Back up the database"; "Keycloak does not support rolling back the database changes"; "the database is automatically migrated when you start the new installation for the first time."
[^kc-import]: https://www.keycloak.org/server/importExport: "If a realm already exists in the server, the import operation is skipped"; "`--override` … is set to `true` so that realms are always overridden."
[^google-mail]: https://support.google.com/a/answer/81126 (effective 1 February 2024).
[^kc-proxy]: https://www.keycloak.org/server/reverseproxy: "You should not proxy port `9000`"; `/admin/` exposed "Only internally".
