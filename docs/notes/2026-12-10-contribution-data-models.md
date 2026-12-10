<!-- Research note, not a decision. Read on 10 December 2026 against each application's `federation`
     branch, code only: `gdalface` e347808; `citsci-api` 5d006da and `Geonity` 3abaad6; `OpenRed`
     1c3de09 and `openred-react` cdc134e; `citscisort` e5d2b5e; `refactored_platform` 0d85487.
     `makemigrations --check` was run in throwaway containers for LostAtNight, OpenRed, CitSciSort and
     the Observatorio; not for Geonity. Production was not read. Weaknesses found on the way are in
     docs/private/security-findings.md, never here. Issue #435. -->

# What the Catalogue could hold below a Measure: the Brokered Apps' contributions

**Verdict.** The Catalogue can carry one record per contribution, but the common core is thin: a
namespaced identifier, the kind of contribution, the Person Identifier or its absence, the server's
record time and the application's own project. Four applications produce contributions. Each has
those fields, with the same meaning. Place, the time of the event, the object the work is about and
quality are present in some and absent or different in the others, so they are optional core fields
or extensions. Each application's substance stays with it, as a JSON extension of its own shape
behind a reference. Five things block the per-contribution grain, and the first blocks publishing
it at all. No application holds a licence or consent that covers publishing individual
contributions under a cross-application identifier. Attribution reaches only accounts that arrived
through the Broker. Deletion is hard and cascades with no tombstone. Rows change after the fact
with no record of it. No identifier is a stable external one. The Observatorio has no
contributions: it is where the shared project reference would come from, and no application points
at it today. STAplus fits OpenRed and the attribution model, not the core as a whole.

**Read on only if** you are writing the contract version that takes the Catalogue below a Measure,
choosing its vocabulary, or integrating a sixth application whose contributions would join it. The
three verdict questions come first, then STAplus, the matrix, one section per application, and the
questions only data can settle.

**Against the Catalogue spec.** `spec-data-aggregation.md` (issue #236, PR #309) holds aggregated
Measures and parks "granularity below a Measure, per-observation data included" until a new contract
version answers its story 66: the Catalogue stores no observations. This note is the reading that
version needs. The core in section 1 answers story 66 only on three conditions. The extension stays
at the application and the Catalogue holds a link to it. `where` is blurred at ingest (section 3).
And a record carrying `who` is a Person-keyed datum, so the spec's Sensitivity Label and its rule of
no public exposure before a consent text apply to it unchanged. Darwin Core, which the spec names
beside STAplus, was not read.

The aggregate figures are `2026-12-09-statistics-and-administration-panels.md`'s. Its Population,
Unit, Attribution and Erasure rows hold here and are not repeated.

## 1. The common core

What every application with contributions has, or can derive, with one meaning:

| Core field | Meaning | LostAtNight | Geonity | OpenRed | CitSciSort |
|---|---|---|---|---|---|
| `id` | `<app>:<kind>:<pk>` | `GeoAttempt.id` once DONE | `Observation.id` | `Track.id` (see granularity) | `Classification.id` |
| `kind` | a value from a list the Catalogue owns | georeferencing | form observation | sensor track | classification |
| `who` | Person Identifier, or none | `assignedUser` → `ibercivis` `uid` | `creator` → `uid` | `created_by` → `uid` | `user` → `uid` |
| `recordedAt` | server clock, UTC | `finishedDateTime` | `created_at` | `created_at` | `created_at` |
| `project` | the application's own context | the application; `Batch` as a sub-collection | `field_form.project` | `project`, optional `campaign` | the application: one corpus |

**Every local primary key is an integer.** None is meant to leave the application. So `id` is
namespaced by the Catalogue. Its stability differs per application (section 3).

**`who` has the same join in all four, and the same limit.** It is the `uid` of the account's
`ibercivis` social login. An account that signs in with a password or Google has none. The panels
note measured this. What is new here is what a null means: an Anonymous Contribution, or a deleted
account. LostAtNight and CitSciSort cannot tell the two apart. Geonity can, because an anonymous
row carries a browser-minted `anonymous_id` and a deleted account's row does not. OpenRed has no
Anonymous Contributions, so its null means deleted.

**`recordedAt` is the only clock all four share.** Every application stores a server timestamp in
UTC. The time of the event itself means four different things:

| | The time of the event | Its clock |
|---|---|---|
| LostAtNight | When the ISS photograph was taken: `Image.taken` | NASA's, read as UTC. Falls back to import time when NASA gives none, indistinguishable from a real one |
| Geonity | Absent. `timestamp` is set by the client at sending, not at observing. An offline submission carries its sync time | Client, UTC |
| OpenRed | When the reading was taken: `dateTime` | Device. Naive times are read as UTC; a time that fails to parse becomes server time |
| CitSciSort | Not applicable: the act is the event. The object's own date is a publication year | — |

So `observedAt` is an optional core field, filled by OpenRed and by LostAtNight with a warning.

**`project` does not mean one thing.** Geonity's and OpenRed's are projects. LostAtNight's `Batch`
is a supply of images, and its challenges and teams are derived from time windows. CitSciSort has
one corpus, and a challenge is a filter, never stored on a row. The core can carry the
application's own reference. A shared one needs the Observatorio (below).

**Optional core fields**, filled where the application has them:

| Field | LostAtNight | Geonity | OpenRed | CitSciSort |
|---|---|---|---|---|
| `where` (WGS84) | Footprint polygon, derived; needs at least three control points | Point, exact | Track line or bbox, derived from readings | Absent |
| `target` (what the work is about) | NASA photo id `ISSnnn-E-nnnnn` | Absent: the place is the subject | The track's device and observed properties | DOI, optional and not unique |
| `quality` | Overlay status; staff votes | None native | Numeric uncertainty on some readings | `is_valid`, set in the admin |

**`what` has no common vocabulary.** Geonity's subject is whatever a project's questions ask. The
Observatorio's `ParticipationTask` vocabulary (Observation, Measurement, Classification or tagging,
Transcription and others) would type the four kinds. It has no codes and no stable primary keys, so
the Catalogue would own its `kind` list and map to those labels.

