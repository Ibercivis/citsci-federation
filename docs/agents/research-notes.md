# Research Notes

Each note opens with its verdict and a "read on only if" line. Take the verdict from here; open a
note only when one of its branches is yours. A hook refuses a reader aimed at a note, so
opening one is deliberate: `NOTE_ON_PURPOSE=1 cat docs/notes/<note>.md`. A `grep` needs no
marker, because it returns lines rather than the file.

- **AUTHENIX** (`authenix-research.md`) — rejected as our Broker: it mints the subject identifier
  per identity, has no Person, no local credential, no SLA, and its funding ends 31 Dec 2026. Open it
  for eduGAIN reach without eduGAIN membership, for consent and data-subject design, or to defend
  ADR-0002 and ADR-0003.
- **Cos4Cloud** (`cos4cloud-research.md`) — closed H2020 project; nothing adoptable, its sign-on was
  AUTHENIX. Open it for STAplus — an adopted OGC standard (22-022r1) whose Best Practice ancestor
  (21-068) was the project's output — before the resource-discovery service gets a vocabulary, or
  for what EOSC onboarding really costs.
- **Veridas** (`veridas-technical-questions.md`) — frozen; five questions sent 10 Nov 2026, awaiting
  a reply. It predates the current identity model and contradicts it in places, deliberately.
- **OpenRed's live branch** (`openred-live-branch.md`) — **spent as advice.** Its `main` once
  predated a model rewrite; `main` was re-pointed on 12 November 2026 and `federation` is cut from
  it like everywhere else. The rule has no exception left: `docs/agents/external-repos.md`. Open the
  note for the measurements, not for its recommendations.
- **`oxlint --type-check`** (`2026-11-18-oxlint-type-check.md`) — it reproduces `tsc --noEmit`
  exactly, on the pins we have, and needs neither TypeScript 7 nor `tsrs`. Unadopted on value, not
  on risk. Open it before folding the two passes into one, or before putting `tsrs` in the gate —
  `issue #83` watches that.
- **The account REST API** (`2026-11-18-account-rest-api-credential-operations.md`) — it reads
  credentials, Identities and sessions, and changes no password and no address: those are
  `kc_action` browser steps. It cannot replace the Account Console from a server. Open it before
  automating a Person's credential operations or building a profile screen.
- **Two compose files in one Dependabot entry**
  (`2026-11-19-dependabot-one-entry-two-compose-files.md`) — one entry reads every compose file in
  its directory into one dependency keyed by the bare image name, so `postgres` in `compose.yaml`
  and in `compose.apps.yaml` is **one** dependency: one pull request rewrites both, each along its
  own tag track, and `ignore: dependency-name` silences both. No single entry can express the
  per-file split `issue #139` wanted — only `exclude-paths`, which drops a whole file, or giving a
  file a directory of its own. Open it before changing `.github/dependabot.yml`, or when a bump you
  expected never arrived.
- **Repeated prose** (`2026-11-20-repeated-prose.md`) — seven consecutive words in two places is
  where prose written twice starts; shorter than that is the domain's own vocabulary.
  `scripts/check-repeated-prose.sh` prints those pairs, and is a reminder rather than a gate. Open
  it before moving the threshold, or before putting the check in CI, which the measurement argues
  against.
- **Conditional subflows and the brokered `email_verified`**
  (`conditional-subflow-and-brokered-email-verified.md`) — no condition Keycloak ships can see what
  an arriving Identity's source said about its address, which is why `broker/verified-email/` is our
  code. Open it before reaching for `conditional-user-attribute`, or to cost anything else that
  needs the brokered context inside a first broker login flow.
- **Withholding an address nobody affirmed**
  (`2026-11-20-withholding-an-unaffirmed-address.md`) — Keycloak will not create a Person without an
  address, because the realm reads the username off it, so the address is taken off the Person in the
  request that created them and removed from the brokered context as well. Open it before touching
  the create path of the first broker login flow, or before assuming a Person's address was affirmed
  by somebody — what holds is the narrower sentence ADR-0004 states, about an address on a token,
  because a registration nobody confirmed holds one until somebody who affirms it arrives.
- **PostGIS 18 over an older cluster** (`2026-11-21-postgis-18-needs-a-wiped-volume.md`) — an 18
  image adopts nothing a 16 left behind, whichever way the volume is mounted, so promoting a major
  is paid for in the data. ADR-0017 settled Geonity's version by leaving it to Geonity. Open the
  note before mounting a database volume here, or to cost a major that application does ask for.
