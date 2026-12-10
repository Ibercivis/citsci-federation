<!-- Research note, not a decision. Read on 10 December 2026 against each application's `federation`
     branch, code only: `gdalface` e347808; `citsci-api` 5d006da and `Geonity` 3abaad6; `OpenRed`
     1c3de09 and `openred-react` cdc134e; `citscisort` e5d2b5e; `refactored_platform` 0d85487.
     Third-party packages were read from source at the versions each application pins; they are
     listed per application. Production was not read, and which OpenRed version is deployed stays
     open. Weaknesses found on the way are in docs/private/security-findings.md, never here.
     Issue #438. -->

# What else the Brokered Apps hold, and where each kind belongs

**Verdict.** Beyond their contributions and their panels, the five applications hold many kinds of
data. Almost all of them stay where they are. What could travel falls into three groups, and only
one of them is new to the Catalogue.

- **Measures.** Presence, participation in challenges and teams, likes, debates and comments,
  skip reasons, entry attention, search counts. Each is a dated count per Person, per entity or per
  application, so it fits the spec's six-field Measure unchanged.
- **Shared reference entities.** This is the new group: the things contributions and Measures point
  at.
  - the scientific unit and its subdivisions: campaign, mission, challenge;
  - organisations and teams;
  - instruments: an instrument model, a device, a fixed station;
  - controlled vocabularies;
  - third-party objects: a NASA photo, a DOI.

  Every application has some, and no two have the same set. Only a handful carry an identifier
  that is stable outside the application: NASA's photo id, the DOI, the INE province code, a device
  serial.
- **Profile attributes.** Display name, country, language, affiliation, biography, avatar, ORCID,
  province. They belong to a Profile service under ADR-0002, not to the Catalogue.

Because the shapes are not homogeneous, a Catalogue structure that holds for any Brokered App cannot
model each kind. It needs **one generic reference-entity record**:

- a namespaced id;
- a type from a short closed list;
- a name with its language declared;
- an optional parent;
- external identifiers as `sameAs`;
- an extension the application owns.

Each type maps one to one onto a class in a live or borrowed standard:

| Catalogue type | Standard class |
|---|---|
| The scientific unit | PPSR Core's project model |
| A campaign | STAplus `Campaign` |
| An organisation | STAplus `Party` (institutional) and the W3C Organization Ontology |
| An instrument | SensorThings `Sensor` and `Thing` |
| A term | a SKOS `Concept` |

A sixth application adds rows, not types. A DCAT-AP projection and a STAplus endpoint read off the
same record.

Visibility choices and consent records stay in their applications:

- Each application's Hidden hides something different, from a different audience.
- Of the five, only CitSciSort records a Broker arrival's consent.
- No application stores consent with a history.

Reference entities are blocked by less than contributions are, but they are blocked:

- keys that change when data is reloaded;
- hard deletes that cascade;
- personal data inside entities: a named contact, a station at a home, a device's owner;
- third-party rights on the Web of Science records.

**Read on only if** you are designing the contract version that adds reference entities, sizing a
Profile service, mapping the Catalogue onto DCAT-AP or STAplus, or integrating a sixth application.
The four verdict questions come first, then the matrix, one section per application, and the
questions only data can settle.

**Against the Catalogue spec.** `spec-data-aggregation.md` (issue #236, PR #309) bounds every fit
here.

- **Story 66 holds.** A reference entity is not an observation. A Measure is what the spec already
  ingests.
- **No `Achievement` entity.** The spec rules one out, and nothing found here argues against that:
  - LostAtNight computes its tiers and stores only diploma codes.
  - CitSciSort keeps `points`, `level` and a `badges` JSON list set in the admin, with no dates.
  - Nobody else stores achievements per Person.
  - The Catalogue links to them.
- **The Sensitivity Label is defined for a Measure.** A reference entity needs one too, because some
  carry personal data: a station's point, a named contact.
- **The scientific unit has no name** in the spec, because *project* is the word ADR-0011 forbids.
  It is called the scientific unit here. The applications' own `Project` models keep their names.
- **Team-level and project-level permissions stay out of scope.** A team as a reference entity is
  data, not a permission level.

The earlier notes are `2026-12-10-contribution-data-models.md` (the contribution note) and
`2026-12-09-statistics-and-administration-panels.md` (the panels note). Their rows hold here and
are not repeated.

## 1. Inventory: covered and new

**Covered.** The earlier notes already hold these:

- every contribution model and its media (contribution note);
- every aggregate figure, panel and export (panels note);
- the Hidden switch as a count rule;
- the consent gate;
- the join from an account to the Person Identifier;
- the Observatorio's catalogue entries, as the source of the shared scientific unit (contribution
  note).

**New**, grouped by what they describe:

| Group | LostAtNight | Geonity | OpenRed | CitSciSort | Observatorio |
|---|---|---|---|---|---|
| Scientific unit and subdivisions | `Challenge`, `Batch`, `Expedition` | `Project` as a reference entity | `Project`, `Mission`, `Campaign` | `Challenge` | `Project` (covered) |
| Organisations and teams | `Team`, `TeamMembership` | `Organization`, members, `Invitation` | none | none | `Organisation`, `Platform` |
| Instruments | none (camera as free text) | none | `DeviceModel`, `Device`, `Station` | none | none |
| Vocabularies | code choices only | `Topic`, `HasTag`, organisation `Type` | code choices only | `Category`, `Infrastructure`, `MetaAspectSuggestion`, `Keyword`, `WosCategory` | `Status`, `Topic`, `HasTag`, `ParticipationTask`, `DifficultyLevel`, `GeographicExtend`, resource vocabularies, `OrganisationType`, `SpanishProvince`, coined `Keyword`, `FundingBody`, `Author`, `InterestArea` |
| Third-party objects | `NasaPhoto` | none | `WeatherCache` | `Abstract` (covered) | `ProjectStatsSnapshot` |
| Secondary acts by volunteers | `SkipReason`, `TutorialEvent`, `DiplomaDownload` | likes, coordinator annotations (private layer) | `Spectrum` | debates, comments, bookmarks, follows, shares by email | likes, bookmarks, community posts, messages, blocks, reports, reviews, chat questions |
| Acts by staff | `AttemptReview`, `AttemptOverlay` | `ObservationEmailLog` | campaign participants | `GoldStandard` (covered) | approval, outreach |
| Presence | `last_login`, `SocialAccount.last_login`, sessions | `SignInToken` rows, sessions | `SocialAccount.last_login`, `Token.created` | `DailyActivity` (covered, corrected below) | `LoginEvent`, `ActiveDay`, time on site, `VisitaDia` |
| Achievements stored as rows | `diploma_code`, `verify_code`, `DiplomaDownload` | none | `ContributionMilestone` (frozen, scientific unit) | `points`, `level`, `badges` | none |
| Person-describing | `UserProfile` | `Profile` | `auth_user` only | `UserProfile` | `Profile`, `UserProvince` |
| System and staff records | `DailyMetric`, `StatsEvent`, `ApiToken`, `FailedImage` | `NotificationLog`, `StatusLog`, client stores | `EmailRun`, `EmailLog`, SES tables, client stores | `EngagementEmail`, `StatusLog`, `SESStat`, `ClassificationSession` | `EmailLog`, `Digest`, `StatusLog`, `ContentEmbedding`, `DailyCounter`, site content |

Every application also carries the stock tables: Django's admin log, sessions and groups, and its
sign-in library's tables. Those are listed per application and all stay.

## 2. Fit for each new kind

| Kind | Fit | Why |
|---|---|---|
| Scientific unit and its subdivisions (campaign, mission, challenge) | **Shared reference entity** | Contributions and Measures already point at them; the Catalogue describes each once. LostAtNight and CitSciSort have no scientific-unit row; the application *is* one |
| Organisation | **Shared reference entity** | Geonity and the Observatorio both model one, and the Observatorio's are what Geonity's could point at. No external identifier exists anywhere |
| Team | **Shared reference entity**, membership **Stays** | LostAtNight's teams are public, made by volunteers, and may name a school. A team is an entity; who is in it is a Person-keyed membership |
| Instrument model | **Shared reference entity** | Many readings point at one model, with its validation flag. A second sensor application would point at the same models |
| Device | **Extension** of a contribution | Its model and a hash of its serial travel with the reading. Its owner and its dates stay |
| Station | **Shared reference entity**, location blurred | Many readings point at one fixed source; its point is often a home |
| Vocabulary terms | **Shared reference entity** where a term is meant across applications (topic, participation task, status, organisation type, province); **Extension** where it is one application's coding (CitSciSort categories, Geonity forms) | Topics in Geonity and the Observatorio are near-identical lists of 29 with no shared key |
| NASA photo, DOI | **Shared reference entity**, by external id only | NASA's `mission-roll-frame` and the DOI are stable; the local rows are not |
| Spectrum | **Extension** of the radiation contribution | Per track segment; belongs in the contribution note's extension row, now corrected there |
| Skip reasons, staff reviews, overlays | **Extension** of the contribution | Each is a dated label or derived geometry on one photo or one attempt |
| Coordinator annotations, private layer | **Stays** | Coordinator-only by design |
| Likes, bookmarks, follows | **Measure** per entity; rows **Stay** | Counts per entity are public already; which Person liked what is not |
| Debates, comments, community posts | **Measure** of counts; text **Stays** | Free text, authored, moderated locally |
| Private messages, blocks, reports, shares by email, chat questions | **Stays** | Correspondence, third-party addresses, and free text sent to an external service |
| Presence | **Measure** (active Persons per day, sign-ins by method) | A dated count. The raw rows stay, and their consent is the blocker (section 4) |
| Challenge participation, team membership | **Measure** (participants and contribution per challenge or team); rows **Stay** | Deletion already rewrites these totals (section 4) |
| Tutorial events, diploma downloads, search counts, entry attention counters | **Measure** | Dated counts with no Person in the figure |
| Achievements stored as rows | **Stays**; the Catalogue links | The spec's rule. LostAtNight's verify page recomputes a diploma live and dates it today, so there is no stored achievement to link to, only a code |
| `DailyMetric` (LostAtNight) | **Measure** | Thirteen keys per day; backfilled days carry no flag |
| Profile fields | **Profile attribute** | Section 3 lists them across the five |
| Visibility choices, consent records | **Stays** | Section 3 |
| Identity tables, tokens, logs, mail logs, caches, device stores, job records | **Stays** | They describe the system, not the work |

## 3. What is shared, and one shape for all

**Shared reference entities, across the five.**

| Type | LostAtNight | Geonity | OpenRed | CitSciSort | Observatorio |
|---|---|---|---|---|---|
| Scientific unit | the application | `Project` | `Project` (two types: radiation, light) | the application | `Project`, one per catalogued initiative |
| Subdivision | `Challenge`: dated, bounding box, three CP targets | none (`ended`, `published_at`) | `Mission` → `Campaign`: dated, optional password | `Challenge`: a stored filter, undated | none |
| Organisation | none | `Organization` | none | none (`institution` free text) | `Organisation`, `Platform` |
| Team | `Team` | none | none | none | none |
| Instrument | none | none | `DeviceModel`, `Device`, `Station` | none | none |
| Vocabulary | none | `Topic` (29, six languages), `HasTag` (5), `Type` (6) | none | `Category` with Ioannidis and RRI mappings; coined infrastructure names | `Topic` (29), `ParticipationTask` (20), `Status` (6), `OrganisationType` (6), and more |
| Third-party object | NASA photo | none | none | DOI | none |

**What is common is the shape, not the set.** Every reference entity, in every application, has an
integer key, a name, sometimes a translated description, sometimes a parent, and a creator. Nothing
else is common. One application's challenge is a dated campaign with tiers; another's is a saved
query. So a record per type would fit two applications and contradict three.

