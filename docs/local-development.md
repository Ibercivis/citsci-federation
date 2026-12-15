# Local environments for the Brokered Apps

Every Brokered App gets an environment that runs on a laptop with a sample of data. **One is
built for each application, as it is integrated** — what we run is a composition of applications
(ADR-0009), and an application nobody can start is an application nobody can integrate.

**No local environment takes data from production.** The rule that makes that cheap rather than
virtuous is the same in every one of these applications so far:

> The personal data is in the accounts tables, and almost nowhere else. The domain data carries
> nothing about anybody. So the half of the dataset that should be realistic is exactly the half
> that can be rebuilt from a public source, and the half that would have carried personal data is
> the half that is cheapest to invent. Nothing is copied, so there is nothing to anonymise.

Each environment lives on that application's `federation` branch, in a `LOCAL-DEV.md` at the root
of its repository. This file is the index and holds no instructions of its own.

**This is not the Brokered Composition.** An environment here starts one application on its own, with
ports on localhost, for building and debugging it. The composition starts the Broker and two
applications together behind one proxy, each at a hostname, and is what the crossing is tried in:
`pnpm apps:up`, and [`trying-it-by-hand.md`](trying-it-by-hand.md) is what to click once it is up.
It builds from the same `federation` branches and reuses the Dockerfile and the `seed_local` command
the work below produced.

**For every application outside the composition, this environment is where it is tested** (ADR-0026,
ADR-0030). It
signs in against a Broker started from this repository with `pnpm broker:up`, at the localhost
address `.env` declares for it.

**Mail is caught, never printed.** Every one of these applications requires the address to be
confirmed before a sign-up is finished, as production does — four through allauth's
`ACCOUNT_EMAIL_VERIFICATION = 'mandatory'`, the Observatorio through djoser's
`SEND_ACTIVATION_EMAIL` — so the message has to be read; `mailpit` catches it and shows it in a web
inbox. The inboxes hold 8025, 8026, 8027, 8028 and 8029, one per stack, because the compose files
are meant to come up together.

**An application missing from this list has no local environment**, not an undocumented one.

## What these environments are for, and what not to spend time on

The project's claim is **one Person, several applications, no second sign-in** (ADR-0009). What has
to work in a local environment is therefore signing in, and arriving as the same Person in the
next application without signing in again. Everything else is scenery: it exists so the screens
are not empty while you click through a sign-in.

So, concretely: **a blank map is not a defect and is not worth a minute.** Most of these
applications draw their maps with Mapbox, which needs an access token nobody has locally; every
other screen works without one. Do not hunt for a token, do not take one from a production bundle,
and do not swap the map library. The same goes for anything else that only affects how the domain
data is displayed. The Observatorio is the exception and needs no token, because it draws with
Leaflet over OpenStreetMap.

Build the environment up to the point where you can sign in as a seeded account and read a profile,
say in `LOCAL-DEV.md` what is blank and why, and stop there.

## LostAtNight