**`quality` does not enter the core.** No application measures agreement between volunteers.
LostAtNight wants about five attempts per image and CitSciSort five classifications per abstract,
and neither computes a consensus. OpenRed's `data_quality` is never set by a parser, so every
reading holds the default `good` (`measures/tasks.py:675-691`, `:878-937`). The panels note's "set
on upload" is wrong on that point. Each application's quality signal goes in its extension.

**Granularity.** OpenRed's unit is the track, not the reading. A track holds up to 20,000
readings at about one a second (`openred/settings.py:671-677`). A track has one Person, one device,
one project and campaign, a time span and summary statistics already computed on the row. Readings
would be fetched on demand from OpenRed. For a station, the unit is its series over a period.

## 2. Per-application extensions

Everything specific to one application travels as one JSON object per contribution, in an
`extension` field named after the application.

| Application | The extension | Notes |
|---|---|---|
| LostAtNight | The control-point list `[{id, x_px, y_px, lat, lon}]` plus image width and height; NASA photo id, image URL, `taken`, focal length; NASA's centre, ML centre and nadir; work seconds and `numberTries`. The footprint as an optional GeoJSON link | The staff export already has this shape (`georeferencing/export.py:30-88`). A GDAL `-gcp` file is rebuilt from it. Which map layer each point was read from is not recorded |
| Geonity | The form snapshot (questions by id, type, multilingual text, choices) with the answers keyed by question id; media URLs; public coordinator annotations. A second, coordinator-only layer stays: `ProjectObservationField.public` defaults to False (`markers/models.py:105`) | **The schema must travel with each export.** Forms are not versioned and question text and choices can change after answers exist (`field_forms/api/views.py:47-55`) |
| OpenRed | Per track: device model, observed properties with units, summary statistics, its gamma spectra (calibration coefficients and channel counts per segment), and a link to its readings. Readings in SensorThings form or in OpenRed's compact column format | The closest of the four to OGC SensorThings (section 4) |
| CitSciSort | A label set: the main code, aspect codes, volunteer-coined aspect and infrastructure names, `mentions_infrastructure`; the target DOI; a vocabulary version | The vocabulary must be snapshotted: categories are deleted and recreated, with no version (`populate_categories.py:26`). The abstract's text must not travel (section 3) |

The Observatorio adds no extension to a contribution. Its project entry would resolve a reference
to a name, a URL, a status and countries.

**The shared project reference.** The candidate is the Observatorio project's canonical URL,
`https://ciencia-ciudadana.es/project/<pk>` (`themes/spain/urls.py:31`). The bare integer is not
enough: `main` is the EU-Citizen.Science deployment, with its own schema line and its own numbering.
Three things are missing. No application stores the reference. The Observatorio has no field
for the reverse link. And an Observatorio project can be deleted by cascade (section 3).
`stats.json` already carries a `project.id`, which the Observatorio does not read
(`projects/services_stats.py:56-63`).

## 3. What blocks the per-contribution grain

**Licence and consent: nothing covers publishing.** No contribution model has a licence field. The
terms each application shows promise less than the per-contribution grain would need:

| | What the Person agreed to |
|---|---|
| LostAtNight | A perpetual non-exclusive licence to the project for research, education and dissemination; attributable to the username unless hidden; derived datasets *may* be released under an open licence (`frontend/templates/legal/terms.html:17`, `:29`). Anonymous contributors only by the act of contributing |
| Geonity | Terms and privacy acceptance on the profile; no licence text anywhere |
| OpenRed | Use "in an aggregated and anonymous form"; the Person keeps the rights to their individual data (`openred-react` `src/i18n/locales/en/legal.json:142`). Nothing records acceptance |
| CitSciSort | A non-exclusive licence for research and open science; an open dataset would be "anonymized or aggregated" (`react-code/src/pages/About.jsx:723`, `:731`) |
| Observatorio | Display "on the platform" (`themes/spain/templates/pages/terms.html:224-233`); its pages state two conflicting site licences |

