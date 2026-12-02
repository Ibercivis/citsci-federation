<!-- Research note, not a decision. Read against compose-spec/compose-spec at 6b3a2a9 (17 November
     2026), compose-spec/compose-go at v2.14.0 and v2.17.0, docker/compose at v5.5.0, and measured
     with the `docker compose` binary on this machine on 29 November 2026. -->

# `!reset` drops an included file's published port, and a colliding service name fuses two applications without a word

**Verdict.** `issue #98`'s third reason is false from Compose v5.0.0: `ports: !reset []` in the
including file removes an included service's published ports, and so does an `!override` from a
stacked `-f` file. Its second reason is true and worse than stated — two included files that both
declare `db` neither fail nor warn. They merge into one service, the earlier include winning every
scalar. On the three checked-out files the collisions are `db`, `redis` and `mailpit`; `web` and
`api` occur once each and collide with nothing. No first-party rename, prefix or namespace exists:
`include` takes `path`, `project_directory` and `env_file`, and nothing else. Compose ships no
diff of any kind; `config --format json` is the whole machine-readable surface, and `config --hash`
is blind to `build`.

**Read on only if** you are reconsidering `include:` for `compose.apps.yaml`, building the drift
check `issue #98` lists, choosing what `docker compose config` flags a check should run, or moving
the Compose pin in `.github/workflows/ci.yaml`.

## Removing a field from an included file

`!reset` and `!override` are recorded as paths while the YAML is decoded, and applied by deleting
the matching key from a target afterwards (compose-go `loader/reset.go`). `loader/include.go`
hands that processor to `importResource`, which on a name collision calls
`processor.Apply(map[string]any{key: {name: included}})` and only then
`override.MergeYaml(included, local, …)`. Two consequences, both measured:

