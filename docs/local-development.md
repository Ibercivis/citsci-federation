# Local environments for the Brokered Apps

Every Brokered App gets an environment that runs on a laptop with a sample of data. **We build one
for each application while we integrate that application.** What we run is a composition of
applications (ADR-0009), and nobody can integrate an application that nobody can start.

**No local environment takes data from production.** In every one of these applications so far,
the same pattern makes this rule cheap to follow, not a cost that we accept on principle:

> The personal data is in the accounts tables, and almost nowhere else. The domain data contains
> nothing about any person. So the half of the dataset that should be realistic is exactly the half
> that we can rebuild from a public source. The half that would contain personal data is the half
> that is cheapest to invent. Nothing is copied, so there is nothing to anonymise.

Each environment is on the `federation` branch of its application, in a `LOCAL-DEV.md` at the root
of its repository. This file is the index and contains no instructions of its own.

**This is not the Brokered Composition.** An environment here starts one application alone, with
ports on localhost, so that you can build and debug that application. The composition starts the
Broker and two applications together behind one proxy, each at its own hostname. The crossing is
tried in the composition: start it with `pnpm apps:up`, and when it is up, follow
[`trying-it-by-hand.md`](trying-it-by-hand.md) for what to click. The composition builds from the
same `federation` branches. It reuses the Dockerfile and the `seed_local` command that the work
below produced.

**Every application outside the composition is tested in this environment** (ADR-0009).
The application signs in against a Broker that `pnpm broker:up` starts from this repository. The
application signs in from the localhost address that `.env` declares for it, because the Broker
registers the application at that address.

**Mail goes to a mail catcher, and nothing prints it.** Every one of these applications requires a
confirmed email address before a sign-up is finished, as production does. Four applications do this
with allauth's `ACCOUNT_EMAIL_VERIFICATION = 'mandatory'`. The Observatorio does it with djoser's
`SEND_ACTIVATION_EMAIL`. So somebody has to read the message, and `mailpit` catches it and shows it
in a web inbox. The inboxes use ports 8025, 8026, 8027, 8028 and 8029, one for each stack, because
the compose files are designed to run at the same time.

**An application missing from this list has no local environment**, not an undocumented one.

## What these environments are for, and what not to spend time on

The claim of the project is **one Person, several applications, no second sign-in** (ADR-0009). So
in a local environment, two things must work: signing in, and then opening the next application as
the same Person without signing in again. Everything else is only there so that the screens are not
empty while you click through a sign-in.

**A blank map is not a defect, and it is not worth a minute of work.** Most of these applications
draw their maps with Mapbox. Mapbox needs an access token, and nobody has one locally. Every other
screen works without a token. Do not search for a token, do not take one from a production bundle,
and do not replace the map library. The same applies to anything else that only changes how the
domain data is displayed. The Observatorio is the exception and needs no token, because it draws
its maps with Leaflet over OpenStreetMap.

Build the environment until you can sign in as a seeded account and read a profile. Then write in
`LOCAL-DEV.md` what is blank and why, and stop.

## LostAtNight