**The generic record.** One reference-entity record serves all five:

| Field | Meaning |
|---|---|
| `id` | `<app>:<type>:<pk>`, minted by the Catalogue, as for contributions |
| `type` | from a closed list the Catalogue owns: `scientificUnit`, `campaign`, `organisation`, `team`, `instrumentModel`, `instrument`, `station`, `concept`, `externalObject` |
| `name` | with its language declared as BCP 47, as the spec already requires of free text |
| `parent` | an `id`, for campaign → mission → scientific unit, or concept → broader concept |
| `sameAs` | external identifiers when they exist: DOI, NASA photo id, INE code, ROR, a device serial hash |
| `validFrom`, `validTo` | for the types that have dates: campaigns, challenges, missions |
| `extension` | the application's own JSON, behind a link, as for contributions |
| Sensitivity Label | mandatory, because a station or a contact can be personal |

**Each type maps onto a standard's class**, so the record is a projection away from each of them:

| Type | PPSR Core | STAplus / SensorThings | DCAT-AP and SEMIC | Other |
|---|---|---|---|---|
| `scientificUnit` | Project Metadata Model | none | `dcat:Catalog` or the publisher of a `dcat:Dataset` | schema.org `ResearchProject`, which the Observatorio already emits |
| `campaign` | none | `Campaign` (needs `termsOfUse`) | none | none |
| `organisation` | the project's `ownership` and partners | `Party`, role `institutional` | `foaf:Agent`, `org:Organization` | ROR as `sameAs` |
| `team` | none | none, STAplus has no group | `org:Organization` | none |
| `instrumentModel`, `instrument`, `station` | none | `Sensor`, `Thing`, `Location` | none | SOSA/SSN |
| `concept` | the PPSR `projectTopic` and task vocabularies | `ObservedProperty` for measured quantities | `skos:Concept` in a `skos:ConceptScheme`, as DCAT-AP themes are | EU-Citizen.Science's topic lists, unchecked (section 5) |
| `externalObject` | none | `Relation` with `externalResource` | none | DOI |

**Why this holds against future EU standards.**

- DCAT-AP is the one with traffic, and it is the reference model EN 304 199 names. A projection
  needs a publisher (`organisation`), a theme (`concept`) and the dataset's subject
  (`scientificUnit`). All three are here.
- STAplus is adopted but has no machine-readable schema and three drafted successors, so we borrow
  its classes and claim nothing. Of the drafts, 26-040 (Party context) and 26-055 (GDPR profile)
  are the ones to watch.
- PPSR Core stays a vocabulary.
- A type added later, say a `dataset` in DCAT's sense, is a new value in the list, not a new
  record.

**Person-describing data across the five.**

| | LostAtNight | Geonity | OpenRed | CitSciSort | Observatorio |
|---|---|---|---|---|---|
| Profile model | `UserProfile` | `Profile` | none | `UserProfile` | `Profile` (about 35 fields) |
| Display name | `username`, generated, not chosen | `username`, names | `first_name`/`last_name`, Google only | profile names (a second store beside `auth_user`) | `user.name`, `surname`, `handle` |
| Country | yes, public | yes | no | yes | yes, and a province |
| Language | no | yes, from `Accept-Language` | device only | no | yes |
| Affiliation | no | through organisations | no | `institution`, free text | `organisation`, self-declared, unconfirmed |
| Biography, picture | both | both, plus a cover | Google's picture, unused | no | both |
| Other | city, private | none | none | field of study | title, interest areas, ORCID unverified, four social links |
| Hidden | `visible`, default on: anonymises, still counted | `visibility`, default on: filters one listing and member names | none | `is_profile_public`, default off: "Anonymous", still counted | `profileVisible`, default off; `contentVisible`, default on |
| Consent record | privacy acceptance and version, sign-up form only | terms and privacy with a version string the client sends | none | terms and privacy versions, gated | none |
| Broker arrival gets consent | no | through a client prompt; cancelling leaves an account without one | no | yes, before any other request | no |
| Mail preference | newsletter, cookies | newsletter (accepted and revoked) | none per Person | newsletter, activity emails (default on) | five switches, all default on |
| Membership | teams, challenges | organisations, project administration, private projects | campaign participants (staff) | challenges | editors, country manager |

**Hidden is not one switch.** Two defaults are on and two are off. One anonymises, two filter, one
hides a link. In LostAtNight and CitSciSort a hidden Person still counts and ranks. OpenRed has none.
Each of the other four ignores its own switch somewhere; the places are recorded privately. A
cross-application view therefore cannot honour "Hidden" as one value. It needs the strictest
reading — a Person hidden anywhere is hidden everywhere — or a Hidden of the Broker's own, which
would be a Profile attribute.

**Consent is not one record either.**

- CitSciSort's version is a string with no link to a text.
- Geonity's version is whatever the client posts.
- LostAtNight writes its version only from a sign-up form that is now closed.
- OpenRed and the Observatorio record nothing.

The shape a shared consent record would take is ISO/IEC TS 27560, profiled in W3C DPV. It is a
precondition the Catalogue checks, not content it holds.

## 4. What blocks it

**Consent, presence above all.** Presence is the most wanted Measure and the least covered:

- No application's privacy text lists the presence rows it keeps: sign-in times and methods, active
  days, time on site.
- No Broker arrival is asked about them.
- The Broker owns the other half. Keycloak records sign-ins itself, so a presence Measure built from
  the applications counts sessions the Broker could count once.

**What the Broker owns.**

- The address, the `sub` and the email verification are the Broker's. Every application keeps a
  copy, and none should send it.
- A Broker arrival brings no name: the scope is `openid email` everywhere. Each application then
  invents one:
  - LostAtNight: from the address's local part;
  - CitSciSort: a generated handle;
  - the Observatorio: what it does is recorded privately.

  A Profile service would end that, which is the case for one.