- The including file's recorded paths are deleted from the **included** resource. `ports: !reset
  []` under a service the including file otherwise says nothing about left both included services
  with no published port.
- The including file is the override, not the base: `MergeYaml(e, o)` returns `o` for a scalar.

A stacked override file reaches an included resource the same way, through `processor.Apply(dict)`
after the include is expanded. `-f base-with-include.yaml -f over.yaml` with `ports: !reset []` and
`ports: !override ["9000:8000"]` produced exactly those two results.

**Attribute level only.** `services.db: !override` does **not** replace an included service: the
processor deletes the entry from the throw-away wrapper map `importResource` builds, not from the
resource, so the merge proceeds as usual. Measured — `image` was overridden and the included
`ports`, `environment` and `healthcheck` all survived.

Versions. `!reset` arrived in compose-go v1.13.5 (as `loader/null.go`, 30 March 2023), `!override`
in v2.0.0 (26 January 2024), which the spec badges as Compose v2.24.4. Reaching an **included**
resource in the same file is newer: compose-go commit `3d3411d`, 6 November 2025, first in
compose-go v2.10.0 and so in Compose v5.0.0. It replaced `return fmt.Errorf("%s.%s conflicts with
imported resource")` with the merge above, and flipped its own test from `assert.ErrorContains` to
asserting the merged service.

## Service-name collisions under `include:`

No namespacing exists. `types.IncludeConfig` has three fields, and the schema's `include` object
sets `additionalProperties: false`.

What the loader does on a collision contradicts the spec. `14-include.md` says Compose "displays a
warning if resource names conflict and doesn't try to merge them" and that `include` is "evaluated
after the Compose file(s) … have been parsed and merged". Neither holds: `importResource` merges,
prints nothing, and `ApplyInclude` runs per file, against that file's own model, before it is
merged into the accumulated one.

One file including all three applications' compose files exits 0 in silence and produces a
chimera. `db` came out with OpenRed's `build.context` **and** LostAtNight's `image: postgres:16` —
compose would build OpenRed's PostGIS-plus-h3 and tag the result `postgres:16` — carrying
LostAtNight's database name, user and healthcheck, with one `pgdata` volume for both. `mailpit`
published 8025 and 8026 at once, because `ports` is unique on `{ip, target, published, protocol}`
and two host ports onto one container port violate nothing.

`apps/citsci-api/compose.yaml` collides with neither of the others, and its header says why: every
service carries a `citsci-` prefix *so that* the file can be pulled into another compose with
`include:`.

## `extends:`

It copies the referenced service's own keys under the same merge rules
(`override.ExtendService` is `MergeYaml` at `services.x`) and imports no top-level resource —
extending a service that mounts `static:/static` fails with `refers to undefined volume static`
until the volume is declared locally. `file:` may point anywhere, relative to the main compose file
or absolute, inside the project directory or outside it. `!reset` and `!override` work against the
base, which `loadExtendsBase` clones and passes through `post.Apply` first.

Two things it does not do. The referenced file's own `include:` is ignored —
`extendsOpts.SkipInclude = true` — so a service that file holds only through its include cannot be
extended, and reports `service "api" not found in …`. And the referenced file's `.env` is not read:
`loadExtendsBase` passes a `nil` environment and keeps the parent's interpolation lookup.
`${APP_MARKER:-unset}` resolved to `unset` under `extends` where `include` gave the value from the
application's own `.env`. The service's `env_file:` is still read.

`extends:` is the one first-party mechanism that **renames** — the extending service chooses its own
name. The price is per service: each one needs its own `extends` block, and every top-level
`volumes`, `networks`, `configs` and `secrets` it touches re-declared locally, where the content is
then ours rather than the application's. Its `depends_on` targets do **not** have to exist under our
names — `!override` re-points them, measured in
`2026-12-02-neither-alternative-needs-an-upstream-pull-request.md`.

## Path resolution

Relative `build.context`, `volumes` and `env_file` in an included file resolve against **that
file's** directory, and a `.env` beside it supplies interpolation defaults, beaten by the local
project's `.env` and its environment. Measured on all three checked-out applications, included in
place from `apps/<repo>/`: exit 0, contexts and bind sources under the checkout, the application's
own `.env` feeding its variables.

`include.project_directory` moves that base, for paths and for the default `.env` alike — the
loader looks for `filepath.Join(r.ProjectDirectory, ".env")`. Pointing it at the including
directory made the included `env_file: .env.app` resolve there and the parse fail. `ApplyInclude`
also forces `ResolvePaths = true` on the included model, so an included file's relative paths are
re-based even under `--no-path-resolution`. An included file's top-level `name:` is discarded.

So an application's compose file can be consumed where `scripts/checkout-apps.sh` puts it. This is
not what separates the two mechanisms: `extends:` re-bases a referenced file's relative paths
against that file's directory as well.

## What a drift check can stand on

**No first-party diff.** There is no `compose diff`, and `config --hash` is not one: `ServiceHash`
(`pkg/compose/hash.go`) zeroes `build`, `pull_policy`, `scale`, `deploy.replicas`, `depends_on` and
`profiles` before hashing the typed service, and it cannot see the build at all. The name is *not*
in the hash either, measured in
`2026-12-02-neither-alternative-needs-an-upstream-pull-request.md`. What makes it unusable here is
that it is all-or-nothing. Its real job is the
`com.docker.compose.config-hash` label `up` compares to decide recreation: declared against
running, which is `issue #29`'s shape, not file against file.

`config --format json` is the surface, and it has **two renderers that disagree**. The default
marshals the typed `Project`: it emits `command: null` and `entrypoint: null` for a service that
declares neither, and `cmd/compose/config.go` doubles every `$` in the output, so an interpolated
value holding a `$` comes out as `$$`. `--no-interpolate` marshals the raw model instead — "only
partially resolved", in its own comment — with no null keys, a different top-level key order, and
service filtering silently dropped. Use one of them on both sides.

What a naive comparison would read as drift: `ports` and `volumes` expanded to long form, `command`
to argv, `env_file` inlined into `environment`, bind sources made absolute, `networks: default:
null` added to every service, and top-level `networks` and `volumes` given a `<project>_` prefixed
`name:`. `--no-normalize` drops the last two.

`--services`, `--images`, `--volumes`, `--networks` and `--profiles` print one name per line and
are **not sorted** — Go map order, which varies between runs of the same command. Sort before
comparing. `--images` renders a build-only service as `<project>-<service>`, carrying the project
name into the comparison; read `services.*.image` instead. `--variables` is the cheapest
cross-file instrument: every variable the file interpolates, with required, default and alternate,
and it needs no values. `--environment` prints the whole process environment and is not
publishable.

An application's own file parses alone. All three exit 0 with no `.env` in the checkout and nothing
built — `config` never builds, and an unreachable context is not its business. A missing `env_file`
**is** fatal unless `--no-env-resolution`. A missing `${X:?}` exits 1 and names every missing
variable, not only the first. `--resolve-image-digests` is the only flag that needs the network,
and it rewrites the reference to `docker.io/library/<name>:<tag>@sha256:…`.

`include:` is always expanded and the key deleted from the model; no CLI flag skips it, and the
loader option that does is set only by `publish` and by the `extends` base loader. A check could
not read our declarations and an included file's apart.

## Versions

Measured on Compose v5.5.0 (compose-go v2.14.0) against Docker Engine 29.8.2.
`.github/workflows/ci.yaml` pins v5.5.0 in both jobs, and its floor is higher than this note's:
below 5.5.0 `config --hash` does not resolve a service's `env_file` while container creation does
(docker/compose#14001), which is what `issue #29` reads.

Everything above holds from **Compose v5.0.0** (2 December 2025, compose-go v2.10.0). Below it an
include whose service name the including file also declares fails outright with `services.<name>
conflicts with imported resource`, and no `!reset` reaches it. The runner's own 5.1.3 clears that
line, and not the pin's.

The newest release read was v5.8.1 (27 November 2026, compose-go v2.17.0). `importResource` is
unchanged there but for a `reflect.DeepEqual` short-circuit when one resource arrives twice through
a diamond include, so merge-on-collision is current behaviour and not a window.

## Sources

- compose-spec: `13-merge.md`, `14-include.md`, `05-services.md` (`extends`), `schema/compose-spec.json`
- compose-go: `loader/{include,reset,extends,loader}.go`, `override/{merge,extends}.go`,
  `types/types.go`; commits `a300de9`, `38547bf`, `8f1be26`, `3d3411d`
- docker/compose: `cmd/compose/config.go`, `pkg/compose/hash.go`, `pkg/compose/publish.go`;
  release tags v2.39.0 to v5.8.1 for the compose-go pin in each `go.mod`
- `docker compose config` against `apps/gdalface/docker-compose.local.yml`,
  `apps/citsci-api/compose.yaml`, `apps/openred/compose.yaml`, and against a scratch project
  including all three
