<!-- Research note, not a decision. Read against compose-spec/compose-spec at 6b3a2a9 (17 November
     2026), compose-spec/compose-go at v2.14.0 (the version Compose v5.5.0 pins) and its `main` at
     52f714c, docker/compose at v5.5.0, and measured with the `docker compose` binary on this
     machine on 2 December 2026, against the three application compose files under `apps/`. -->

# Neither alternative to the duplicated compose file needs an upstream pull request

**Verdict.** `include:` for the applications' own compose files needs no pull request in any
repository we do not own: `include: path:` takes a **list**, the files after the first are overrides
merged into the included model before it is imported, and `services.<name>: !reset null` in one of
them **deletes** a service. All three real application files were included in place, their colliding
`db`, `redis` and `mailpit` deleted by one patch file each in this repository, `depends_on` pointed
at the composition's own shared trio — exit 0. What that does not buy is a rename: the services
keep the applications' names, so the namespace stays first-come.

`extends:` costs about six lines a service, not a re-declaration. Its prices: `configs` and
`secrets` must be re-declared too and their **content** comes from our file; `profiles` and
`container_name` are copied; and a required `${X:?}` anywhere in the referenced file fails the load
even when that application's own `.env` answers it. `depends_on` targets need **not** exist under
our names — `!reset` and `!override` reach the extends base. Paths resolve against each file's own
directory, under `extends:` as much as under `include:`.

No drift instrument exists to stand a check on: no diff, no compare, no canonical serialisation
defined in the specification, no maintained third-party differ. `config --hash` is not keyed on the
service name, and is unusable for being all-or-nothing instead.

The `include:` fusing is nobody's bug. It is the deliberate answer to docker/compose #13212, shipped
in Compose v5.0.0, and the specification text promising a warning has gone a year uncorrected. The
one namespacing proposal was closed not planned in June 2025 and nothing has replaced it.

**Read on only if** you are choosing between `extends:`, `include:` and the duplication for
`compose.apps.yaml`, or building the drift check `issue #98` lists.

## What `extends:` carries

### The merge is the ordinary one

`override.ExtendService` is `MergeYaml(base, local, "services.x")` — the same rules as a stacked
`-f`, not a second set. Measured on a scratch base with every shape in it:

- **Scalars**: ours wins. `command` and `entrypoint` are replaced whole, as scalars.
- **Maps** merge per key. `healthcheck` is a map, so declaring `test` inherits the base's `interval`
  and `retries`. `environment` and `labels` likewise.
- **Lists** append, base first, deduplicated by key. `volumes` is keyed on the **target**, so
  `mydata:/var/lib/postgresql/data` replaced the base's `pgdata` at that target and the base's other
  mount survived. `ports` is keyed on `{ip, target, published, protocol}`, so publishing
  `15432:5432` **adds** a second publish and leaves the application's `5432:5432` in place.
  `cap_add` and `dns` plain-append.

So dropping an application's published ports takes `ports: !reset []`, and dropping its `.:/app`
source bind takes `volumes: !override`.

### Five hard errors before it loads

Each top-level resource the base references must be declared in the extending file, and each
missing one is its own fatal error, reported one at a time: `networks`, then `depends_on`, then
`volumes`, then `configs`, then `secrets`. The spec's Restrictions section
(`05-services.md`) says Compose imports none of them and the author is responsible — which is
accurate and reads as milder than it is.

The local declaration's **content** is ours, not the application's: with the base mounting a secret
`dbpass` the output resolved `secrets.dbpass.file` to our file. A secret or config an application
defines by file content is not carried, only its name.

`depends_on` **is** copied — the spec says the referenced *resources* are not imported, not that the
attribute is dropped. `volumes_from` and `network_mode: "service:x"` behave the same way, reported
as `service "mine" depends on undefined service "db"`. The old prohibition on extending a service
that references others was removed deliberately: compose-spec #554, closed completed 21 January
2025.

### Two attributes that are copied and should not be