**Deletion and cascades.**

- **Every reference entity is hard-deleted, and most cascade.**
  - Deleting an account deletes:
    - the organisations it created, in Geonity;
    - every catalogue entry it created, in the Observatorio, and with them other people's events;
    - teams, once the owner is alone, in LostAtNight.
  - Deleting a LostAtNight batch silently widens a challenge to every batch.
  - CitSciSort's `populate_categories` and `--reset` recreate or delete terms, and past labels go
    with them.
- **A Measure computed from rows that cascade changes the past.** LostAtNight's challenge totals and
  tiers drop when a participant deletes their account. The spec's documents are complete, never
  incremental, so the next document simply disagrees with the last. A reference entity needs a
  tombstone the Catalogue keeps, or its id dangles.

**Unstable ids.**

- NASA photo keys change on every resync.
- CitSciSort's category keys change on every reload.
- The Observatorio's vocabulary fixtures and Geonity's carry no primary keys, so ids follow load
  order. Geonity's migration `0035` assumes 1 to 29.
- OpenRed's spectrum keys change on every reprocess.
- What survives a reload is the external id (NASA, DOI, INE, serial) or a code (`Status.status_code`,
  `Category.code`). The `sameAs` field exists for this.

**Third-party rights.**

- Web of Science records: only the DOI and the labels travel, as the contribution note found.
- NASA photographs carry NASA's terms, which were not read.
- OpenRed's weather comes from Open-Meteo, whose licence was not read. Weather stays in OpenRed
  either way.

**Personal data inside entities.**

- A station's point, often a home.
- An organisation's or a catalogued project's named contact and address: a third party who agreed
  to nothing.
- A device's owner and serial.
- A team's name, which may name a school.

Each needs a Sensitivity Label of its own and, for a station, blurring at ingest.

## LostAtNight

`gdalface` at `e347808`. Packages read: django-allauth 65.15.0, django-rq 2.10.2.

**Covered.**

- `GeoAttempt`, `Image`: contribution note.
- `GeoAttemptsByUserByDay`: panels note, Person and Presence.
- `EmailAddress`, `SocialAccount`: panels note, Population and Attribution.
- `SocialApp` and `SocialToken` are empty; `EmailConfirmation` is unused.
- Stock tables. `django_rq.Queue` has no table.

**New.**

- **`SkipReason`** (`models.py:661-687`): a volunteer's reason for skipping a photo.
  - `reason`: one of `not_night`, `no_city`, `too_hard`, `bad_image`, `none`.
  - The image is CASCADE; the attempt and the user are SET_NULL, so an anonymous skip and a
    deleted account's skip look the same.
  - Staff-only statistics.
  - `park_by_votes` counts rows, not people.
  - Fit: **Extension**, a dated label on a photo.
- **`AttemptReview`** (`review/models.py:41-58`): a staff verdict, ok or not ok, unique per attempt
  and reviewer, updated in place. Staff-only, despite a docstring that says volunteer. Fit:
  **Extension**.
- **`AttemptOverlay`** (`review/models.py:15-38`): a derived footprint per attempt, rebuilt by a job
  every 15 minutes. It holds a polygon, a bounding box and `area_km2`. Fit: **Extension**, a
  derived *where*.
- **`NasaPhoto`** (`models.py:595-658`): NASA's catalogue, synced by command.
  - The key changes on every resync (`sync_nasa_catalog.py:146-150`).
  - NASA's `mission-roll-frame` id is unique and stable (`:638`).
  - Staff only.
  - Fit: **Shared reference entity**, by NASA id.
- **`Expedition`** (`models.py:198-203`): number and crew names. Public. Fit: **Stays**.
- **`Batch`, `FailedImage`** (`models.py:137-196`, `:509-536`): the staff import queue. Deleting a
  batch nulls `Challenge.batch`, which widens that challenge to every batch (`:222-226`,
  `:306-307`). Fit: **Stays**.
- **`Challenge`** (`models.py:219-364`): made by staff.
  - Fields: name, description, optional batch, `start_at` before `end_at`, bronze, silver and gold
    targets in CP, pause, bounding box.
  - Status is derived, not stored. Public.
  - Fit: **Shared reference entity**, a campaign.
- **`ChallengeParticipant`, `ChallengeEnrollmentPeriod`** (`models.py:367-454`):
  - user CASCADE; one active enrolment per account;
  - one period per stint; backfilled periods are flagged;
  - a `verify_code`.
  - Deleting an account lowers the challenge's total and tier.
  - Fit: **Measure** (participants and CP per challenge); rows **Stay**.
- **`Team`** (`teams/models.py:22-77`): made by any volunteer.
  - Name unique, slug stable, free description, open or by invite code.
  - Deleted by its owner when alone, cascading memberships.
  - Public. The privacy text says 14 and over, and a team may name a school.
  - Fit: **Shared reference entity**.
- **`TeamMembership`** (`teams/models.py:80-165`):
  - user CASCADE; owner or member;
  - one row reused, so only the last stint's dates survive;
  - baselines and banked counters;
  - an owner who leaves passes the team to the longest member.

  Fit: **Measure**; rows **Stay**.
- **Achievements.** Tiers, medals, badges and streaks are computed, not stored (`diplomas.py:26-33`,
  `:71-85`). What is stored:
  - `UserProfile.diploma_code` (`user_profile/models.py:65`);
  - `ChallengeParticipant.verify_code`;
  - `DiplomaDownload` rows: kind, challenge, date.

  `/verify/<code>/` recomputes live and dates the result today (`diplomas.py:128`), so what a
  diploma said when issued is recorded nowhere. Fit: **Measure** for downloads; the achievement
  **Stays**.
- **`DailyMetric`** (`models.py:574-592`): one value per date and key, thirteen keys
  (`timeseries.py:126-140`). Backfilled days are indistinguishable. Fit: **Measure**.