A per-contribution record that carries a Person Identifier across applications is pseudonymous,
not anonymous. OpenRed's and CitSciSort's terms rule that out, and the other three do not grant it.
Without `who` the grain adds little to the Measures the spec already plans. This is a decision for
whoever writes the consent, alongside ADR-0024's, and it is the reason no per-contribution contract
version should be written ahead of it. CitSciSort has a second licence problem: its abstracts come from a Web
of Science export under the publishers' rights (`api/.gitignore:59`, `About.jsx:735`), so only the
DOI and the labels can travel.

**Attribution reaches only Broker arrivals** (section 1). The panels note measured that count as
unknown in all five.

**Deletion rewrites the past, with no tombstone.** No application soft-deletes a contribution or
records a deletion. The Catalogue could only find deletions by diffing.

- LostAtNight: deleting the account that owns a `Batch` deletes the batch, its images and every
  volunteer's attempt on them (`georeferencing/models.py:162` → `:84` → `:18`).
- Geonity: deleting a project's creator deletes the project and every observation in it
  (`project/models.py:33`). Deleting a question deletes its media and leaves orphan keys in answers.
- OpenRed: deleting a track deletes its readings. `reprocess_tracks` deletes and recreates them under
  new ids (`measures/management/commands/reprocess_tracks.py:63-66`).
- CitSciSort: `import_abstracts --clear` deletes every abstract and every classification with it.
  Re-importing a DOI resets its counts and consensus (`import_abstracts.py:25-28`, `:106-121`).
- Observatorio: a project dies with its creator, its main organisation or a vocabulary row
  (`projects/models.py:162`, `:184`, `:199`, `:217`, `:231`).

**Rows change after the fact, with no audit trail.** LostAtNight's `GeoAttempt` and CitSciSort's
`Classification` have no `updated_at`, and the admin edits both. Geonity's owner can rewrite point,
time and answers, and only `updated_at` records it. OpenRed's owner can edit a reading, and editing
a track's project or campaign rewrites it on every reading (`measures/models.py:972-990`).

**Identifiers are not external and not always stable.** No contribution carries a UUID the Catalogue
could use. OpenRed's `measurement_id` changes on reprocessing. Geonity's `anonymous_id` never leaves
the API. LostAtNight's `Image.id` changes under `dedupe_images` and `Image.name` is not unique, so the
image is keyed on the NASA id. CitSciSort's DOI is optional and not unique, and no Web of Science id
is kept.

**Location: nothing to reuse, and the Catalogue blurs.**

- **LostAtNight and CitSciSort locate no Person.** LostAtNight's coordinates are the photographed
  ground. CitSciSort has no geometry.
- **Geonity stores every point exactly.** A project's `fuzzy` switch has no resolution and is
  applied per output, as H3 cells at resolution 1–6 on the hex endpoints. The switch is reversible,
  with no history (`project/models.py:44`, `markers/api/views.py:730-742`).
- **OpenRed stores every reading's point to eight decimals.** A track is a Person's route. A fixed
  station is often at a home.

The Catalogue applies its own blurring at ingestion, and it re-checks when a Geonity project's flags
change.

**Known defects in the data**, which the Catalogue inherits:

- LostAtNight's attempts submitted between 2 May and 3 October 2026 hold no control points
  (`georeferencing/views.py:337-339`).
- Geonity's coordinates were swapped in place by `markers/0010`, while Flutter builds older than
  `bc3bc70` kept sending the old order. Migration `0003` attributed every observation existing on
  23 May 2023 to user 1.
- CitSciSort's main codes were renamed with no data migration (`0001` → `0002`), and `0020` dropped
  the free-text infrastructure answers.

## 4. Does a standard fit: STAplus

STAplus (OGC 22-022r1) was read for its §3–§7 property and association tables. No other standard
was read.

**What fits.** `Party.authId` is the Person Identifier's place. The table defines it as "a system
wide unique property (e.g., REMOTE_USER or SUB from authentication)" (Table 2), and 21-068 §6.4
argues it may outlive a GDPR erasure. A Datastream may have no Party ("Zero or One", Table 4), which
fits an Anonymous Contribution, though the standard never says so. `License` needs only `name` and a
`definition` URI (Table 5). `Campaign` makes `termsOfUse` mandatory (Table 14), which is the gap
section 3 describes. OpenRed maps almost one to one: Device as Thing, DeviceModel as Sensor, dose
rate, count rate, illuminance and colour temperature as ObservedProperties, a Datastream per device
and property, readings as Observations, uncertainty as `resultQuality`.