- **Adding a Local Credential to a brokered Person**
  (`2026-11-23-adding-a-local-credential-to-a-brokered-person.md`) — recovery mints one: "Forgot
  password?" sets a password where the Person held none, and the Identity link and the Person
  Identifier both survive. The Account Console offers the same from the Person's own session. A
  Person holding no address is reachable by neither, and ADR-0005 keeps both paths. Open it to cost
  closing either path, or before reopening ADR-0005's choice.
- **`trustEmail` and userinfo** (`2026-11-23-trust-email-and-userinfo.md`) — the reported advisory
  was real up to Keycloak 26.7.1 and is fixed from 26.8.0; our condition needs 26.8.0 too. When a
  trusted source's userinfo omits `email_verified`, Keycloak would store the Person verified, and only
  our condition stops it. Open it before moving the Keycloak pin, or before reading a Person's
  `emailVerified` to decide anything.
- **What agent-facing docs practice says**
  (`2026-11-23-what-agent-facing-docs-practice-says.md`) — nine projects adopted a blocking prose
  gate and dropped or disabled it, and none was found that kept one; the stated reasons are the
  machinery, almost never the rules. A volume budget on a standing file is settled practice because a
  loader truncates, and a budget per change exists nowhere. Nobody has written a Diátaxis for agents,
  and no tool in common use finds a passage written twice across two files. Open it before making
  `scripts/check-repeated-prose.sh` a gate, or when `issue #165` decides which surface owns *why* —
  not to support a claim about length, which the one paper on it does not.
- **A withheld confirmation mail**
  (`2026-11-24-keycloak-withholds-a-second-confirmation-mail.md`) — Keycloak mails one Person one
  address confirmation every 30 seconds, by a default of its own, keyed on the user id and never
  logged: it re-renders the form saying so instead, which is what `issue #143` was not reading.
  Raising `PATIENCE_MS`, minting a fresh address per run, and lowering the limit in `testing.json`
  are each measured and each useless. Open it before touching `PATIENCE_MS` in `tests/mailbox.ts`,
  or to cost a testing-only cooldown — which needs `broker/README.md`'s "A layer only adds" changed
  first. **It is one of two reasons a case reports no mail, and the rarer one.** The other is the
  catcher dropping its oldest once it is full, which `issue #319` closed by reading mail by
  identifier instead of by count; `tests/mailbox.test.ts` holds that. A "no mail reached" on a
  long-lived stack is that one, not this.
- **Signing out across the Brokered Apps**
  (`2026-11-24-signing-out-across-the-brokered-apps.md`) — `django-allauth` has neither half of
  logout as a relying party at any version the four applications pin, 65.15.0, OpenRed's 65.0.2 or
  CitSciSort's 0.57.0, and the Observatorio's `social-auth-core` 4.5.4 has none either, so every
  path is hand-written; the ID token is unstorable by any setting,
  because `SocialToken` has no field for one; and the logout token's `sub` is the bare Keycloak id,
  so `sid` is what an application can match, and the Observatorio has no index from `sid` to its
  Django sessions, so its half 2 builds one. `PersonIdentifierMapper` implementing
  `LogoutTokenMapper` puts the Person Identifier there — measured on `PR #279`, which waits unmerged
  for half 2. ADR-0025 holds the decision it led to; the note keeps the file and line references.
  Open it before building either half of sign-out at an application, before
  setting the realm's session lifetimes — the longest-lived credential is an application's, not the
  Broker's — or before reopening silent sign-in (`issue #157`, rejected 30 November 2026 partly on
  this note's measurement).
- **What would turn off adding a Local Credential**
  (`2026-11-24-what-would-turn-off-adding-a-local-credential.md`) — CONDITIONAL on the
  `reset-password` execution is declarable, because neither the importer nor the Admin API checks
  `REQUIREMENT_CHOICES`, and it stops the password but not the mail link, which would then sign a
  passwordless Person in with no page at all. The Account Console's button has no declared lever
  short of disabling `UPDATE_PASSWORD` for everybody, `resetPasswordAllowed: false` withdraws what
  ADR-0005 promises, and no shipped condition can see whether a Person holds a password or arrived
  through a source. Open it before declaring a reset-credentials flow in `broker/realm/`, before
  costing a condition or required action of our own, or before reopening ADR-0005's choice.