- **`TutorialEvent`** (`models.py:485-506`): tutorial steps.
  - Open to anonymous visitors, for whom it creates a database session.
  - Fit: **Measure**; rows **Stay**.
- **`StatsEvent`** (`models.py:539-571`): staff chart markers. Fit: **Stays**.
- **`ApiToken`** (`user_profile/models.py:88-117`): a staff export token. Fit: **Stays**.
- **Presence.** Recorded in three places:
  - `auth_user.last_login` and `date_joined`;
  - `SocialAccount.last_login`, which also stores the decoded ID-token claims in `extra_data`
    (`settings.py:370`);
  - sessions of 10 hours (`settings.py:261`).

  Only the last value is kept. Fit: **Stays**.

**Person-describing.** `UserProfile` (`user_profile/models.py:38-65`).

- Profile attributes:
  - `bio`, private to the Person;
  - `profile_pic`, public unless Hidden;
  - `country`, public, and still scored in the country ranking when Hidden (`views.py:584-594`);
  - `location`, a city, private.
- The display name is `auth_user.username`. The Person does not choose it. A Broker arrival gets
  the address's local part unless the token carries `preferred_username`; the scope is
  `openid email` (`settings.py:341`).
- Visibility: `visible`, default on (`models.py:47`).
  - It anonymises the username, picture and country, and the Person is still counted and ranked.
  - The help text says a hidden Person "will not appear in public rankings" (`forms.py:37`), which
    the code does not do.
  - It is ignored in places recorded privately.
- Consent:
  - `privacy_accepted_at` and `privacy_policy_version` (`models.py:50-51`) point at
    `legal/privacy.html`, version `2026-05-02` (`settings.py:471`). `terms.html` has no version.
  - Only the closed sign-up form writes them (`forms.py:57-69`), so a Broker arrival has none.
    `privacy.html:74` promises to ask again, and nothing does.
  - The newsletter flag defaults to off, but `send_bulk_email` mails every verified address except
    explicit unsubscribers (`send_bulk_email.py:128-155`). Broker arrivals are included.
  - Cookie consent is stored (`:58-60`).
  - The privacy text's data list (`privacy.html:18-22`) leaves out:
    - teams;
    - skip reasons;
    - review votes;
    - tutorial events;
    - diploma downloads;
    - the Broker link.
  - The terms grant a perpetual research licence, attributable to the username unless Hidden
    (`terms.html:17`).

## Geonity

`citsci-api` at `5d006da`, `Geonity` at `3abaad6`. Packages read:

- Django 5.2.12
- djangorestframework 3.14.0
- django-allauth 65.15.0
- dj-rest-auth 7.2.0
- django-rq 2.10.2, rq 1.16.2, rq-scheduler 0.13.1
- django-db-logger 0.1.13
- django-countries 7.6.1
- drf-spectacular 0.29.0

**Covered.**

- `Observation`, its images and audio, `FieldForm`, `Question`: contribution note.
- `ProjectStatusLog`, `ProjectMembership`, `Project.administrators`, `NotificationLog`,
  `SignInToken`: panels note.
- `SocialAccount`: panels note, Attribution.

**New.**

- **`Project` as a reference entity** (`project/models.py`):
  - topics, tags and organisations, as M2M;
  - countries, or global;
  - a cover image;
  - `anonymous_token`: a shareable capability for Anonymous Contribution, rotated on demand, so it
    **Stays** as a credential.

  Fit: **Shared reference entity**.
- **Likes** (`Project.likes`, `project/models.py:42`): a toggled M2M with no timestamp, listed on
  the Person's profile. Fit: **Measure** per scientific unit; rows **Stay**.
- **Vocabularies.**
  - `Topic` (`project/models.py:15-21`): 29 rows, labels in six languages from migrations `0028` and
    `0035`, which assume keys 1 to 29.
  - `HasTag` (`:23-27`), 5 rows, and organisation `Type` (`organizations/models.py:9-13`), 6 rows.
  - All are fixtures, and no API writes them.

  Fit: **Shared reference entity**. The Observatorio has a `Topic` list of the same length
  (section 5).
- **`Organization`** (`organizations/models.py:15-31`):
  - name, URL, multilingual description, type, logo, cover, countries;
  - a named contact (`contactName`, `contactMail`);
  - creator (CASCADE), administrators, members;
  - `Invitation` (`:33-66`): an email, a role, a status, valid for 30 days.

  Made by any signed-in account. Public. There is no external identifier.

  Fit: **Shared reference entity**. Membership **Stays**. The contact stays: it is a third party.
- **Project administration by invitation** (`ProjectInvitation`, `project/models.py:183-210`):
  pending, accepted, rejected or expired; never deleted except by cascade. Fit: **Stays**, as a
  membership record.
- **Coordinator annotations, private layer** (`ProjectObservationField`,
  `markers/models.py:66-119`; `ObservationFieldValue`, `:122-135`):
  - `public` defaults to False (`:105`);
  - values record their editor, with no history;
  - `required` is stored and not enforced.

  The public layer is in the contribution note. Fit: **Stays**.
- **`ObservationEmailLog`** (`markers/models.py:138-162`): a coordinator's mail to a contributor,
  with its full body. It is never pruned. Fit: **Stays**.
- **System.**
  - `StatusLog` at ERROR level, with no pruning.
  - rq and rq-scheduler state in Redis.
  - Caches and throttle counters keyed by IP and anonymous id.
  - Two per-client API keys in settings, which identify a platform, not a Person.
  - allauth `EmailAddress`. For a Broker arrival, `verified` is copied from the claim.
  - `django_session` rows, one per API sign-in (`REST_SESSION_LOGIN`).

  Fit: **Stays**.
- **Device stores.**
  - Web: the token, the anonymous id (never cleared, and no flow claims anonymous contributions at
    sign-in), the language.
  - Flutter: an offline SQLite database of projects and pending contributions
    (`flutter/lib/services/offline_service.dart:34-103`), media copies, preferences, map tiles.

  A queued contribution's time and attribution are those of its upload, not its capture. Fit:
  **Stays**, on the device.