- [`Ibercivis/gdalface`](https://github.com/Ibercivis/gdalface) · `federation` · `LOCAL-DEV.md`

Django with templates, PostgreSQL, Redis, GDAL. The environment only adds files: `Dockerfile.local`,
`docker-compose.local.yml`, `settings_local.py`, `local_dev/`, and one `seed_local` command.

```sh
docker compose -f docker-compose.local.yml up -d --build
docker compose -f docker-compose.local.yml exec web python manage.py migrate
docker compose -f docker-compose.local.yml exec web python manage.py seed_local
```

Public source: real ISS night frames from NASA's public-domain archive, with their published
coordinates. The seed downloads them. Everything else is invented. `mailpit` catches the mail
(<http://localhost:8025/>) for two reasons. Email verification is mandatory, and without `mailpit`,
the application would send mail to the real person who owns an address typed into a local form. The
site is on <http://localhost:8000/>.

## Geonity

- [`Ibercivis/citsci-api`](https://github.com/Ibercivis/citsci-api) · `federation` · `LOCAL-DEV.md` — API, data
- [`Ibercivis/Geonity`](https://github.com/Ibercivis/Geonity) · `federation` · `LOCAL-DEV.md` — web app, admin panel

Django REST + PostGIS, Redis, a mail catcher, an `rq` worker and a scheduler. None of this existed
before: the Dockerfile, the compose file and the dataset are new. The two front ends have **no
container recipe at all**. Here, they run with `npm run dev` on the host. In the Brokered
Composition, they run the same command with `--host` on the unmodified `node` image from Docker Hub.
Vite needs no host-check configuration either: without changes, it accepts requests to a
`.localhost` hostname.

```sh
docker compose up -d --build
docker compose exec citsci-api python manage.py seed_local
```

Public source: real GBIF occurrence records under CC0, with species, coordinates and dates as
recorded. They come from a snapshot committed in `local_dev/`, so seeding never uses the network.
The fetch script keeps an **allow-list** of fields, so the script drops the observer's name at
download, not at seeding. Accounts, the organization and photographs are invented. The dataset has
four projects, six accounts and sixty observations.

API on <http://localhost:8000/>, inbox on <http://localhost:8027/>.

This application sends mail from two places: inline from a view, and from the `rq` worker. That is
why this environment does not use the console backend. With the console backend, the output is
split across the logs of two containers, and if you follow only the API's log, you miss half the
messages.

Know two things before you start the front ends. First, the API sends **no CORS headers**, so both
front ends must go through the proxy of their dev server. Second, the **admin panel** uses
production by default when its `.env` is missing, so write that file before you start the panel.
Maps need a Mapbox token, and everything else works without one.

The **Flutter client** also has an Ibercivis sign-in (`issue #244`). `LOCAL-DEV.md` in
`Ibercivis/Geonity` lists which `--dart-define`s turn it on, and how a device connects to the Broker
at the issuer that the API expects. It also lists which of those paths somebody has run. Read
`docs/notes/2026-12-02-a-flutter-lock-names-its-sdk.md` before you install a Flutter SDK for this
client: **only one series of Flutter versions builds it**. A version from any other series either
fails or rewrites the application's `pubspec.lock`.

**A default that names a production host does not prove that it connects to production.** From
outside, a dead port and a filtered port look the same, and we needed access to the machine to tell
them apart. A comment in Geonity's `react/vite.config.ts` describes the case that taught us this.

## OpenRed

- [`Ibercivis/OpenRed`](https://github.com/Ibercivis/OpenRed) · `federation` · `LOCAL-DEV.md` — API, data
- [`Ibercivis/openred-react`](https://github.com/Ibercivis/openred-react) · `federation` · `LOCAL-DEV.md` — web app
- [`Ibercivis/openred-flutter`](https://github.com/Ibercivis/openred-flutter) · `federation` · `LOCAL-DEV.md` — mobile app

**Not in the Brokered Composition** (ADR-0009): OpenRed left the composition because it is
Geonity's shape again. So this environment is the only way to start it on a laptop. On staging,
`deploy/compose.openred.yaml` runs this compose file and serves the React app as a production build.

**To sign in with an Ibercivis account here**, lay `compose.ibercivis.yaml` over the API's compose
file, with the composition's Broker running. That overlay gives the API the Broker's settings, the
`extra_hosts` line and the proxy's certificate authority, as CitSciSort's entry below explains. The
API's `LOCAL-DEV.md` gives the command.

**It runs the released Conformance Suite in its own CI** (ADR-0029), in
`.github/workflows/ibercivis-sign-in.yml` on the API's `federation` branch. The descriptor and
`start.sh` are under `test/conformance-test/`. This is the first application whose suite run needs
two repositories, and it taught four things that CitSciSort did not:

- **The workflow is in the API's repository, and it checks out the web app's `federation` beside
  it.** The API's repository has the compose stack, the seed and the CI. So a pull request into
  `openred-react` alone does not run the suite: the suite runs on the next push or pull request to
  the API's `federation`. When a change needs both repositories, merge first the half that works
  with the current `federation` of the other. Example: if the web app gets a page that the
  descriptor will open, merge the web app first. If the web app will hide a button that the
  descriptor presses, merge the new descriptor first.
- **With the switch open, the suite signs in at `/login?ibercivis`.** `/login` then hides the Ibercivis
  button, and the suite presses that button in both states. This address shows the same page
  with the button. The registration check of the existing-accounts part is declared absent until
  OpenRed's web app offers its own registration again (`issue #537`).
- **A full page load of a page behind the sign-in can lose the page.** In OpenRed's web app,
  `page.goto("/profile")` by a signed-in Person ends on the map. The app sends the page to `/login`
  before it has read the stored sign-in, and `/login` then sends the Person to `/`. So the
  descriptor opens the profile from the avatar menu, as a Person does.
- **`pressSignOut` waits for the application's page to load again.** `signOutAt` returns when
  the browser is back at the application, before that page has loaded. The next check then opens
  `/login`, and while the dev server is still serving `/`, the browser never sends that request.
  OpenRed's descriptor waits up to 15 seconds for the `load` event.

Django REST + PostGIS, Redis, **three** `rq` queues and a scheduler. This was the first application
where the environment had to be **built instead of reused**. There was no Dockerfile and no compose
file, so both are new, and so is the database image (see below). The React app has **no container
recipe of its own**: here, it runs with `npm ci && npm start` on the host. It needs no host-check
configuration either, but for a different reason than Vite. `react-scripts` 5.0.1 turns on
webpack's host check only when `package.json` has a `proxy` key. Removing that key is the change
that stopped the dev server from proxying to production.

```sh
docker compose up -d --build          # first build compiles an extension, a few minutes
docker compose exec api python manage.py seed_local
```

API on <http://localhost:8020/>, app on <http://localhost:3010/>. **The ports are unusual on
purpose**: by the third application, a laptop already runs the other stacks on ports 8000, 8010,
5432, 3000 and 3001.

Public sources: two, because the application has two measurement domains. One is real gamma
readings from **Safecast** (CC0). The other is real night-sky brightness readings from **Globe at
Night** (CC BY 4.0). Both keep the coordinates in Spain where the readings were really taken, and
both come from a snapshot committed in `local_dev/`. EURDEP and the REA network of the CSN were the
institutional alternatives, and they are not usable. EURDEP requires a registration, and the CSN
publishes a web map, not a dataset.

This application taught four things that the first two did not:

- **The allow-list has to drop the record's own id, not only the obvious fields.** A Safecast
  measurement id resolves to a page that names the person who submitted the measurement. So the id
  is a reference back to a person, and the snapshot keeps a one-way `ref` instead. For the same
  reason, the allow-list drops `device_id` (one instrument means one owner) and Globe at Night's
  `SQMSerial`.
- **An open dataset publishes impossible values, and the fetch script is the place to catch them.**
  Globe at Night's 2025 file has sky-brightness readings brighter than daylight. It also has a row
  at latitude 0.0 filed under Spain. When these values were seeded without a check, they produced a
  "brightest sky" brighter than direct sunlight.
- **If you drop the device id, you can no longer tell two contributors apart**, so routes from
  different people in the same area at the same time merge. The fix is to cut a track wherever the
  step between two readings implies a speed that no vehicle can reach. This separates the routes
  again, without knowing who either person was.
- **Real timestamps, kept in order, give real geometry at no extra cost.** Keeping one reading in
  each cell of ~1 km keeps the shape of each volunteer's drive. So the tracks, their distances and
  their speeds are all real, not arranged.

Before you start the app, know that `npm install` produces a tree that does not compile, so **use
`npm ci`**. The integration (`issue #30`) added one package to the lock file. That change was
written with `--package-lock-only`, so no other version changed. Do not regenerate the lock file.
The dev server proxies to the API that `setupProxy.js` names. By default, that is the local API, and
`setupProxy.js` shows a warning for a target that is not local. `master` keeps the proxy to
production in `package.json`. Maps need a Mapbox token, and everything else works without one.

The **Flutter client** has an Ibercivis sign-in (`issue #245`) that works as Geonity's does, on the
same SDK line. It needs no `--dart-define`: the OpenRed API names the Broker. It needs the same
three things before a phone can connect to the Broker. Its `LOCAL-DEV.md` lists what is different. Most important, `lib/config.dart`
is gitignored and has no tracked example, so a fresh clone does not build until somebody writes one.
Also, an Android build needs JDK 21 for Gradle and exactly JDK 17 for the app. Somebody has run the
sign-in on an Android 17 phone. Nobody has built the app for iOS. The app also talks to the
measuring devices over BLE. That part needs the hardware, and nobody has run it.

**Four production addresses stay in the code of that front end, and no configuration setting can
change them.** So an environment built from this branch still contains them, and nobody can remove
them from outside the application. `setupProxy.js` forwards `/sdgsat_tiles` to `lostatnight.org`.
`MapComponent.tsx` names a tile layer at `map.open-red.es`. A browser with the app open really calls
both of these addresses. `config/api.ts` keeps `api.open-red.es` as the fallback for a build that
gets no `REACT_APP_API_URL`, and development never reads that fallback. `DevicesPage.tsx` shows
`api.open-red.es` on screen, in an example request. These addresses are read-only. Only that
application can decide to change them, and that change belongs on the application's own branch.

One deviation is worth knowing about, and the application's `LOCAL-DEV.md` records it. The database
image is **not** `postgis/postgis`. OpenRed's raw SQL calls a server-side `h3` function for the H3
aggregations and the PDF reports. h3-pg is not in those images, and it could not be added to the
tags that we tried. Those tags are Debian bullseye, and `apt.postgresql.org` no longer serves that
suite. So `apt-get update` fails inside them before anything can be installed.

**The API serves the map's data. Only the basemap is blank, for the Mapbox reason above.** Both data
paths of the map return seeded rows: `…/h3-aggregation/`, which the map calls below zoom 15, and
`…/compact/`, which the map calls at zoom 15 and above. This is true for radiation and for light
pollution.

## CitSciSort

- [`Ibercivis/citscisort`](https://github.com/Ibercivis/citscisort) · `federation` · `LOCAL-DEV.md` — the API and the React app, one repository

Django REST + PostgreSQL, Redis, an `rq` worker and a scheduler, and a mail catcher. None of this
existed before: `Dockerfile.local`, `docker-compose.local.yml` and the dataset are all new. The
React app has **no container recipe**: here, it runs with `npm ci && npm run dev` on the host.

```sh
docker compose -f docker-compose.local.yml up -d --build
docker compose -f docker-compose.local.yml exec api python manage.py migrate
docker compose -f docker-compose.local.yml exec api python manage.py seed_local
```

API on <http://localhost:8030/>, app on <http://localhost:3020/>, inbox on
<http://localhost:8028/>. This is the fourth stack, so it uses the fourth set of ports.

Public source: real citizen-science literature from **OpenAlex** (metadata CC0), with titles,
abstract texts, years, journals, citation counts and subject areas as published. It comes from a
snapshot committed in `local_dev/`. Accounts, profiles, classifications and debates are invented.
The dataset has sixty abstracts and five accounts.

**Not in the Brokered Composition** (ADR-0009). This was the first entry here that was the only way
to start its application: there is no `pnpm apps:up` for it, and no stack in `compose.apps.yaml`.

**The first application to run the released Conformance Suite in its own CI** (ADR-0029). The
workflow is `.github/workflows/ibercivis-sign-in.yml` on its `federation` branch, and its
descriptor and `start.sh` are under `ibercivis-sign-in/`. `docker-compose.ibercivis.yml` adds the
Broker's settings and the Broker's certificate authority on top of the local stack, and its
`LOCAL-DEV.md` explains how. `start.sh` runs in its own compose project and empties that project
first, so it never touches the database of a local stack. `start.sh` uses the same ports as the
local stack, so one of the two has to stop.

**The released images are built for amd64 only**, so they do not start on an Apple Silicon laptop.
To check CitSciSort on such a laptop, run the suite from this repository against the composition's
Broker. That Broker also has a client for CitSciSort. Copy the descriptor anywhere under this
repository, so that `#conformance-suite` resolves, and name the copy in `CONFORMANCE_DESCRIPTOR`.

This application taught four things that the first three did not:

- **An application's `requirements.txt` may be impossible to install anywhere except on its own
  server.** This one is a `pip freeze` of a whole working environment. It includes `bluepy`, a
  Linux Bluetooth library that nothing in the application imports, and `bluepy` fails to build a
  wheel in a clean `python:3.12-slim-bookworm`. The branch adds a `requirements-core.txt` of what
  the application really imports, at the versions that `requirements.txt` already pins. The branch
  also adds a script that rejects any difference between the two. Both CI and the image run that
  script before they install anything.
- **A container cannot resolve the Broker's name when the Broker is in another compose project.**
  Public DNS resolves `broker.localtest.me` to the loopback address, and inside a container, the
  loopback address is the container itself. `extra_hosts: ["broker.localtest.me:host-gateway"]` on
  the services of the application fixes this. The applications in the composition connect to the
  Broker over the Broker's own network instead. The Broker uses HTTPS, so such a container also
  needs the proxy's `proxy/data/ca/bundle.crt`, as `compose.apps.yaml` gives it to those two
  applications.
- **Here, the personal-data question is about the bibliography, not the observations.** The domain
  data is published literature, so the usual division between personal data and domain data is not
  as clean. The records are public, but the author and affiliation lines name real people. The
  allow-list of the fetch script drops every field that OpenAlex has about a person, and the seed
  invents an author line. The seed keeps the DOI, so one lookup finds the real paper.
- **A `post_save` receiver can make a nullable column unusable.** In that application, creating a
  classification with no user raises an error, although the column is nullable. The application's
  own account-deletion path sets that column to null, but that path uses `.update()`, which sends
  no signal. The seed creates its one row with no user in the same way. The application's
  `LOCAL-DEV.md` describes this, because that is the place for a defect that we found but did not
  cause.

## Observatorio de la Ciencia Ciudadana

- [`Ibercivis/refactored_platform`](https://github.com/Ibercivis/refactored_platform) · `federation` · `LOCAL-DEV.md` — the website, the API and the admin, one repository

Django with templates + DRF, PostGIS, pgvector, Redis, an `rq` worker and a mail catcher. None of
this existed before: `Dockerfile.local`, `docker-compose.local.yml`, a `local.py` settings module
and the dataset are all new, and so is the database image. There is no front end to start
separately.

```sh
docker compose -f docker-compose.local.yml up -d --build
docker compose -f docker-compose.local.yml exec web python manage.py migrate
docker compose -f docker-compose.local.yml exec web python manage.py local_media_placeholders
docker compose -f docker-compose.local.yml exec web python manage.py seed_local
```

Site on <http://localhost:8040/>, inbox on <http://localhost:8029/>, database on port 5437. This is
the fifth stack, so it uses the fifth set of ports.

Public sources: two. **Wikidata** (CC0) is the source for citizen science projects; for research
institutes and universities in Spain, with their real coordinates; and for six well known
platforms. **Zenodo** is the source for open-access reports, guides and datasets, with their real
titles, abstracts, dates, licences and DOIs. Accounts, profiles, contact details, community posts,
events and news are invented. The dataset has forty projects, twenty-four organisations, six
platforms, thirty resources and five accounts.

**The map is not blank here.** This is the first application in this list that draws with Leaflet
over OpenStreetMap tiles instead of Mapbox, so it needs no access token. Here, the chat assistant
is blank instead. It answers 503 without `DEEPSEEK_API_KEY` and without the embeddings microservice
that the server runs on port 8900. For this reason, a seed leaves a few hundred failed `rq` jobs,
one for each saved row.

**The application's test suite had never run anywhere.** Now it runs in CI on every pull request
into `federation`, in the images of the local environment. The database needs PostGIS and
pgvector, and `local_dev/db/` builds the only image that contains both. `issue #325` and PR
[`refactored_platform#107`](https://github.com/Ibercivis/refactored_platform/pull/107)
record the first run. `issue #330` and PR
[`refactored_platform#114`](https://github.com/Ibercivis/refactored_platform/pull/114)
record the workflow. This application taught five things that the first four did not:

- **A `requirements.txt` can lack packages that the application imports**, not only contain
  packages that it does not import. Here, five are missing, and two of them are in
  `INSTALLED_APPS`, so Django does not start from a clean clone. They are installed on the server,
  so nothing on the server shows the problem. CitSciSort's lesson was the opposite: a `pip freeze`
  that contained a library that nothing imports. So both kinds of failure have now really happened.
- **A module-level constructor can make it impossible to import the URLconf.**
  `projects/forms.py` builds a geopy `Nominatim` at import time. geopy refuses an empty user agent,
  and the setting is the empty string by default. This has nothing to do with containers: a clean
  clone that sets no environment behaves the same way.
- **The application may need a `media/` directory that git ignores.** Three placeholder images are
  only in that directory. Every template that renders a card without a picture asks easy_thumbnails
  for one of them. A missing source raises an error instead of degrading, and on the first run this
  failed 23 tests. Two of the three images are in the repository, under the static files of the
  theme. The third is in no branch at all, and `local_media_placeholders` draws it.
- **Empty reCAPTCHA keys block the form instead of turning the check off.** With no keys, the
widget renders with an empty site key, and Google answers `invalid-input-response`. So nobody can
submit the sign-up form or the contact form. Google's published pair of test keys fixes this. Then
django-recaptcha raises a *system check* about those keys, and that check stops `manage.py`
completely, including the worker, until somebody silences it.
- **A failing test can be an out-of-date expectation instead of a defect.** The two tests that fail
  assert that `/comunidad/` and `/chat/` redirect an anonymous visitor to the sign-in page. Somebody
  opened both pages to anonymous visitors on purpose, and nobody updated the tests. The anonymous
  rate limits and the anonymous visit counter prove that the change was on purpose. The application
  decides which side to fix, so both tests are marked `@unittest.expectedFailure`. The check is
  green. Whoever changes either side must remove the decorator in the same change, because an
  unexpected success fails the run.

**The Broker's button is shown only where the Broker is configured.** This is the one way this
environment differs from the other four: in the other applications, the button is always there and
fails when it is not configured. Three settings turn it on, and `docker-compose.ibercivis.yml` sets
them, as CitSciSort's overlay does. A container also needs the Broker's name mapped to the host, as
CitSciSort already needed. It also needs the proxy's certificate authority, and
`python-social-auth` reads the path of that file from `REQUESTS_CA_BUNDLE`. That setting replaces
the public authorities, so the overlay names `bundle.crt`, which holds both, and the geocoder can
still reach OpenStreetMap.

**The second application to run the released Conformance Suite in its own CI**, and the first
outside allauth. The descriptor and `start.sh` are in `test/conformance-test/` on its
`federation` branch, and the descriptor is `observatorio.ts`. The workflow and the overlay have the
same names as CitSciSort's. Three things were new here:

- **The site shows Spanish whatever language the browser asks for.** `ForceDefaultLanguageMiddleware`
  ignores `Accept-Language`, and only a POST form sets the language. So the descriptor gives the
  labels of the sign-in form in Spanish, with `emailLabel` and `passwordLabel`.
- **The application did not show the Person Identifier anywhere.** The branch shows it on
  `/users/me/`, to the owner of the account only. The identifier is the same at every client, so on
  a public profile it would let anybody link one Person's accounts across applications.
- **The debug toolbar covers the menu that holds the sign-out button.** `start.sh` sets
  `DEBUG_TOOLBAR=false`, which `local.py` reads.

Two deviations are worth knowing about. First, the database image is **built**, from `pgvector`'s
image and not from PostGIS's. The application needs both extensions, and no published image contains
both. The PostGIS images are still Debian bullseye, where `apt.postgresql.org` no longer serves the
suite, so nothing can be installed into them. OpenRed had the same problem when it tried to add an
extension to those images. Second, PostgreSQL is 16, the same as on the server. PostGIS is 3.7, and
the server has 3.4: 3.7 is the only version that the repository offers for bookworm.

## Building one for a new application

The order that worked five times:

1. **Separate personal data from domain data.** Find which tables contain personal data, and which
   contain domain data. The answer decides everything else. The personal data is mostly accounts,
   emails and profile, but **check, and do not assume**. OpenRed also keeps the address of every
   recipient in its email-log tables, and an extract of "domain only" tables from that database
   would have copied those addresses out. Look for the columns that point to a user. Also look for
   anything that the application stores *about* having contacted somebody.
2. **Find the public source for the domain half**, and before you build on it, check that it
   answers without a key. Download it with a script that writes a **committed snapshot**, so the
   seed command never uses the network. Filter it by **allow-list** with an assertion, so the
   script drops the fields that name people at download.
3. **Invent the other half**: accounts on the reserved `.invalid` domain, with verified email rows
   so that they can sign in, and any tokens that the API authenticates with.
4. **Cover the shapes that behave differently**, not only the normal one: an empty published object,
   a draft, an anonymous contribution, and each answer or field type that a screen renders.
5. **Guard the command**: refuse `DEBUG=False`, refuse a database that contains accounts the command
   did not create, and make `--reset` undo exactly what the command made.
6. **Verify by running**: `down -v`, start from nothing, seed, then open the screens.
7. **Write `LOCAL-DEV.md`** on the `federation` branch of that application. Record the defects that
   you found on the way: they reproduce without the tooling, and they are not yours to fix. Then add
   three lines here.

Everything that these seven steps write goes into somebody else's repository. So name it with the
words of that application, not with ours. `docs/agents/external-repos.md`, *Vocabulary*, explains
what this excludes and what to call things instead.

Weaknesses found while reading the code go to `docs/private/security-findings.md` in the turn they
are found, and to nothing public.