- **A CONDITIONAL `reset-password`**
  (`2026-11-25-a-conditional-reset-password-turns-recovery-into-a-mail-link-sign-in.md`) — measured,
  and the note above was right: the import keeps CONDITIONAL while the Admin API still refuses to
  offer it, and recovery for a Person holding no password then serves no page and sends them back to
  the application signed in, writing nothing to the Person at all. Recovery for a Person who holds a
  password is unchanged. So the lever converts the path to a Local Credential into a passwordless
  sign-in by mail link rather than closing it, which ADR-0005 rejected. Open it for the declaration
  to transcribe, or before reopening that choice.
- **Two factories under one provider id**
  (`2026-11-25-two-provider-factories-under-one-id.md`) — the collision is settled and documented,
  and ours wins on two independent grounds, so an override is not a race. `issue #225` registered
  our GitHub provider under Keycloak's own id on that evidence. Keycloak logs the collision at debug
  level alone, which leaves one case of `tests/github-source.test.ts` as the entire guard. Open it
  when a factory of ours claims an id Keycloak ships, or before touching `order()` on the GitHub
  provider.
- **Reading the Broker's pages** (`2026-11-26-reading-the-brokers-pages.md`) — the regexes
  `tests/brokered-app.ts` used to carry misread 64 of 370 real pages' text: undecoded entities, and
  a script body leaked because Keycloak writes `<SCRIPT>` in upper case. happy-dom and parse5 read
  every page cleanly and pass every adversarial snippet; linkedom, node-html-parser and cheerio each
  have a trap. The harness moved to happy-dom (`issue #91`), adding 2 to 3 seconds to the suite,
  with parse5 as the lighter fallback. Open it before reconsidering happy-dom or picking another
  HTML parser.
- **What stops a session**
  (`2026-11-27-what-stops-a-session.md`) — two hooks and a symlink, not the permission rules. Of 599
  stops in a month the note hook answered for 313, and only 84 of those opened a note;
  `AskUserQuestion` for 163; the GitHub hook for 105, across 56 distinct actions; the shape of a Bash
  command for 18. An allowlist entry would have reached that last row and no other: a hook's
  `ask` outranks the rules. `user_permanent` in a transcript is not a stop.
  Open it before widening `permissions.allow` to cut prompts, before loosening or tightening either
  hook, or to repeat the count: the method is in the note, and a transcript is kept 30 days.
- **`include:` and a drift check**
  (`2026-11-29-include-drops-a-port-and-fuses-a-colliding-service.md`) — from Compose v5.0.0
  `ports: !reset []` in the including file removes an included service's published ports, per
  attribute, never per resource. Two included files declaring `db` fuse without a warning; the real
  collisions are `db`, `redis` and `mailpit`. Only `extends:` renames, and it reads neither the
  referenced file's `include:` nor its `.env`. Compose ships no diff, `config --hash` is blind to
  `build`, and `config --format json` has two renderers that disagree. Open it before reconsidering
  `include:` for `compose.apps.yaml`, before building the drift check, or before moving the Compose
  pin in `.github/workflows/ci.yaml`, whose own floor is higher than this note's.
- **What a Brokered App receives about an address**
  (`2026-11-30-what-a-brokered-app-receives-about-an-address.md`) — no authentication flow emits
  `email_verified: false`: nine paths driven, every one that reached an application carried `true` in
  all four places, and every path at an address nobody affirmed stopped before a code was issued. The
  **refresh grant** does emit `false`, because no required action stands in front of it — so an
  application-side check at sign-in covers a case no flow can produce and misses the one path that
  can. The Person's own `UPDATE_EMAIL` does not flip the flag; an administrator's write does, and so
  does the join path freeing an address off the Person who held it. It also measured what an
  abandoned registration's mail leaves the genuine holder holding: an `UPDATE_PASSWORD` for an
  account somebody else started, which `issue #148` closed for an arrival its own source affirmed
  and `issue #316` closed for one the Broker has to mail. `issue #119` is decided on this and
  ADR-0004 carries the rule, and `issue #255` closed the refresh by ending the session. Open the
  note before anything reads `email_verified` per request, or before trusting a write that bypasses
  Keycloak.