**Person-describing.** `Profile` (`users/models.py:11-59`), made for every account by a signal.

- Profile attributes:
  - `biography`;
  - `country`;
  - `language` (from `Accept-Language` at registration; groups digests);
  - `cover`;
  - `auth_user` names.
- A Broker arrival gets none of them; names only if the claims carry them, and they do not.
- Visibility: `visibility`, default on (`:14`).
  - It filters one listing and shows hidden organisation members as "Anonymous".
  - A Broker arrival gets it on without being asked.
- Consent:
  - `terms_accepted_at`, `terms_version`, `privacy_accepted_at`, `privacy_version` (`:22-25`).
  - The version is whatever the client posts (`users/api/serializers.py:227-239`); the clients send
    `2025-04`.
  - The web and Flutter clients prompt when `terms_accepted_at` is null. That covers Broker arrivals,
    but cancelling leaves the account created with no consent, and a new version never prompts.
  - The terms address project creators, not volunteers (`en.json:403`).
  - The privacy text says no marketing mail is sent (`en.json:346`), yet a newsletter exists:
    - Migration `users/0007` set `newsletter_accepted_at` to its own run time on every profile that
      existed then; its docstring says that is not a consent.
    - A Broker arrival is not asked.
- Membership:
  - organisation administrator or member;
  - project co-administrator;
  - private-project member (`ProjectMembership`, which records only that the password was entered).

## OpenRed

`OpenRed` at `1c3de09`, `openred-react` at `cdc134e`. Packages read:

- Django 4.2.17
- django-allauth 65.0.2
- djangorestframework 3.15.2
- dj-rest-auth 7.2.0
- django-rq 3.0.0
- rq-scheduler 0.14.0
- django-ses 4.2.0

Which version is deployed stays open.

**Covered.**

- `RadiationMeasurement` (`measures/models.py:372`), `LightPollutionMeasurement` (`:564`), `Track`
  as the parent unit: contribution note.
- Project and station pages, digests, monthly report: panels note.

**New.**

- **`Project`, `Mission`, `Campaign`** (`missions/models.py:4`, `:88`, `:160`): a three-level
  context.
  - Made by staff in the admin; the API is read-only.
  - `Project`: type (radiation or light), `is_active`, `is_public`, settings JSON.
  - `Mission` and `Campaign`: required start and end dates, which gate nothing; names are unique
    within their parent.
  - A campaign may carry a password for uploads.
  - Deleting a project cascades to its missions, campaigns, stations and readings.
  - Fit: **Shared reference entity**.
- **Campaign participants** (`missions/models.py:209-215`):
  - an M2M with no date, role or status;
  - written by staff only;
  - uploading into a campaign does not add anyone.

  Fit: **Stays**.
- **`DeviceModel`** (`devices/models.py:19-61`):
  - name, manufacturer, version, technology, picture, maximum range with no unit;
  - `validatedByOpenRed`.
  - Made by staff, or auto-created unvalidated on upload.
  - Fit: **Shared reference entity**.
- **`Device`** (`devices/models.py:63-190`):
  - fields: model, unique serial, a hash of the serial, owner (SET_NULL), purchase and calibration
    dates, ingest token hash;
  - an existing serial is reused whoever uploads, so a device can be shared;
  - an upload without a serial lands on one shared unknown device;
  - deletion is refused while readings exist.
  - Fit: **Extension** (model and hash); the owner and the dates **Stay**.
- **`Station`** (`measures/models.py:1112-1228`): a fixed source bound one to one to a device.
  - Owner CASCADE, project, coordinates to 8 decimals, expected interval.
  - `status` is written every two minutes by a watchdog and stored on the row; transitions are only
    logged.
  - Its readings survive its deletion.
  - Fit: **Shared reference entity**, blurred.
- **`Spectrum`** (`measures/models.py:1026-1109`): a gamma histogram per track segment.
  - Calibration polynomial and channel counts.
  - Keys change on every reprocess; the track and index together are steadier.
  - Fit: **Extension**; it is now in the contribution note's extension row.
- **`Track` as an upload job.**
  - Fields: status, error, sync fields, a client id unique per creator, the stored original file.
  - Fit: **Stays**.
- **`WeatherCache`** (`measures/models.py:7-160`): Open-Meteo weather per H3 cell and hour. It
  outlives the readings that created it. Fit: **Stays**.
- **`ContributionMilestone`** (`measures/models.py:1230-1270`): frozen history. Its detection task
  was removed. The monthly report computes milestones from live counts
  (`monthly_report.py:324-341`). Fit: **Stays**.
- **`EmailRun`, `EmailLog`** (`measures/models.py:1273-1340`): one run per kind and month, and one
  mail per address.
  - The digest payload holds the Person's own figures, usual hour and best reading's place
    (`activity_digest.py:473-559`).
  - Never deleted.
  - Both mailings are off by default.

  Fit: **Stays**.
- **System.**
  - The admin log and the SES tables (`BlacklistedEmail` is never written).
  - Redis queues, the scheduler and the throttle cache.
  - The geocoding cache file (`data/geocache.json`).
  - Media.
  - In the browser, the token and filters.
  - `IbercivisAccountSignOut` keeps the Broker's sign-out address per token.

  Fit: **Stays**.

**Person-describing.**

- There is no profile model. `auth_user.first_name` and `last_name` are filled only by Google
  sign-up, and they name the Person in four mailings.
- Google accounts also carry name, picture and locale in `SocialAccount.extra_data`, unused.
- The language lives only in the browser.
- There is no visibility choice.
- No consent is recorded; the texts are accepted by use (`legal.json:113`).
- The privacy text promises data used "in an aggregated and anonymous form" (`legal.json:142`),
  while readings are kept and served one by one.