**What does not.** An Observation reaches Party, License and Campaign only through its Datastream
(Tables 10, 13, 15, 16). For a hand-made contribution that means one Datastream per Person, per
project, per licence: a grouping invented to carry attribution. LostAtNight's control-point set,
Geonity's form answers and CitSciSort's labels about a publication are not sensor observations.
Each can be forced into a JSON `result` with the image, the place or the DOI as the feature of
interest, but STAplus would then carry them without describing them. The standard ships no
machine-readable schema, and its reference server says not to run it in production
(`cos4cloud-research.md`).

**So:** use STAplus's attribution semantics in the core: a read-only Person Identifier, and a display
name that never stands for attribution. Use its SensorThings form for OpenRed's extension. Do not
make it the Catalogue's record.

## Matrix

| | LostAtNight | Geonity | OpenRed | CitSciSort | Observatorio |
|---|---|---|---|---|---|
| **Unit** | `GeoAttempt` with status DONE: one volunteer's control points on one ISS photo. A reused task slot until DONE | `Observation`: one filled form at one point. Answers inline as JSON; media and coordinator annotations as child rows | `RadiationMeasurement` or `LightPollutionMeasurement`: one reading. Parent `Track`; `Spectrum` per track segment; `Station` as a fixed source | `Classification`: one volunteer's labels on one abstract. Two volunteer-coined vocabularies; debates outside the Catalogue | No contribution. `Project`, `Resource`, `Event`, `Organisation`, `Platform` are directory entries; third-party reviews; community posts |
| **User-defined fields** | None | Per-project form: eight answer types, multilingual text, choices. No versioning. Values stored as sent, mostly strings | None. `project_settings` JSON read only by the admin | One global vocabulary, unversioned, recreated by command. Volunteers add names to two lists | `CustomField` exists and nothing writes it |
| **Where** | Pixel ↔ WGS84 pairs in JSON floats; footprint derived. No PostGIS. No Person location | PostGIS point, SRID 4326, full precision, no accuracy. Blurring is project-level and per output | Decimal lat/lon (8 dp) plus geography point 4326; accuracy and altitude optional. No blurring | Absent | Project scope: MultiPolygon 4326, ISO countries, INE provinces, free text |
| **When** | Server UTC for the act; NASA time for the photo, with an import-time fallback | Client time at sending; server `created_at`; offline sync loses capture time | Device time, naive read as UTC; server insert; server receipt on ingest | Server UTC at submit; client-measured time spent | Dates for start and end; importers overwrite `dateCreated` |
| **Who** | `assignedUser`, SET_NULL; null is anonymous or deleted | `creator`, SET_NULL; anonymous rows carry `anonymous_id`, never exported | `user`, SET_NULL; the device link survives deletion | `user`, SET_NULL; null is deleted, indistinguishable from anonymous | `creator`, CASCADE, plus editors; placeholder importer accounts |
| **Context** | Batch → Image → attempt. Challenge and team derived from time windows | Organisation ⟷ Project → FieldForm (1:1) → Observation | Project → Mission → Campaign; reading → project (required), campaign (optional), track | One corpus. Challenges are filters | Organisation → Project. No link from Project to Platform |
| **Media** | NASA's JPEG by naming convention; overlay WebP derived | Images and audio, local storage, one file per question kept | Uploaded `.rctrk` or JSON, 10 MiB cap; no photos | None | Project images re-encoded to WebP |
| **Quality** | 10 s floor, a per-user counter; overlay status; staff votes. No consensus | None native; per-project coordinator fields | `data_quality` always `good`; numeric uncertainty from two of four upload paths; device-model validation flag | `is_valid` (admin); `consensus_reached` counts five. No agreement | Editorial `approved`; 1–5 reviews |
| **Visibility, licence, consent** | No visibility or licence per row; terms grant a research licence | Project flags `is_private`, `private_data`, `fuzzy`, `public_map`, `draft`; no licence | No visibility field per reading; tracks are their owner's; no licence; terms say aggregated and anonymous | Rows private to their owner; no licence; terms say anonymised or aggregated | Approved and not hidden; free-text licence on resources only |
| **Identifiers** | Integer; NASA id is the stable external key | Integer; no UUID | Integer plus `measurement_id`, both changed by reprocessing; track id steadier | Integer; DOI optional, not unique | Integer, per deployment; free-text `originUID` |
| **Serializations** | Staff JSON export by image with control points; staff GeoJSON footprints; public per-image map | Per-form JSON list; TSV, XLSX or ODS download; public detail | Paginated and compact JSON; owner ZIP of CSVs | Paginated JSON; staff see every row | Public paginated JSON with EWKT; staff CSV |
| **Migrations** | Match | Match by hand-reading; check not run | Match | Match | Match for the directory apps; drift in `platforms`, `events` and third-party apps; history fits the Spanish theme only |

## LostAtNight

`Ibercivis/gdalface` at `e347808`. Volunteers georeference ISS night photographs by placing control
points, signed in or not.