- **What `issue #243` was blocked on**
  (`2026-12-01-the-observatorio-runs-spanish-platform-and-commits-no-migrations.md`) — nothing, any
  more: the issue carries the answers and the note is the evidence behind them. The deployed branch
  is **`spanish-platform`**, on five independent sources. The commit the note found only on the host
  was pushed on 3 December 2026, so `federation` is cut from the branch tip after all. It **is** an
  OpenID provider twice over on `spanish-platform`; R6 in `docs/migration/observatorio.md` retires
  both, so it does not sit on both sides of the Broker. Two more costs: the branch **commits no
  migration files** — an empty migrations package is treated as migrated-with-zero-migrations, so a
  clean checkout builds no table and the suite errors, measured on Django 5.2.16 — and the pinned
  `social-auth-core==4.5.4` has **no PKCE** on its generic OIDC backend, which arrives at 5.0.0,
  against a realm that enforces S256 on every client. Both of those are settled in `issue #243`: the
  migration files are committed on `spanish-platform` by the maintainer's leave and taken from the
  deployed checkout, and PKCE is a subclass over the mixin `4.5.4` already ships, with the pin left
  alone. Open it before starting that integration, before cutting its `federation` branch, or before
  costing any `python-social-auth` application against this Broker.
- **The cache `openred-web`'s install deletes**
  (`2026-12-02-the-cache-openred-webs-install-deletes.md`) — `issue #267`'s `ENOTEMPTY` on
  `node_modules/.cache/babel-loader` reproduces on demand, three failures in four attempts, and
  leaves 310–332 of 1067 entries. Two of its claims do not hold: the container-start install does
  **not** race the dev server, which is dead 280 ms before the new container begins and whose 546 MB
  of cache npm then deletes without complaint, and the stamp was **gone** in all four failures, so
  the guard reinstalls rather than passing in silence. The health check was what stayed silent,
  reporting `healthy` with HTTP 200 while webpack said `Failed to compile` — independent of the
  guard, and settled on its own in `issue #284`: it now reads the last compile's status off
  webpack-dev-server's `/ws` instead of connecting to the port. On the fix: `BABEL_CACHE_PATH` is
  read by nothing here, and create-react-app 5.0.1 hard-codes webpack's 443 MB to
  `node_modules/.cache`, but `CACHE_DIR`
  **was measured to relocate babel-loader's** 108 MB out — and that is the directory every captured
  abort named — and it only works if the target directory already exists, or babel-loader caches
  nothing, silently. But **relocation is a mitigation, not a fix**: webpack's own cache
  aborts the delete by itself, and how often it does is a property of the protocol as much as of
  the cache — 3 in 3 with babel-loader in the tree, 2 in 13 relocated, and two five-run samples
  can disagree while measuring the same system. So the only path that fails is a hand-run
  `npm ci` against a live container, a restart always repairs it, and the remaining cause cannot
  be moved from this repository, so `issue #267` decided against `CACHE_DIR`. Open it before
  running a create-react-app dev server in a container, before moving its cache, or before
  measuring this race again — it names three mistakes that each produced a clean wrong answer.
- **What the alternatives to the duplicated compose file cost**
  (`2026-12-02-neither-alternative-needs-an-upstream-pull-request.md`) — including the applications'
  own compose files costs **no** pull request in a repository we do not own: `include[].path` takes
  a list, the later files are overrides merged before the import, and `services.<name>: !reset null`
  in one of them deletes a service — measured on all three application files at once. It still
  cannot rename, so the namespace stays first-come, and the fusing is intended upstream: no
  namespace is coming. `extends:` costs about six lines a service, re-declares every `configs` and
  `secrets` here with the content becoming ours, copies `profiles` and `container_name`, and dies on
  a required `${X:?}` anywhere in the referenced file — but its `depends_on` targets need not exist
  under our names. `config --hash` is **not** name-keyed and no maintained differ exists, so the
  drift check has nothing first-party to stand on. Open it before choosing between `include:`,
  `extends:` and the duplication for `compose.apps.yaml`, or before editing `issue #98`'s candidate
  list.
- **What the end-to-end tests cost a CI run** (`2026-12-01-what-the-e2e-tests-cost-a-ci-run.md`) —
  a hosted `ubuntu-latest` runner holds the whole composition: memory at about 8.5 of 16 GB, the
  composition using about 17 GB of 87 GB free disk. The cost of running it on every pull request is
  wall time only. Its timings include OpenRed and predate the cache; the next note replaces them.
  Open it before making `e2e-tests` required or adding a Brokered App.