- Mail has no per-Person switch: the two mailings are switched for the whole deployment
  (`settings.py:659-661`).
- Presence beyond `last_login`: `SocialAccount.last_login` and `Token.created`.

## CitSciSort

`citscisort` at `e5d2b5e`. Packages read:

- Django 4.2.7
- djangorestframework 3.16.1
- django-allauth 0.57.0
- dj-rest-auth 5.0.2
- django-ses 3.5.2
- django-db-logger 0.1.13
- django-rq 3.0.0
- rq-scheduler 0.14.0
- django-countries 7.6.1

Paths below are under `api/apps/classifications/` unless named.

**Covered.**

- `Abstract`, `Classification`, its M2M links, `GoldStandard`: contribution note.
- `DailyActivity`: panels note, Presence. It is written only on requests authenticated by token
  (`authentication.py:29-37`); session requests leave no row.
- Challenge pages and consent gate: panels note.

**New.**

- **`Category`** (`models.py:11-98`):
  - code, type, parent;
  - mappings to Ioannidis pillars and RRI keys;
  - conditional display.

  `populate_categories` deletes every row and recreates them, so the keys change on every reload.
  Fit: **Shared reference entity** for its external mappings; the codes **travel** with each
  label.
- **`Infrastructure`, `MetaAspectSuggestion`** (`models.py:101-234`): names coined by volunteers or
  seeded.
  - Fields: unique name, slug, type, URL, aliases, `is_verified`, usage count, creator.
  - `--reset` deletes verified rows and the labels that used them.
  - Fit: verified infrastructures are a **Shared reference entity**, since platforms and apps are
    what other Brokered Apps are. Unverified names are **Extension**.
- **`Keyword`, `WosCategory`** (`models.py:894-994`): derived from the licensed corpus and never
  deleted. Fit: **Stays**.
- **`Challenge`, `ChallengeParticipation`** (`models.py:997-1173`):
  - A challenge is a stored filter: general, keyword, journal or WoS category.
  - Made by `populate_challenges` (`populate_challenges.py:32-75`) as well as in the admin.
  - Undated.
  - Participation is joined and left by the Person, and a leave deletes the row.
  - Fit: the challenge is a **Shared reference entity**; participation **Stays**.
- **`AbstractDebate`, `DebateComment`** (`models.py:653-754`): a thread on an abstract.
  - Moderated by its initiator and staff.
  - Comments are soft-deleted and keep their text.
  - Fit: **Measure** of counts; text **Stays**.
- **`Notification`** (`models.py:757-832`): debate activity for one recipient. Fit: **Stays**.
- **`SavedAbstract`, `FollowedDebate`** (`models.py:487-564`): bookmarks with private notes and
  tags, and follows. Fit: **Stays**; counts per abstract could be a Measure.
- **`SharedAbstract`, `SharedDebate`** (`models.py:567-650`): one mail per share. Each keeps the
  recipient's address, a third party who agreed to nothing. Fit: **Stays**.
- **`ClassificationSession`** (`models.py:469-484`): no client writes it. Fit: **Stays**, dead.
- **`EngagementEmail`** (`models.py:835-891`): one row per milestone, re-engagement or newsletter
  send. The newsletter payload keeps the consent time that withdrawal erases from the profile. Fit:
  **Stays**.
- **`IbercivisIdToken`** (`authentication/models.py:5-20`): the Broker's ID token, kept for sign-out.
  Fit: **Stays**.
- **System.**
  - `StatusLog` at WARNING and above, with no pruning.
  - `SESStat`.
  - The admin log.
  - rq in Redis.
  - `media/stats.json`, which is the Measure source.

  Fit: **Stays**.

**Person-describing.** `UserProfile` (`models.py:237-362`), made by a signal for every account.

- Profile attributes:
  - `first_name` and `last_name`, a second store beside `auth_user`'s;
  - `country`;
  - `institution`, free text;
  - `background`, a field of study.
- `wants_in_acknowledgments` and `wants_paper_collaboration` are stored and read by nothing.
- `points`, `level` and `badges` are the only achievement storage. They are set in the admin, with
  no dates.
- Visibility: `is_profile_public`, default off (`:297`).
  - A private Person shows as "Anonymous", and still counts and ranks.
  - It is enforced per serializer; the exceptions are recorded privately.
- Consent: `terms_version_accepted`, `terms_accepted_at`, `privacy_version_accepted`,
  `privacy_accepted_at` (`:335-344`), one current pair and no history.
  - The version `04-26` lives in settings and the client. The texts sit in the JavaScript bundle with
    no version string; no old text is kept.
  - A Broker arrival is gated until it accepts (`permissions.py:19-45`).
  - The privacy text names Google sign-in and not the Broker (`react-code/src/pages/About.jsx:779-780`).
- Mail:
  - The newsletter defaults to off.
  - Activity emails default to **on** (`models.py:319`) and are never asked about.
- Membership: challenges only.

## Observatorio de la Ciencia Ciudadana

`refactored_platform` at `0d85487`. Packages read:

- django-authtools 2.0.1
- django-rated-reviews 1.0.1
- social-auth-app-django 5.6.0
- django-oauth-toolkit 3.0.1
- django-oidc-provider 0.8.3
- djangorestframework 3.16.1
- djoser 2.3.1
- django-summernote 0.8.20.0
- easy-thumbnails 2.10.1
- django-db-logger 0.1.13
- django-rq 4.1.0
- django-cookie-law 2.2.0
- django-extensions 3.2.3

The last five the application imports are pinned only in `requirements-local.txt`. Paths below are
under `src/`.

**Covered.**

- `Project`, `Resource`, `Event`, `Publicacion`, `Review`, `ProjectCountry`, provinces: contribution
  note.
- Approval, stats tabs, digests, the email log in the admin: panels note.

**New.**