**Unit.** `GeoAttempt` (`georeferencing/models.py:8-48`, table `georeferencing_geoattempt`) is a task
slot created in advance, `Image.replicas` of them per image, five by default (`models.py:91`). It
cycles PENDING → ASSIGNED → DONE. A skip returns it to PENDING for the next person
(`views.py:602-608`), and an assignment left for six hours is reset (`tasks.py:54-60`). Only a DONE
row is a contribution. Parent: `Image`, one NASA photograph (`models.py:51-132`). Children: the
control points inline in `controlPoints` (`:33`), `AttemptOverlay` (0..1), `AttemptReview` (staff
votes) and `SkipReason`.

**Fields.** `assignedUser` (FK, SET_NULL), `image` (FK, CASCADE), `createdDateTime` (slot creation),
`assignedDateTime`, `finishedDateTime`, `numberTries`, `hash` (md5 of a UUID4, unique, set once),
`status`, `skipped`, `controlPoints` (JSON declared `default=dict`, holding a list) (`models.py:18-33`).
No `updated_at`.

**Control points** have no server schema. The client builds
`{id, px, py, actualPx, actualPy, lat, lon, …}` (`frontend/static/js/main.js:637-644`). `actualPx`
and `actualPy` are pixels of the original image, top-left origin. `lat` and `lon` are a WGS84 map
click at full double precision. The server requires one point to submit (`views.py:333-335`), the
interface three before a preview, the overlay three (`review/overlays.py:25`). So a DONE row can
hold one or two points and still not be georeferenceable.

**Where.** No geometry column anywhere. The footprint is `AttemptOverlay.polygon`, a GeoJSON ring
rounded to five decimals, from a thin-plate-spline warp (`review/overlays.py:114`, `:152`). The
photo's NASA centre, ML centre and nadir are strings `"lat, lon"` on `Image` (`models.py:71-73`).
The public map places each image at the centroid of its control points, rounded to four decimals
(`mapdata.py:76`).

**When.** `TIME_ZONE='UTC'`, `USE_TZ=True` (`gdalface/settings.py:178`, `:184`). Work time is
`finishedDateTime − assignedDateTime` (`views.py:436-438`). `GeoAttempt.elapsedTime()` counts from
`createdDateTime` instead (`models.py:41-45`). `Image.taken` comes from NASA's date and time, and
falls back to the import time when NASA has none (`tasks.py:331`).

**Who.** `assignedUser` → `socialaccount.uid` for provider `ibercivis` (`user_profile/views.py:31-42`).
Account deletion nulls it explicitly (`:781`, `:792`). An Anonymous Contribution is a null and
nothing else: no session key or browser id (`views.py:179-183`).

**Context.** `Batch` 1–N `Image` 1–N `GeoAttempt`. Challenges are not stored per attempt; they are
derived from enrolment windows, `finishedDateTime` and the challenge's batch and bounding box
(`reconcile.py:58-77`).

**Media.** `Image` has no file field. Originals sit at `MEDIA_ROOT/original/<name>`, byte-identical to
NASA's large image (`export.py:8-10`). Overlays are WebP, at most 2048 px wide.

**Quality.** The 10 s floor feeds a per-user counter, not a per-attempt flag (`views.py:450-459`).
Overlay status `ok`, `skipped` or `failed`, from a job every 15 minutes. Staff OK and not-OK votes
(`review/views.py:76`), read only as counts on the staff view. No agreement across replicas.

**Visibility, licence and consent.** No per-row field. Privacy acceptance and its version are
recorded for accounts that used the closed sign-up form (`user_profile/models.py:50-51`).

**Identifiers.** `GeoAttempt.id` is stable once DONE. `Image.id` is not (`dedupe_images.py:52-60`).
The NASA id `mission-roll-frame` is the external key; `NasaPhoto` keeps it unique (`models.py:638`).

**Serializations.** `GET /api/v1/export/images/`, staff token: per image, its DONE attempts with
`user_id`, `finished` and control points `{id, x_px, y_px, lat, lon}`, cursor on image id; there is
no `updated_at`, so `updated_since` misses later edits (`export.py:30-131`). `GET
/api/v1/review/footprints/`, staff: GeoJSON polygons. `GET /map/data.geojson`, public: one point per
image, no users.

**Migrations.** `makemigrations --check` reports no changes.

## Geonity

`Ibercivis/citsci-api` at `5d006da` (`api:`) and `Ibercivis/Geonity` at `3abaad6` (`geo:`). One kind
of contribution: the observation. Likes are on projects only. There are no comments.

**Unit.** `Observation` (`api:markers/models.py:9`, table `markers_observation`): one filled form at
one point. Answers inline in `data`; `ObservationImage` and `ObservationAudio` one row per question;
`ObservationFieldValue` holds coordinator annotations (`:122`).