- **What the end-to-end tests cost with a cache**
  (`2026-12-14-what-the-e2e-tests-cost-with-a-cache.md`) — about 3 minutes a run with the image
  builds in GitHub's cache, against 4¼ to 5½ without. Chromium skips Ubuntu's mirror and its stalls.
  The runner's default builder exports a `gha` cache. One set of images is about 700 MB of the 10 GB
  limit. A pull request's first run reads `main`'s cache in about 3½ minutes and writes 31 KB of
  indexes, no image layers. Open it before changing what `e2e-tests` builds or caches, or when a run
  or the cache grows.
- **`resetFlow()` onto a freed address**
  (`2026-12-02-resetflow-restarts-the-first-broker-login-flow-onto-a-freed-address.md`) — the shape
  `issue #148` names is reachable. From the join path, `context.resetFlow()` restarts the **same**
  first broker login flow in the same request and the same authentication session — no second visit
  to the Identity Source, no page — and the address freed a moment earlier is already invisible to
  the restarted run's `idp-create-user-if-unique`, which creates a Person rather than finding a
  duplicate. The catch is that the reset clears **every auth note**, the brokered context included,
  so the plain call dies on an error page reading "Invalid username or password." with the real cause
  on no surface; `resetFlow(Runnable)` is the one hook whose timing works, and re-saving the
  serialized context in that listener is all that has to be restored — writing it after the call is
  too late. Driven end to end on #148's own scenario: a new Person Identifier holding the address
  verified with no pending action, the abandoned registration left with none and `UPDATE_EMAIL`
  added, **no mail to anybody**, and a failed restart rolling the freeing write back. Clearing the
  Person's sessions from that point works; freeing the address does not clear `email_verified`. The
  probe stood in *as* `idp-auto-link` rather than declared ahead of it, so what it drove is the
  position in the flow and not the declaration, which `broker/realm/` and a case of its own carry.
  The fix it fed is `broker/verified-email/FreeAnUnaffirmedAddress.java`; open the note before
  changing that one, or before anything else inside a first broker login flow restarts it.
- **A Flutter lock names its SDK** (`2026-12-02-a-flutter-lock-names-its-sdk.md`) — Geonity's mobile
  client builds with **Flutter 3.38.x**, and only the lockfile says so: the six packages the Flutter
  SDK pins exactly are its fingerprint. Homebrew's current cask (3.50.1) cannot build it at all, and
  every wrong SDK rewrites those six, which ADR-0017 reserves to the application. Open it before
  running `pub get` or building a Flutter Brokered App, or when a `pubspec.lock` diff is larger than
  what you changed.
- **A phone reaching the composition** (`2026-12-03-the-composition-from-a-physical-phone.md`) —
  three things, one of them ours: the application's API served at a `localtest.me` name, because
  Android resolves nothing under `.localhost`; `adb reverse` for 8080 and 8443; and the proxy's
  authority installed on the phone *and* opted into by the application, because the platform's
  HTTP stack ignores a user-installed one where Chrome does not. No root anywhere, and Django and
  Caddy needed no change. **A fourth thing is what actually blocked the sign-in**, and it is the
  application's: `android:taskAffinity=""` on `MainActivity`, Flutter's own template default, makes
  AppAuth drop the authorization code. Cost a mobile integration accordingly — the reachable-address
  work is ours and small, and the client's manifest is where the time goes. Open it before putting
  a mobile Brokered App on a device — `issue #245` is OpenRed's — or when a shell override of a
  declared address appears not to take.
- **A semantic conflict past green checks**
  (`2026-12-03-a-semantic-conflict-past-green-checks.md`) — `main` went red at b1fccb6 with every
  required check green on every head that built it: `PR #321` changed `linkMailedTo`'s parameter to
  message ids, `PR #318` added two call sites passing a count, and neither branch held the other's
  commit, so the conflict exists only in the merge. `main`'s ruleset already declares the one gate
  that sees it, `strict_required_status_checks_policy: true`, and three users hold a `pull_request`
  bypass that the merge used. A local `typecheck` hook and a required `e2e-tests` are both dead ends
  — green on both branches. ADR-0014 took the decision it left open: `strict` stays on, and the
  bypass is for the review and not for the checks. Open it before adding a hook or a check to catch
  something CI already runs.
