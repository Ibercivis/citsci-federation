<!-- Research note, not a decision. Read on 9 December 2026 against each application's `federation`
     branch: `gdalface` e347808; `citsci-api` 5d006da and `Geonity` 3abaad6; `OpenRed` 1c3de09 and
     `openred-react` cdc134e; `citscisort` e5d2b5e; `refactored_platform` 0d85487. Each was also
     walked in its local environment with seeded data. Production was not read. Weaknesses found on
     the way are in docs/private/security-findings.md, never here. Issue #433. -->

# Statistics and administration panels in the Brokered Apps

**Verdict.** A foundation-wide panel is worth building in its aggregate shape first, and what it
costs is a contract, not computation: four applications already compute the figures and the
Observatorio already polls `stats.json`, but no two count `participants` the same way. The Person
shape waits for ADR-0024's decision, because only an account that arrived through the Broker carries
a Person Identifier and no application holds a consent that covers the join. A monthly mail is the
one third shape worth building. The Broker makes little in the panels dead and nearly every identity
action duplicated; registration, the duplicate ADR-0007 closes, is still open in Geonity, OpenRed and
CitSciSort.

**Read on only if** you are writing the stats contract or the ADR that places a shared panel,
building a cross-application view of one Person, or closing an application's identity routes. The
two decisions follow, then what the five say together, the matrix, and one section per application
with file references and the questions only production can settle.

## Decision 1: a foundation-wide panel

### The aggregate shape: worth building now

Four of the five already compute what a per-application panel needs, two serve it as
`/.well-known/stats.json`, and the Observatorio already polls that file from any project that names
one. What does not exist is a contract anyone owns: the two servers mean different things by the same
field. The contract has to fix four things before a figure from one application can stand beside
another's:

- **Who `participants` counts.** The five follow five rules (the Population row). The rule the
  reading supports is distinct accounts with at least one contribution in the period, deleted
  accounts left out. Every application with a contribution unit can compute it. A count of accounts
  is not that rule: CitSciSort and the Observatorio count accounts that never did anything.
- **The unit, named per application.** A task, an observation, a reading taken once a second and a
  classification wanted five times are not one quantity (the Unit row). The panel shows each
  application's figures in its own unit and never sums them across applications. A foundation total
  of people is the Person shape's, not this one's.
- **Anonymous contributions apart**, as volume only (ADR-0006). LostAtNight and Geonity have them;
  OpenRed and CitSciSort have none by construction.
- **"Active" means contributed.** Three applications record no presence apart from contributions
  (the Presence row), so a presence-based figure would be missing from three of five.

No application has to expose history. Only LostAtNight snapshots state, so a trend across
applications is built from each day's figures as they are read, which is what the Observatorio
already does with `participants`.

What each application would expose:

| Application | Against that contract |
|---|---|
| LostAtNight | Serves it. Add anonymous contributions, which `metrics.py` already computes, and move `participants` to the contract's rule |
| Geonity | A public view over the staff-only `stats/metrics.py`. Anonymous browser ids leave `participants` and become anonymous volume |
| OpenRed | Serve `stats.json` from what `/api/stats/global/` computes; add active users; stop counting null-user readings as one contributor |
| CitSciSort | Add `contributions_total` (valid classifications) and active users, both computed for its overview; `participants` becomes classifiers, not accounts |
| Observatorio | Nothing: it has no contribution unit. It is the contract's only consumer. Its catalogue figures — entries by topic and place, search demand — are a different shape, and only it has them |

### The Person shape: worth building after ADR-0024's decision

The join is the same in all five: Person Identifier, to the `uid` of the account's `ibercivis`
social login, to the Django `User`. Each application already computes the Person's own figures, for
the Person's own session:

| Application | The Person's figures today | What a panel would need |
|---|---|---|
| LostAtNight | `UserProfile` counters (tasks, control points, time) and a daily series, rendered in the personal area; no endpoint | An endpoint over those |
| Geonity | `/api/users/me/impact/`, on client time | The same figures keyed by Person Identifier, on a stated clock |
| OpenRed | `/api/users/me/stats/`, lifetime figures on device time | The same, keyed by Person Identifier |
| CitSciSort | `/api/stats/me/`, on server time | The same, keyed by Person Identifier |
| Observatorio | The entries the Person created or edits, and their profile visits; no contribution figures | Entries run, if the panel wants them; there is no work to count |

Three things stop it now:

- **Reach.** Only an account that arrived through the Broker carries a Person Identifier. Every
  existing account, and every account the open registration routes still create (decision 2), is
  invisible to it. How many accounts that leaves out is a production count nobody has taken in any
  of the five.
- **A service endpoint in five applications.** Today's Person figures answer the Person's own
  session. A panel needs each application to answer a service, keyed by Person Identifier: new
  authenticated surface in five codebases, which is the cost `docs/agents/brokered-app-integration.md`
  weighs.
- **No consent basis.** Three applications keep three different local consent records, two keep
  none, and none of them covers joining one Person's activity across applications.

Two lesser costs come with it: four clocks (server time, UTC, client time, device time), and five
meanings of deletion (the Erasure row).

### Third shapes: a monthly mail; the rest stay in their application

- **A monthly mail is worth it.** Four applications already mail figures, to three audiences:
  Geonity, OpenRed and the Observatorio monthly, to coordinators, staff or the Person; CitSciSort to
  the Person on milestones and as reminders. A foundation panel can be a mail before it is a page.
  Whether any of their schedulers runs in production is open in all five.
- **The coordinator across applications is not.** Two applications have a coordinator, and the
  Observatorio keys its grant on an email address, not a Person Identifier. ADR-0011 keeps scoped
  grants in the applications anyway.
- **Presence is not.** Two applications record it.
- **Corpus progress** (LostAtNight, CitSciSort), **physical coverage** (OpenRed) and **catalogue and
  search demand** (the Observatorio) mean nothing across applications. Each stays in its
  application's own panel.

## Decision 2: what the Broker makes dead or duplicated

Little is dead; nearly every identity action is duplicated.

**Dead.** Admin screens with nothing behind them: allauth's SocialApp and SocialToken where allauth
is used, the unused Group admin, Geonity's `TokenProxy`. Closed sign-up routes: LostAtNight's form,
OpenRed's web `/register`, CitSciSort's web registration page, and the Observatorio's form, djoser
`user_create` and account creation through Google and JOGL. The Observatorio's OAuth2 provider at
`/o/` and OIDC provider at `/openid/` are dead too: no client has ever signed in through either
(`2026-12-01-the-observatorio-runs-spanish-platform-and-commits-no-migrations.md`). They are still
mounted.

**Duplicated, and live:** password sign-in, password reset and change, account deletion and admin
User editing (create, set a password, edit the address, mark verified, deactivate) in all five;
address change outside the admin in four, CitSciSort's address being read-only. ADR-0007 keeps local
sign-in for existing accounts with no end date, so these are duplicates by design. None reaches the
Broker and nothing comes back from it (ADR-0025 builds no back channel): an address edited in an
application drifts from the Broker's.

**Registration is the duplicate ADR-0007 asked to close, and it is still open in three:**

- Geonity, through the API for its Flutter client, which ADR-0007 allows; and through allauth's HTML
  sign-up at `/accounts/`, a web route ADR-0007 closes. Google sign-in creates accounts too.
- OpenRed, the same two ways. Google sign-in creates accounts too.
- CitSciSort, through the API, with no mobile client to justify it. Google sign-in creates accounts
  too.

Each such account is one the Person shape of decision 1 cannot see.

**Deletion and the admin treat a Person who arrived through the Broker unevenly.** What the
password routes do for that Person is recorded privately.

| | LostAtNight | Geonity | OpenRed | CitSciSort | Observatorio |
|---|---|---|---|---|---|
| Self-deletion | Works, local row only | Works, local row only | API only, local row only | Works, local row only | Impossible: it asks for a password the account has none of |
| Admin reached through the Broker | Yes: site and admin share one Django session | Coordinators' panel: no, it takes a password or Google. Django admin: as OpenRed's | Its form takes a password; the API opens a Django session at a Broker sign-in. Not walked | As OpenRed's; its `session_lifetime.py` records the session | Yes: site and admin share one Django session |

Geonity's coordinators' panel is the sharpest case: a coordinator who arrived through the Broker
cannot sign in to it without first taking a duplicated route. Everywhere else the Django admin's form
takes a password, but a Broker sign-in opens a Django session the admin accepts; allauth opens it
whatever dj-rest-auth's `SESSION_LOGIN` says. Whether a browser carries the API's session to
`/admin/` in the three API applications was read from the code, not walked.

**Not duplicated:** each application's own profile fields, privacy switches and mail preferences.
The Broker's Profile carries none of them.

## What the five say together

The evidence behind the verdict, across the five applications.

**Decision 1**

- **Population differs in all five, so "participants" cannot be summed as served.** LostAtNight
  counts accounts with a verified address and keeps anonymous work apart. Geonity counts every
  account and adds anonymous browser ids into contributors. OpenRed never counts accounts: it counts
  distinct users over measurements, and every deleted account's work is one more of them.
  CitSciSort's `stats.json` counts every active account, whether or not it ever classified; its own
  overview counts distinct users over classifications, with the deleted as one, as OpenRed does. The
  Observatorio counts every active account with a profile, placeholder accounts that own imported
  entries included, and counts no contributors at all. A shared contract fixes its own rule.
- **Contributions cannot be summed either: the unit differs, and one app has none.** A LostAtNight
  task, a Geonity observation and a CitSciSort classification are made by hand. An OpenRed
  contribution is a sensor reading, about one a second. CitSciSort wants five classifications per
  abstract, so its total measures redundancy as well as work. The Observatorio is a catalogue: its
  figures are attention to entries (visits, likes, bookmarks, clicks, searches), and no work for a
  project happens there. A shared contract names a unit per app, or counts what a Person does:
  tracks, sessions, active days.
- **The stats contract is served twice, means two things, and already has a consumer.** LostAtNight
  and CitSciSort serve `/.well-known/stats.json`, schema 1.0. LostAtNight's carries seven metrics on
  a verified-address Population; CitSciSort's carries `participants` alone, on every active account.
  OpenRed serves its own `/api/stats/global/`, which maps onto the contract except for active users
  and a fixed Population. Geonity computes the same kind of figures behind a staff-only view;
  exposing them is a view, not new work. The Observatorio serves no `stats.json`, but polls the one
  any project names, hourly, and shows its `participants` on the project card. It reads no other
  metric, and each number it shows carries its source's Population rule. This repository fetches
  none.
- **One Person across apps joins the same way in all five**: Person Identifier to the provider
  `ibercivis` link's `uid` to the Django `User`. Four use allauth's `SocialAccount`; the Observatorio
  uses python-social-auth's `UserSocialAuth`. In all five, an account that signs in with a password
  carries no Person Identifier, and anonymous work or visits never join a Person. Each app's Person
  figures run on a different clock: server time in LostAtNight and CitSciSort (Europe/Madrid days),
  UTC in the Observatorio, client time in Geonity, device time in OpenRed.
- **History backfills events in all five, state in LostAtNight only.** Geonity, OpenRed, CitSciSort
  and the Observatorio have no state snapshot of their own and hard-delete. CitSciSort's per-person
  daily presence starts the day its table started collecting. The Observatorio's attention figures
  exist only as daily counters, so they can be summed and never recomputed; its one snapshot is
  another app's figure.
- **Presence is recorded in two apps, apart from contributions and the last sign-in.** CitSciSort
  writes one `DailyActivity` row per Person per day of token-authenticated requests. The
  Observatorio records sign-ins with their method, active days, time on site and every chat
  question. LostAtNight, Geonity and OpenRed count a Person as active only by contributing. A shared
  "active users" means contributors, or rests on a record three apps lack.
- **The coordinator across apps** is a third shape only where a coordinator level exists, and two
  have one. Geonity's is a project's creator plus administrators by invitation. The Observatorio's is
  the fullest: a creator and editors per entry, invitation by email, creator transfer, and a manager
  per country. Its grant follows an email address, not a Person Identifier. LostAtNight, OpenRed and
  CitSciSort have none. In OpenRed `created_by` is where one would attach; in CitSciSort the only
  scoped power is a debate's initiator over that debate.
- **Mail is a shape already written in four apps.** Geonity mails platform and per-project digests
  to coordinators and staff. OpenRed has a monthly digest addressed to the Person, their month
  against the project's, with no opt-out. CitSciSort mails the Person milestones and reminders, with
  a one-click unsubscribe. The Observatorio mails whoever runs an entry that entry's monthly
  figures, on by default with an opt-out; its monthly content digest is drafted on a schedule and
  sent by staff. OpenRed's and CitSciSort's are off by default.
- **Corpus progress is a shape two apps share**: work remaining, pace and days to finish.
  LostAtNight's work queue and CitSciSort's staff overview both compute it, for staff only.
- **Physical coverage is a shape only OpenRed has**: where volunteers have measured, by H3 cell, with
  km covered. The Observatorio's geography is the catalogue's: entries by country and Spanish
  province.
- **Consent is recorded in three apps, and gates in one.** CitSciSort refuses every screen until the
  current terms are accepted. Geonity records terms and privacy acceptance and checks it nowhere.
  LostAtNight records privacy acceptance only from its closed sign-up form, so a Broker arrival has
  none. OpenRed and the Observatorio record none. A Person view across apps meets three consent
  records, none of them the Broker's.
- **Three apps leave something out of their figures.** LostAtNight refuses a too-fast submission and
  counts it as a cheating flag. CitSciSort's figures count valid classifications only, and validity
  is set by hand in the admin. The Observatorio's public figures count entries staff approved. No
  app measures agreement between volunteers: CitSciSort's "consensus" is a count reaching five.

**Decision 2**

- All five keep local password and email routes live beside the Broker. Registration is open
  through the API in Geonity, OpenRed and CitSciSort, through allauth's HTML sign-up in Geonity and
  OpenRed, and closed in LostAtNight and the Observatorio. In the Observatorio the Broker is the only
  route that creates an account. What the password routes do for a Broker-created account is recorded privately. In the Observatorio self-deletion wants a
  password, so a Person who arrived through the Broker cannot delete their account there.
- No app receives anything from the Broker: no back-channel sign-out, no provisioning. Geonity's,
  OpenRed's and CitSciSort's sign-outs pass the Broker's sign-out URL to the client; the
  Observatorio redirects to it from the server.
- Geonity's coordinators' panel, a second client, has no Broker sign-in. The Django admin's form
  takes a password in every app, but a Broker sign-in opens a Django session the admin accepts: one
  session for site and admin in LostAtNight and the Observatorio, the API's session in Geonity,
  OpenRed and CitSciSort. The Observatorio's DRF token login takes a password.
- Sessions: OpenRed, CitSciSort and the Observatorio have a screen, the admin's token list.
  Geonity's tokens have none. Only CitSciSort's tokens expire, 10 h after issue.
- A Person the Broker sends with `email_verified` not true is refused by CitSciSort, left out of the
  counts in LostAtNight, and barred from the community in the Observatorio.
- Deletion means something different in each (the Erasure row). LostAtNight and Geonity have a
  deletion path recorded privately; OpenRed deletes a Person's stations with them; CitSciSort deletes
  the debates a Person opened, other people's comments with them; the Observatorio deletes every
  entry a Person created, other editors' work with it, and through an organisation other people's
  projects and events. A deletion the Broker triggers would inherit a different consequence in each.

## Matrix