**`profiles`.** A base behind `profiles: [heavy]` makes the extending service vanish from `config`,
exit 0, no word — in the same file or across files. `15-profiles.md` promises an error for exactly
this ("References to other services … by `extends` … do not automatically enable a component …
Instead Compose returns an error"). `profiles: !reset []` is the fix, and nothing tells you that you
need it.

**`container_name`.** Copied, which undoes the rename at the container level and collides between
two applications that both set one.

### `!reset` and `!override` reach the base

`loadExtendsBase` clones the base and runs the including file's recorded paths over it
(`loader/extends.go`, `post.Apply` before `override.ExtendService`). Measured together in one
service: `profiles: !reset []`, `ports: !reset []`, `volumes: !override [...]` and
`depends_on: !override {...}` all took effect. This is what makes `depends_on` cheap — the targets
need not exist under our names.

### Paths resolve per file, along the whole chain

Relative `build.context`, bind sources and `env_file` in the referenced file resolve against **that
file's** directory: `loadExtendsBase` sets `ResolvePaths = false` and then calls
`paths.ResolveRelativePaths(source, relworkingdir, …)` itself. Across a three-file chain, each
file's paths resolved against its own directory. `include:` has no advantage here.

`extends.file` itself is relative to the **project directory**, not to the file carrying it:
`-f main.yaml -f sub/over.yaml` with `file: ../app/compose.yaml` looked in `<projectdir>/../app`.
Moot for `compose.apps.yaml`, which sits beside `compose.yaml` at the root.

### The referenced file loads on its own terms, and badly

`loadExtendsBase` sets `SkipInclude`, `SkipExtends`, `SkipValidation`, `SkipConsistencyCheck`,
`SkipNormalization` and `SkipDefaultValues` (`loader/extends.go:225-231` at v2.14.0). Consequences,
all measured against a referenced file broken in one place at a time:

- **Tolerated**, exit 0: a missing `env_file` on another service, an unknown attribute on another
  service, another service's broken `extends`, a missing `build.context`, and the file's own
  `include:` pointing at a file that does not exist.
- **Fatal**: a YAML parse error, a file with no `services` section, and — the sharp one —
  **interpolation**. A required `${PG_TAG:?…}` anywhere in the referenced file fails the whole load,
  and the application's own `.env` cannot satisfy it. The same file loads clean under `include:`,
  which reads that `.env`. An application that adds one required variable, in a service we never
  touch, breaks the composition.
- The referenced file's `.env` is not read at all and interpolation uses **our** environment:
  `${PG_TAG:-16}` resolved to 16 where the application's `.env` says 15. The service's own
  `env_file:` **is** read, from the referenced file's directory.
- The referenced file's own `include:` is skipped, so a service it holds only through an include is
  reported `service "worker" not found in …`. docker/compose #13606 is filed as this and was closed
  as fixed; what was actually fixed is the order **within one file** — `loader/loader.go`'s `expand`
  now merges includes before resolving extends (compose-go `65af4e5`, 6 March 2026), so a local
  service may extend one the *including* file pulled in. Measured still skipped on v5.5.0.
- The referenced file's own `extends:` **is** honoured, transitively across a third file. Cycles are
  detected and printed as a chain.

### What it costs on the real files

The composition's four OpenRed services, written as `extends` blocks against
`apps/openred/compose.yaml`: exit 0, `build.context` resolving to `apps/openred` and to
`apps/openred/local_dev/postgis-h3` with nothing said about either. Each service needed its
`extends` block, `ports: !reset []`, `volumes: !override`, `depends_on: !override`, and the
environment keys `compose.apps.yaml` already writes. Everything else — image tag, build context,
command, healthcheck, the environment defaults — came from the application's file, which is exactly
the set that drifts.

One new coupling: `docker compose config` on the composition would then fail outright before
`scripts/checkout-apps.sh` has run, where today it succeeds. CI does not run it, so this is a
local-development cost only.

## An include override file deletes a colliding service

`include[].path` is a list. The first file is the main one and sets the project directory; the rest
are overrides, merged into the included model **before** `importResource` folds it into ours. A
`!reset` or `!override` written there therefore reaches the included resources, and
`services.<name>: !reset null` removes a service outright. This is the pattern the maintainer points
at in docker/compose #11404, and the only thing undocumented about it is the whole-service reset:
`13-merge.md`'s "Reset value" section only illustrates attributes.

Measured on all three checked-out application files at once, one patch file per application in this
repository: `db`, `redis`, `mailpit`, `citsci-db`, `citsci-redis` and `citsci-mailpit` deleted;
`depends_on` on the survivors `!override`-ed onto a `db`, `redis` and `mailpit` the composition
declares itself; published ports reset. `config --services` returned `api citsci-api
citsci-scheduler citsci-worker db mailpit redis web worker worker-emails`, exit 0. No line in
anybody else's repository.

What it does not do:

- **It cannot rename.** The services keep the applications' names, so `ps` shows a bare `api`, `web`
  and `worker`, and the next application declaring `web` fuses with gdalface's.
- The 29 November note's finding stands for a reset written in the **including** file rather than in
  the include's own path list: that one still cannot replace or remove an included resource.
- Injecting `profiles:` into an included service does deactivate it, but anything that `depends_on`
  it then fails. Usable on a leaf only.
- A whole-service `!reset null` also works in a plain stacked `-f` override.
- An application's top-level volume left behind by a deleted service needs no reset: `config` prunes
  an unused one.

## What a drift check can stand on

Nothing has appeared since 29 November, and the gaps are wider than that note recorded.

**No comparison surface.** The whole `config` flag set on v5.5.0 is what `--help` lists; `alpha` has
`generate`, `publish` and `viz` and no comparison. `--dry-run` on `config` compares nothing.
`--lock-image-digests` implies `--resolve-image-digests`, needs the registry, and emits an override
file of images with digests. `publish` refuses outright: `cannot publish compose file with local
includes`, so it is not a way to learn a project's file set either.

**`config --hash` is not name-keyed.** `types.ServiceConfig.Name` carries `json:"-"` (compose-go
v2.14.0, `types/types.go:33`) and `ServiceHash` marshals the struct to JSON, so two identically
configured services under different names hash identically — measured. It is still unusable here,
for a different reason: it zeroes only `build`, `pull_policy`, `scale`, `deploy.replicas`,
`depends_on` and `profiles` (`pkg/compose/hash.go` at v5.5.0), and it is all-or-nothing. Every
divergence the composition takes on purpose makes it differ, with nothing to say about what
differed.

**No canonical serialisation is defined anywhere.** "Canonical format" is the CLI's own phrase for
`config`'s output. The specification uses "canonical" only of a short-syntax attribute expanded to
its object form, and of `compose.yaml` being preferred over `compose.yml`. The only definition is
compose-go's `types` structs plus `loader/normalize.go` and `loader/omitEmpty.go` — a library's
marshalling, which nobody has promised to keep stable.

Two measurements for whoever builds the check: `config --format json` is deterministic (20 runs, one
digest), and `config --services` is not (five distinct orders in 20 runs). `config <service>` does
not filter to that service — it keeps the dependency closure.

**No maintained third-party differ.** The only GitHub project answering the description,
`areeebs/compose-config-diff`, has no stars and was created in November 2026. What is maintained is
generic: `homeport/dyff` for structural YAML diffs and `open-policy-agent/conftest` for Rego over
structured config. Neither knows a compose model, so neither touches the design question — which
attributes count as drift.

compose-go #1007 (open, 24 November 2026) is the one thing to watch: since compose-go #904 the
loader no longer reports the files reached through a nested `include` or `extends.file`, so a
consumer cannot ask Compose which application files fed the model. Irrelevant while the paths are
ours to name; binding if a check ever has to discover them.

## The fusing is intended, and nothing is in flight

It is not a bug being fixed. The silent merge is the answer to docker/compose #13212, "Ability to
inline overrides for included Compose files", closed completed 25 November 2025 — compose-go PR
#835, merge commit `3d3411d`, authored 6 November 2025, in compose-go v2.10.0 and so Compose v5.0.0.
The maintainer's design note in docker/compose #11404 is explicit that an included file is meant to
be adjusted through an override, which is the path-list patch above.

**Namespacing was asked for and declined.** compose-spec #426, "Add option to include separate
compose files under a namespace", proposed exactly a prefix field; it went stale and was closed not
planned on 11 June 2025. #412, proposing `as: project` so an include ran as an isolated unit, was
closed by its own author in 2023. `types.IncludeConfig` still has three fields at v2.14.0 and the
schema's `include` object still sets `additionalProperties: false`. No open compose-spec issue or
pull request proposes a namespace, prefix or rename; the five open spec pull requests on 2 December
2026 are unrelated.

**The specification is the thing that is wrong.** `14-include.md:14-16` still says Compose "displays
a warning if resource names conflict and doesn't try to merge them", a year after the loader stopped
doing either, and `git log` on that file shows no change since. Nobody has filed it.

So the two upstream pull requests would be needed only if a rename were required, and the patch-file
route shows it is not.

## Versions

Measured on Compose v5.5.0 (compose-go v2.14.0) against Docker Engine 29.8.2, which is what
`.github/workflows/ci.yaml` pins.

Dates worth carrying: merge-on-collision under `include:` arrived in Compose v5.0.0 (compose-go
v2.10.0); includes-before-extends within one file in compose-go v2.10.2 — reliably v2.11.0 and so
Compose v5.1.4, because v2.10.2's Go module artifact did not contain the commit its tag showed
(compose-go #868). The newest release read was v5.8.1 (compose-go v2.17.0); `extends` on `main` has
grown a per-load cache and a `jobs` section, and none of the behaviour above has changed.

## Sources

- compose-spec: `05-services.md` (`extends`, Restrictions, Merging service definitions),
  `13-merge.md` (Reset value, Replace value), `14-include.md`, `15-profiles.md`,
  `schema/compose-spec.json`
- compose-go: `loader/extends.go`, `loader/include.go`, `loader/loader.go` (`expand`),
  `override/extends.go`, `paths/extends.go`, `types/types.go`; commits `3d3411d`, `65af4e5`; tags
  v2.10.0, v2.10.2, v2.11.0, v2.14.0, v2.17.0
- docker/compose: `cmd/compose/config.go`, `pkg/compose/hash.go`; `go.mod` at every v5 tag for the
  compose-go pin
- compose-spec issues #412, #426, #554; compose-go issues #868, #904, #1007 and PR #835;
  docker/compose issues #11404, #11544, #12533, #13212, #13356, #13606
- `docker compose config` over scratch projects covering each claim, and over
  `apps/openred/compose.yaml`, `apps/gdalface/docker-compose.local.yml` and
  `apps/citsci-api/compose.yaml` — once as four `extends` blocks, once as three includes with a
  patch file each