- **Compiling the Broker's extensions once per push**
  (`2026-12-04-compiling-the-broker-extensions-once-per-push.md`) — the two Maven stages are the only
  part of the Broker's build that asks Central for anything, and their 22 kB of jars do not depend on
  `BROKER_MODE`. Given them ready-made, a build never resolves the Maven image and produces
  byte-identical jars, so `ci.yaml` compiles them once and `tests`, `base` and `e2e-tests` take them:
  about 1,520 requests a push instead of 4,560, at no cost in wall time. With the Maven layers in
  GitHub's cache, unchanged poms ask for **0**, in 21 s, on a pull request reading `main`'s too. A
  changed pom re-downloads its own stage, about 768, once on its pull request and once on `main`.
  Checking each dependency against Central is a dead end: every version is pinned. The three run on
  `!cancelled()`, because a job skipped for a failed `needs:` satisfies a required check. Open it
  before changing how the image gets its jars, touching that cache, or keeping `~/.m2` between runs.
- **Keycloak builds on every start** (`2026-12-04-keycloak-builds-on-every-start.md`) — the image
  is built, but `kc.sh start` without `--optimized` built again on every new container, because the
  build recorded each provider jar's time in milliseconds and the image keeps whole seconds. That
  took about 2 seconds locally and almost 3 minutes on the staging host. Open it when Keycloak is
  slow to start, or before changing its start command or a build-time option.
- **Oracle-testing ADR-0004's join** (`2026-12-07-oracle-testing-adr-0004s-join.md`) — no
  violation the suite misses, the review page and a changed address included, at about three times
  its run time once the driver reads the mail catcher once per step. One undecided law: recovery
  for an unconfirmed registration mails a second verification instead of offering a password. The
  code is unadopted, on `spike/issue-407-faster-driver`; resume from that branch, which holds all of
  `spike/issue-407`. Open it before modelling the join again, or when ADR-0004 or ADR-0005 changes
  what an arrival or a recovery does.
- **Tooling for the staging deploy** (`2026-12-08-deploy-tooling.md`) — the team demo takes neither
  Ansible nor Terraform. The host exists already, so Terraform would provision nothing. Ansible would widen the CI key past its
  forced command, print secrets into a public log unless every task is `no_log`, and leave about
  400 lines of rules on the rendered Compose configuration where they are. What cost was the list of
  applications, written in about eight places. The remedy is to port `deploy.sh` to TypeScript under a
  dependency-free Node on the host, with a single `deploy/apps.ts`, `--force-recreate`, and the
  checks in vitest. Open it before proposing a deploy tool, or when a production deploy is designed.
- **Post-quantum readiness** (`2026-12-09-post-quantum-readiness.md`) — nothing to change in the
  Broker or the applications. Key exchange is the only part exposed to harvest-now-decrypt-later.
  The staging proxy already negotiates `X25519MLKEM768`. Production's terminator has to as well, and
  certbot's Apache options from 5.0 pin classical groups. No Keycloak release signs with ML-DSA, and
  all five Brokered Apps verify RS256 alone, so the realm's algorithm is pinned by them. JEP 527 is
  backported to JDK 25.0.5 and 21.0.14, so the Broker does not need JDK 27. Six of `issue #372`'s
  details are wrong, corrected in a table. Open it before designing production TLS, moving the
  Keycloak pin or its JDK, or changing or adding a realm signing key.
- **Contribution data models** (`2026-12-10-contribution-data-models.md`) — the Catalogue can go
  below a Measure, but the core every contribution shares is thin: a namespaced id, a kind, the
  Person Identifier or its absence, the server's record time and the application's own project.
  Place, event time, target and quality are optional or per application, and each application's
  substance stays with it as a JSON extension behind a link, which is what lets the grain keep the
  spec's story 66. No application holds a licence or consent that covers publishing contributions
  under a cross-application identifier, so no contract version for this grain comes before that
  consent text. Deletion is hard and cascading, rows change without a trail, and no id is a stable
  external one. STAplus fits OpenRed and the attribution rule, not the core. Open it before writing
  that contract version, or when a sixth application's contributions would join the Catalogue.