| | LostAtNight | Geonity | OpenRed | CitSciSort | Observatorio |
|---|---|---|---|---|---|
| **Person** | Personal area with counters, ranks, streaks, heatmap, badges, PDF diplomas | Home impact card: observations, projects, month against last, streak in weeks. Flutter profile counters. "My stats" shows only projects the Person runs | Profile counters: measurements, tracks, missions, campaigns, highest dose, first and last date. Own tracks with a ZIP export; devices and stations. A personal monthly digest by email, off by default | Dashboard counters: total, today, streak, average and fastest time. A fuller personal-stats API (by category, 30-day series, community percentile) behind an unlinked page. Hall of fame, activity feed and challenge ranks. Milestone and reminder emails, off by default | Own profile visits, total and per day, shown to the Person and to staff. Own submissions, pending included; bookmarks; privacy switches; community posts and private messages; chat threads |
| **Coordinator** | Absent. Team owner is the only scoped role, and a Person takes it by creating a team | Present, the richest level. Project creator plus administrators by invitation: stats, activity feed, private download, administrative columns, email to contributors, the admin panel, a monthly digest | Absent. `created_by` on projects, missions and campaigns, and campaign participants, open nothing. Only the admin creates or edits them | Absent. A debate's initiator may close, reopen or delete that debate. Challenges are filters anyone joins. `is_gold_user` is set in the admin and opens nothing | Present, the fullest grant: a creator and editors per entry, editors by emailed invitation, on projects, resources, organisations, platforms and events, with creator transfer on all but events. A country manager edits a country's projects. Stats tabs (accesses, likes, bookmarks, clicks), seeking participation, a `stats.json` source, a monthly stats email on by default |
| **Staff** | `is_staff`: control panel `/stats/`, review map, export token, queue dashboard. `is_superuser`: the whole admin | `is_staff`: platform stats and instance-wide listings of accounts and observations, no project scope, no moderation. `is_superuser`: the whole admin | `is_staff`: `/django-rq/` and an empty admin, nothing in the API or the web app. `is_superuser`: the whole admin, the only place projects, missions and campaigns are made | `is_staff`: a daily-activity screen naming who was active each day, a funnel, and the effect of emails; every profile and classification with emails in the API; abstract writes and debate moderation, API only; `/django-rq/`; an empty admin. `is_superuser`: the whole admin | `is_staff`: a health panel naming the last 20 sign-ins with their email; every stats tab; approve, hide, feature and delete everything; digests; CSV exports; every account with its email in the API; chat statistics; the queue dashboard; an empty admin. `is_superuser`: the whole admin |
| **Stock admin** | Identity, contributions, campaigns, telemetry; custom status and recompute actions | Identity, projects (`draft` and `public_map` editable in the list), observations, organisations, notification log. No session model | Identity with every account's API token (the only session screen so far); measurements and tracks with no user column; a track recount action; projects, missions, campaigns; devices; milestones | Identity with every account's API token, and the profile flags that feed rank and quality; classifications with a user column and the only `is_valid` switch; abstracts, vocabularies, challenges; debate and comment moderation actions; the email log | Identity with every account's API token, plus the OAuth and OIDC provider models; the catalogue with bulk approval; reviews; community reports; the email log; the chat log, read-only. No admin for sign-ins, active days or the daily counter tables |
| **Export** | CSV and JSON of the staff series; staff JSON export of attempts by token; PDF diplomas | Observations as TSV named `.csv`, XLSX, ODS, with no creator column; admin-panel CSV with administrative values; project configuration as JSON. No stats export | The Person's own tracks as a ZIP of CSVs plus the uploads; radiation PDF report (public) and light PDF report (signed in). No stats export | None. No file of any kind; JSON APIs only | Staff CSV of every project and every resource, with no creator column. No stats export |
| **Source** | Live counters; 300 s Redis cache; a daily `DailyMetric` snapshot; a 15 min overlay job | Live queries over pure metric functions, cached 600 s; monthly email digests from rq-scheduler; no snapshot | Live queries, uncached; monthly report and personal digest from rq-scheduler, both off by default; no snapshot | Live queries; the public overview cached 300 s; `stats.json` from a daily snapshot file overwritten in place, live when the file is missing; `DailyActivity` written per token-authenticated request; engagement emails from rq-scheduler, off by default | Live queries over daily counter tables; public stats cached 2 h and warmed every 30 min; `ProjectStatsSnapshot` from an hourly poll of each project's `stats.json`; the stats email from rq-scheduler, on by default; the monthly digest drafted on a schedule and sent by staff |
| **Identity actions** | allauth email and password screens and admin User editing all work, and all duplicate the Broker | API registration (open, for mobile), allauth screens with an open sign-up, password and Google sign-in, password reset, delete account, admin User editing: all work, all duplicate the Broker. The coordinators' panel has no Broker sign-in; the admin's form takes a password, and a Broker sign-in's session reaches it | API registration (open), password and Google sign-in, password change, email change, delete account (API only, no web screen); allauth screens with an open sign-up; admin User and token editing. All duplicate the Broker. The admin's form takes a password; a Broker sign-in's session reaches it | API registration (open), password and Google sign-in, password reset, password change (no web screen), username change, delete account; admin User, address and token editing. No allauth screens. All duplicate the Broker. The admin's form takes a password; a Broker sign-in's session reaches it | Registration closed on every route; the Broker alone creates accounts. Password, Google and JOGL sign-in; password change and reset; address change through djoser; delete account; admin User editing. All duplicate the Broker. Self-deletion skips a Broker-created account. The admin's form takes a password; a Broker sign-in's session reaches it. The app is an OAuth and OIDC provider itself |
| **Attribution** | Django `User`; Person Identifier only through `SocialAccount.uid`; anonymous counted apart | Django `User`; Person Identifier only through `SocialAccount.uid`; anonymous counted apart by browser id; exports carry no creator | Django `User`; Person Identifier only through `SocialAccount.uid`; no anonymous contributions, since every upload needs an account | Django `User`; Person Identifier only through `SocialAccount.uid`; no anonymous contributions; a deleted account's classifications keep a null user | Django `User`; Person Identifier only through `UserSocialAuth.uid`; anonymous visits, searches and chat counted apart; imported entries owned by placeholder accounts |
| **Population** | Accounts with a verified `EmailAddress` | Every account, unverified included. Contributors are accounts plus anonymous browser ids. No volunteer ranked | Distinct accounts over measurements, with every deleted account's work counted as one; accounts never counted; no verification rule; no volunteer ranked | `stats.json`: every active account, whatever its state. Public overview: distinct users over classifications, with every deleted account's work counted as one. Ranks: every profile with a valid classification, private ones as "Anonymous". No verification rule | Every active account with a profile, unverified and placeholder accounts included. "Active" means created an approved project or resource. No contributor count; a project's participants are its own `stats.json` figure |
| **Hidden** | `UserProfile.visible`: anonymised, still counted | `Profile.visibility`, default on: filters one listing and organisation member names, ignored elsewhere, never changes a count | No switch. No username or email is shown publicly | `is_profile_public`, off by default: private profiles show as "Anonymous" in ranks and feeds, and are still counted and ranked | `profileVisible`, off by default: out of the directory, the API and organisation member lists, still counted, split out on the public page. One exception recorded privately |
| **History** | Event series can be recomputed; state series start at the daily snapshot | Event series can be recomputed; likes and roles carry no timestamp; no snapshot; hard deletes rewrite the past | Event series can be recomputed, on two clocks: device capture and server receipt. Campaign participation untimed; station status current only; no snapshot; hard deletes rewrite the past | Classifications, sign-ups and debates can be recomputed on the server clock. Daily presence exists only from `DailyActivity`'s start. Challenge leaves delete the row. Profile counters are current only. The snapshot file is overwritten | Accesses, clicks and likes only as daily counters, never recomputable. Searches, sign-ins, registrations and entries recomputable. Active days partly rebuilt. One snapshot: another site's participants. UTC |
| **Erasure** | Work counted as anonymous, indistinguishable from it | Kept with a null creator: in totals, out of contributors, distinguishable from anonymous. Hard-deleted if the Person opts out | Kept with a null user by default: in totals, one "contributor" in the public count, out of the reports' counts. Hard-deleted on opt-in. Stations always deleted with their owner | Kept with a null user by default: in totals, one classifier in the public count, out of every rank. Hard-deleted on opt-in. Debates the Person opened always go with them, everyone's comments included | Everything the account created is deleted, with its editors' work. An organisation takes other people's projects and events with it. A Broker-created account cannot delete itself |
| **Unit** | A task: one image georeferenced by hand. Control points and time are second units | An observation: one form filled in by hand | A sensor reading, taken automatically, about one a second while a track records, or by a station with nobody present. Tracks, km and active days measure what a Person does | A classification: one abstract read and labelled by hand. Five are wanted per abstract. Debates count in no figure | A catalogue entry written by hand; the figures count visits, likes, bookmarks, clicks and searches about it. No contribution unit |
| **Consent** | Privacy acceptance recorded by the local sign-up form, now closed. Gates nothing; a Broker arrival records none | Terms and privacy acceptance recorded at API registration and through `/api/users/consent/`. The API checks nothing; the clients prompt when it is missing, Broker arrivals included | None recorded | `HasAcceptedLegal` gates every endpoint of its own; identity routes stay open; non-acceptors still count in `stats.json` | None recorded. The digest and the stats email are opt-outs, on by default |
| **Quality** | A submission under 10 s is refused and counted as a cheating flag. Review and skip votes feed no figure. Accuracy against NASA's centre is a staff figure | None: an observation has no validation or moderation state. A coordinator can delete only anonymous ones | `data_quality` per reading (excellent to poor, default good), set on upload, filtered in the admin and exported. No figure reads it | Consensus is a count reaching five. Gold standard, reliability, points and badges are set only in the admin. `is_valid` is set only in the admin, and Person figures count valid classifications only | Staff approval per entry (pending, approved, rejected; organisations and platforms are born approved), plus hidden and featured; public figures count approved entries only |
| **Presence** | The last sign-in only, overwritten; active users are counted from daily attempts. Tutorial events and diploma downloads are logged | None apart from contributions | The last sign-in and the token's creation only, overwritten | `DailyActivity`: one row per Person per day of any token-authenticated request | Sign-ins with their method, one active day per Person per day, time on site, community visits per day, every chat question |
| **Public aggregates** | `/.well-known/stats.json`, stats standard v1.0 | None. Per-project contributions and likes in the public project list only | Its own shape: `/api/stats/global/`, the H3 heatmap, per-project counts, the radiation PDF. No `stats.json` | `/.well-known/stats.json`, stats standard v1.0, `participants` only. Plus its own `/api/stats/overview/` and `/api/stats/abstracts/` | Its own `/estadisticas/data/` and the `/about/` counts. No `stats.json` of its own; it reads other sites' `participants`, hourly |

## LostAtNight

LostAtNight (`Ibercivis/gdalface`) is a Django site. Volunteers georeference ISS night photographs by
placing control points, anonymously or signed in. On `federation`, new Persons arrive only through
the Broker over OIDC. Existing Django accounts still sign in with a password.

**Two of the three levels exist: Person and Staff. The Coordinator level does not.** No view checks
a grant scoped to a batch or a challenge. `Batch.user` (`georeferencing/models.py:162`) and
`Challenge.created_by` (`georeferencing/models.py:235`) are records and open nothing. The only scoped
role is **team owner**, which a Person takes by creating a team; no project hands it out. Every other
privilege hangs on `is_staff` or `is_superuser`. The app checks no Django permission or group.

Some figures are public and belong to no level: the homepage totals, `/ranking/` and
`/.well-known/stats.json`. They are recorded under decision 1.

### Person

| Panel | Level and gate | Figures | Actions | Export | Source | Identity actions | Attribution |
|---|---|---|---|---|---|---|---|
| Personal area `/user-profile/` (`user_profile/views.py:45`, template `user_profile/templates/user.html`) | Person; signed in, otherwise redirected (`views.py:186-188`) | Tasks completed (count); control points (count); time invested (h/min); current and best streak (days); cheating flag (count of submissions refused as too fast, `georeferencing/views.py:451-459`); rank by tasks, CP and time (position among *N* in the Population); share of the project's tasks, CP and time (%); daily-contribution heatmap over 12 months (tasks/day); map of visited places (first CP of each DONE attempt); badges (general tier by CP, per-challenge medal by rank and collective tier); challenges table (status, own CP, own rank, group tier); team card (team, role, invite code) | Edit bio, picture, country, city, visible, newsletter (`views.py:191`, `user_profile/forms.py:13-20`); join, create or leave a team; open diplomas; sign out; delete account | Diplomas only. No export of one's own contributions. | Live, on `UserProfile` counters the submit endpoint keeps incrementally (`georeferencing/views.py:465-499`). Project share from `metrics.project_totals()`, cached 300 s in Redis (`georeferencing/metrics.py:68-103`). | Shows the email (read-only) and the Ibercivis identifier when one exists (`views.py:31-42`). **Delete account** works (`views.py:758-797`): it removes the Django account only, leaves the Broker account alone, nulls `GeoAttempt.assignedUser`, and signs out of the Broker too. | Keyed on the Django `User`. The Person Identifier is reachable only through `SocialAccount.uid` for provider `ibercivis`; an account that signs in with a password has none. |
| Heatmap API `/api/v1/geoattempts-calendar/` (`georeferencing/views.py:746`) | Person; `IsAuthenticated` | Tasks per day, 12 months | none | JSON | Live, from `GeoAttemptsByUserByDay` | none | Django user |
| In-task stats overlay, `user_stats` in `GET /api/v1/geoattempt-pending/` (`georeferencing/views.py:191-210`) | Person; only when signed in | Tasks, CP and hours, each with rank, distance to the next and to first | none | none | Live (`metrics.all_ranks`) | none | Django user |
| My challenge `/api/v1/challenges/mine/` (`georeferencing/views.py:1131`); challenge page `/challenges/<id>/` (`frontend/views.py:321`) | Person, on a public page | Own CP, own rank, CP to pass the next participant, total CP against bronze/silver/gold targets, progress (%), days left, participants (count) | Join or leave (`georeferencing/views.py:1043`, `:1101`) | none | Live, from `ChallengeParticipant.cached_cp_count` | none | Django user; hidden profiles anonymised in the leaderboard |
| Ranking `/ranking/` with `?focus=me` (`frontend/views.py:549`); APIs `/api/v1/ranking/`, `/ranking/countries/`, `/ranking/teams/` (`user_profile/views.py:427`, `:553`; `teams/views.py:402`) | Public, the viewer's own row marked | Per person: rank, tasks, CP, time. Scopes: people, teams, countries. Periods: all, month, week. Header totals; active users over 30 days | none | JSON (the APIs) | Live; team ranking cached 300 s | none | Population only. Hidden profiles anonymised, not dropped. |
| Diplomas `/user-profile/diploma/`, `/user-profile/diploma/challenge/<id>/` (`user_profile/views.py:898`, `:912`); public check `/verify/<code>/` (`:940`) | Person; `login_required` | General: display name, tier, CP, tasks, time, rank, total contributors, percentile. Challenge: medal, CP, rank, participants, percentile (`georeferencing/diplomas.py:102`, `:136`). | Download or preview, each logged as a `DiplomaDownload` | **PDF** with a QR verification code | Live, WeasyPrint | none | Shows the Django username |
| Stock allauth screens (`gdalface/urls.py:49`) for addresses, passwords and providers | Person | none | Manage addresses, passwords and connected providers | none | — | **All duplicate the Broker.** No template links to them; they are reachable by URL. What the password screens do for a Broker-created account is recorded privately. | — |

### Coordinator

**Absent.** No grant scoped to a batch, challenge or project exists. The nearest things:

| Panel | Level and gate | Figures | Actions | Export | Source | Identity actions | Attribution |
|---|---|---|---|---|---|---|---|
| Team owner tools on `/teams/<slug>/` (`teams/views.py:193`, `:316-401`) | A role a Person takes by creating a team (`TeamMembership.ROLE_OWNER`, `teams/models.py:81`), checked by `_require_owner` and `_can_edit` (`teams/views.py:88-103`). Not granted by the project. | Public team page: members (count), tasks and CP earned while in the team, rank among teams, CP per member | Edit name, description, open/closed; rotate the invite code; remove a member; transfer ownership; delete the team once the owner is the last member | none | Live; `Team.stats()` loops over memberships (`teams/models.py:55-69`) | none | Only verified Django users count toward team totals (`teams/models.py:58-66`) |
| Team review map `/review/team/<id>/` (`review/views.py:108-116`) | Scoped to a team but **gated on staff**, not on the owner | As the staff review map | As the staff review map | As the staff review map | As the staff review map | none | As the staff review map |

### Staff

Custom screens:

| Panel | Level and gate | Figures | Actions | Export | Source | Identity actions | Attribution |
|---|---|---|---|---|---|---|---|
| Control panel `/stats/` (`frontend/views.py:454`; data `georeferencing/stats.py:412`; template `frontend/templates/staff_stats.html`) | `staff_member_required`, i.e. `is_staff` (`frontend/views.py:449-451`); linked as "Control" in the top bar | **Evolution:** contributions, sign-ups, challenge joins and team joins per range with a delta against the previous range; active users 7d and 30d; registered, verified, ever-contributed (count, %); all-time contributions, anonymous contributions, total CP; average time per task (min); skips; cheating flags. **Charts:** six (contributions registered vs anonymous, sign-ups, active users, queue, people, community), by day, week or month. **Retention:** weekly or monthly sign-up cohorts: size, ever-contributed %, first-period %, four periods of % active. **Events:** dated markers. **Challenges:** per open challenge, participants (total, active, contributing), joined in 7d, total CP against targets, progress %, next tier, tasks total/pending/done/done in 7d, top 10 by CP with usernames, diplomas; finished challenges summarised. **Work queue:** pending, assigned, done, days to exhaust, images untouched, orphan pending, per batch. **Teams:** total, created in range, active members, joins, % of active users in a team, top 10. **Batch health:** per batch, images, parked, pending, done, done in 7d, skips per done, untouched %, median seconds, tier mix, skip reasons, accuracy (median km between the community centroid and NASA's centre). **NASA catalogue** summary. **Health:** stale assigned, images pending or failed download, images without coordinates, failed imports, last batch, date of the public snapshot. **Onboarding:** tutorial started, completed (%), dismissed; diploma downloads and previews. | Add or delete a dated event (`frontend/views.py:463-490`); force a refresh | **CSV** `/stats/export.csv`: date, contributions, registered, anonymous, sign-ups (`frontend/views.py:524-542`). **JSON** `/stats/series.json` (`:508`). | Page cached 300 s (`georeferencing/stats.py:436-443`). Event series recomputed from timestamps. State series from `DailyMetric`, written by a daily job (`georeferencing/apps.py:42-47`, `georeferencing/tasks.py:488-498`) with an hourly safety net (`tasks.py:64-74`). Weekly counter-drift check logged as an event (`apps.py:50-55`). | none. Reads `auth_user` and `EmailAddress` for "registered" and "verified" (`stats.py:114-137`). | Registered and anonymous contributions split throughout. People named only by Django username. |
| Review map `/review/`; APIs `/api/v1/review/footprints/`, `/api/v1/review/vote/` (`review/views.py:31-105`) | `is_staff` (`review/views.py:103`); `IsAdminUser` on the APIs | Per attempt: footprint polygon, control points (count), area (km²), OK and not-OK votes, own vote | Vote OK or not OK; never on one's own attempt | GeoJSON (footprints) | Overlays built by a job every 15 min (`georeferencing/apps.py:58-63`) | none | Footprints carry the local `user_id` (`review/views.py:63`) |
| API token page `/user-profile/api-access/` (`user_profile/views.py:963-981`) and export API `/api/v1/export/images/[<id>/]` (`georeferencing/export.py:96-145`) | Page: `is_staff`. API: bearer token whose owner must still be `is_staff` (`user_profile/api_auth.py:43-47`). | none | Generate a token, which revokes the previous one | **JSON**: per image, its DONE attempts with control points (pixel and lat/lon), paginated, `updated_since` | Live, throttled to 60/min | none | `user_id` is the Django id, not the Person Identifier (`export.py:68`) |
| Queue dashboard `/django-rq/` (`gdalface/urls.py:43`) | `is_staff` (django-rq's `staff_member_required`) | Jobs per queue and state, workers, scheduled jobs | Empty a queue; delete, requeue or enqueue jobs; stop a job | JSON stats | Redis | none | — |

Stock Django admin `/admin/` opens with `is_staff`. A staff member without per-model permissions sees
nothing in it; `is_superuser` sees everything. Every model has the built-in `delete_selected`
action. No model has an export.

| Models registered | Level and gate | Figures | Actions, filters | Export | Source | Identity actions | Attribution |
|---|---|---|---|---|---|---|---|
| **Identity:** `auth.User`, `auth.Group`; allauth `EmailAddress`, `SocialAccount`, `SocialApp`, `SocialToken`; `sites.Site`; `user_profile.UserProfile` (`user_profile/admin.py:17`, plain `ModelAdmin`) | Superuser, or per-model permissions | none | User: filters is_staff, is_superuser, is_active, groups. EmailAddress: action **make_verified**; filters primary, verified. SocialAccount: filter by provider. SocialToken: filters app, provider, expiry. | none | Live | **User:** create (works, and bypasses the closed sign-up), set password (works), edit email or username (works locally; nothing syncs to the Broker), deactivate (works; allauth refuses an inactive account on the Broker route too), delete (works). **EmailAddress make_verified** works, and also decides who counts in the Population. **SocialAccount** edit or delete works; deleting it cuts the Account Link, and the next Broker arrival at the same address is refused. **SocialApp** is empty (both providers are configured in settings, `gdalface/settings.py:309-374`). **SocialToken** is empty (allauth's `STORE_TOKENS` defaults to False). **Group** is unused. | — |
| **Contributions:** `GeoAttempt` (`georeferencing/admin.py:261`), `Image` (`:236`), `Batch` (`:47`), `GeoAttemptsByUserByDay` (`:491`, plain), `FailedImage` (`:466`), `SkipReason` (`:508`, read-only) | Same | Image: attempts per image (count). Batch: images (count), processing status and progress, a live log. | GeoAttempt: **mark_as_done / mark_as_assigned / mark_as_pending** (`:277-299`); filters status, created. Image: filters status, created, batch. Batch: create from a NASA search or list, plus custom JSON views `fetch-api-data/` (queries NASA, `:85-169`) and `log-json/`. | none | Live; batch creation enqueues jobs | none | GeoAttempt lists no user column; the change form exposes `assignedUser`. The mark_as_* actions change status without touching the Person counters. |
| **Campaigns:** `Challenge` (`:349`) with a read-only participant inline, `ChallengeEnrollmentPeriod` (`:498`), `DiplomaDownload` (`:475`), `Team`, `TeamMembership` (`teams/admin.py:13-31`) | Same | Challenge: participants (count), total CP, cached image and task counts. Team: active members. | Challenge: **pause, resume, recompute totals, recompute counts** (`:363-463`); bounding box drawn on a map. Filters on each. | none | Live; the recompute actions rebuild the cached counts | none | By Django user |
| **Telemetry:** `TutorialEvent` (`:302`), `StatsEvent` (`:519`) | Same | TutorialEvent changelist summary: started, completed, dismissed, completion rate (%), events per step, signed-in vs anonymous starts (`:314-336`) | Filters event, date | none | Live | none | Anonymous visitors counted by session key, which expires after 10 idle hours |
| `django_rq.Queue` | Same | Links to `/django-rq/` | — | — | — | none | — |

No admin: `ApiToken` (so no screen revokes another staff member's token), `DailyMetric`,
`NasaPhoto`, `Expedition`, `AttemptOverlay`, `AttemptReview`, `ChallengeParticipant` (inline only).
Staff tooling off the panels, from the command line: `send_bulk_email` (to every local verified
address except those that unsubscribed, whatever the newsletter flag says), `purge_unverified_users`
(skips accounts with a social account), `reconcile_counters`, `diploma_stats`, `nasa_catalog_report`.

### Added columns

Added from LostAtNight's schema. Each is filled for every application read after it.

| Column | Why | LostAtNight |
|---|---|---|
| **Population**: who counts as a participant and who is ranked | A shared panel that adds "participants" across apps adds unlike things unless each app's denominator is named | Django accounts with a verified allauth `EmailAddress` (`georeferencing/metrics.py:8-11`, `:38-56`). For a Broker arrival, `verified` copies the Broker's `email_verified` claim; if it is false, that Person is outside every rank and count. "Registered" on `/stats/` is all Django accounts. Contributors are counted separately (`metrics.py:91`). |
| **Hidden**: the Person's own visibility switch | Whether a cross-app view of one Person may show their name depends on each app's switch | `UserProfile.visible` (`user_profile/models.py:47`), set in the personal area. Hidden profiles stay in every count and rank and are anonymised where shown (`user_profile/views.py:516-525`, `teams/views.py:207-209`). |
| **History**: recomputable from timestamps, or snapshot only | Says whether a shared panel can backfill or has to start collecting on day one | Contributions, sign-ups, joins and active users are recomputable. Pending tasks, newsletter subscribers, team size and open challenges have history only from the daily `DailyMetric` snapshot, reconstructed backwards where derivable (`georeferencing/timeseries.py:1-13`, `:163-219`). |
| **Erasure**: what deleting an account does to the Person's contributions | A shared panel's totals, and a Person's view across apps, change meaning when a deleted Person's work is renamed, dropped or re-counted. Added from Geonity. | `delete_account` nulls `GeoAttempt.assignedUser` (`user_profile/views.py:778`). The work is then counted as anonymous and cannot be told apart from it. |
| **Unit**: what one contribution is, and who makes it | Totals add unlike things unless each app's unit is named. Added from OpenRed. | A task: one image georeferenced by hand, through control points. Control points and time spent are second units. |
| **Consent**: what the app records of a Person's acceptance of its terms, and what that gates | A Person view across apps meets each app's own consent record, and a contribution may be blocked by it. Added from CitSciSort. | Privacy acceptance, with a version, recorded only by the local sign-up form (`user_profile/forms.py:45-61`, `user_profile/models.py:50-51`), which is closed. It gates nothing. A Broker arrival records none. Cookie consent is kept apart. |
| **Quality**: what leaves a contribution out of the figures, and whether agreement is measured | Totals mean different things if one app counts everything and another only what passed a check. Added from CitSciSort. | A submission under 10 s is refused before any counter moves, and adds to the Person's `cheating` count (`georeferencing/views.py:447-459`). Staff review votes and skip votes feed no figure; skip votes can park an image (`park_by_votes`). Accuracy against NASA's centre is a staff figure. |
| **Presence**: what the app records of a Person being there, apart from contributions | A shared "active users" either means contributors in every app or rests on a record some apps lack; a Person view across apps that shows presence shows a different record from each. Added from the Observatorio. | The last sign-in only, in `auth_user.last_login` and `SocialAccount.last_login`, each overwritten. Active users are counted from daily attempts (`georeferencing/metrics.py:59-64`). `TutorialEvent` logs tutorial steps per user or anonymous session (`georeferencing/models.py:494`), and `DiplomaDownload` each diploma download. |

### The staff flag

- **`is_staff` with no model permissions** opens `/stats/` with its CSV and JSON, adds and deletes
  events, and sees the top 10 usernames per challenge and per team. It opens `/review/` and votes. It
  generates an API token and exports every DONE attempt with its Django `user_id`. It runs the
  `/django-rq/` dashboard, emptying queues and deleting jobs included. It signs in to `/admin/` and
  sees nothing there. Through the API it may PATCH anyone's attempt past the ownership guard
  (`georeferencing/views.py:313`), and GET or DELETE any attempt (`views.py:223-229`). It exempts
  the account from `purge_unverified_users`.
- **`is_superuser`** adds the whole admin: every identity model, every contribution and campaign
  model, and the bulk status actions on attempts.
- **The scope is the whole instance.** Neither flag is scoped to a batch, challenge or team. There is
  no scoped role between Person and staff, so ADR-0011's scoped grant has nothing to attach to here
  today.

### The two decisions, from LostAtNight

**1. What it could expose to a foundation-wide panel**

- **Aggregates: it already publishes them.** `/.well-known/stats.json` (`frontend/views.py:431-445`,
  `georeferencing/stats.py:1-69`) is public, CORS-open, `schema_version` 1.0, and its docstring
  calls it a shape uniform "from every project". It carries `participants`, `contributions_total`,
  `control_points_total`, `images_georeferenced`, `tasks_pending`, `active_users_7d` and
  `active_users_30d`. It is written to a file daily and computed live when the file is missing. It
  does not separate anonymous contributions, though `metrics.py:90` computes `anonymous_done`. Its
  `participants` follows the Population rule. CitSciSort serves the same contract with
  `participants` alone, on another rule. Geonity's API, OpenRed's API and the Observatorio do not;
  OpenRed has public figures of its own shape.
- **One Person across apps: no endpoint, but cheap.** The join runs from the Person Identifier
  through `SocialAccount.uid` (provider `ibercivis`) to the Django `User`, then to the `UserProfile`
  counters (tasks, CP, seconds) and `GeoAttemptsByUserByDay` (a daily series). Accounts that sign in
  with a password carry no Person Identifier. The staff export keys on the local id.
- **Third shapes:**
  - Dated series with event markers: `DailyMetric` plus `StatsEvent`. This is the campaign-impact
    view the control panel is built around.
  - Group aggregates: teams (classrooms, clubs) and countries. A classroom may run on several apps.
  - Checkable achievements: diplomas with public `/verify/<code>/` pages. The page checks the code
    and recomputes the diploma as of today, so what a diploma said when issued is recorded nowhere.

**2. What the Broker makes dead or duplicated**

- **Dead:** the local sign-up form (`gdalface/adapters.py:47-49`); the SocialApp and SocialToken
  admins, which are empty; the Group admin, which is unused; `purge_unverified_users`, for any
  account created from now on, since it targeted bot sign-ups through the form.
- **Duplicated and still live:**
  - Admin: create an account, set a password, edit the email or username, `make_verified`,
    deactivate.
  - Person-side allauth: manage addresses, passwords and connected providers. Google is still a second door of its own.
  - Delete account, which removes the local row only.

  None of these reaches the Broker, and nothing comes back from it: no back-channel sign-out, no
  provisioning. A deactivation or deletion at the Broker is not seen here.
- **Account deletion has a known data-loss path**, recorded privately. Any deletion the Broker
  triggers in future would inherit it.
- **Deleted accounts' work becomes anonymous.** `delete_account` nulls `assignedUser`
  (`user_profile/views.py:778`), so that work is then counted as anonymous. LostAtNight's anonymous
  volume (ADR-0006) includes the work of deleted accounts, and the two cannot be told apart.
- **The app's own, not duplicated:** bio, picture, country, city, `visible` and newsletter consent.
  They are local `UserProfile` fields, not the Broker's Profile.

### Questions the code could not settle

1. Do the scheduled jobs run in production: the daily `DailyMetric` snapshot, the public stats
   file, the overlay builder? The code keeps a safety net because the cron has been seen not to
   fire. Production only.
2. What share of production's Django accounts carry an `ibercivis` `SocialAccount`, and what share
   sign in with a password? That bounds how much of the population a per-Person view reaches.
   Production only.
3. Do production staff hold per-model admin permissions, or only the two flags? That decides who
   sees the identity admin. Production only.
4. Does anything consume `/.well-known/stats.json`? The Observatorio does: it polls a project's
   `stats_endpoint` hourly and shows its `participants`. Whether any project points here is the
   Observatorio's question 4.
5. Does the Broker ever send `email_verified: false`? If it does, that Person signs in here but is
   outside LostAtNight's participants and ranks. CitSciSort refuses such a sign-in outright; the
   Observatorio admits it and bars it from its community. The Broker's configuration settles it.
6. Is `reconcile_counters --apply` run? Person figures read the incremental counters; the weekly job
   measures drift and does not fix it.

### How it was read

Every URL's gate was checked against the local environment for an anonymous visitor, a volunteer, a
staff account without permissions and a superuser. `/stats/`, the personal area, `/accounts/email/`
and the admin registry render. Blank locally and passed: the review map (no overlays built), diploma
PDFs (the local image lacks WeasyPrint's system libraries), the public stats file (it predates the
seed). From the code alone: everything on the Broker route, since that stack runs no Broker; the
token export; the scheduler.

## Geonity

Geonity is a Django REST + PostGIS API (`Ibercivis/citsci-api`) with three clients in
`Ibercivis/Geonity`: a React web app (`react/`), a separate React admin panel (`admin/`) and a
Flutter app (`flutter/`). Volunteers record geolocated observations in projects, signed in or
anonymously through a project QR code (ADR-0006). On `federation` the web app signs in through the
Broker over OIDC, as allauth provider `ibercivis` (`citsci-api/settings.py:322`). API registration,
email and password sign-in and Google sign-in all stay mounted (`users/api/urls.py:20-28`). Each
sign-in issues its own `SignInToken` (`users/authentication.py`, `settings.py:237-244`).

**All three levels exist, and Coordinator is the strongest.** A project has a `creator`
(`project/models.py:33`) and `administrators`, granted by invitation (`:34`, `ProjectInvitation`
`:183`), checked together by `_is_project_admin` (`markers/api/views.py:39`). The creator alone
deletes the project, removes an administrator and manages the administrative columns; creator or
administrator does everything else scoped to the project. Organisations have creator, administrator
and member roles, but they open no panel and carry no power over projects. `is_staff` opens platform
statistics and two instance-wide listings, and has no project scope: a superuser is refused every
project-scoped screen. The app checks no Django permission or group.

Some figures are public and belong to no level: per-project `contributions` and `total_likes` in
`GET /api/project/`, and organisation totals the web app sums client-side. They are recorded under
decision 1.

### Person

| Panel | Level and gate | Figures | Actions | Export | Source | Identity actions | Attribution |
|---|---|---|---|---|---|---|---|
| Home impact card (`react/src/components/home/ImpactCard.tsx`); API `GET /api/users/me/impact/` (`project/api/home.py:88-115`) | Person; `IsAuthenticated` | Observations (count); projects participated in (count); this month against last (count, delta); last observation (date); streak (weeks) | none | none | Live. Month and streak use the client-supplied `timestamp` (`home.py:99-107`), against the stats module's own rule of server-set `created_at` (`stats/metrics.py:10-13`). | none | Django user |
| Continue strip, `GET /api/home/continue/` (`project/api/home.py:141`) | Person | Per project: observations (count), own observations (count) | Open the project | none | Live | none | Django user |
| My stats `/stats` (`react/src/pages/MyStatsPage.tsx`); API `GET /api/stats/me/` (`stats/api/views.py:160-219`) | Linked as "My stats" for every signed-in user (`Navbar.tsx:175-182`); `IsAuthenticated`. Covers only projects the user created or administers, so a volunteer gets an empty panel. | Projects (count); observations (count, series); contributors: registered, anonymous, new, recurring; a per-project table. Month or week periods, 12 months by default. | Change range; `?refresh=1` | none | Cached 600 s (`stats/api/views.py:24`); throttled 30/min | none | Contributors are distinct `creator_id` plus distinct `anonymous_id` |
| Profile `/profile` (`react/src/pages/ProfilePage.tsx`); Flutter `screens/profile_screen.dart` | Person | Web: none beyond project lists. Flutter: own observations (`:542-555`), projects participated in (`:681`), liked (`:714`), all counts. | Edit names, biography, country, language, cover; visibility switch (`ProfilePage.tsx:238`); newsletter and terms consent (`users/api/urls.py:36-37`); delete account | none | Live | Shows the Ibercivis identifier (`ProfilePage.tsx:451`; `users/api/serializers.py:201-224`). **Delete account** works (`users/api/views.py:248-257`), with a "keep observations" choice (`ProfilePage.tsx:180`, `:273-282`; Flutter `:822`); it removes the local account only. What password reset does for a Broker-created account is recorded privately. | Django user. The Person Identifier is reachable only through `SocialAccount.uid` for provider `ibercivis`. |
| Anonymous "my observations", `AnonymousMyObservationsView` (`markers/api/views.py:1461`) | Anonymous QR contributor, by `X-Anonymous-Id` | Own observations in that project | none | none | Live | none | A browser UUID (`markers/models.py:24`), never joined to a Person |
| Public project list `GET /api/project/` (`project/api/views.py:121`); Flutter `widgets/project_card.dart:138`, `project_detail_screen.dart:327-328` | Public; `IsAuthenticatedOrReadOnly` | Per non-draft project: contributions (count), likes (count) | Like (signed in) | none | Live | none | — |
| Observation download on the project page (`ProjectDetailPage.tsx:355-376`; Flutter `project_detail_screen.dart:61-93`); API `DownloadObservationsCSV` (`markers/api/views.py:782`) | Anyone signed in, on an open project. On a private, private-data or fuzzy project, the creator or an administrator only. | Every observation of the project | Download | **TSV served as `.csv`, XLSX, ODS.** ID, timestamp, lat, lon, the answers, an 8-character prefix of `anonymous_id`, the anonymous source. | Live | none | No creator column: a registered contribution is unattributed in the file. |
| Stock allauth screens under `/accounts/` (`citsci-api/urls.py:35`) | On the API host; session-based | none | allauth's email, password and provider screens | none | — | Duplicate the Broker. No client links to them. From the code only. | — |

### Coordinator

| Panel | Level and gate | Figures | Actions | Export | Source | Identity actions | Attribution |
|---|---|---|---|---|---|---|---|
| Manage `/gestionar` (`react/src/router.tsx`); API `GET /api/manage/projects/` (`project/api/home.py:182-270`) | Creator or administrator of at least one project | Projects active, draft and ended (counts). Per project: role (owner or admin), participants (registered + anonymous, count), observations (count), last activity (date). | Open, edit, stats | none | Live | none | — |
| Project stats `/projects/:id/stats` (`ProjectStatsPage.tsx`); API `GET /api/project/<pk>/stats/` (`stats/api/views.py:222-291`) | `_is_project_admin`. Members, staff and superusers are refused. | Observations (count, series); contributors: registered, anonymous, new, recurring (count, series); active span (dates) | Change range; refresh | none | Cached 600 s; contributor series `stats/metrics.py:367` | none | Distinct `creator_id` + distinct `anonymous_id` |
| Activity feed `/gestionar/actividad`; API `GET /api/users/me/activity/` (`project/api/activity.py:152`) | Projects the user created or administers | 90 days of events: observation created, participant joined, published, unpublished, ended, reopened, administrator invited, administrative fields edited, observation email sent | none | none | Live, from rows and `ProjectStatusLog` | none | Actors named by username, whatever their visibility |
| Project admin zone on the project page (`ProjectDetailPage.tsx:382-405`); APIs in `project/api/views.py`, `markers/api/views.py` | `IsCreatorOrAdminOrReadOnly` (`project/api/views.py:48-54`). Creator alone: delete, remove administrators (`:397`), administrative columns (`markers/api/views.py:473-511`). | none | Edit; invite an administrator (`project/api/views.py:421`); regenerate the anonymous QR token (`:649`); delete an anonymous observation in the project, while an account's observation only its creator deletes (`markers/api/views.py:267-276`); download private or fuzzy data | **JSON** of the project configuration (`ProjectExportView`, `project/api/views.py:601`); no data | Live | none | — |
| Admin panel (`Geonity/admin/`), fed by `GET /api/project/my_admin_projects/` (`admin/src/lib/api/projects.ts:4`) | Creator or administrator. No `is_staff` check anywhere, though the app's `LOCAL-DEV.md` calls it staff-only. Sign-in is email and password, or Google (`LoginForm.tsx:121-131`). **No Broker sign-in.** | Per project: observations (count); observation table with the administrative column values (`AppHeader.tsx:154-158`) | Add an administrative column (creator); edit administrative values (`markers/api/views.py:515`); bulk import them from CSV or XLSX; **email an observation's creator** (`SendObservationEmailView`, `:911`) and read the email log (`:1255`); invitations; remove an administrator | **CSV** built client-side, with administrative values (`useObservations.ts:999`); raw JSON. `ProjectObservationAdminValuesView` (`:624`) returns `creator_id` and the editor's email. | Live | none | Local `creator_id`; editors by email (`updated_by`) |
| Monthly project digest by email (`stats/tasks.py:224`, `stats/project_digest.py:44`; cron `0 9 1 * *` in `stats/management/commands/run_scheduler.py:34-50`) | Creator and administrators of a project with `email_monthly_stats` set | The month's report, or an inactivity notice, at most three | Opt in or out per project | Email | rq-scheduler; `NotificationLog` | none | — |
| Milestone and state notices (`stats/events.py`; milestones `:122`) | Creator and administrators | 1, 10, 100 and 1000 observations; state changes | none | Email | Fired on the event | none | — |
| Organisation pages (`organizations/api/views.py`, `IsOrganizationCreatorOrAdmin`) | Organisation creator or administrator | Projects and observations (counts), summed client-side from the public project list (`react/src/api/orgExplore.ts:62`) | Edit; invite and remove members | none | Live, in the browser | none | Hidden members shown as "Anonymous" (`organizations/api/serializers.py:81-88`) |

### Staff

Custom screens:

| Panel | Level and gate | Figures | Actions | Export | Source | Identity actions | Attribution |
|---|---|---|---|---|---|---|---|
| Platform stats `/admin/stats` (`react/src/pages/PlatformStatsPage.tsx:29`); API `GET /api/stats/platform/` (`stats/api/views.py:70-157`) | `IsAdminUser`, i.e. `is_staff`; linked as "Platform stats" for staff only (`Navbar.tsx:179`) | **Projects:** total, published, draft, ended, private, anonymous-enabled, public map, with observations, active 30 d, abandoned 90 d (`stats/metrics.py:48`). **Observations:** total, last 30 d, anonymous, by platform (mobile, web, unknown), with images, with audio (`:78`). **Users:** total, active (`is_active`), new 30 d, with observations (`:103-115`). **Organisations:** total. **Engagement:** memberships, pending invitations, likes. **Series:** projects created and published, observations, users, each with its cumulative; observations by platform. **Comparison** with the previous period. **Top 10** projects by observations and creators by observations received, by username (`:206`). Date of the last digest. | Change range; refresh | none | Cached 600 s; month or week periods | none | Usernames, whatever their visibility |
| All accounts `GET /api/users/`, `/api/users/<pk>/` (`users/api/views.py:65-75`) | `IsAdminUser` | Every account with its profile | none | JSON | Live | none | Ignores visibility |
| All observations `GET /api/observations/` (`markers/api/views.py:204-215`) | `IsAdminUser` | Every observation of every project, private ones included | none | JSON | Live | none | Local `creator` pk |
| Monthly platform digest by email (`stats/tasks.py:150`; cron `0 8 1 * *`) | Addresses in `PLATFORM_NOTIFICATION_EMAILS` (`settings.py:378-381`), a setting **not derived from `is_staff`** | The platform figures | none | Email | rq-scheduler | none | — |

Stock Django admin `/admin/` opens with `is_staff`. A staff member without per-model permissions sees
nothing in it; `is_superuser` sees everything. Every model has `delete_selected`; none has an export.
`django-rq` mounts no URL, so there is no queue dashboard.

| Models registered | Level and gate | Figures | Actions, filters | Export | Source | Identity actions | Attribution |
|---|---|---|---|---|---|---|---|
| **Identity:** `auth.User` (`CustomUserAdmin`, `users/admin.py:11`), `auth.Group`; allauth `EmailAddress` (`:28`), `SocialAccount`, `SocialApp`, `SocialToken`; DRF `TokenProxy`; `sites.Site`; `users.Profile` (`:44`, plain) | Superuser, or per-model permissions | User: registration date | User: filters is_staff, is_superuser, is_active, groups, date joined. EmailAddress: action **make_verified**. | none | Live | **User:** create, set a password, edit email or username, deactivate, delete: all work locally, none reaches the Broker. Deleting a user takes their projects with it (decision 2). **make_verified** works. **SocialAccount** edit or delete works and cuts the Account Link. **SocialApp** and **SocialToken** are empty (`SOCIALACCOUNT_STORE_TOKENS=False`, `settings.py:288`). **TokenProxy** lists DRF's `Token` table, which nothing writes. **Group** is unused. `SignInToken` is not registered. | — |
| **Projects:** `Project` (`project/admin.py:7`), `Topic` (`:80`), `ProjectCover`, `HasTag`, `ProjectInvitation` (`:108-110`) | Same | Project: observations (count), creator email, administrator emails | Project: **`draft` and `public_map` editable in the list** (`:10`); filters on both | none | Live | none | Creator and administrators by email |
| **Observations:** `Observation` (`markers/admin.py:4`), `ObservationAudio` (`:17`), `ProjectObservationField` (`:23`), `ObservationFieldValue` (`:31`); `FieldForm`, `Question` (`field_forms/admin.py:11`, `:29`) | Same | none | Filters per model | none | Live | none | Observation lists the local `creator` |
| **Organisations:** `Invitation` (`organizations/admin.py:6`), `Organization`, `Type` (`:18-19`) | Same | Invitation: expired flag | Filters status, role, date | none | Live | none | — |
| **Other:** `NotificationLog` (`stats/admin.py:6`), `django_db_logger.StatusLog` | Same | Digest and notice log: event, period, status, sent | Filters event, status | none | Live | none | — |

No admin: `SignInToken`, `ProjectStatusLog`, `ProjectMembership`, `IbercivisAccountSignOut`,
`ObservationEmailLog`.

### Added columns

| Column | Geonity |
|---|---|
| **Population** | "Users" is every `auth_user` row, "active" by `is_active` (`stats/metrics.py:103-115`). Verification is mandatory (`settings.py:281`), so that includes accounts that never verified and cannot sign in. "Contributors" is distinct `creator_id` plus distinct `anonymous_id` (`metrics.py:237-272`): one person on two browsers counts twice. "New" means a first contribution in the window. No volunteer is ranked; staff see the top 10 creators by observations received. |
| **Hidden** | `Profile.visibility` (`users/models.py:14`), **on by default**, set on `/profile`. It filters which accounts one listing returns and shows hidden members as "Anonymous" in organisation member lists (`organizations/api/serializers.py:81-88`). The activity feed, the top creators, the staff listing and the admin ignore it. It never changes a count. |
| **History** | Recomputable: observations (`created_at`), sign-ups (`date_joined`), projects created and first published (`created_at`, `published_at`), state changes (`ProjectStatusLog`, `project/models.py:119-159`, backfilled rows marked `estimated=True`), memberships (`joined_at`, `:174`), invitations. **No timestamp and no snapshot:** likes (`:42`), organisation membership, project administrators. No snapshot table, so a state series (draft, private, active) exists only as of now. Toggling `draft` in the admin list bypasses `record_project_state_change` (`stats/events.py:70`) and writes no `ProjectStatusLog` row and no `published_at`. Hard deletes of accounts, projects and opted-out observations drop them from every past series. |
| **Erasure** | Deleting an account sets `Observation.creator` to NULL (`markers/models.py:17`). The observation stays in totals, leaves the registered-contributor counts, and stays distinguishable from anonymous work: it has no `anonymous_id`. With "keep observations" off, the Person's observations are hard-deleted (`users/api/views.py:252-254`). Deletion also takes the organisations the Person created (`organizations/models.py:26`) and the project and organisation invitations they sent (`project/models.py:194`, `organizations/models.py:50`). |
| **Unit** | An observation: one form filled in by hand, with a location and the project's answers. |
| **Consent** | Terms and privacy acceptance, with a version, recorded at API registration and through `POST /api/users/consent/` (`users/api/urls.py:36`, `users/api/serializers.py:228-235`). Nothing in the API checks it. The web and Flutter clients prompt for it whenever `terms_accepted_at` is empty after a sign-in, Broker arrivals included (`react/src/hooks/use-complete-sign-in.tsx:34-50`; `flutter/lib/screens/login_screen.dart:35-44`), and never compare versions. |
| **Quality** | None. An observation carries no validation or moderation state; a coordinator can delete only anonymous ones. Every observation counts. |
| **Presence** | None. Nothing records a visit or a sign-in beyond Django's `last_login`; the streak and the month's activity come from observations. |

### The staff flag

- **`is_staff` with no model permissions** opens platform stats with the top 10 creators by
  username. It lists every account through `/api/users/`, whatever its visibility, and reads every
  observation of every project, private ones included, through `GET /api/observations/`. It signs in
  to `/admin/` and sees nothing there. It does not receive the platform digest, whose recipients are a
  setting. It moderates nothing.
- **`is_superuser`** adds the whole admin: every identity model, publishing or hiding any project
  from the list view, and deleting any account with what cascades from it.
- **No project scope.** Neither flag opens a project's stats, private download, administrative values
  or export. Locally the superuser got 403 on all four and the project's creator 200. A staff member
  who needs a project's data must be made one of its administrators.

### The two decisions, from Geonity

**1. What it could expose to a foundation-wide panel**

- **Aggregates: none public, but already computed.** No `/.well-known/stats.json`. The only public
  figures are per-project `contributions` and `total_likes`. The figures a stats contract needs sit in
  pure functions in `stats/metrics.py` behind a staff-only view: contributions total, anonymous
  contributions, contributors and projects active over 30 days need only a public view. `participants`
  needs a Population rule first: the contributor count mixes accounts with browser ids, and the user
  count includes unverified accounts.
- **One Person across apps: no endpoint, but cheap.** The join runs from the Person Identifier
  through `SocialAccount.uid` (provider `ibercivis`) to the Django `User`, then to observations,
  memberships, projects created and administered, and likes. `/api/users/me/impact/` already computes
  the Person's figures, but on client time. Accounts that sign in with a password or Google carry no
  Person Identifier. QR contributions are keyed by a browser id and never join a Person.
- **Third shapes:**
  - The coordinator across apps. `/api/stats/me/` with its per-project table is that shape for one
    app: a coordinator's projects, each with observations and contributors.
  - Digests pushed by email: monthly platform and per-project reports, and milestone notices. A
    foundation panel could be a monthly mail rather than a page.
  - Contribution channel: observations split by mobile and web (`series_by_platform`).

**2. What the Broker makes dead or duplicated**

- **Dead:** the SocialApp and SocialToken admins, which are empty; `TokenProxy`, since `SignInToken`
  replaced DRF's `Token`; the Group admin, which is unused.
- **Duplicated and still live:**
  - API: registration (`users/api/urls.py:20`), kept for the Flutter app
    (`services/auth_service.dart:114-122`); email and password sign-in (`:22`); Google sign-in (`:23`);
    password reset (`:26-28`); delete account, which removes the local row only; allauth's screens
    under `/accounts/`, an open sign-up included (`citsci-api/urls.py:35`, no account adapter).
  - Admin: create an account, set a password, edit the email or username, `make_verified`,
    deactivate, delete.

  None of these reaches the Broker, and nothing comes back from it: no back-channel sign-out, no
  provisioning.
- **The coordinators' admin panel cannot be reached through the Broker.** Its sign-in offers email
  and password, or Google. A coordinator who arrived through the Broker has neither until they take
  one of the duplicated routes above.
- **The Django admin's form takes a password, but a Broker sign-in opens a Django session.**
  `IbercivisAccountLoginView` is a dj-rest-auth `SocialLoginView`, and allauth signs the account in to
  Django; `/admin/` accepts that session. Read from the code, not walked.
- **Account deletion destroys more than the Person's own work**, recorded privately. Any deletion
  the Broker triggers in future would inherit it.
- **Sessions have no screen.** `SignInToken` has no expiry and no admin. The web sign-out revokes its
  own token and follows the Broker's sign-out URL (`react/src/api/auth.ts:43`, `Navbar.tsx:41`).
- **The app's own, not duplicated:** biography, country, language, cover, visibility, newsletter and
  terms consent. They are local `Profile` fields, not the Broker's Profile.

### Questions the code could not settle

1. Does the rq-scheduler run in production, and so the monthly digests? `NotificationLog` would say.
   Production only.
2. How many projects have administrators besides the creator? That measures how much the Coordinator
   level is used. Production only.
3. What share of accounts carry an `ibercivis` `SocialAccount`, and what share sign in with a
   password or Google? That bounds a per-Person view. Production only.
4. Who signs in to the admin panel in production, and how? No Broker route reaches it.
5. Do production staff hold per-model admin permissions, or only the two flags? Production only.
6. Which Flutter build is in the stores, and does it still register accounts locally? The
   `federation` code does.

### How it was read

Checked against the local environment, as an anonymous visitor, a volunteer, a project creator with
`is_staff` and a superuser: every stats, home, manage, activity, account-listing, observation-listing,
download, administrative-values and export endpoint; the Django admin registry, rendered as the
superuser; the public project list; a password reset, up to the mail;
sign-out revoking the request's token. From the code alone: the web pages as rendered, the admin
panel, the Flutter app, the scheduler and digests, and what account deletion removes.

## OpenRed

OpenRed is a Django REST + PostGIS API (`Ibercivis/OpenRed`) with two clients: a React web app
(`Ibercivis/openred-react`) and a Flutter app, not read. Volunteers carry radiation and light
sensors. Readings arrive as uploaded tracks, or from fixed stations that send them with a device
token. On `federation` the web app signs in through the Broker over OIDC, as allauth provider
`ibercivis` (`users/ibercivis_account.py`). Password sign-in, Google sign-in and API registration
all stay mounted (`openred/urls.py`). The API authenticates with DRF tokens: one per account, with no
expiry.

**Two of the three levels exist: Person and Staff. The Coordinator level does not.** `Project`,
`Mission` and `Campaign` record a `created_by`, and `Campaign` records `participants`
(`missions/models.py`). No view checks any of them. All three viewsets are read-only and public;
their docstring says "Modifications only via Django admin" (`missions/views.py:6`, `:20`, `:145`).
Every privilege comes from `is_staff` or `is_superuser`, and only the Django admin and `/django-rq/`
check those. The app's own code checks no staff flag, no `IsAdminUser` and no Django permission or
group.

Some figures are public and belong to no level: `/api/stats/global/`, `/api/stats/heatmap/`, the
per-project counts in `/api/projects/`, the radiation PDF report and station readings by project.
They are recorded under decision 1.

### Person

| Panel | Level and gate | Figures | Actions | Export | Source | Identity actions | Attribution |
|---|---|---|---|---|---|---|---|
| Profile `/profile` (`src/pages/ProfilePage.tsx`); API `GET /api/users/me/stats/` (`users/views.py:164-236`) | Person; a protected route (`src/App.tsx:96-188`), `IsAuthenticated` | Measurements, radiation plus light (count); tracks (count); missions and campaigns, distinct over the Person's own tracks (count); first and last measurement (dates); highest dose rate (µSv/h). "Days active" is the span between the two dates, computed in the browser. | Sign out. An email form (`ProfilePage.tsx:115`) calls `/api/profile/` (`src/services/api.ts:742-743`), a route the API does not have, so it gets a 404. | none | Live, uncached | Shows the email and the Ibercivis identifier (`ProfilePage.tsx:228-236`). The role label reads `is_staff` (`:146`), which the API never sends (`users/serializers.py:21-24`), so every account reads "contributor". No delete-account screen and no password screen. | Django user |
| Tracks `/tracks` (`src/pages/TracksPage.tsx`); API `/api/tracks/`, `my_tracks` (`measures/views.py:2766-2797`, `:2928`) | Person; `IsAuthenticated` and an owner check. The queryset is the Person's own tracks only. | Per track, the stored totals: measurements, distance, average dose, speed | Upload an RCTRK file or JSON (`:3030`, `:3380`, throttled); see processing status (`:3242`) | **ZIP** of all the Person's own tracks: `tracks.csv`, `measurements.csv`, `spectra.csv` and the original uploads (`:3191-3211`, `measures/export.py`). Per-track export at `:3213`. Button at `TracksPage.tsx:632`. | Live | none | Django user, through `Track.created_by` |
| Devices and stations `/devices`; APIs `devices/mine` (`devices/views.py:154`), `stations/mine` (`measures/views.py:3789`) | Person; `IsAuthenticated`, own rows | Per device: last measurement (date). Per station: status, last dose, measurements (count). | Register a device; regenerate its ingest token, owner only (`devices/views.py:202`); manage one's stations | none | Live. Station status is rewritten every 2 min and stored on the row (`measures/models.py:1197`; `measures/tasks.py:1705-1747`); only its transitions are logged. | none | The device owner, the station user |
| Statistics `/statistics` (`src/pages/StatisticsPage.tsx:155-273`) | A signed-in route, though both APIs behind it are public | The public aggregates (decision 1) and the H3 heatmap | Filter | none | Live. The client also calls `/api/stats/activity/` and `/api/stats/records/` (`src/services/api.ts:810`, `:830`); neither exists. | none | — |
| PDF reports, from the filter panel (`src/components/FiltersPanel.tsx:190`, `:221`). Radiation `measures/views.py:1159-1470`; light `:2114-2396`. | **Radiation: public** (`AllowAny`, `:146-152`). Light: signed in (`:1484-1490`). | Measurements, H3 hexagons, days, participants (distinct accounts), distance (km), dose average, minimum and maximum (µSv/h), average CPM, altitude statistics, top 30 hexagons. Charts: dose and CPM histograms, CPM against dose, classification, altitude, weather, hour of day, time series. The light report adds CCT, the IDA scale, and night against day. | Filters: project, mission, campaign, track, dates, bounding box, dose, altitude, speed | **PDF** | Live, WeasyPrint | none | Top 10 contributors shown as "Participant N" (`templates/reports/radiation_report.html:444-465`) |
| Personal digest by email (`measures/activity_digest.py`; recipients `:302-320`; window in `measures/email_runs.py`, days 16-23) | Each contributor active in the last 60 days, or every contributor | The last 30 days: measurements, tracks, km, days; median, mean, p95 and maximum dose; usual hour; top zone; share of the project (%); comparison with the project; lifetime totals. A "we miss you" variant goes to the inactive. | No opt-out | Email | rq-scheduler, checked hourly. **Off by default** (`ACTIVITY_DIGEST_ENABLED`, `openred/settings.py:660-661`). Each run is logged in `EmailRun` and `EmailLog`. | none | Django user |
| Monthly report by email (`measures/monthly_report.py`; recipients `:566-585`; days 2-9) | Every active contributor with an address, minus a username exclusion list | One project's monthly series: measurements, contributors and new contributors, cumulative contributors, tracks, km, dose statistics, hot zones (H3 res 6), newly covered areas (res 5), altitude bands, devices, progress toward the next milestone | No opt-out | Email | rq-scheduler. **Off by default** (`MONTHLY_REPORT_ENABLED`, `:660-661`). The project is the one named in `CONTRIBUTION_MILESTONE_PROJECT`. | none | Distinct non-null users |
| Identity API (`openred/urls.py`): dj-rest-auth sign-in, registration, Google, `ibercivis`, sign-out, password reset and confirm, password change, user details; `DELETE /api/users/me/` (`users/views.py:67-162`) | Person | none | Sign in; register; reset or change a password; change the email; delete the account | none | — | **Delete account** asks for the current password, or `confirm: true` for an account without one (`users/views.py:117-135`). It removes the local account only. What the password routes do for a Broker-created account is recorded privately. Every route here duplicates the Broker. | — |
| Stock allauth screens under `/accounts/` (`openred/urls.py`) | On the API host; session-based | none | Sign up (open), sign in, reset a password, manage addresses and providers | none | — | Duplicate the Broker. No client links to them. | — |

### Coordinator

**Absent.** No view checks a grant scoped to a project, mission or campaign. Projects, missions and
campaigns are created and edited only in the Django admin. The React client calls POST and PATCH
routes for missions and campaigns (`src/services/api.ts`) that the API does not have. The nearest
things:

| Panel | Level and gate | Figures | Actions | Export | Source | Identity actions | Attribution |
|---|---|---|---|---|---|---|---|
| Campaign participation (`Campaign.participants`, `missions/models.py`, with an optional campaign password) | A record, gating nothing in the API | Public campaign list: participants, `has_password` | Upload into a campaign, with its password if it has one | none | Live | none | Accounts |
| Station pages `GET /api/stations/by-project/` and `readings` (`measures/views.py:3789`) | Public. A station belongs to its owner, who is a Person. | Per station: name, location, status, last dose, measurements (count) | none | none | Live | none | Station owner |

### Staff

Custom screens:

| Panel | Level and gate | Figures | Actions | Export | Source | Identity actions | Attribution |
|---|---|---|---|---|---|---|---|
| Queue dashboard `/django-rq/` (`openred/urls.py`) | `is_staff` (django-rq's `staff_member_required`) | Jobs per queue and state, workers, scheduled jobs | Empty a queue; delete, requeue or enqueue a job, the scheduled email jobs included | JSON stats | Redis | none | — |
| Track upload notice by email (`measures/tasks.py:184-277`) | Addresses in `TRACK_UPLOAD_NOTIFY_EMAILS` (`openred/settings.py:424-436`), a setting **not derived from `is_staff`**. Empty locally. | Per processed upload: the uploader's name and email, the device serial, an admin link | none | Email | Fired when processing ends | none | Names the uploader |

There is no staff statistics screen. The platform figures are public already.

Stock Django admin `/admin/` opens with `is_staff`. A staff member without per-model permissions sees
nothing in it; `is_superuser` sees everything. Its sign-in is Django's own password form, and no
Broker route reaches it. Every model has `delete_selected`; none has an export.

| Models registered | Level and gate | Figures | Actions, filters | Export | Source | Identity actions | Attribution |
|---|---|---|---|---|---|---|---|
| **Identity:** `auth.User` (the stock `UserAdmin`; there is no `users/admin.py`), `auth.Group`; allauth `EmailAddress`, `EmailConfirmation`, `SocialAccount`, `SocialApp`, `SocialToken`; DRF `TokenProxy`; `sites.Site` | Superuser, or per-model permissions | none | Stock filters; `EmailAddress` action **make_verified** | none | Live | **User:** create, set a password, edit the email, deactivate, delete: all work locally, none reaches the Broker. Deleting a user also deletes their stations. **make_verified** works. **SocialAccount** edit or delete works and cuts the Account Link; the next Broker arrival at the same address is refused (`users/ibercivis_account.py:196`). **TokenProxy** lists each account's one API token; deleting it signs that account out of every client. `SocialApp` and `SocialToken` are empty locally. `Group` is unused. | — |
| **Measurements:** `RadiationMeasurement` (`measures/admin.py:17`), `LightPollutionMeasurement` (`:119`), `Spectrum` (`:306`) | Same | none | Filters: project, device, track, unit, quality, date | none | Live | none | No user column; the change form shows the user |
| **Tracks:** `Track` (`:187`) | Same | Measurements (count), distance, average dose, average speed | Action **update_measurement_counts** (`:227`, `:247-251`); filters project, mission, campaign, device, date | none | Live | none | No creator column |
| **Projects:** `Project` (`missions/admin.py:12`), `Mission` (`:76`), `Campaign` (`:145`) | Same. **The only place these are created or edited.** | Measurements per project, mission and campaign; campaigns per mission | Filters `is_active`, `is_public`, dates. Campaign participants edited with a two-pane picker. Deleting a project deletes its measurements (`measures/models.py:233`). | none | Live | none | `created_by` in the form |
| **Devices:** `Device`, `DeviceModel` (`devices/admin.py:15-16`, plain) | Same | none | none | none | Live | none | Device owner in the form |
| **Other:** `WeatherCache` (`measures/admin.py:253`), `ContributionMilestone` (`:351`), `django_rq.Queue`, `django_ses.SESStat` | Same | Milestone: threshold, status, total at detection, detected and sent dates | Filters | none | Live | none | — |

No admin: `Station`, `EmailRun`, `EmailLog`, `IbercivisAccountSignOut`. Staff tooling off the panels,
from the command line: `monthly_report` and `activity_digest` (send or preview), `scheduled_emails`,
`light_area_summary` (a thank-you mail per area), `contribution_milestone`, `reprocess_tracks`,
`fetch_pending_weather`, `init_rq_scheduler`, and maintenance and Google OAuth setup commands.

### Added columns

| Column | OpenRed |
|---|---|
| **Population** | "Contributors" in `/api/stats/global/` is `values('user_id').distinct().count()` (`measures/views_stats.py:154`). That count includes NULL, so all the work of deleted accounts counts as one contributor. The PDF reports and the monthly report count distinct non-null users (`measures/monthly_report.py:171`). The monthly report's "new" means a first measurement in the month. Accounts are never counted, and no rule on verified addresses applies. No volunteer is ranked; the PDF shows its top 10 as "Participant N". |
| **Hidden** | No visibility switch. No username or email is shown publicly. |
| **History** | Recomputable: measurements, tracks, projects and stations carry timestamps. **Two clocks:** `dateTime` is capture time from the device's clock (`measures/models.py:263`), `created_at` is server receipt (`:307`). The monthly series use `dateTime`; milestones use `created_at` (`measures/monthly_report.py:174`, `:336`). **No timestamp:** campaign participation. **Current state only:** station status. No snapshot table. Hard deletes (a Person's opt-in data deletion, a project deleted in the admin) remove rows from every past series. |
| **Erasure** | By default, deleting an account keeps the work with a null user (`users/views.py:136-152`): measurements, tracks, devices, and the projects, missions and campaigns the account created. It stays in totals, is one "contributor" in the global count, and is left out of the reports' contributor counts. It cannot be confused with anonymous work, because OpenRed has none. With `delete_data` the Person's tracks and measurements are hard-deleted. Stations are always deleted with their owner (`measures/models.py:1151`); their readings survive with no station. Campaign participation goes with the account. Some of the Person's data survives deletion in places recorded privately. No web screen offers deletion. |
| **Unit** | A sensor reading, taken automatically, about one a second while a track records, or by a station with nobody present. Tracks, km and active days are the units that measure what a Person does. |
| **Consent** | None recorded. |
| **Quality** | `data_quality` on each reading, from excellent to poor, default good (`measures/models.py:289`), sent with the upload, filtered in the admin and exported. No figure reads it. Every reading counts. |
| **Presence** | The last sign-in only: Django's `last_login` and `SocialAccount.last_login`, both overwritten, plus the token's creation (`Token.created`). Active days come from tracks. |

### The staff flag

- **`is_staff` with no model permissions** opens `/django-rq/`, where it can empty queues and delete
  or requeue jobs, the scheduled email jobs included. It signs in to `/admin/` and sees nothing
  there. It opens nothing in the API and nothing in the web app. Locally, a staff account that had
  created every project got the volunteer's answer from every endpoint.
- **`is_superuser`** adds the whole admin: every identity model with the API tokens, and every
  measurement, track, device and milestone model. The admin is the only way to create or edit a
  project, mission or campaign.
- **The scope is the whole instance.** Neither flag is scoped. Creating a project or campaign takes a
  superuser. `created_by` on projects, missions and campaigns is where ADR-0011's scoped grant would
  attach, and it opens nothing today.

### The two decisions, from OpenRed

**1. What it could expose to a foundation-wide panel**

- **Aggregates: it publishes its own shape, not the contract.** No `/.well-known/stats.json` (404
  locally). `GET /api/stats/global/?type=radiation|light_pollution`
  (`measures/views_stats.py:109-237`) is `AllowAny` (`:44`) and uncached. It carries measurements,
  completed tracks, projects and contributors; first and last date and days active; bounding box,
  total km and longest track; highest and lowest dose, or darkest and brightest sky. Also public: the
  H3 heatmap (`:338-506`), per-project `measurements_count` and `last_measurement_date` in
  `/api/projects/`, and the radiation PDF. Against the contract: `contributions_total` maps to
  measurements; `participants` needs the Population rule fixed first; `active_users_7d` and
  `active_users_30d` are absent but computable from either clock; anonymous contributions are zero
  by construction.
- **One Person across apps: no endpoint, but cheap.** The join runs from the Person Identifier
  through `SocialAccount.uid` (provider `ibercivis`) to the Django `User`, then to measurements,
  tracks, devices and stations. `/api/users/me/stats/` already computes the Person's lifetime
  figures, on device time. Accounts that sign in with a password or Google carry no Person
  Identifier.
- **Third shapes:**
  - Physical coverage: dose, light and km covered, by H3 cell. A foundation map of where volunteers
    have measured.
  - A digest addressed to the Person: their own month against the project's.
  - Milestones on a project's running total, computed from live counts by the monthly report
    (`measures/monthly_report.py:324-341`). `ContributionMilestone` (`measures/models.py:1230`) is
    frozen: its detection task was removed.

**2. What the Broker makes dead or duplicated**

- **Dead:** the web app's `/register` route, which redirects to `/login` (`src/App.tsx`); the `Group`
  admin, which is unused.
- **Dead already, Broker aside:** the profile's email form (404); the client's calls to
  `/api/stats/activity/`, `/api/stats/records/` and to mission and campaign creation.
- **Duplicated and still live:**
  - API: registration (open); email and password sign-in; Google sign-in, which creates accounts and
    links to existing ones by address; password reset; password change; email change; delete
    account, which removes the local row only and has no web screen.
  - allauth's HTML screens under `/accounts/`, an open sign-up included.
  - Admin: create an account, set a password, edit the email, `make_verified`, deactivate, delete,
    delete a token.

  None of these reaches the Broker, and nothing comes back from it: no back-channel sign-out, no
  provisioning.
- **What the password routes do for a Broker-created account** is recorded privately.
- **The admin's form takes a password, but a Broker sign-in opens a Django session.** allauth
  opens it at the API whatever dj-rest-auth's `SESSION_LOGIN` says, and `/admin/` accepts it.
- **Sign-out passes the Broker's sign-out URL to the client.** The API deletes the token and answers
  with the URL kept per token in `IbercivisAccountSignOut` (`users/ibercivis_account.py:244-260`).
- **Sessions have a screen.** `TokenProxy` lists and deletes each account's one token.
- **Deletion keeps the work by default** (the Erasure row). Deleting an owner deletes their stations,
  which a station run for a project would lose with them.
- **The app's own, not duplicated:** nothing. OpenRed has no profile model. Google sign-up fills
  `User.first_name` and `last_name`, which name the Person in four mailings, and keeps name, picture
  and locale in `SocialAccount.extra_data`, unused.

### Questions the code could not settle

1. Are `MONTHLY_REPORT_ENABLED` and `ACTIVITY_DIGEST_ENABLED` set in production, and does an
   rq-scheduler run? The composition runs only a worker. `EmailRun` would say. Production only.
2. Does `CONTRIBUTION_MILESTONE_PROJECT` name a real production project? If not, the monthly report
   and the milestones have no project. Production configuration.
3. What share of accounts carry an `ibercivis` `SocialAccount`, and what share sign in with a
   password or Google? That bounds a per-Person view. Production only.
4. How many production measurements have a null user? That is the size of the one "contributor" the
   global count adds. Production only.
5. Do production staff hold per-model admin permissions, or only the two flags? Production only.
6. Does the Flutter app register accounts locally, and does it offer account deletion? The API
   supports both and the web app offers neither.
7. Who consumes `/api/stats/global/`? The web app shows it only to signed-in users, yet it is public.

### How it was read

Checked against the composition as an anonymous visitor, a volunteer, a staff account without
permissions that had created every project, and a superuser: every stats, profile, track, export,
device, station, project, mission, campaign and report endpoint; the user-listing endpoints; the
allauth screens; the admin registry, rendered as the superuser; `/django-rq/`; the profile and
statistics pages as the volunteer; both password resets, each up to the mail; the password-change
and user-details fields, read through `OPTIONS`. Blank locally and passed: the map (no Mapbox
token) and Google sign-in (not configured). From the code alone: the Broker route end to end (no
Broker account in the seed), account deletion, the scheduler and both email series, the upload
notice, and the Flutter app.

## CitSciSort

CitSciSort is a Django REST API (`Ibercivis/citscisort`, `api/`) with a React web app in the same
repository (`react-code/`). Volunteers read the abstracts of papers about citizen science and
classify each one by hand. Each abstract wants five classifications by default
(`abstracts/models.py:56`). On `federation` the web app signs in through the Broker over OIDC, as
allauth provider `ibercivis` (`authentication/ibercivis_account.py`), mounted only when
`IBERCIVIS_ACCOUNT_ISSUER` is set (`config/settings.py:401-423`). Password sign-in, Google sign-in
and API registration all stay mounted (`config/urls.py:29-32`). The API authenticates with DRF
tokens that expire 10 h after issue (`settings.py:331`), and with Django sessions. Every endpoint of
the app's own also requires the current terms and privacy versions to be accepted (`HasAcceptedLegal`,
`classifications/permissions.py:19-45`).

**Two of the three levels exist: Person and Staff. The Coordinator level does not.** No model grants
a role scoped to an abstract, a challenge or a debate. Unlike OpenRed, the app's own code checks the
staff flag: `IsAdminUser` on the two staff endpoints and on abstract writes, and `is_staff` in the
querysets of profiles, classifications and debates. `is_staff` alone opens all of that. The Django
admin needs per-model permissions or `is_superuser`.

Some figures are public and belong to no level: `/.well-known/stats.json`, `/api/stats/overview/`
and `/api/stats/abstracts/`. They are recorded under decision 1.

### Person

| Panel | Level and gate | Figures | Actions | Export | Source | Identity actions | Attribution |
|---|---|---|---|---|---|---|---|
| Dashboard `/dashboard` (`react-code/src/components/dashboard/MainGrid.jsx`); API `GET /api/stats/me/` (`classifications/views.py:1366-1532`) | Person; a protected route (`App.jsx:160`), `IsAuthenticated` and `HasAcceptedLegal` | Shown: total classifications, today, streak (days), average and fastest time per abstract (s) (`MainGrid.jsx:203-209`); public or anonymous badge. The API also returns: this week and this month; best streak; counts by main category and by meta-aspect; the last 7 and 30 days per day; a community comparison (average, median, the Person's percentile, average time); the 10 most recent. | Edit names, country, institution, "Make profile public", acknowledgments, co-authorship, newsletter and activity emails (`MainGrid.jsx:450-456`; `PATCH /api/profiles/update_profile/`, `views.py:344-366`); delete the account (`MainGrid.jsx:538-600`) | none | Live, uncached. Days are Europe/Madrid days over valid, non-training classifications (`activity.py:45-67`). | **Delete account** works (`authentication/views.py:56-128`). A checkbox chooses whether the classifications are deleted too. It removes the local account only and leaves the Broker session alone. | Django user |
| My statistics `/my-stats` (`pages/MyStats.jsx`) | Person. The route works, but no menu links to it. Its only link is in a navbar that renders on `/email-confirmation` alone (`Layout.jsx:8-13`, `Navbar.jsx:128`). | Everything `/api/stats/me/` returns | none | none | As the dashboard | none | Django user |
| Profile figures `GET /api/profiles/stats/` (`views.py:223-262`) | Person; no client calls it | Classifications, training classifications, rank among all profiles by count, profiles with at least one; reliability score, agreement with the gold standard, points, level, badges | none | none | Live. The last five are never computed by code; they come from the admin (the Quality row). | none | Django user |
| Hall of fame `/hall-of-fame` (`pages/HallOfFame.jsx`); API `/api/profiles/hall_of_fame/` (`views.py:278-312`) | Any signed-in account that has accepted the terms; linked in the side menu | Per profile with at least one valid classification: rank, display name, institution, country, classifications, points, level, classifications in the last 24 h; the viewer's own position | none | none | Live | none | Every Person who classified is ranked. Private profiles show as "Anonymous" with their counts. Ordered by points, then classifications; points stay 0 unless set in the admin. |
| Public leaderboard API `/api/profiles/leaderboard/` (`views.py:265-276`) | Signed in; no client calls it | Public profiles only: name, country, institution, classifications, level, points, badges | none | none | Live | none | Public profiles only |
| Activity feed `/activity` (`pages/ActivityFeed.jsx`); APIs `activity_feed` and `pulse` (`views.py:733-922`) | Signed in | Recent classifications (who, abstract, category, time); debates opened; per-person milestones at 1 to 500 classifications; community milestones every hundred; active now, classifications in the last 15 min and today | none | none | Live | none | Public profiles by name, the rest "Anonymous" |
| Challenge page `/challenges/:id` (`pages/ChallengeDetail.jsx`); `/api/challenges/` (`views.py:2311-2551`) | Signed in. Anyone may join (`:2442`); classifying inside a challenge needs joining (`:515-532`). | Abstracts in the challenge, abstracts at consensus, target, classifications done, the Person's own (`models.py:1114`); top 10 by classifications in the challenge, with the caller's own position | Join; leave, which deletes the participation row | none | Live | none | Public profiles by name, the rest "Anonymous" |
| Statistics `/stats` (`pages/Stats.jsx`) | A signed-in route, though both APIs behind it are public | The public aggregates (decision 1) | none | none | Overview cached 300 s (`views.py:1020`) | none | — |
| Engagement emails (`classifications/engagement.py`) | Active accounts with a verified address and activity emails on, which is the default (`models.py:319`; `engagement.py:111-118`) | Milestone: the highest of 10 to 1000 classifications, if crossed in the last 7 days. Reminders to Persons who never classified (7 and 45 days after sign-up) and who lapsed (14 and 45 days). Each carries community totals: classifications, active profiles, abstracts left (`:285-295`). | One-click unsubscribe, from activity emails or from all (`email_views.py:43-72`) | Email | rq-scheduler, daily. **Off by default** (`ENGAGEMENT_EMAILS_ENABLED`, `settings.py:226-245`). Each send is logged in `EngagementEmail`. | none | Django user |
| Identity API (`config/urls.py:29-32`, `authentication/urls.py`): dj-rest-auth sign-in, registration, Google, `ibercivis`, sign-out, password reset and confirm, password change, user details; `delete-account`, `legal-status`, `accept-legal` | Person. The identity routes are outside `HasAcceptedLegal`. | none | Sign in, register, reset or change a password, change the username and names, accept the terms, delete the account | none | — | Web screens for sign-in and password reset; the registration screen sends a newcomer to the Broker (`App.jsx:151-158`); none for password change. The email is read-only in user details. What the password routes do for a Broker-created account is recorded privately. Every route here duplicates the Broker. | — |

No allauth HTML screens: `allauth.urls` is not mounted, and `/accounts/login/` answers 404.

### Coordinator

**Absent.** No model grants a role scoped to an abstract, a challenge or a debate. Abstracts are
created and edited only by staff, through the API (`abstracts/views.py:60-63`) or the admin, or
loaded by `import_abstracts`. A challenge is a filter over the corpus (`models.py:997-1140`), made in
the admin or by `populate_challenges`, and joined by anyone. The nearest things:

| Panel | Level and gate | Figures | Actions | Export | Source | Identity actions | Attribution |
|---|---|---|---|---|---|---|---|
| Debate initiator (`AbstractDebateViewSet`, `views.py:1836-2108`) | A Person who opens a debate on an abstract. The grant covers that debate only (`:1927`, `:1982`, `:2005`). | Views, comments | Close, reopen or delete the own debate. Deleting it deletes every comment on it (`models.py:717-720`). | none | Live | none | Initiator by display name |
| Challenge participation (`ChallengeParticipation`, `models.py:1143-1173`) | A record any Person creates by joining | Joined at, last activity | Join, leave | none | Live | none | Django user |
| Gold user (`UserProfile.is_gold_user`, `models.py:258`) | A flag set only in the admin. `IsGoldUserOrReadOnly` (`permissions.py:76-87`) is applied to no view. | none | A flagged Person who has not finished training is served gold-standard abstracts marked as training (`views.py:542`). Nothing compares the answer with the gold standard. | none | — | none | — |

### Staff

Custom screens:

| Panel | Level and gate | Figures | Actions | Export | Source | Identity actions | Attribution |
|---|---|---|---|---|---|---|---|
| Daily activity `/staff/activity` (`pages/StaffActivity.jsx`); APIs `GET /api/staff/daily-activity/` (`classifications/staff_views.py:16-61`), `GET /api/staff/overview/` (`:113-199`) | `IsAdminUser`, so `is_staff`. Linked as "Daily Activity" in the side menu for staff (`SideMenu.jsx:52-62`); the page sends anyone else to the dashboard (`StaffActivity.jsx:52`). | **Work remaining:** abstracts by classifications still missing (histogram), pace, estimated finish. **Classifications per day**, with email sends marked. **People active per day**; hovering a day lists them by id, name or username, classifications and first seen. **Emails sent** per type, with classifications before and after. **New registrations per day.** **Registered users in total.** **Activation funnel:** registered, signed in, 1 or more classifications, 10 or more. | Change the range in days | none | Live. People per day come from `DailyActivity`, written on each token-authenticated request (`classifications/authentication.py:29-37`); a request on the Django session leaves no row. "Signed in" reads `last_login`, which token sign-in leaves unset. | none | Names people by full name or Django username. Broker arrivals show as `_<hex>`. |
| Instance-wide listings in the API: `GET /api/profiles/` (`views.py:211-214`), `GET /api/classifications/` (`:418-422`) | `is_staff` widens the queryset from the Person's own rows to all of them | Every profile with its email, opt-ins, consent versions and staff flag; every classification with its classifier's email | none | JSON | Live | none | By email |
| Abstract writes `/api/abstracts/` (`abstracts/views.py:60-63`) | `IsAdminUser` | none | Create, edit, deactivate, delete an abstract. No web screen. | none | Live | none | — |
| Debate moderation in the API (`views.py:1927`, `:1982`, `:2005`, `:2189`) | `is_staff`, or the initiator for their own debate | none | Close, reopen or delete any debate; soft-delete any comment. No web screen. | none | Live | none | — |
| Queue dashboard `/django-rq/` (`config/urls.py:20`) | `is_staff` (django-rq's `staff_member_required`) | Jobs per queue and state, workers, scheduled jobs | Empty a queue; delete, requeue or enqueue a job, the stats snapshot and engagement email jobs included | JSON stats | Redis | none | — |

There is no staff export.

Stock Django admin `/admin/` opens with `is_staff`. A staff member without per-model permissions sees
nothing in it; `is_superuser` sees everything. Its sign-in is Django's own password form. No Broker
or Google route reaches it. Every model has `delete_selected`; none has an export.

| Models registered | Level and gate | Figures | Actions, filters | Export | Source | Identity actions | Attribution |
|---|---|---|---|---|---|---|---|
| **Identity:** `auth.User` (the stock `UserAdmin`), `auth.Group`; allauth `EmailAddress`, `SocialAccount`, `SocialApp`, `SocialToken`; DRF `TokenProxy`; `sites.Site`; `UserProfile` (`classifications/admin.py:121-159`) | Superuser, or per-model permissions | none | Stock filters; `EmailAddress` action **make_verified**. UserProfile: filters for gold, training, level, background and the opt-ins; search by email. | none | Live | **User:** create, set a password, edit the email, deactivate, delete: all work locally, none reaches the Broker. **make_verified** works. **SocialAccount** edit or delete works and cuts the Account Link; the next Broker arrival at the same address is refused (`ibercivis_account.py:219-253`). **TokenProxy** lists each account's one API token; deleting it signs that account out of the API. **UserProfile** sets the gold flag, points, level, badges, reliability and the accepted terms versions. `SocialApp` and `SocialToken` are empty locally. `Group` is unused. | — |
| **Contributions:** `Classification` (`:162-190`), `GoldStandard` (`:193`), `ClassificationSession` (`:222`), `Abstract` (`abstracts/admin.py`) | Same | none | Classification: user column, date hierarchy; filters for category, infrastructure, training and validity. **`is_valid` and `validation_notes` are edited only here.** Abstract: `is_active` editable in the list. | none | Live | none | Classification lists its user |
| **Vocabularies:** `Category` (`:85`), `Keyword` (`:10`), `WosCategory` (`:18`), `MetaAspectSuggestion` (`:49`), `Infrastructure` (`:59`) | Same | Usage counts | `is_verified` and `is_active` editable in the list. Names that volunteers type during classification arrive here unverified. | none | Live | none | `created_by` read-only |
| **Campaigns:** `Challenge` (`:26`), `ChallengeParticipation` (`:39`) | Same. Challenges are made here, and by `populate_challenges` (`populate_challenges.py:32-75`), which also deactivates stale ones. | none | `is_active` editable in the list | none | Live | none | By Django user |
| **Community:** `AbstractDebate` (`:388`), `DebateComment` (`:452`), `Notification` (`:504`), `SavedAbstract` (`:239`), `FollowedDebate` (`:276`), `SharedAbstract` (`:306`), `SharedDebate` (`:347`) | Same | none | Debate: **close, reopen, pin, unpin** (`:429-449`). Comment: **soft delete, restore** (`:491-501`). Notification: **mark read, mark unread** (`:539-550`). The two share models are read-only. | none | Live | none | By Django user |
| **Mail and logs:** `EngagementEmail` (`:553`, read-only), `django_ses.SESStat`, `django_db_logger.StatusLog` | Same | Sends per type and status | Filters | none | Live | none | By Django user |

No admin: `DailyActivity`, `IbercivisIdToken`, `EmailConfirmation`. Staff tooling off the panels, from
the command line: `send_engagement_emails` (with a dry run), `send_newsletter`, `schedule_stats`,
`schedule_engagement_emails`, `ensure_schedules`, `import_abstracts`, `recalculate_counts`,
`resync_abstract_counts`, the `populate_*` loaders and `seed_local`.

### Added columns

| Column | CitSciSort |
|---|---|
| **Population** | `stats.json` reports `participants` as every active account (`classifications/stats.py:32-43`). That includes staff, accounts that never classified, accounts with an unverified address, and accounts that have not accepted the terms. `/api/stats/overview/` counts classifiers as `values('user').distinct().count()` over all classifications (`views.py:1067`). That count includes NULL, so all the work of deleted accounts counts as one classifier. Ranks and the hall of fame take every profile with at least one valid classification (`views.py:290-300`). No rule on verified addresses applies anywhere. |
| **Hidden** | `UserProfile.is_profile_public` (`models.py:297`), off by default, set on the dashboard. A private profile stays in every count and every rank and shows as "Anonymous". A public profile shows its name, institution and country. |
| **History** | Recomputable: classifications (`created_at`, server time, `models.py:418`), sign-ups (`date_joined`) and debates carry timestamps. People active per day exist only since `DailyActivity` started collecting. A challenge leave deletes the row. Profile counters, points and level are current only. The only snapshot is the `stats.json` file, overwritten on each run. Hard-deleting classifications removes them from every past series. |
| **Erasure** | By default, deleting an account keeps the classifications with a null user (`authentication/views.py:94-102`). They stay in totals and in abstract progress, count as one classifier in the public overview, and drop out of every rank. With `delete_classifications` they are hard-deleted. Always deleted with the account: debates the Person opened, with everyone's comments on them; the Person's own comments, sessions, saved abstracts, follows, notifications, challenge participations, `DailyActivity` rows and email log. |
| **Unit** | A classification: one abstract read and labelled by hand with a main category, meta-aspects, infrastructures and the time spent. Five are wanted per abstract. Debates and comments count in no figure. |
| **Consent** | `HasAcceptedLegal` stands in front of every endpoint of the app's own, public aggregates aside. It wants the current terms and privacy versions (`settings.py:287-288`). An account that has not accepted can sign in, change its password and details, and delete itself. It cannot see or contribute anything, and it still counts in `stats.json`. A Broker arrival meets the gate like anyone else. |
| **Quality** | "Consensus" means the count reached the target (`signals.py:36-38`); no agreement between classifiers is measured. `GoldStandard`, `reliability_score`, `agreement_with_gold`, points, level and badges exist in the schema, are shown, and are set only in the admin or by the seed. `is_valid` is set only in the admin, and the Person figures and ranks count valid classifications only. `is_training` is set only in the admin; the client cannot write it (`serializers.py:301-305`). |
| **Presence** | `DailyActivity`, one row per Person per day, written on each token-authenticated request (`classifications/authentication.py:29-37`); a request on the Django session leaves no row. The staff activity screen lists who was present each day. Token sign-in leaves `last_login` unset. |

### The staff flag

- **`is_staff` with no model permissions** opens the staff activity screen with each person's daily
  presence, every profile and classification with their email, abstract writes, debate and comment
  moderation, and `/django-rq/`. It signs in to `/admin/` and sees nothing there. Moderation and
  abstract writes have no web screen.
- **`is_superuser`** adds the whole admin: every identity model with the API tokens, the profile
  flags that feed rank and quality, the only `is_valid` switch, challenges, and the debate actions.
- **The scope is the whole instance.** Neither flag is scoped. An abstract, a challenge and a debate
  are the objects ADR-0011's scoped grant could attach to; only the debate initiator holds anything,
  over one debate.

### The two decisions, from CitSciSort

**1. What it could expose to a foundation-wide panel**

- **Aggregates: it serves the contract, nearly empty.** `/.well-known/stats.json`
  (`classifications/well_known.py:20-40`) is public, with CORS open, cached 3600 s. Its schema is 1.0.
  Its only metric is `participants`, all active accounts (`stats.py:46-62`). A daily job writes a
  snapshot file (`jobs.py:16-20`; cron in `schedule_stats`); with no file the view builds the
  figure live. Locally there was no file. The app's own `/api/stats/overview/` (`views.py:1020-1216`)
  is `AllowAny` and cached 300 s. It carries abstracts total, completed and in progress;
  classifications done against needed; classifiers, active today and this week; distributions by
  category and meta-aspect; a cumulative daily series. `/api/stats/abstracts/` covers the corpus.
  Against the contract: `contributions_total` maps to valid classifications; `active_users_7d` is
  served already; anonymous contributions are zero by construction.
- **One Person across apps: no endpoint, but cheap.** The join runs from the Person Identifier
  through `SocialAccount.uid` (provider `ibercivis`) to the Django `User`, then to classifications.
  `/api/stats/me/` already computes the Person's figures, on server time. Accounts that sign in with
  a password or Google carry no Person Identifier.
- **Third shapes:**
  - Corpus progress: work remaining, pace and estimated finish (staff overview).
  - Per-person daily presence (`DailyActivity`), recorded on every token-authenticated request.
  - Email effect: classifications before and after each send.
  - Challenges as lenses over one corpus, each with its own progress and leaderboard.

**2. What the Broker makes dead or duplicated**

- **Dead:** the web registration page, which now sends a newcomer to the Broker
  (`react-code/src/pages/Register.jsx`); the `Group` admin, unused; `IsGoldUserOrReadOnly`, applied
  nowhere.
- **Dead already, Broker aside:** `pages/AccountSettings.jsx`, not routed; `/my-stats`, routed but
  unlinked; `/api/profiles/stats/` and `/api/profiles/leaderboard/`, which no client calls.
- **Duplicated and still live:**
  - API: registration (open, `REGISTER_PERMISSION_CLASSES` AllowAny, `settings.py:339-347`); email
    and password sign-in; Google sign-in, which creates accounts and signs in to an existing one at
    the same address (`settings.py:395`, `:427-428`); password reset; password change, with no web
    screen; username and name change; delete account.
  - Admin: create an account, set a password, edit the email, `make_verified`, deactivate, delete,
    delete a token.

  None of these reaches the Broker, and nothing comes back from it: no back-channel sign-out, no
  provisioning.
- **What the password routes do for a Broker-created account** is recorded privately.
- **The Broker sign-in refuses an address already held locally** (`ibercivis_account.py:219-253`),
  and refuses any ID token whose `email_verified` is not true (`:144`).
- **The admin's form takes a password, but a Broker sign-in opens a Django session.** allauth
  opens it at the API whatever dj-rest-auth's `SESSION_LOGIN` says, and `/admin/` accepts it.
- **Sign-out passes the Broker's sign-out URL to the client.** `IbercivisAccountLogoutView`
  (`ibercivis_account.py:355-382`) answers with an end-session URL built from the ID token kept per
  API token (`IbercivisIdToken`).
- **Sessions have a screen.** `TokenProxy` lists and deletes each account's one token. Tokens expire
  10 h after issue, and a middleware ends Django sessions 10 h after sign-in
  (`authentication/session_lifetime.py`).
- **Deletion keeps the classifications by default** (the Erasure row). It always deletes the debates
  the Person opened, other people's comments with them.
- **The app's own, not duplicated:** the profile (names, country, institution, background, public
  switch, acknowledgment and co-authorship opt-ins, newsletter and activity emails) and the record of
  terms acceptance.

### Questions the code could not settle

1. Is `ENGAGEMENT_EMAILS_ENABLED` set in production, and does the rq-scheduler run the stats
   snapshot and engagement jobs? `EngagementEmail` and the snapshot file's date would say. Production
   only.
2. What share of accounts carry an `ibercivis` `SocialAccount`, and what share sign in with a
   password or Google? That bounds a per-Person view. Production only.
3. How many production classifications have a null user? That is the size of the one "classifier"
   the public overview adds. Production only.
4. Do production staff hold per-model admin permissions, or only the two flags? Production only.
5. Is any profile flagged gold, or given points, reliability or badges, in production? If none is,
   the quality fields are empty and the hall of fame orders by count alone. Production only.
6. How many accounts have not accepted the current terms version? They count in `stats.json` and can
   do nothing. Production only.

### How it was read

Checked against the app's local stack as an anonymous visitor, a volunteer, an account that had not
accepted the terms, a staff account without permissions, and a superuser. Covered: every stats,
profile, ranking, feed, challenge, staff and identity endpoint; the user listings; debate moderation
and abstract writes, each tried as a volunteer and as staff; the admin registry, rendered as staff and
as the superuser; `/django-rq/`; `stats.json` with its headers. Read through `OPTIONS`: the
password-change, user-details, profile-update and classification fields. Also checked locally: an
account made to look Broker-created (an `ibercivis` `SocialAccount` and no usable password), and the
password reset up to the send. Blank and passed: Google sign-in (not configured) and the Broker
sign-in (`IBERCIVIS_ACCOUNT_ISSUER` unset, answering 404). From the code alone: the Broker route end
to end, account deletion, the scheduler and both mail series. The web pages were read from source,
not rendered.

## Observatorio de la Ciencia Ciudadana

The Observatorio (`Ibercivis/refactored_platform`, `src/`) is a Django 5.2 site. One process renders
the HTML pages and serves a DRF API. The `spain` theme's URLs load before the core ones
(`core_code/urls.py`). It is a catalogue: people add projects, resources, training resources,
organisations, platforms, events and blog posts, and staff approve them. Nobody contributes to a
project here.

On `federation` it signs in through the Broker with python-social-auth, backend `ibercivis`
(`accounts/ibercivis_account.py`). The button shows only when three settings are set (`:142-156`).
Registration is closed: `REGISTRATION_OPEN = False` (`core_code/settings/spain.py:75`) refuses the
sign-up form, djoser's `user_create`, and account creation through Google and JOGL
(`accounts/registration.py`). The Broker is the only route that creates an account. Password,
Google and JOGL sign-in stay open for existing accounts. Django sessions last 10 h
(`core_code/settings/base.py:212`). DRF tokens from `/api/auth/token/login/` do not expire.

**All three levels exist.** The Coordinator is a grant per object: a `creator` and an `editors` list
on projects, resources, organisations, platforms and events (`core_code/api/collaboration.py:4`).
Editors join by emailed invitation, and the creator role can be transferred on all but events. A
platform's editors edit it through the API (`platforms/api/views.py:126`); its HTML view lets only
its creator or staff (`platforms/views.py:46`). A per-country manager
(`Profile.manageProjectsFromCountry`) may also edit that country's projects. The app's own code
checks `is_staff` everywhere, and the flag alone opens global moderation, the health panel, every
stats tab, the digests and the exports. The Django admin needs per-model permissions or
`is_superuser`.

Some figures are public and belong to no level: `/estadisticas/`, the counts on `/about/`, and the
participants on project cards, taken from each project's own `stats.json`. They are recorded under
decision 1.

### Person

| Panel | Level and gate | Figures | Actions | Export | Source | Identity actions | Attribution |
|---|---|---|---|---|---|---|---|
| Own profile `/users/me/` (`profiles/views.py:41-127`, `themes/spain/templates/profiles/show_profile.html:209-256`); API `/users/<slug>/stats` (`profiles/views.py:287-303`) | Person, signed in. The Statistics tab shows to the owner and to staff (`can_see_stats`), though it says "only visible to you". The API answers 403 to anyone else. | Profile visits, total and per day for two years. Visits by the owner and by staff are not counted. Onboarding progress: picture, bio, public profile, a project, a resource. | Edit the profile | none | Live, over `ProfileStats` daily counters | none | Django user |
| Submissions `/users/me/submissions`, bookmarks `/users/me/bookmarks` (`profiles/views.py:229-255`) | Person | Own entries of each kind, pending ones included; saved projects, resources and organisations | Open and edit each entry | none | Live | none | Django user |
| Privacy centre `/users/me/privacy` (`profiles/views.py:462-498`) | Person | none | Switches: public profile (off by default, `profiles/models.py:108`); content visible; monthly digest; community emails; private messages and their email; the monthly stats email (on by default, `:68`); language | none | — | none | — |
| Community `/comunidad/`, notifications, messages (`comunidad/views.py`, `comunidad/views_mensajes.py`) | The feed is public. Posting and messaging need `email_verified` or staff (`comunidad/mensajeria.py:43-44`). | Post views, likes | Post; delete own post; message; block; report a message to staff (`views_mensajes.py:106`) | none | Live. Visits counted per person per day (`VisitaDia`), anonymous visits apart. | none | Django user |
| Chat assistant `/chat/`, `/api/chat/` (`embeddings/api/views.py`) | Anyone. An anonymous visitor is tracked by browser session, with a quota. | The Person's own quota | Ask; rate an answer; list own threads | none | Each question is stored with its answer in `ChatUsage`, under the user or the session key | none | User or session key |
| Identity: `/login/`, `/logout/`, `/signup/` (closed), password change and reset, `/delete-account/`, `oauth2/` (social_django), djoser `/api/auth/` (`users/me`, `set_password`, `set_email`, `reset_password`, activation, token login) | Person | none | Sign in with a password, Google or JOGL; change or reset the password; change the address through djoser; delete the account | none | — | **Delete account** asks for the password, then deletes (`accounts/views.py:205-225`). A Broker-created account has no password, so **it cannot delete itself**. **Password reset** skips an account without a usable password, on the web form and in djoser, so a Broker-created account cannot get one either. **Sign-out** is a POST: it ends the local session, then sends the browser to the Broker's end-session address if the Person came through the Broker (`accounts/views.py:69-77`). Every route here except the Broker's duplicates the Broker. | — |

### Coordinator

**Present: a grant per object.** Any signed-in account may create an entry, which waits for staff
approval. The creator may then invite editors.

| Panel | Level and gate | Figures | Actions | Export | Source | Identity actions | Attribution |
|---|---|---|---|---|---|---|---|
| Stats tab on a project, resource or organisation page. APIs `/project/<pk>/stats` (`themes/spain/views/projects.py:215-255`), `/resource/<pk>/stats` (`resources/views.py:346`), `/organisation/<pk>/stats` (`organisations/views.py:586`) | Creator, editors or staff. Anyone else gets 403. | **Project and resource:** accesses, likes, bookmarks (projects only) and external clicks, total and per day for two years. **Organisation:** the same for it and its child organisations; its projects and resources with visits; projects per month; members per month (public profiles only); composition by topic, status, difficulty, tag, task and country; resources by theme, audience, category and language. | none | none | Live, over daily counter tables (`Stats`, `ResourceStats`, `OrganisationStats`) and the click tables. Staff visits are not counted (`themes/spain/views/projects.py:135-212`). | none | Counts only |
| Editing an entry | **Project:** staff, creator, editors, or the country manager of one of its countries (`projects/permissions.py:17-29`). **Resource, organisation, event:** creator, editors or staff. **Platform:** creator or staff (`platforms/views.py:46`). | none | Edit. Delete: creator or staff only (`projects/views.py:148-162`; `events/views.py:228`; `organisations/views.py:460`). | none | — | none | `creator` |
| Editors and creator transfer: `themes/spain/views/projects.py:276+`, `resources.py:138-280`, `organisations.py:152-300`; API `core_code/api/collaboration.py` | Invite, revoke, remove: creator, editors, staff. Transfer: creator or staff. | Editors and pending invitations | Invite by email, with a token valid 7 days. Remove an editor. Transfer the creator role; the old creator stays an editor. | none | — | An invitation is accepted only by an account whose email matches the invited address (`collaboration.py:276-296`, `:372-400`). The grant follows an email, not a Person Identifier. | By email |
| Seeking participation (`projects/services.py:28-35`) | Creator, editors, staff | The end date | Activate, deactivate, renew for 30 days. A reminder before expiry, renewable from a token link. | none | rq-scheduler, daily | none | — |
| Stats endpoint on a project (`projects/models.py:171-179`, `projects/services_stats.py:33-101`) | Whoever edits the project | **Participants**, from the newest good snapshot, shown on project cards (`themes/spain/templates/projects/_projects_cards.html:119-122`) | Set a `stats.json` URL. It is polled hourly (`projects/stats_scheduler.py:18-19`), though the help text says daily. | none | `ProjectStatsSnapshot`, one row per project per day | none | — |
| Blog posts (`blog/views.py:111-133`, `:181`) | Any signed-in account may write a general post, or one tied to its own project, resource or organisation. A non-staff post waits for approval. | Post views | Create; edit and delete own posts | none | — | none | Author |
| Monthly statistics email (`digest/creator_stats.py`; `send_creator_stats`) | Every active creator or editor of a project, resource or organisation, and every blog author, with `stats_email` on (the default), minus an exclusion list (`:114-135`) | Last month, per entry: accesses, likes, bookmarks and clicks, with a six-month chart; profile visits. Events are left out. A Person with no activity is skipped. | Unsubscribe by link | Email | rq-scheduler, on the 15th (`digest/scheduler.py`). **On by default**; no setting turns it off. | none | Django user |

### Staff

Custom screens:

| Panel | Level and gate | Figures | Actions | Export | Source | Identity actions | Attribution |
|---|---|---|---|---|---|---|---|
| Health panel `/staff/salud/`, `/staff/salud/data/` (`themes/spain/views/salud.py:81-231`) | `staff_member_required`, so `is_staff`. No link to it was traced. | Ranges of 7 d, 30 d, 1 y and 4 y. **Registrations:** registered, activated and signed in at least once (cumulative); by `signup_source`; sign-up form views; activation emails. **Community:** visitors, visits, anonymous visits. **Sign-ins:** people and total; chat use. **Activity:** active people over 7, 30 and 90 days; content created per kind; searches; accesses, clicks and click rate; error emails. **KPIs:** users, not activated, never signed in, new against the previous period, active in 30 d, creators in 90 d and in total, monthly cohort retention (`:181-192`). **Tables:** the last 20 sign-ins with name, email, method and time (`:195-197`); moderation queues with age in days; top searches, empty searches, top pages, top clicks, top errors. Digest and stats-email sends are marked on the series. | Change the range | none | Live. Active days come from `ActiveDay`, written by middleware on a day's first request and on sign-in (`core_code/middleware.py:63-110`, `profiles/signals.py:22-41`). Earlier days were rebuilt from dated actions by `reconstruir_dias_activos`. | none | Names people with their email |
| Every stats tab, every profile's stats | `is_staff` | As for the coordinator and the Person | — | none | — | none | — |
| Moderation in the HTML views (`projects/views.py:652-731`; `resources/views.py:1103-1316`; `events/views.py:238-249`, `:521-535`; `blog/views.py:282-327`, `:465-468`) and the API (`core_code/api/moderation.py:46`, `:106`) | `is_staff` | Pending queues on the listings (`?filter=pending`, `?approved=notApproved`) | Approve; unapprove, which emails the creator; hide, unhide; feature; mark a resource as training. Delete any entry, blog post or community post (`comunidad/views.py:139-149`). | none | Live | none | — |
| Contact an owner `/api/contact/<group>/<pk>/` (`contact/api/views.py:100-109`) | `IsAdminUser` | none | Email an entry's creator, with the staff member's address appended | Email | — | none | — |
| Digests `/digests/`, `/digest/<pk>/manage/`, `/digest/<pk>/<action>/`, `/digest/generate/` (`digest/views.py:32-88`) | `is_staff` | Per digest: projects, posts, events, resources and organisations (counts) | Generate; preview; send (refused for the current month or one already sent); regenerate; delete; test-send to any address | Email to every active profile with `digest` on (`digest/services.py:223-255`) | rq-scheduler, on the 1st at 08:00 UTC; staff are told when it is ready | none | — |
| Exports `/downloadProjects` (`projects/views.py:1015-1030`), `/downloadResources` (`resources/views.py:1374`) | `is_staff` | none | none | **CSV** of every project or every resource. Catalogue fields only; no creator column. | Live | none | none |
| Account listing `GET /api/auth/users/` (djoser) | `is_staff`. A non-staff caller sees only itself. | Every account's id, name and email | List | JSON | Live | none | By email |
| Chat statistics `/admin/embeddings/chatusage/chat-stats/` (`embeddings/admin.py:62-130`) | `is_staff`; no model permission needed | Questions in total, today, 7 d, 30 d; distinct users; errors; per day with users and tokens; the top 50 users by a pseudonymous id, with first and last question | none | none | Live, over `ChatUsage` | none | Pseudonymous id |
| Queue dashboard `/admin/django_rq/dashboard/` | `is_staff`. `/admin/django-rq/` is also mounted (`core_code/urls.py:108`), and the admin's catch-all answers 404 first. | Jobs per queue and state, workers, schedulers | Empty a queue; delete, requeue, enqueue or stop a job | JSON stats | Redis | none | — |

There is no stats export.

Stock Django admin `/admin/` opens with `is_staff`. A staff member without per-model permissions sees
no model in it; `is_superuser` sees everything. Its sign-in is Django's password form. No Broker route
reaches it. Every model has `delete_selected`; none has an export.

| Models registered | Level and gate | Figures | Actions, filters | Export | Source | Identity actions | Attribution |
|---|---|---|---|---|---|---|---|
| **Identity:** `authtools.User` (`profiles/admin.py`, `NewUserAdmin`), `auth.Group`, DRF `TokenProxy`, social_django `UserSocialAuth`, `Association`, `Nonce`; `sites.Site`; oauth2_provider `Application`, `AccessToken`, `RefreshToken`, `Grant`, `IDToken`; oidc_provider `Client`, `Code`, `RSAKey`, `Token` | Superuser, or per-model permissions | User list: active, email, name, joined, total time on site, staff and superuser flags. The Profile inline shows time on site, last activity and accesses, read-only. | Stock filters | none | Live | **User:** create, set a password, edit the email, set the staff and superuser flags, deactivate, delete. All local; none reaches the Broker. **UserSocialAuth:** editing or deleting it cuts the Account Link. **TokenProxy** lists each account's API token. | — |
| **Catalogue:** `Project` (actions `approve_projects`, `unapprove_projects`), `ProjectCountry`, `ProjectStatsSnapshot`, `Status`, `Topic`, `DifficultyLevel`, `HasTag`, `ParticipationTask`, `BookmarkedProjects`; `Resource` and its vocabularies, `SavedResources`; `Organisation`, `OrganisationType`; `Platform`; `Event`; `blog.Post` (`make_published`, `make_draft`); `pages.Pages`; the `spain_extensions` provinces; `reviews.Review` (`approve_reviews`); a `HelpText` per app | Same | none | Approve and unapprove in bulk; publish; edit anything | none | Live | none | `creator` |
| **Community:** `comunidad.Publicacion`, `Bloqueo`, `Denuncia` (action `marcar_resueltas`) | Same | none | Resolve reports | none | Live | none | Django user |
| **Mail and logs:** `core_code.EmailLog`, `digest.Digest`, `django_db_logger.StatusLog`, `embeddings.ChatUsage` (read-only; the list shows a pseudonymous id, the detail the question and the user), `HelpDoc` | Same | Sends and errors | Filters | none | Live | none | Django user |
| **Site content:** `Footer`, `HomeSection`, `Main`, `TopBar`, `InterestArea`, summernote `Attachment` | Same | none | Edit | none | — | none | — |

No admin: `Profile` (an inline only), `ProfileStats`, `LoginEvent`, `ActiveDay`, `DailyCounter`; the
stats, search and click tables of every entry kind; `Likes`; the editor-invitation and
creator-transfer models; `ProjectRenewalToken`; `OutreachRecipient`; `comunidad` `Mensaje`,
`Conversacion`, `Notificacion`, `VisitaDia`, `MeGusta`; `DigestContent`; oidc_provider
`UserConsent`. Staff tooling off the panels, from the command line: `send_creator_stats`,
`reconstruir_dias_activos`; `import_fecyt` and `import_candidatos`, which create placeholder creator
accounts; `cargar_difusion`, `enviar_difusion` and `enviar_recontacto`, outreach mail to the people
behind imported projects; `reindex_embeddings`, `sync_help_docs`; `sanitize_rich_text`, the media
commands and the country loaders; `seed_local`.

### Added columns

| Column | Observatorio |
|---|---|
| **Population** | `/estadisticas/data/` and `/about/` count "users" as every active account with a profile (`themes/spain/views/stats.py:76`; `themes/spain/views/misc.py:20-33`). That includes staff, unverified addresses, accounts that never signed in, and the placeholder importer accounts that own imported entries (`projects/outreach.py:18-19`). "Active users" means accounts that created an approved project or resource (`stats.py:433-436`), placeholders included. The health panel adds registered, activated (`activated_at`) and signed in at least once. No figure counts contributors: a project's participants are the project's own number, read from its `stats.json`. Access and search counts leave out staff; search counts also leave out bots (`stats.py:477`). |
| **Hidden** | `Profile.profileVisible`, off by default (`profiles/models.py:108`). A hidden profile leaves the directory `/users/`, the profile API, organisation member lists and member counts, and its page shows nothing to others. It stays in every user count, and the public stats page shows the visible and hidden split (`stats.py:439`). `contentVisible` only hides the link to the submissions page. One exception is recorded privately. |
| **History** | Accesses, profile visits, likes and clicks exist only as daily counter rows (`core_code/utils.py:62-90`): they can be summed, never recomputed. Event rows exist for searches (`SearchStats`), sign-ins with their method (`LoginEvent`), registrations (`date_joined`), activations (`activated_at`) and entries (`dateCreated`, `dateUpdated`). Active days come from middleware; days before it were rebuilt from dated actions, which misses anyone who only browsed. The only snapshot is `ProjectStatsSnapshot`, another site's participants per project per day. Hard deletes cascade and rewrite the past. The clock is UTC (`core_code/settings/base.py:54`). |
| **Erasure** | Deleting an account, by the Person, in the admin or through the API, cascades. Gone with it: every project, resource, organisation, platform, event, blog post and page it created, with their stats and the editors' work on them; its community posts and messages; likes and bookmarks; sign-in and active-day rows; the chat log; the Account Link and tokens. An organisation's deletion also takes every project and event whose main organisation it is (`Project.mainOrganisation`, `Event.mainOrganisation`), whoever created them. Kept with a null user: digests it created, reviews, message reports (`Denuncia`), OIDC clients. Reviews of the entries deleted with it survive, pointing at nothing. A Broker-created account cannot delete itself. |
| **Unit** | A catalogue entry written by hand: a project, resource, training resource, organisation, platform or event, plus blog and community posts. The figures count visits, likes, bookmarks, external clicks and searches about those entries, by anyone, anonymous visitors included. No work for a project happens here. |
| **Consent** | None recorded. The sign-up form is closed, and the Broker pipeline records no acceptance (`accounts/ibercivis_account.py:258-304`). The digest, the stats email, private messages and their email are opt-outs, on by default, set in the privacy centre. |
| **Quality** | Staff moderate each entry: `approved` is pending, true or false, plus `hidden` and `featured`. Organisations and platforms are born approved (`organisations/models.py:49`; `platforms/models.py:60`), and staff can only unapprove or hide them afterwards. Public figures count approved, visible entries only. Message reports go to staff. The criteria are published at `/moderation_quality_criteria/`. No figure measures the quality of a project's data. |
| **Presence** | Sign-ins with their method (`LoginEvent`), `ibercivis` included though its declared choices omit it (`profiles/models.py:189`; `profiles/signals.py:28-31`); one `ActiveDay` per Person per day; time on site and last activity (`Profile.total_time_seconds`, `last_activity`); community visits per day (`VisitaDia`); every chat question (`ChatUsage`). The health panel names the last 20 sign-ins. |

### The staff flag

- **`is_staff` with no model permissions** opens the health panel, which names the last 20 sign-ins
  with their email; every stats tab; approve, unapprove, hide, feature and delete on every kind of
  entry; digests and their sending; mail to any entry's owner; both CSV exports; the account list
  with every email; chat statistics; the queue dashboard. It signs in to `/admin/` and sees no model
  there. One further reach of the flag is recorded privately.
- **`is_superuser`** adds the whole admin: identity with the API tokens and the staff flags, the
  OAuth and OIDC provider models, bulk approval, report resolution and the email log.
- **The scope.** Staff covers the whole instance. The coordinator grant is scoped per object, the
  country manager per country. This is the shape ADR-0011's scoped grant describes, and here it
  already exists.

### The two decisions, from the Observatorio

**1. What it could expose to a foundation-wide panel**

- **Aggregates: its own shape, not the contract.** `/.well-known/stats.json` answers 404.
  `/estadisticas/data/` is public, cached 2 h and warmed every 30 min (`stats.py:38-58`). It counts
  approved entries by topic, status, difficulty, country, Spanish province, organisation, funder,
  duration and month; users per month, by interest, country and province, active against passive,
  visible against hidden; and search demand by term, topic, month and signed-in state.
- **It already consumes the contract.** Any project may set a `stats_endpoint`. The app polls it
  hourly, stores `metrics.participants` per day and shows it on the project card
  (`projects/services_stats.py:33-101`). It reads no other metric.
- **One Person across apps: no endpoint, but the join exists.** It runs from the Person Identifier
  through `UserSocialAuth(provider='ibercivis', uid=sub)` to the Django `User`, then to the entries
  the Person created or edits, their stats, and the profile visits. Accounts that sign in with a
  password, Google or JOGL carry no Person Identifier.
- **Third shapes:**
  - Catalogue composition: entries by topic, country and Spanish province.
  - Search demand: top and empty searches.
  - Click-through from an entry to the project's own site.
  - Per-entry figures mailed monthly to whoever runs the entry.
  - Moderation queue age.
  - Monthly cohort retention.

**2. What the Broker makes dead or duplicated**

- **Dead:** the `/signup/` form, whose GET is still counted as a form view; djoser `user_create`;
  account creation through Google and JOGL; `/admin/django-rq/`, shadowed by the admin.
- **Dead already, Broker aside:** `my_stats.html` and `generateProjectStatsAjax`, which no view or
  page uses.
- **Duplicated and still live:**
  - Password sign-in, on the web, at `/api-auth/`, and as a DRF token at `/api/auth/token/login/`.
  - Google and JOGL sign-in for existing accounts.
  - Password change and reset; djoser `set_password`, `set_email`, `reset_password`, activation and
    resend.
  - Account deletion.
  - Admin User editing.

  None of these reaches the Broker, and nothing comes back from it: no back-channel sign-out, no
  provisioning.
- **A second identity provider is mounted:** django-oauth-toolkit at `/o/` and django-oidc-provider
  at `/openid/` (`core_code/urls.py:52`, `:123`). It is dead: no client has ever signed in through
  either (`2026-12-01-the-observatorio-runs-spanish-platform-and-commits-no-migrations.md`).
- **Self-deletion skips a Broker-created account**, because it wants a password. What the password
  routes do for such an account is recorded privately.
- **The Broker sign-in refuses an address already held locally** (`ibercivis_account.py:159-255`).
  **It does not refuse `email_verified: false`.** It leaves `Profile.email_verified` false, which
  blocks only community posting and private messages.
- **Sign-out redirects to the Broker's end-session address** on the server, after the local session
  ends.
- **The admin's form takes a password, but a Broker sign-in reaches it.** social_django signs the
  Person in to Django, and the stock admin in the same process accepts that session.
- **Sessions have a screen:** `TokenProxy`. Tokens do not expire; sessions end after 10 h.
- **Deletion cascades through entries other people edit**, and through an organisation to other
  people's projects and events (the Erasure row).
- **The app's own, not duplicated:** the profile (bio, picture, interests, country and province,
  organisations), the privacy switches and mail opt-outs, editor grants and creator transfer, and
  the country manager.

### Questions the code could not settle

1. Do the rq-scheduler jobs run in production: the digest, the creator stats email, the cache
   warmer, the `stats.json` poll? `EmailLog` and `ProjectStatsSnapshot` would say. Production only.
2. What share of active accounts carry an `ibercivis` `UserSocialAuth`, and what share sign in with
   a password, Google or JOGL? That bounds a per-Person view. Production only.
3. How many accounts are placeholder importers, and how many entries do they own? Both inflate
   "users" and "active users". Production only.
4. How many projects set a `stats_endpoint`, how many polls succeed, and does any point at
   LostAtNight or CitSciSort? Production only.
5. Do production staff hold per-model admin permissions, or only the two flags? Production only.
6. Which addresses does `CREATOR_STATS_EXCLUDED_EMAILS` hold? Production configuration.

### How it was read

Checked against the app's local stack as an anonymous visitor, a member, a staff account without
permissions (created locally) and a superuser. Covered: the public stats data and `/about/`; the
health panel and its data; the stats APIs of a project, resource, organisation and profile, each as
a non-owner, the owner, staff and the superuser; a hidden profile and the submissions page; the
directory; digests, both exports, the djoser account list; the admin index, the User and EmailLog
changelists, chat statistics and the queue dashboard; the chat quota and API; the review, contact
and delete-account pages; `/.well-known/stats.json`. Also checked locally: an account made to look
Broker-created (an `ibercivis` `UserSocialAuth` and no usable password) trying to delete itself and
to reset its password; the admin registry, read from Django. Blank and passed: the Broker sign-in
(`SOCIAL_AUTH_IBERCIVIS_OIDC_ENDPOINT` unset), Google and JOGL, the chat answer (503, no
`DEEPSEEK_API_KEY`), the maps. From the code alone: the Broker pipeline end to end, the scheduler
and both mail series, moderation writes, editor invitations and transfer. Pages were read from
source, apart from the hidden profile and the submissions page.