**Fields.** `creator` (FK, SET_NULL), `field_form` (FK, CASCADE), `timestamp` (client), `geoposition`
(Point 4326), `data` (JSON list of `{key, value}`), `platform` (`mobile` or `web`, from the client's
API key, null before April 2026), `anonymous_id` (UUID), `anonymous_source` (QR label), `created_at`,
`updated_at` (`markers/models.py:17-27`). No accuracy, altitude, licence, status or external id.

**User-defined fields.** `FieldForm` is 1:1 with `Project` (`api:field_forms/models.py:8`). A
`Question` has multilingual text and help, an `answer_type` of `STR NUM DATE IMG AUDIO CHOICE MCHOICE
QR`, `mandatory`, `order`, `allow_other` and `choices` as `{value, label}` (`:33-40`). The server
checks keys and types on write and stores the value as sent (`markers/api/serializers.py:16-118`).
Mandatory answers are checked on create only. Flutter sends every scalar as a string
(`geo:flutter/lib/services/observation_service.dart:280-284`). The web omits empty answers, and its
number input sends strings. "Other" free text has no marker of its own. Migration `field_forms/0011`
moved choices to `{value, label}` and left old answers as they were.

**Where.** Since `markers/0010` the point is `(lon, lat)`. Flutter sends WKT, the web a GeoJSON
string; output is EWKT. Flutter pre-fills from GPS and lets the volunteer move the point; the web
takes a map pick or typed coordinates; the anonymous QR page takes GPS, then a map pick. No accuracy
is sent. `fuzzy` (`project/models.py:44`) and `private_data` (`:45`) are project switches.

**When.** `USE_TZ = True`, `TIME_ZONE = "UTC"` (`api:citsci-api/settings.py:183`, `:187`). Both clients
set `timestamp` to the moment of sending (`geo:react/src/components/observation-form/build-form-data.ts:17`,
`observation_service.dart:275`). The Flutter offline queue records capture time locally and does not
send it (`geo:flutter/lib/services/sync_service.dart:123`). The file download writes `timestamp` with
no zone marker (`markers/api/views.py:814`).

**Who.** `creator` → `socialaccount` provider `ibercivis` `uid` (`api:users/api/serializers.py:211-213`).
An Anonymous Contribution has a null creator and a browser-minted `anonymous_id`
(`geo:react/src/lib/anonymous-id.ts:9`). The API never returns it; the download gives an eight-character
prefix.

**Context.** Organisation ⟷ Project (M2M), Project → FieldForm (1:1) → Observation (1:N). Topics
multilingual, ISO countries, `is_global`, `draft`, `ended`, `published_at`. Draft projects take
observations through the QR flow (`markers/api/views.py:1283-1285`).

**Media.** Local `MEDIA_ROOT`. Images validated by Pillow, audio unchecked. Anonymous uploads: 10 MB a
file, three images (`views.py:1272-1273`). The web re-encodes photos above about 1 MB to JPEG at 2048 px;
Flutter targets 2 MB JPEG and FLAC audio of at most 20 s. Flutter can attach several photos to one
question; the server keeps the last (`views.py:106`).

**Quality.** No native state. A project's creator may define coordinator fields
(`ProjectObservationField`, `models.py:97-113`) and the creator or administrators set values, one per
observation and field, overwritten in place. Fields marked `public` appear in the list and public
detail.

**Visibility, licence and consent.** Per project: `is_private`, `private_data`, `fuzzy`, `public_map`,
`draft`, `ended`. Nothing per row. No licence. Terms and privacy acceptance on the profile
(`api:users/models.py:22-25`).

**Identifiers.** Integer keys for observation, question, form and project; stable. The download's
`ID` column is the key. `Project.anonymous_token` is a UUID that can be regenerated.

**Serializations.** `GET /api/field_form/<id>/observations/`: JSON, unpaginated, the full answers
and media. `GET /api/project/<id>/download_observations/`: a tab-separated file named `.tsv`, or
XLSX or ODS. It has one column per current question, headed in the caller's language with no
question id, and no creator column. `GET /api/project/<id>/export/` gives the form schema without
observations. The panels note's "TSV named `.csv`" is corrected by `views.py:860`.

**Migrations.** `markers`, `field_forms` and the checked `project` fields match the models by
reading. `makemigrations --check` was not run. `markers/0002` dropped the earlier `Marker` and
`Answer` tables with no data migration.

## OpenRed

`Ibercivis/OpenRed` at `1c3de09` and `openred-react` at `cdc134e`. Volunteers record radiation and
light with portable instruments along tracks; fixed stations report on their own.

**Unit.** `RadiationMeasurement` (`measures/models.py:372`) and `LightPollutionMeasurement` (`:564`),
both on the abstract `BaseMeasurement` (`:164-359`). Parent `Track` (`measures_track`), one upload or
one auto-grouped session, up to 20,000 readings. `Spectrum` (`:1026-1109`): a gamma histogram over a
track segment, with calibration coefficients. `Station` (`:1144-1203`): a fixed source bound 1:1 to a
device.