- [`Ibercivis/gdalface`](https://github.com/Ibercivis/gdalface) · `federation` · `LOCAL-DEV.md`

Django with templates, PostgreSQL, Redis, GDAL. Additive: `Dockerfile.local`,
`docker-compose.local.yml`, `settings_local.py`, `local_dev/`, one `seed_local` command.

```sh
docker compose -f docker-compose.local.yml up -d --build
docker compose -f docker-compose.local.yml exec web python manage.py migrate
docker compose -f docker-compose.local.yml exec web python manage.py seed_local
```

Public source: real ISS night frames from NASA's public-domain archive, with their published
coordinates, downloaded at seed time. Everything else invented. Mail is caught by `mailpit`
(<http://localhost:8025/>), because email verification is mandatory and a real address typed into a
local form would otherwise reach a real person. Site on <http://localhost:8000/>.

## Geonity

- [`Ibercivis/citsci-api`](https://github.com/Ibercivis/citsci-api) · `federation` · `LOCAL-DEV.md` — API, data
- [`Ibercivis/Geonity`](https://github.com/Ibercivis/Geonity) · `federation` · `LOCAL-DEV.md` — web app, admin panel

Django REST + PostGIS, Redis, a mail catcher, an `rq` worker and a scheduler. Nothing of it
existed: the Dockerfile and the compose file are new, as is the dataset. The two front ends have
**no container recipe at all**: here they are `npm run dev` on the host, and in the Brokered
Composition the same thing with `--host` on a stock Node image. Vite needs no host-check
configuration either: it answers to a `.localhost` hostname as it stands.

```sh
docker compose up -d --build
docker compose exec citsci-api python manage.py seed_local
```

Public source: real GBIF occurrence records under CC0 — species, coordinates and dates as
recorded — from a snapshot committed in `local_dev/`, so seeding never touches the network. The
fetch script keeps an **allow-list** of fields so the observer's name is dropped on download, not
on seeding. Accounts, organization and photographs invented. Four projects, six accounts, sixty
observations.

API on <http://localhost:8000/>, inbox on <http://localhost:8027/>.

This application sends mail from two places — inline from a view, and from the `rq` worker — and
that is what retires the console backend here: its output splits across two containers' logs, and
following only the API's misses half the messages.

Two things to know before starting the front ends: the API sends **no CORS headers**, so both must
go through their dev server's proxy; and the **admin panel** defaults to production when its `.env`
is missing, so write that file before starting it. Maps need a Mapbox token; everything else works
without one.

The **Flutter client** has an Ibercivis sign-in too (`issue #244`), and `LOCAL-DEV.md` in
`Ibercivis/Geonity` says which `--dart-define`s turn it on, how a device reaches the Broker at the
issuer the API expects, and which of those paths have been run. Read
`docs/notes/2026-12-02-a-flutter-lock-names-its-sdk.md` before installing a Flutter SDK for it:
**one release line builds it**, and any other either fails or rewrites the application's
`pubspec.lock`.

**A default that names a production host is not evidence that it reaches production.** From outside
a dead port and a filtered one look the same, and telling them apart took access to the machine. The
case that taught it is a comment in Geonity's `react/vite.config.ts`.

## OpenRed

- [`Ibercivis/OpenRed`](https://github.com/Ibercivis/OpenRed) · `federation` · `LOCAL-DEV.md` — API, data
- [`Ibercivis/openred-react`](https://github.com/Ibercivis/openred-react) · `federation` · `LOCAL-DEV.md` — web app
- [`Ibercivis/openred-flutter`](https://github.com/Ibercivis/openred-flutter) · `federation` · `LOCAL-DEV.md` — mobile app

**Not in the Brokered Composition** (ADR-0030): it left, as Geonity's shape again, so this
environment is the only way to start it on a laptop. On staging, `deploy/compose.openred.yaml` runs
this compose file and serves the React app as a production build.

**Its compose file does not hand the API the Broker's variables yet**, nor the `extra_hosts` line
CitSciSort's entry below explains, so signing in with an Ibercivis account here needs both added
first. The Conformance Suite in its CI (`issue #490`) needs them too. Until then, the sign-in
through the Broker is walked on staging.

Django REST + PostGIS, Redis, **three** `rq` queues and a scheduler. The first one where the
environment had to be **built rather than reused**: there was no Dockerfile and no compose file, so
both are new, along with the database image — see below. The React app has **no container recipe
of its own**: here it is `npm ci && npm start` on the host. It needs no host-check configuration
either, though not for Vite's reason: `react-scripts` 5.0.1 turns webpack's host check on only when `package.json`
carries a `proxy` key, and removing that key is what stopped the dev server pointing at
production.

```sh
docker compose up -d --build          # first build compiles an extension, a few minutes
docker compose exec api python manage.py seed_local
```

API on <http://localhost:8020/>, app on <http://localhost:3010/>. **The ports are deliberately
unusual**: by the third application, a laptop already has the other stacks on 8000, 8010, 5432, 3000
and 3001.

Public sources, two, because the application has two measurement domains: real gamma readings from
**Safecast** (CC0) and real night-sky brightness from **Globe at Night** (CC BY 4.0), both at the
coordinates in Spain where they were really taken, from a snapshot committed in `local_dev/`. EURDEP
and the CSN's REA network were the institutional alternatives and are not usable: EURDEP is behind a
registration, the CSN publishes a web map rather than a dataset.

Four things this one taught that the first two did not:

- **The allow-list has to drop the record's own id, not just the obvious fields.** A Safecast
  measurement id resolves to a page naming whoever submitted it, so the id is a back-reference to a
  person; the snapshot keeps a one-way `ref` instead. Same reasoning retires `device_id` (one
  instrument, therefore one owner) and Globe at Night's `SQMSerial`.
- **An open dataset publishes impossible values, and the fetch script is where to catch them.**
  Globe at Night's 2025 file has sky-brightness readings brighter than daylight and a row at
  latitude 0.0 filed under Spain; seeded unchecked they produced a "brightest sky" above direct
  sunlight.
- **Dropping the device id costs you the ability to tell two contributors apart**, so routes from
  different people in the same area at the same time merge. Cutting a track wherever the step
  between readings implies a speed no vehicle reaches separates them again without knowing who
  either was.
- **Real timestamps, kept in order, give real geometry for free.** Keeping one reading per ~1 km
  cell preserves the shape of each volunteer's drive, so tracks, their distances and their speeds
  are all real rather than arranged.

Before starting the app: `npm install` produces a tree that does not compile, so **use `npm ci`**.
The lock file gained one package with the integration (`issue #30`), written with
`--package-lock-only` so no other version moved; it is not a file to regenerate. The dev server
proxies to the API `setupProxy.js` names, which defaults to the local one and warns on a non-local
target; `master` keeps `package.json`'s proxy to production. Maps need a Mapbox
token; everything else works without one.

The **Flutter client** has an Ibercivis sign-in (`issue #245`), on the same terms as Geonity's: the
same `--dart-define`s, the same SDK line, the same three things before a phone reaches the
Broker. Its `LOCAL-DEV.md` says what differs, above all that `lib/config.dart` is gitignored
with no tracked example, so a fresh clone does not build until somebody writes one, and that an
Android build needs JDK 21 for Gradle and exactly 17 for the app. The sign-in has been run on an
Android 17 phone; iOS has not been built, and its devices talk BLE and need hardware and were not
exercised.

**Four production addresses stay in that front end's own code, where no configuration reaches
them**, so an environment built from this branch is not free of them and cannot be made so from
outside: `setupProxy.js` forwards `/sdgsat_tiles` to `lostatnight.org` and `MapComponent.tsx` names
a tile layer at `map.open-red.es`, both of which a browser with the app open really calls;
`config/api.ts` keeps `api.open-red.es` as the fallback for a build given no `REACT_APP_API_URL`,
which development never reads; and `DevicesPage.tsx` prints it in an example request on screen.
They are read-only, they are that application's to change, and a change belongs on its own branch
(ADR-0009).

One deviation worth knowing about, recorded in the application's `LOCAL-DEV.md`. The database
image is **not** `postgis/postgis`: OpenRed's raw SQL calls a server-side `h3` function for the H3
aggregations and the PDF reports, h3-pg is not in those images, and it could not be added to the
tags tried: they are Debian bullseye, and `apt.postgresql.org` no longer serves that suite, so
`apt-get update` fails inside them before anything can be installed.

**The map's data is served; only its basemap is blank, for the Mapbox reason above.** Both of the
map's data paths answer with seeded rows: `…/h3-aggregation/`, which it calls below zoom 15, and
`…/compact/`, which it calls at zoom 15 and above — for radiation and for light pollution alike.

## CitSciSort

- [`Ibercivis/citscisort`](https://github.com/Ibercivis/citscisort) · `federation` · `LOCAL-DEV.md` — the API and the React app, one repository

Django REST + PostgreSQL, Redis, an `rq` worker and a scheduler, and a mail
catcher. Nothing of it existed: `Dockerfile.local`, `docker-compose.local.yml`
and the dataset are all new. The React app has **no container recipe**: here it
is `npm ci && npm run dev` on the host.

```sh
docker compose -f docker-compose.local.yml up -d --build
docker compose -f docker-compose.local.yml exec api python manage.py migrate
docker compose -f docker-compose.local.yml exec api python manage.py seed_local
```

API on <http://localhost:8030/>, app on <http://localhost:3020/>, inbox on
<http://localhost:8028/>. The fourth stack, so the fourth set of ports.

Public source: real citizen-science literature from **OpenAlex** (metadata CC0)
— titles, abstract texts, years, journals, citation counts and subject areas as
published, from a snapshot committed in `local_dev/`. Accounts, profiles,
classifications and debates invented. Sixty abstracts, five accounts.

**Not in the Brokered Composition** (ADR-0019), and the first entry here that
was the only way to start its application: no `pnpm apps:up`, and no stack in
`compose.apps.yaml`.

**The first application to run the released Conformance Suite in its own CI**
(ADR-0031): `.github/workflows/ibercivis-sign-in.yml` on its `federation`
branch, with its descriptor and `start.sh` under `ibercivis-sign-in/`.
`docker-compose.ibercivis.yml` lays the Broker's settings and its certificate
authority over the local stack, and its `LOCAL-DEV.md` says how. `start.sh`
runs in a compose project of its own, emptied first, so a local stack's
database is never touched; its ports are the local stack's, so one has to
stop.

**The released images are built for amd64 only**, so they do not start on an
Apple Silicon laptop. To check CitSciSort there, run the suite from this
repository against the composition's Broker, which has CitSciSort's client
too: copy the descriptor anywhere under this repository, so that
`#conformance-suite` resolves, and name the copy in `CONFORMANCE_DESCRIPTOR`.

Four things this one taught that the first three did not:

- **An application's `requirements.txt` may be uninstallable anywhere but its
  own server.** This one is a `pip freeze` of a whole working environment, and
  `bluepy` — a Linux Bluetooth library nothing in the application imports —
  fails to build a wheel in a clean `python:3.12-slim-bookworm`. The branch
  gains a `requirements-core.txt` of what the application actually imports, at
  the versions `requirements.txt` already pins, plus a script that refuses a
  divergence. Both CI and the image run that script before installing.
- **A container cannot resolve the Broker's name when the Broker is another
  compose project.** The name answers with the loopback, which inside a
  container is the container: public DNS answers so for
  `broker.localtest.me`. `extra_hosts: ["broker.localtest.me:host-gateway"]`
  on the application's services fixes it; the applications in the composition
  reach the Broker over its own network instead. The Broker is HTTPS, so such
  a container needs the proxy's `proxy/data/ca/bundle.crt` as well, the way
  `compose.apps.yaml` gives it to those two.
- **The bibliography is the personal-data question here, not the observations.**
  The domain data is published literature, so the usual seam does not apply as
  cleanly: the records are public, but the author and affiliation lines name
  real people. The fetch script's allow-list drops every field OpenAlex has
  about a person and the seed invents an author line; the DOI is kept, so the
  real paper is one lookup away.
- **A `post_save` receiver can make a nullable column unusable.** Creating a
  classification with no user raises in that application, although the column
  is nullable and its own account-deletion path sets it to null — that path
  uses `.update()`, which sends no signal. The seed makes its one unattached
  row the same way. Written up in that application's `LOCAL-DEV.md`, which is
  where a defect we found but did not cause belongs.

## Observatorio de la Ciencia Ciudadana

- [`Ibercivis/refactored_platform`](https://github.com/Ibercivis/refactored_platform) · `federation` · `LOCAL-DEV.md` — the website, the API and the admin, one repository

Django with templates + DRF, PostGIS, pgvector, Redis, an `rq` worker and a
mail catcher. Nothing of it existed: `Dockerfile.local`,
`docker-compose.local.yml`, a `local.py` settings module and the dataset are
all new, as is the database image. There is no front end to start separately.

```sh
docker compose -f docker-compose.local.yml up -d --build
docker compose -f docker-compose.local.yml exec web python manage.py migrate
docker compose -f docker-compose.local.yml exec web python manage.py local_media_placeholders
docker compose -f docker-compose.local.yml exec web python manage.py seed_local
```

Site on <http://localhost:8040/>, inbox on <http://localhost:8029/>, database on
5437. The fifth stack, so the fifth set of ports.

Public sources, two: **Wikidata** (CC0) for citizen science projects, for
research institutes and universities in Spain with their real coordinates, and
for six well known platforms; and **Zenodo** for open-access reports, guides
and datasets, with their real titles, abstracts, dates, licences and DOIs.
Accounts, profiles, contact details, community posts, events and news
invented. Forty projects, twenty-four organisations, six platforms, thirty
resources, five accounts.

**The map is not blank here.** This is the first application in this list that
draws with Leaflet over OpenStreetMap tiles instead of Mapbox, so it needs no
access token. What is blank instead is the chat assistant, which answers 503
without `DEEPSEEK_API_KEY` and without the embeddings microservice the server
runs on port 8900 — and a seed therefore leaves a few hundred failed `rq` jobs,
one per saved row.

**The suite had never run anywhere**, and now runs in CI on every pull request
into `federation`, in the local environment's own images: the database needs
PostGIS and pgvector, and `local_dev/db/` builds the only image that carries
both. `issue #325` and
[`refactored_platform#107`](https://github.com/Ibercivis/refactored_platform/pull/107)
are where the first run is recorded, `issue #330` and
[`refactored_platform#114`](https://github.com/Ibercivis/refactored_platform/pull/114)
the workflow. Five things this one taught that the first four did not:

- **A `requirements.txt` can be short of packages the application imports**,
  not just full of ones it does not. Five are missing here, two of them in
  `INSTALLED_APPS`, so Django does not start from a clean clone. They are
  installed on the server, which is why nothing there notices. CitSciSort's
  lesson was the opposite shape — a `pip freeze` holding a library nothing
  imports — so both failure modes are now real.
- **A module-level constructor can make the URLconf unimportable.**
  `projects/forms.py` builds a geopy `Nominatim` at import time, geopy refuses
  an empty user agent, and the setting defaults to the empty string. Nothing to
  do with containers: a clean clone that sets no environment behaves the same
  way.
- **An ignored `media/` directory can be load-bearing.** Three placeholder
  images live only there, every template that renders a card without a picture
  asks easy_thumbnails for one of them, and a missing source raises rather than
  degrading — 23 tests on the first run. Two of the three are in the repository under
  the theme's static files; the third is in no branch at all and is drawn.
- **Empty reCAPTCHA keys close the form rather than opening it.** With no keys
  the widget renders with an empty site key and Google answers
  `invalid-input-response`, so sign-up and contact cannot be submitted.
  Google's published test pair fixes it, and django-recaptcha then raises a
  *system check* about those keys — which stops `manage.py` outright, worker
  included, until it is silenced.
- **A red test can be a stale expectation rather than a defect.** The two that
  fail assert that `/comunidad/` and `/chat/` redirect an anonymous visitor to
  the sign-in page. Both were deliberately opened to anonymous visitors —
  there are anonymous rate limits and an anonymous visit counter to prove it —
  and nobody updated the tests. Which way round to fix it is the
  application's call, so both are marked `@unittest.expectedFailure`: the check
  is green, and whichever side changes has to take the decorator with it,
  because an unexpected success fails the run.

**The Broker's button is shown only where the Broker is configured**, which is
the one way this environment differs from the other four: the other
applications' buttons are always there and fail when unconfigured. Three
settings turn it on, and `LOCAL-DEV.md` on that branch says what else a
container needs to reach a Broker on the same laptop — the name mapped to the
host, as CitSciSort already needed, and the proxy's root certificate, which
`REQUESTS_CA_BUNDLE` is where `python-social-auth` looks for.

Two deviations worth knowing about. The database image is **built**, from
`pgvector`'s rather than PostGIS's: the application needs both extensions, no
published image carries both, and the PostGIS images are still Debian bullseye,
where `apt.postgresql.org` no longer serves the suite, so nothing can be
installed into them — OpenRed hit the same wall from the other side. And
PostgreSQL is 16 as on the server while PostGIS is 3.7 against the server's
3.4, that being the only version the repository offers for bookworm.

## Building one for a new application

The order that worked five times:

1. **Find the seam.** Which tables hold personal data, and which hold domain data. The answer
   decides everything else. It is mostly accounts, emails and profile — but **check rather than
   assume**: OpenRed also keeps every recipient's address in its email-log tables, which a "domain
   only" extract of that database would have carried straight out. Look for the columns that point
   at a user, and for anything the application stores *about* having contacted somebody.
2. **Find the public source for the domain half**, and verify it answers without a key before
   building on it. Download it with a script that writes a **committed snapshot**, so the seed
   command never touches the network, and filter it by **allow-list** with an assertion, so fields
   naming people are dropped on download.
3. **Invent the other half** — accounts on the reserved `.invalid` domain, with verified email rows
   so they can sign in, and whatever tokens the API authenticates with.
4. **Cover the shapes that behave differently**, not just the happy one: an empty published object,
   a draft, an anonymous contribution, each answer or field type a screen renders.
5. **Guard the command**: refuse `DEBUG=False`, refuse a database holding accounts it did not
   create, and make `--reset` undo exactly what it made.
6. **Verify by running**: `down -v`, up from nothing, seed, then open the screens.
7. **Write `LOCAL-DEV.md`** on that application's `federation` branch, recording the defects found
   on the way — they reproduce without the tooling and are not yours to fix — and add three lines
   here.

Everything these seven steps write lands in somebody else's repository, so it is named in that
application's words and not in ours — `docs/agents/external-repos.md`, *Vocabulary*, says what that
rules out and what to call things instead.

Weaknesses found while reading the code go to `docs/private/security-findings.md` in the turn they
are found, and to nothing public.