- **What the law asks of a strict sign-in cutover**
  (`2026-12-10-what-the-law-asks-of-a-strict-sign-in-cutover.md`) — no law names a migration, but
  the GDPR sets a protocol. The Broker's terms are a contract, 6(1)(b), never consent, because a
  take-it-or-leave-it acceptance cannot be free (Art. 7(4), LOPDGDD Art. 6.3). Recognising one
  person across projects is a separate purpose. It needs its own basis and cannot be a condition
  of access. A refuser's account kept unreachable forever is the likeliest breach: once the
  contract ends processing stops (EDPB 2/2019 §41), so such accounts get an end date and their
  holders keep access, export and erasure without signing in. A dedicated Art. 13(3) notice goes out
  a reasonable period ahead. The DPIA is all but required by the AEPD's list. Geonity's notice
  names consent as the account's basis and has to re-base openly. An Art. 26 arrangement is needed
  wherever an application has another controller. The announcement mail is not commercial under
  LSSI Art. 21 if it promotes nothing. Whether consumer law applies is a lawyer's call. Not legal
  advice. Open it before writing the cutover announcement, the Broker's terms or a privacy notice,
  before deciding what happens to accounts that never link, or when scoping the DPIA.
- **Dropping the grant screen** (`2026-12-10-dropping-the-grant-screen-for-first-party-apps.md`) —
  what `consentRequired: false` would open, client by client. Nothing new where every redirect URI
  is an `https` page of the application's own: Keycloak's remembered grant already auto-approves
  from the second visit. A silent token for an impersonating app where a custom scheme is
  registered, because Geonity's API redeems a code and verifier from any caller (RFC 8252 §8.6).
  ADR-0028 keeps the screen, and ADR-0032 accepts the impersonation gap. Anonymous client registration is refused only by Keycloak's default
  Trusted Hosts policy, which nothing declares; `tests/client-registration.test.ts` holds it in
  place. Open it before reopening ADR-0028, or before adding a redirect URI, a public client or
  `offline_access`, or opening client registration.
- **Statistics and administration panels** (`2026-12-09-statistics-and-administration-panels.md`) —
  a foundation-wide panel is worth building in its aggregate shape first, and what it costs is a
  contract, not computation: no two applications count `participants` the same way, and
  `stats.json` is evidence of that, not the contract's shape. The Person shape waits for the Cutover
  and the legal basis for the join. A monthly mail is the one third shape worth building. The Broker
  duplicates nearly every identity action in the applications, and registration is still open in
  Geonity, OpenRed and CitSciSort. Open it before writing the Catalogue's contract or the ADR that
  places a shared panel, building a cross-application view of one Person, or closing an
  application's identity routes.
- **What else the applications hold** (`2026-12-10-what-else-the-applications-hold.md`) — beyond
  contributions and panels, almost everything stays in its application. Presence, likes, debates and
  participation are Measures; profile fields belong to a Profile service. The new group is shared
  reference entities, and no two applications hold the same set, so one generic record maps each
  type onto PPSR Core, STAplus, SensorThings, SKOS or DCAT-AP. Hidden and consent mean something
  different in each application. Open it before the contract version that adds reference entities,
  before sizing a Profile service, or when integrating a sixth application.
- **A browser in a container** (`2026-12-11-a-browser-in-a-container-signs-in.md`) — a Chromium in
  a container signs in at CitSciSort through the Broker, on a Linux runner and on Docker Desktop,
  with one issuer for browser and API. So the Conformance Suite can ship as a runner image. Use
  `network_mode: host`: nothing changes on the application's side. On a bridge network, Chromium's
  `--host-resolver-rules` work too, and so does a forwarder, but only if the application listens
  beyond its loopback. A dev server bound to `127.0.0.1` fails with `ERR_EMPTY_RESPONSE`. Open it
  when writing the runner's compose file, or where host networking is unavailable.
- **Reaching production around the Cutover** (`2026-12-16-reaching-production-around-the-cutover.md`)
  — production follows each application's `main`, and the Cutover's switch existed only on
  `federation`, so nothing could reach the day. No installed mobile build can be forced to update
  or told to stop. Old OpenRed builds show the server's `detail` on a refused sign-in. Old Geonity
  builds show server text only on registration, reset and the project list. The token they store
  survives an update. Broker sign-in is already built on both `federation` branches. Store review
  takes one to seven days; the real lead time is how long installed builds take to update, which
  only the store accounts measure. Open it before planning a production deploy, a mobile release,
  or what an installed build shows at the Cutover.