**Fields.** Base: `measurement_id` (UUID4), `device` (PROTECT), `user` (SET_NULL), `project`
(CASCADE, required), `campaign` (SET_NULL), `track` (CASCADE), `dateTime` (device), `timestamp` (Unix
seconds, null on every bulk-imported row), `latitude` and `longitude` (Decimal, 8 dp), `altitude` (m),
`accuracy` (m), `data_quality`, `notes`, `created_at`, `location` (geography Point 4326). Radiation:
`cpm` (counts/min), `dose_rate` (µSv/h), absolute and relative errors for both, `speed` (m/s,
computed), `capture_mode`, `station`, `received_at`. Light: `lux`, `cct`, CIE coordinates, `duv`,
`tint`, `channels` (JSON), `temperature`, `batteryMv`, `urban_class`. Units are implicit except
`radiation_unit` (default `μSv/h`). `detector_type`, `calibration_factor`, `background_subtracted`
and `raw_data` are never written.

**Unit conversions at parse time.** RCTRK `DoseRate` is µR/h, stored divided by 100 as µSv/h; its
`CountRate` is per second, stored times 60 as CPM (`measures/tasks.py:538-539`). Relative errors
from the app are turned into absolute ones on the server (`:907-916`).

**User-defined fields.** None.

**Where.** A point per reading. H3 is computed at query time, not stored. A station reading carries
the station's coordinates, copied at ingest (`measures/views.py:4179-4181`). The track has no
geometry; it is derived from its readings.

**When.** `USE_TZ=True`, `TIME_ZONE='UTC'` (`openred/settings.py:474-480`). Android RCTRK time is
naive and read as UTC. A time that fails to parse becomes the server's (`tasks.py:531-532`). iOS
gives epoch seconds. The mobile JSON sends naive ISO times, read as UTC; whether the phone means UTC
is in a client outside these repositories.

**Who.** `user` is the track's `created_by` on upload and the device's owner on ingest
(`tasks.py:676`, `views.py:4239`). A device is not a Person. An upload without a serial goes to a
shared `RCTRK-UNKNOWN` device with no owner (`views.py:2688-2694`).

**Context.** Project 1–N Mission 1–N Campaign. A reading requires a project and may have a
campaign; ingest never sets one. `project_type` is `radiation` or `light_pollution`.

**Media.** `.rctrk` (Android tab-separated in four header variants, or iOS JSON) capped at 10 MiB, or
the mobile JSON. Uploads are throttled to 30 an hour. A CSV parser exists and is unreachable. Files
on local storage.

**Quality.** `data_quality` is never set by a parser (section 1). Native uncertainty comes from the
mobile JSON and ingest paths, not from RCTRK. GPS accuracy feeds the speed and distance filters
(under 15 m). `DeviceModel.validatedByOpenRed` is false for every auto-created model.

**Visibility, licence and consent.** Readings carry no visibility field; tracks are their owner's. No licence on
data; the only licence in the code is the API's EUPL 1.2. Nothing records acceptance of the terms.

**Identifiers.** `id` and `measurement_id` both change when `reprocess_tracks` runs. The track `id`
is steadier, and `client_track_id` is unique per creator for app uploads.

**Serializations.** Reading list, paginated (up to 15,000 a page) and compact (`{fields, rows}`, up to
200,000) endpoints, public. The owner's ZIP export: `tracks.csv`, `measurements.csv` (radiation only,
ISO UTC), `spectra.csv` and the original files (`measures/export.py:10-151`). Station series by
station.

**Migrations.** `makemigrations --check` reports no changes.

**Deployed version.** OpenRed's `/profile` was seen in production redirecting to the home page, which
suggests production does not run `federation`. Left open.

## CitSciSort

`Ibercivis/citscisort` at `e5d2b5e`. Volunteers read scientific abstracts and label them.

**Unit.** `Classification` (`api/apps/classifications/models.py:365-441`): one volunteer's reading of
one abstract. `unique_together (user, abstract)`; null users escape it. Children: M2M to
`MetaAspectSuggestion` and `Infrastructure`, created by name the first time a volunteer types one;
`meta_aspects` inline as a JSON list of codes.

**Fields.** `user` (SET_NULL), `abstract` (CASCADE), `main_classification` (a code string, no FK),
`meta_aspects`, `mentions_infrastructure`, `comments` (free text), `time_spent_seconds` (client),
`is_training`, `is_valid`, `validation_notes`, `created_at`. No `updated_at`.

**User-defined fields.** One vocabulary for the whole corpus: `Category`, with three main and seven
aspect codes, each mapped to Ioannidis pillars and RRI keys (`models.py:11-98`,
`populate_categories.py:36-247`). Labels survive the vocabulary's recreation only because rows hold
code strings.

**Where.** Absent. `Abstract.affiliations` is unparsed author addresses.