- **Catalogue entries as reference entities.** `Project`, `Resource`, `Event`, `Organisation`,
  `Platform` share one ownership model (`core_code/api/collaboration.py:1-25`):
  - one creator, editors, emailed invitations valid for 7 days;
  - a creator transfer for all but events.

  Identity, contacts and lifecycle:
  - **Keys.** Integer keys and `/project/<pk>`. `originUID` is free text: one importer dedupes on
    origin and `originUID`, the other on `originUID` alone.
  - **Contacts.** `Project.author` and `author_email` (`projects/models.py:215-216`) and an
    organisation's `contactPoint` name a third party, shown publicly.
  - **Approval.** Organisations and platforms are born approved; the others start pending.
  - **Deletion.** Deleting a creator's account deletes every entry it created. An organisation
    takes with it the projects and events whose main organisation it is, whoever made them.

  Fit: **Shared reference entity** for `Project` and `Organisation`. `Resource`, `Event` and
  `Platform` qualify too, once another application points at one. Editors, invitations and
  transfers **Stay**.
- **Vocabularies.**
  - Staff fixtures:
    - `Status` with a stable `status_code`;
    - `Topic` (29);
    - `HasTag`;
    - `DifficultyLevel`;
    - `ParticipationTask` (20);
    - `GeographicExtend`;
    - the resource vocabularies;
    - `OrganisationType`;
    - `SpanishProvince` by INE code.

    Most fixtures carry no primary keys.
  - Coined by creators: `Keyword`, `FundingBody`, `Author`, `InterestArea`.
  - Deleting a status, difficulty, category or organisation type cascades into entries.

  Fit: **Shared reference entity** for topic, participation task, status, organisation type and
  province. The rest **Stays**.
- **Presence.**
  - `LoginEvent` (`profiles/models.py:185`): one row per sign-in with its method. `ibercivis` is
    written but not among the declared choices.
  - `ActiveDay` (`:221`): written by middleware or rebuilt by a command.
  - `Profile.total_time_seconds` and `last_activity` (`:134-135`).
  - `ProfileStats`: visits to a profile.
  - `VisitaDia`: community visits.

  Fit: **Measure**; rows **Stay**.
- **Entry attention.** Daily accesses, likes, bookmarks and external clicks per entry, staff
  excluded (`core_code/utils.py:60-90`). Fit: **Measure**.
- **Likes and bookmarks**, per entry kind and in the community. Mostly untimed. `projects.Likes` has
  no uniqueness, though a docstring claims one (`core_code/api/engagement.py:4-6`). Fit: **Stays**.
- **Search logs** (`projects/models.py:407-429` and siblings): the text, topic, place and count, plus
  the IP address and user agent. Fit: **Measure** for counts; IP and agent **Stay**.
- **Community** (`comunidad/models.py`):
  - posts;
  - notifications;
  - private messages: conversations and messages;
  - blocks;
  - reports with name snapshots.

  Messages and resolved reports are purged after 365 days; unresolved reports stay. Fit: **Stays**;
  `VisitaDia` is a **Measure**.
- **Chat** (`embeddings/models.py:82-140`):
  - every question and answer, with tokens and timings;
  - anonymous sessions included;
  - each question sent to an external language-model service.

  Deleting a thread blanks the texts and keeps the row. Fit: **Stays**.
- **`ProjectStatsSnapshot`** (`projects/models.py:380-404`): another application's `participants`,
  polled hourly. Fit: **Measure**, held as a reading of someone else's figure.
- **Mail.**
  - `EmailLog`, every outgoing mail, never purged.
  - `Digest`, `DigestContent`.
  - `OutreachRecipient`: project contacts mailed on weekdays, which outlive their projects.
  - `ProjectRenewalToken`.

  Fit: **Stays**.
- **Site content and system.** Pages, posts, help texts, attachments, thumbnails, `StatusLog`, the
  embeddings index, the admin log, OAuth2 and OIDC provider tables. Fit: **Stays**.

**Person-describing.** `Profile` (`profiles/models.py:128`), about 35 fields, plus `UserProvince`.

- Profile attributes:
  - `user.name`, `surname`;
  - `picture`;
  - `handle`, changeable once;
  - `title`;
  - `bio` in five languages;
  - interest areas;
  - `organisation`, self-declared, unconfirmed;
  - `country` and province;
  - four social links;
  - `orcid`, unverified;
  - `preferred_language`.
- A Broker arrival brings no name.
- Visibility: `profileVisible`, default off (`:108`), and `contentVisible`, default on (`:109`).
- Five mail switches, all default on.
- No consent is recorded. The terms and privacy texts are dated only in their page text. The Broker
  button carries no terms notice (`themes/spain/templates/accounts/login.html:42-51`).
- Membership:
  - editor grants by email;
  - the country manager, set in the admin;
  - self-declared organisation.

## 5. Questions the code could not settle

- **Shared vocabularies.** Whether Geonity's and the Observatorio's 29 topics, 5 tags and 6
  organisation types are the same lists, and whether they come from EU-Citizen.Science's. If they
  do, the `concept` type has a scheme to point at.
- **Organisation overlap.** Whether the Observatorio's organisations and Geonity's overlap, and
  under which names. Neither carries a ROR id.
- **Keys of fixture-loaded vocabularies in production**, for both applications.
- **Consent populations.**
  - How many accounts hold each consent version.
  - How many Geonity Broker arrivals cancelled the prompt.
  - How many Geonity profiles carry migration `0007`'s newsletter date.
- **Mail runs.** Whether LostAtNight's `send_bulk_email` has run, and whether CitSciSort's
  engagement mail is on.
- **Achievement rows.** How many CitSciSort profiles have `points`, `level` or `badges` set at all.
- **Devices.** How many OpenRed devices are shared across Persons, and how many models are validated.
- **Volumes.** The volume of debates, community posts, shares, chat questions and coordinator mails.
- **Third-party terms.** NASA's terms for the astronaut photographs; Open-Meteo's licence.
- **Teams.** Whether any LostAtNight team names a school.