**When.** Server UTC, rendered in Madrid time (`api/config/settings.py:152`, `:156`).
`time_spent_seconds` runs from the form mounting to submit, idle time included
(`react-code/src/components/ClassificationForm.jsx:68`, `:201`, `:211`).

**Who.** `user` → `socialaccount` provider `ibercivis` `uid`. Account deletion nulls it by default or
deletes the rows on opt-in (`authentication/views.py:94-102`).

**Context.** One corpus of `Abstract` rows from a Web of Science export (`import_abstracts.py:40-58`):
title, authors, text, keywords, DOI, year, type, journal, affiliations, citations, WoS categories,
research areas. The WoS accession number is not kept. `required_classifications` defaults to five.
Challenges are filters by keyword, journal or WoS category.

**Quality.** `is_valid`, admin only, filters every count. `consensus_reached` is set when the count of
valid classifications reaches the requirement. Nothing computes a majority label. `GoldStandard` is
filled in the admin and read by nothing. Re-running `import_abstracts` over a DOI already held resets
`current_classifications_count`, `consensus_reached` and `is_gold_standard`: its comment says
"creation only", but `update_or_create` applies those defaults on update too
(`management/commands/import_abstracts.py:105-121`).

**Visibility, licence and consent.** A volunteer sees only their own rows; staff see all. No licence
per row; the terms grant one for contributions (`react-code/src/pages/About.jsx:722-723`).
`HasAcceptedLegal` compares accepted terms and privacy versions per profile.

**Identifiers.** Integer keys; no UUID. The DOI is optional and not unique.

**Serializations.** `GET /api/classifications/`, paginated JSON, full rows with nested abstract summary
and terms; staff receive every row. No file export.

**Migrations.** `makemigrations --check` reports no changes.

## Observatorio de la Ciencia Ciudadana

`Ibercivis/refactored_platform` at `0d85487`, which descends from `spanish-platform`. No user-made
entry is a contribution in this note's sense. The Project entry is the candidate shared reference.

**Project.** `projects.Project` (`src/projects/models.py:155`). Integer key, canonical URL
`/project/<pk>`; no slug, no UUID, no uniqueness on `name`, `url`, `stats_endpoint` or `originUID`.
`creator` (CASCADE) and editors. Translated description, aim and participation fields in five
languages. Status from a vocabulary with codes; topic, participation task, tags, difficulty and
geographic extent from staff vocabularies loaded from fixtures that carry no primary keys, so their
ids depend on load order. Place as MultiPolygon 4326, ISO countries with centroids, Spanish
provinces by INE code, and free text. `start_date` and `end_date` are datetimes (`:192-193`).
`approved` is three-valued (pending, approved, rejected) and `hidden` nullable. The page emits
schema.org `ResearchProject` JSON-LD (`themes/spain/templates/projects/project.html:32-46`).

**Others.** `Resource` carries a free-text `license`, a DOI and an M2M to projects. `Event` has an
optional project, CASCADE when set (`events/models.py:102-109`), and a `timezone` field nothing applies. Reviews come from
`django-rated-reviews`: a 1–5 rating on any object, `user` SET_NULL, so they can be Anonymous
Contributions and survive account deletion. Community posts have no project link.

**`stats.json`.** One `ProjectStatsSnapshot` per project and day, holding `participants`,
`generated_at`, `fetched_at`, `ok` and `error` (`projects/models.py:382-404`). It is read only by
the project card.

**Serializations.** `GET /api/projects/`, public, paginated JSON with geometry as EWKT and
countries as primary keys of `ProjectCountry`. OpenAPI at `/swagger.json`. Staff CSV.

**Migrations.** The directory apps match their models. `platforms`, `events.scope` and third-party
apps drift. Translated columns follow the theme, so the committed history fits only the Spanish one.

## Questions the code could not settle

- **How many contributions each application holds that the Catalogue could attribute**: rows whose
  account has an `ibercivis` link, against password, Google, deleted and anonymous ones. In
  LostAtNight and CitSciSort the last two cannot be told apart at all.
- **LostAtNight**: how many DONE rows are empty or have fewer than three points; how many `taken`
  values are import times; whether DONE rows were changed later.
- **Geonity**: how many rows still hold `(lat, lon)`; how many CHOICE answers hold pre-`0011` labels;
  what share went through the offline queue; which projects ever toggled `fuzzy`, `private_data` or
  `is_private`.
- **OpenRed**: which branch production runs; how many readings sit on `RCTRK-UNKNOWN` or on shared
  devices; whether a light track was ever reprocessed, which would have duplicated its readings;
  the units of `cct`, `temperature`, `tint` and `mode`.
- **CitSciSort**: whether rows hold pre-`0002` codes; how many abstracts lack a DOI or share one;
  whether `import_abstracts` was re-run over existing DOIs; whether the WoS licence allows
  publishing DOI and labels, which is a legal question.
- **Observatorio**: whether the other four exist as Project rows and under which keys; the
  production keys of the vocabulary rows.
- **All five**: which version of each terms text was live when existing data was collected.
