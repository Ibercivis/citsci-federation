# Research Notes

Each note starts with its verdict and a "read on only if" line. Each entry below gives the verdict.
Most entries then give a separate paragraph that says when to open the note. Take the verdict from
this index. Open a note only when one of its cases applies to your task. A hook refuses a command or
tool that opens a note (`cat`, `head`, `sed`, the `Read` tool and others), so you open a note only
on purpose: `NOTE_ON_PURPOSE=1 cat docs/notes/<note>.md`. A `grep` does not need
`NOTE_ON_PURPOSE=1`, because it returns lines and not the whole file.

- **AUTHENIX** (`authenix-research.md`) — we rejected it as our Broker. It creates a separate
  subject identifier for each identity, and it has no Person, no local credential and no SLA. Its
  funding ends 31 Dec 2026.

  Open it for how to reach eduGAIN without eduGAIN membership, to design consent and the rights of
  data subjects, or to defend ADR-0002 and ADR-0003.
- **Cos4Cloud** (`cos4cloud-research.md`) — a closed H2020 project. We can adopt nothing from it,
  and its sign-on was AUTHENIX. The project's output was an OGC Best Practice (21-068), and STAplus,
  an adopted OGC standard (22-022r1), comes from that Best Practice.

  Open it for STAplus before the resource-discovery service gets a vocabulary, or for the real cost
  of EOSC onboarding.
- **Veridas** (`veridas-technical-questions.md`) — frozen. We sent five questions on 10 Nov 2026,
  and we are waiting for a reply. The note is older than the current identity model and contradicts
  that model in places. We keep these contradictions on purpose.
- **OpenRed's live branch** (`openred-live-branch.md`) — **its advice no longer applies.** OpenRed's
  `main` was once older than a rewrite of its models. On 12 November 2026, `main` was moved to the
  deployed commit, and `federation` is created from it, as in every other application. The rule in
  `docs/agents/external-repos.md` now has no exception.

  Open the note for its measurements, not for its recommendations.
- **`oxlint --type-check`** (`2026-11-18-oxlint-type-check.md`) — with the versions we pin, it gives
  exactly the same result as `tsc --noEmit`, and it needs neither TypeScript 7 nor `tsrs`. We did
  not adopt it because it gains too little, not because it is risky.

  Open it before you combine the two passes into one.
- **The account REST API** (`2026-11-18-account-rest-api-credential-operations.md`) — it reads
  credentials, Identities and sessions. It changes no password and no address: those changes are
  `kc_action` steps in the browser. A server cannot use it to replace the Account Console.

  Open it before you automate a Person's credential operations or build a profile screen.
- **Two compose files in one Dependabot entry**
  (`2026-11-19-dependabot-one-entry-two-compose-files.md`) — one entry reads every compose file in
  its directory and makes one dependency for each bare image name. So `postgres` in `compose.yaml`
  and `postgres` in `compose.apps.yaml` are **one** dependency. One pull request updates both, each
  file to the newest tag of its own variant (`-alpine` stays `-alpine`), and
  `ignore: dependency-name` ignores both. No single entry can split the files as `issue #139`
  wanted. The only options are `exclude-paths`, which removes a whole file, or a separate directory
  for a file.

  Open it before you change `.github/dependabot.yml`, or when an expected version update never came.
- **Repeated prose** (`2026-11-20-repeated-prose.md`) — seven consecutive words in two places is the
  threshold: at that length or more, the prose is usually written twice. A shorter repeat is only
  the vocabulary of the domain. `scripts/check-repeated-prose.sh` prints those pairs. It is a
  reminder, not a gate.

  Open it before you change the threshold, or before you add the check to CI. The measurement is
  evidence against adding it to CI.
- **Conditional subflows and the brokered `email_verified`**
  (`conditional-subflow-and-brokered-email-verified.md`) — no condition that Keycloak ships can see
  what the Identity Source of a new Identity said about its address. For this reason,
  `broker/verified-email/` is our own code.

  Open it before you use `conditional-user-attribute`, or to estimate the cost of anything else that
  needs the brokered context inside a first broker login flow.
- **Withholding an address nobody affirmed** (`2026-11-20-withholding-an-unaffirmed-address.md`) —
  Keycloak does not create a Person without an address, because the realm takes the username from
  the address. So our code removes the address from the Person in the same request that created the
  Person, and also removes it from the brokered context.

  Open it before you change the create path of the first broker login flow. Also open it before you
  assume that somebody affirmed a Person's address. What is true is the narrower sentence in
  ADR-0004, about an address on a token. The reason is that a registration nobody confirmed keeps an
  address until somebody who affirms that address arrives at the Broker.
- **PostGIS 18 over an older cluster** (`2026-11-21-postgis-18-needs-a-wiped-volume.md`) — an 18
  image uses nothing that a 16 image left in the volume, however the volume is mounted. So the cost
  of a move to a new major version is the data in the volume. Geonity chooses its own version
  (`docs/agents/external-repos.md`, "Pins").

  Open the note before you mount a database volume here, or to estimate the cost of a major version
  that Geonity itself asks for.
- **Adding a Local Credential to a brokered Person**
  (`2026-11-23-adding-a-local-credential-to-a-brokered-person.md`) — recovery creates one. "Forgot
  password?" sets a password for a Person who had none, and both the Identity Link and the Person
  Identifier stay. The Account Console offers the same from the Person's own session. Neither path
  works for a Person who has no address. ADR-0005 keeps both paths.

  Open it to estimate the cost of closing either path, or before you reopen ADR-0005's choice.
- **`trustEmail` and userinfo** (`2026-11-23-trust-email-and-userinfo.md`) — the reported advisory
  was real up to Keycloak 26.7.1, and 26.8.0 fixes it. Our condition also needs 26.8.0. When the
  userinfo of a trusted Identity Source leaves out `email_verified`, Keycloak would store the Person
  as verified, and only our condition stops that.

  Open it before you move the Keycloak pin, or before you read a Person's `emailVerified` to decide
  anything.
- **What agent-facing docs practice says** (`2026-11-23-what-agent-facing-docs-practice-says.md`) —
  nine projects adopted a blocking prose gate and then removed or disabled it. The research found no
  project that kept one. The reasons that the projects gave are about the tooling, almost never
  about the rules. A size budget for a file that is loaded in every session is settled practice,
  because a loader truncates. The research found no budget for each change anywhere. Nobody has
  written a Diátaxis for agents. No tool in common use finds a passage written twice across two
  files.

  Open it before you make `scripts/check-repeated-prose.sh` a gate, or when `issue #165` decides
  which surface owns *why*. Do not open it to support a claim about length: the one paper on length
  does not support such a claim.
- **A withheld confirmation mail** (`2026-11-24-keycloak-withholds-a-second-confirmation-mail.md`) —
  Keycloak sends one Person at most one address confirmation mail every 30 seconds. This limit is a
  Keycloak default, applied per user id, and Keycloak never logs it. Instead, Keycloak shows the
  form again with a message about the limit, and `issue #143` did not read that message. We measured
  three changes, and each one was useless: a higher `PATIENCE_MS`, a new address for each run, and a
  lower limit in `testing.json`.

  Open it before you change `PATIENCE_MS` in `tests/mailbox.ts`, or to estimate the cost of a
  cooldown for testing only. That cooldown first needs a change to "A layer only adds" in
  `broker/README.md`. **This limit is one of two reasons why a case reports no mail, and it is the
  rarer one.** The other reason is that the mail catcher drops its oldest mail when it is full.
  `issue #319` fixed that: the tests now read mail by identifier, not by count.
  `tests/mailbox.test.ts` tests that fix. On a stack that has run for a long time, a "no mail
  reached" comes from that other reason, not from this limit.
- **The Broker tells the old address nothing**
  (`2026-12-17-the-broker-tells-the-old-address-nothing.md`) — when a Person changes their address
  in the Account Console, the Broker mails only the new address. The old address gets nothing,
  either when the change is asked or when it is confirmed. No event listener in the realm sends a
  notice.

  Open it before somebody adds a notice to the old address, or after a change to the Keycloak pin
  or to `eventsListeners`.
- **A mail when a password changes** (`2026-12-21-a-notice-when-a-password-changes.md`) —
  Keycloak's `email` listener mails every new Person, because the first password comes after the
  address is confirmed, and it mails twice for each change. Our own listener on `UPDATE_CREDENTIAL`
  can skip a registration: when the event arrives, the Person still has the `UPDATE_PASSWORD`
  required action. With a `length(12)` policy alone, nothing records whether a password existed
  before. So "only when a password replaces another" needs a replaced required action, a history
  policy or a marker on the Person.

  Open it before you change which events send a mail to a Person, or after a change to the Keycloak
  pin or to `eventsListeners`.
- **Signing out across the Brokered Apps** (`2026-11-24-signing-out-across-the-brokered-apps.md`) —
  at every version that the four applications pin (65.15.0, OpenRed's 65.0.2 and CitSciSort's
  0.57.0), `django-allauth` has neither half of logout as a relying party. The Observatorio's
  `social-auth-core` 4.5.4 has neither half either, so every path must be written by hand. No
  setting can store the ID token, because `SocialToken` has no field for one. The logout token's
  `sub` is the bare Keycloak id, so the value that an application can match is `sid`. The
  Observatorio has no index from `sid` to its Django sessions, so its half 2 builds one. Our
  `PersonIdentifierMapper`, if it also implements `LogoutTokenMapper`, puts the Person Identifier in
  that `sub`. This was measured on `PR #279`, which was closed unmerged until half 2 is built. Until
  then, the Broker sends the bare Keycloak id. ADR-0025 records the decision that came from the
  note; the note keeps the file and line references, and the design of half 2.

  Open it before you build either half of sign-out in an application. Also open it before you set
  the realm's session lifetimes, because the credential that lives longest is an application's, not
  the Broker's. Also open it before you reopen silent sign-in (`issue #157`). That issue was
  rejected on 30 November 2026, partly because of this note's measurement.
- **What would turn off adding a Local Credential**
  (`2026-11-24-what-would-turn-off-adding-a-local-credential.md`) — we can declare CONDITIONAL on
  the `reset-password` execution, because neither the importer nor the Admin API checks
  `REQUIREMENT_CHOICES`. CONDITIONAL stops the password step but not the mail link. That link would
  then sign in a Person who has no password, with no page at all. No declared setting turns off the
  Account Console's button, except to disable `UPDATE_PASSWORD` for everybody.
  `resetPasswordAllowed: false` removes what ADR-0005 promises. No condition that Keycloak ships can
  see whether a Person has a password or came in through an Identity Source.

  Open it before you declare a reset-credentials flow in `broker/realm/`, before you estimate the
  cost of a condition or required action of our own, or before you reopen ADR-0005's choice.
- **A CONDITIONAL `reset-password`**
  (`2026-11-25-a-conditional-reset-password-turns-recovery-into-a-mail-link-sign-in.md`) — we
  measured it, and the note above was right. The import keeps CONDITIONAL, but the Admin API still
  does not offer it. Then recovery for a Person who has no password shows no page. It sends the
  Person back to the application, signed in, and writes nothing to the Person at all. Recovery for a
  Person who has a password does not change. So this setting does not close the path to a Local
  Credential. It changes that path into a sign-in by mail link without a password, and
  `docs/broker/registration.md`, "`reset-password` on `CONDITIONAL`", rejects that.

  Open it for the declaration to copy, or before you reopen that choice.
- **Two factories under one provider id** (`2026-11-25-two-provider-factories-under-one-id.md`) —
  the result of the collision is settled and documented. Our factory wins for two independent
  reasons, so an override does not depend on a race. On that evidence, `issue #225` registered our
  GitHub provider under Keycloak's own id. Keycloak logs the collision only at debug level, so one
  case of `tests/github-source.test.ts` is the only guard.

  Open it when a factory of ours uses an id that Keycloak ships, or before you change `order()` on
  the GitHub provider.
- **Reading the Broker's pages** (`2026-11-26-reading-the-brokers-pages.md`) — the regexes that
  `tests/brokered-app.ts` once contained read the text of 64 of 370 real pages wrongly. They left
  entities undecoded, and they let a script body into the text, because Keycloak writes `<SCRIPT>`
  in upper case. happy-dom and parse5 read every page correctly and pass every adversarial snippet.
  linkedom, node-html-parser and cheerio each have a trap. `tests/brokered-app.ts` now uses
  happy-dom (`issue #91`), which adds 2 to 3 seconds to the suite. parse5 is the lighter fallback.

  Open it before you reconsider happy-dom or choose another HTML parser.
- **Activity Streams and how the Fediverse aggregates**
  (`2026-11-26-activity-streams-and-how-the-fediverse-aggregates.md`) — Activity Streams 2.0 is a
  vocabulary, and ActivityPub only pushes messages. ActivityPub promises no acknowledgement, no
  order, no replay and no history, and its standard defines no authentication. The Fediverse has no
  aggregation layer. A server that missed messages has to ask for them, and crawlers collect the
  statistics of each server from `nodeinfo`. Open Badges 3.0 models an achievement and xAPI models
  a statistics feed. Activity Streams 2.0 models neither.

  Open it before you estimate the cost of a page that aggregates a Person across the Brokered Apps.
  Open it also before you choose how an application sends data to a central service, or when
  somebody proposes ActivityPub.
- **What stops a session** (`2026-11-27-what-stops-a-session.md`) — two hooks and a symlink stop
  sessions, not the permission rules. The symlink is `/tmp`, which points to `/private/tmp`: a
  working directory written as `/tmp` does not cover the scratchpad, which is under `/private/tmp`.
  In one month there were 599 stops. The note hook caused 313 of them, and only 84 of those 313
  opened a note. `AskUserQuestion` caused 163. The GitHub hook caused 105, across 56 distinct
  actions. The shape of a Bash command caused 18. An allowlist entry could have affected only that
  last group and no other, because a hook's `ask` has priority over the rules. `user_permanent` in a
  transcript is not a stop.

  Open it before you widen `permissions.allow` to reduce prompts, before you loosen or tighten
  either hook, or to repeat the count. The method is in the note, and a transcript is kept for 30
  days.
- **`include:` and a drift check**
  (`2026-11-29-include-drops-a-port-and-fuses-a-colliding-service.md`) — from Compose v5.0.0,
  `ports: !reset []` in the including file removes the published ports of an included service. It
  works per attribute, never per resource. When two included files declare `db`, Compose merges them
  into one service without a warning. The real collisions are `db`, `redis` and `mailpit`. Only
  `extends:` can rename, and it reads neither the `include:` nor the `.env` of the referenced file.
  Compose ships no diff, `config --hash` ignores `build`, and `config --format json` has two
  renderers that give different results.

  Open it before you reconsider `include:` for `compose.apps.yaml`, before you build the drift
  check, or before you move the Compose pin in `.github/workflows/ci.yaml`. That pin is v5.5.0,
  because CI needs at least that version. This note needs only v5.0.0.
- **What a Brokered App receives about an address**
  (`2026-11-30-what-a-brokered-app-receives-about-an-address.md`) — no authentication flow emits
  `email_verified: false`. We ran nine paths. Every path that reached an application had `true` in
  all four places, and every path at an address nobody affirmed stopped before Keycloak issued a
  code. The **refresh grant** does emit `false`, because no required action comes before it. So a
  check in the application at sign-in covers a case that no flow can produce, and it misses the one
  path that can produce it. The Person's own `UPDATE_EMAIL` does not change the flag. A write by an
  administrator does change it. The join path also changes it when it frees an address from the
  Person who had it. The note also measured what the mail of an abandoned registration leaves for
  the real owner of the address: an `UPDATE_PASSWORD` for an account that somebody else started.
  `issue #148` closed this for an arrival whose own Identity Source affirmed the address, and
  `issue #316` closed it for an arrival that the Broker has to mail. `issue #119` was decided on
  this evidence, and ADR-0004 states the rule. `issue #255` closed the refresh case by ending the
  session.

  Open the note before anything reads `email_verified` on each request, or before you trust a write
  that bypasses Keycloak.
- **What `issue #243` was blocked on**
  (`2026-12-01-the-observatorio-runs-spanish-platform-and-commits-no-migrations.md`) — nothing, now.
  The issue contains the answers, and the note is the evidence for them. The deployed branch is
  **`spanish-platform`**, and `federation` is created from its tip. On that branch, the Observatorio
  **is** an OpenID provider in two ways. R6 in `docs/migration/observatorio.md` removes both, so the
  Observatorio is not on both sides of the Broker. The branch has two more costs. First, it
  **commits no migration files**. Django treats an empty migrations package as migrated with zero
  migrations, so a clean checkout creates no table and the suite fails with errors. Second, the
  pinned `social-auth-core==4.5.4` has **no PKCE** on its generic OIDC backend, and the realm
  enforces S256 on every client. `issue #243` settles both costs. The migration files are committed
  on `spanish-platform` with the maintainer's permission, and they are taken from the deployed
  checkout. PKCE is a subclass over the mixin that `4.5.4` already ships, and the pin does not
  change.

  Open it before you start that integration, before you create its `federation` branch, or before
  you estimate the cost of any `python-social-auth` application with this Broker.
- **The cache `openred-web`'s install deletes**
  (`2026-12-02-the-cache-openred-webs-install-deletes.md`) — the `ENOTEMPTY` of `issue #267` on
  `node_modules/.cache/babel-loader` is real, and it can be reproduced when we want. But only one
  path fails: an `npm ci` that somebody runs by hand against a running container, and a restart
  always repairs it. Two claims of the issue are false. First, the install at container start does
  **not** race the dev server, because the old dev server has stopped before that install begins.
  Second, the install guard does not pass in silence. The guard installs again unless its stamp
  file, `node_modules/.installed`, matches the lock. The stamp was **gone** after each of the four
  failures that we saw. The health check was the silent part: it reported `healthy` while webpack
  reported `Failed to compile`. `issue #284` fixed the health check separately. When its target
  directory already exists, `CACHE_DIR` moves babel-loader's cache out of `node_modules`, but
  webpack's own cache also makes the delete abort. So **moving the cache makes the problem smaller
  and does not fix it**. This repository cannot move the remaining cause, so `issue #267` decided
  against `CACHE_DIR`.

  Open it before you run a create-react-app dev server in a container, before you move its cache, or
  before you measure this race again. The note names three mistakes, and each mistake gave a result
  that looked correct but was wrong.
- **What the alternatives to the duplicated compose file cost**
  (`2026-12-02-neither-alternative-needs-an-upstream-pull-request.md`) — to include the
  applications' own compose files, we need **no** pull request in a repository that we do not own.
  `include[].path` takes a list, and Compose merges the later files as overrides before the import.
  `services.<name>: !reset null` in one of those files deletes a service. We measured this on all
  three application files at once. `include:` still cannot rename, so all the files share one set of
  service names, and Compose merges two services with the same name into one. Compose does this on
  purpose, and no namespace feature is coming. `extends:` costs about six lines for each service. It
  declares every `configs` and `secrets` again here, and their content becomes ours. It copies
  `profiles` and `container_name`. It fails on a required `${X:?}` anywhere in the referenced file.
  But the targets of its `depends_on` do not have to exist under our names. `config --hash` is
  **not** keyed by name, and no maintained diff tool exists, so the drift check has no first-party
  tool to use.

  Open it before you choose between `include:`, `extends:` and the duplication for
  `compose.apps.yaml`, or before you edit the candidate list of `issue #98`.
- **What the end-to-end tests cost a CI run** (`2026-12-01-what-the-e2e-tests-cost-a-ci-run.md`) — a
  hosted `ubuntu-latest` runner has enough resources for the whole composition. Memory use is about
  8.5 of 16 GB, and the composition uses about 17 GB of 87 GB of free disk. To run it on every pull
  request costs only wall time. Its timings include OpenRed and are from before the cache; the next
  note replaces them.

  Open it before you make `e2e-tests` required or add a Brokered App.
- **What the end-to-end tests cost with a cache**
  (`2026-12-14-what-the-e2e-tests-cost-with-a-cache.md`) — a run takes about 3 minutes when the
  image builds are in GitHub's cache, and 4¼ to 5½ minutes without the cache. Chromium uses no
  Ubuntu mirror, so the stalls of that mirror do not affect it. The runner's default builder exports
  a `gha` cache. One set of images uses about 700 MB of the 10 GB limit. The first run of a pull
  request reads `main`'s cache in about 3½ minutes and writes 31 KB of indexes, and no image layers.

  Open it before you change what `e2e-tests` builds or caches, or when a run takes longer or the
  cache grows.
- **`resetFlow()` onto a freed address**
  (`2026-12-02-resetflow-restarts-the-first-broker-login-flow-onto-a-freed-address.md`) — the shape
  that `issue #148` names is possible. From the join path, `context.resetFlow()` restarts the
  **same** first broker login flow, in the same request and the same authentication session, and the
  Person sees no page. The restarted run already cannot see the address that the join path freed, so
  it creates a Person and does not find a duplicate. But the reset clears **every auth note**, and
  the brokered context too. So the plain call ends on an error page that does not show the real
  cause. `resetFlow(Runnable)` is the one hook with the correct timing: save the serialized context
  again in that listener, because after the call it is too late. In `issue #148`'s own scenario, a
  new Person Identifier gets the address, verified, and the abandoned registration loses it.
  **Nobody gets a mail.** The fix that came from this note is
  `broker/verified-email/FreeAnUnaffirmedAddress.java`. `broker/realm/` declares where that
  authenticator runs in the flow, and a case of its own tests that declaration.

  Open the note before you change that file, or before anything else inside a first broker login
  flow restarts it.
- **A Flutter lock names its SDK** (`2026-12-02-a-flutter-lock-names-its-sdk.md`) — Geonity's mobile
  client builds with **Flutter 3.38.x**, and only the lockfile shows this. The six packages that the
  Flutter SDK pins to an exact version identify the SDK. Homebrew's current cask (3.50.1) cannot
  build the client at all. Every wrong SDK rewrites those six packages, and that change belongs
  to the application (`docs/agents/external-repos.md`, "Pins").

  Open it before you run `pub get` or build a Flutter Brokered App, or when a `pubspec.lock` diff is
  larger than your change.
- **A phone reaching the composition** (`2026-12-03-the-composition-from-a-physical-phone.md`) — the
  phone needs three things, and one of them is our work. First, the application's API is served at a
  `localtest.me` name, because Android resolves nothing under `.localhost`. Second, `adb reverse`
  for 8080 and 8443. Third, the proxy's certificate authority is installed on the phone, *and* the
  application opts in to it. The reason is that the platform's HTTP stack ignores a certificate
  authority that the user installed, but Chrome does not ignore it. Nothing needs root, and Django
  and Caddy needed no change. **A fourth thing actually blocked the sign-in**, and it is in the
  application: `android:taskAffinity=""` on `MainActivity`, the default in Flutter's own template,
  makes AppAuth drop the authorization code. Estimate the cost of a mobile integration with this in
  mind: the work for a reachable address is ours and small, and most of the time goes to the
  client's manifest.

  Open it before you put a mobile Brokered App on a device (`issue #245` is OpenRed's), or when a
  shell override of a declared address seems to have no effect.
- **A semantic conflict past green checks** (`2026-12-03-a-semantic-conflict-past-green-checks.md`)
  — `main` went red at b1fccb6, although every required check was green on every head that built it.
  `PR #321` changed the parameter of `linkMailedTo` to message ids. `PR #318` added two call sites
  that pass a count. Neither branch contained the other's commit, so the conflict exists only in the
  merge. `main`'s ruleset already declares the one gate that detects it,
  `strict_required_status_checks_policy: true`. Three users have a `pull_request` bypass, and the
  merge used it. A local `typecheck` hook and a required `e2e-tests` do not work, because both are
  green on both branches. `docs/verification.md`, "The gate on `main`", has the decision
  that the note left open: `strict` stays on, and the bypass is for the review and not for the checks.

  Open it before you add a hook or a check to catch something that CI already runs.
- **Compiling the Broker's extensions once per push**
  (`2026-12-04-compiling-the-broker-extensions-once-per-push.md`) — the two Maven stages are the
  only part of the Broker's build that requests anything from Central. Their 22 kB of jars do not
  depend on `BROKER_MODE`. When a build gets those jars ready-made, it never resolves the Maven
  image, and it produces byte-identical jars. So `ci.yaml` compiles them once, and `tests`, `base`
  and `e2e-tests` use them. The result is about 1,520 requests a push instead of 4,560, at no cost
  in wall time. When the Maven layers are in GitHub's cache, unchanged poms make **0** requests, in
  21 s. This is also true on a pull request that reads `main`'s cache. A changed pom downloads its
  own stage again, about 768 requests, once on its pull request and once on `main`. To check each
  dependency against Central is useless, because every version is pinned. The three jobs run on
  `!cancelled()`, because a job that is skipped for a failed `needs:` satisfies a required check.

  Open it before you change how the image gets its jars, before you change that cache, or before you
  keep `~/.m2` between runs.
- **Keycloak builds on every start** (`2026-12-04-keycloak-builds-on-every-start.md`) — the image is
  built, but `kc.sh start` without `--optimized` built again in every new container. The reason is
  that the build recorded the time of each provider jar in milliseconds, and the image keeps only
  whole seconds. That build took about 2 seconds locally and almost 3 minutes on the staging host.

  Open it when Keycloak is slow to start, or before you change its start command or a build-time
  option.
- **Oracle-testing ADR-0004's join** (`2026-12-07-oracle-testing-adr-0004s-join.md`) — there is no
  violation that the suite misses, including the review page and a changed address. The oracle takes
  about three times the suite's run time, once the driver reads the mail catcher once per step. One
  law is undecided: recovery for an unconfirmed registration mails a second verification and does
  not offer a password. We did not adopt the code. It is on `spike/issue-407-faster-driver`;
  continue from that branch, which contains all of `spike/issue-407`.

  Open it before you model the join again, or when ADR-0004 or ADR-0005 changes what an arrival or a
  recovery does.
- **Tooling for the staging deploy** (`2026-12-08-deploy-tooling.md`) — the team demo uses neither
  Ansible nor Terraform. The host already exists, so Terraform would provision nothing. Ansible
  would give the CI key more access than its forced command allows. It would print secrets into a
  public log unless every task is `no_log`. It would also leave the about 400 lines of rules on the
  rendered Compose configuration as they are. The real cost was the list of applications, which was
  written in about eight places. The fix is to port `deploy.sh` to TypeScript, run by Node on the
  host with no dependencies, with a single `deploy/apps.ts`, `--force-recreate`, and the checks in
  vitest.

  Open it before you propose a deploy tool, or when somebody designs a production deploy.
- **Post-quantum readiness** (`2026-12-09-post-quantum-readiness.md`) — nothing has to change in the
  Broker or the applications. Key exchange is the only part exposed to harvest-now-decrypt-later.
  The staging proxy already negotiates `X25519MLKEM768`. Production's TLS terminator must negotiate
  it too, and from 5.0, certbot's Apache options pin classical groups. No Keycloak release signs
  with ML-DSA. All five Brokered Apps verify only RS256, so they decide the realm's algorithm. JEP
  527 is backported to JDK 25.0.5 and 21.0.14, so the Broker does not need JDK 27. Six details in
  `issue #372` are wrong, and a table in the note corrects them.

  Open it before you design production TLS, move the Keycloak pin or its JDK, or change or add a
  realm signing key.
- **Contribution data models** (`2026-12-10-contribution-data-models.md`) — the Catalogue can hold
  records at a level below a Measure, but the core that every contribution shares is small: a
  namespaced id, a kind, the Person Identifier or its absence, the time the server recorded it, and
  the application's own project. Place, event time, target and quality are optional or differ by
  application. The rest of each application's data stays in that application, as a JSON extension
  behind a link, and this is what lets this level keep story 66 of the spec. No application has a
  licence or consent that covers publishing contributions under an identifier shared across
  applications. So no contract version for this level comes before that consent text. A deletion
  removes the row, with no tombstone, and it cascades, rows change without a record of the change,
  and no id is a stable external id. STAplus fits OpenRed and the attribution rule, not the core.

  Open it before you write that contract version, or when the contributions of a sixth application
  would join the Catalogue.
- **What the law asks of a strict sign-in cutover**
  (`2026-12-10-what-the-law-asks-of-a-strict-sign-in-cutover.md`) — no law names a migration, but
  the GDPR sets a procedure. The legal basis of the Broker's terms is a contract, 6(1)(b), never
  consent, because a take-it-or-leave-it acceptance cannot be free (Art. 7(4), LOPDGDD Art. 6.3). To
  recognise one person across projects is a separate purpose. It needs its own legal basis and
  cannot be a condition of access. The most likely breach is to keep the account of a person who
  refuses unreachable forever. When the contract ends, processing stops (EDPB 2/2019 §41). So such
  accounts get an end date, and their owners keep access, export and erasure without signing in. A
  dedicated Art. 13(3) notice goes out a reasonable period in advance. The AEPD's list almost
  requires the DPIA. Geonity's notice names consent as the legal basis of the account, and Geonity
  has to change that basis openly. An Art. 26 arrangement is necessary wherever an application has
  another controller. The announcement mail is not commercial under LSSI Art. 21 if it promotes
  nothing. Only a lawyer can answer whether consumer law applies. This is not legal advice.

  Open it before you write the Cutover announcement, the Broker's terms or a privacy notice, before
  you decide what happens to accounts that are never linked, or when you define the scope of the
  DPIA.
- **Dropping the grant screen** (`2026-12-10-dropping-the-grant-screen-for-first-party-apps.md`) —
  what `consentRequired: false` would expose, for each client. Where every redirect URI is an
  `https` page of the application itself, it exposes nothing new: from the second visit, Keycloak's
  remembered grant already approves automatically. Where a custom scheme is registered, an app that
  impersonates the client gets a token silently, because Geonity's API redeems a code and verifier
  from any caller (RFC 8252 §8.6). The spec keeps the screen ("Protocol"), and ADR-0022 accepts the
  impersonation gap. The note has the conditions under which a client could lose the screen. Only
  Keycloak's default Trusted Hosts policy refuses anonymous client registration, and nothing
  declares that policy; `tests/client-registration.test.ts` tests that it stays in place.

  Open it before you exempt a client from the screen, before you add a redirect URI, a public client
  or `offline_access`, or before you open client registration.
- **Where the applications keep roles** (`2026-11-12-where-the-applications-keep-roles.md`) — every
  scope is an object inside one application, and no scope covers two. The staff flag is the only role
  that the five applications share. It opens nothing in the API of OpenRed and all the moderation of
  the Observatorio. No application builds its roles on Django groups or model permissions.

  Open it before you add a role or membership claim to the Broker, or when somebody says that a scope
  covers several applications.
- **Statistics and administration panels** (`2026-12-09-statistics-and-administration-panels.md`) —
  a panel for the whole foundation is worth building first in its aggregate shape. Its cost is a
  contract, not computation: no two applications count `participants` the same way. `stats.json` is
  evidence of that, not the shape of the contract. The Person shape waits for the Cutover and for
  the legal basis for the join. A monthly mail is the only third shape worth building. The Broker
  duplicates nearly every identity action in the applications, and registration is still open in
  Geonity, OpenRed and CitSciSort.

  Open it before you write the Catalogue's contract or the ADR that decides where a shared panel
  goes, before you build a view of one Person across applications, or before you close an
  application's identity routes.
- **What else the applications hold** (`2026-12-10-what-else-the-applications-hold.md`) — apart from
  contributions and panels, almost everything stays in its own application. Presence, likes, debates
  and participation are Measures; profile fields belong to a Profile service. The new group is
  shared reference entities. No two applications have the same set, so one generic record maps each
  type to PPSR Core, STAplus, SensorThings, SKOS or DCAT-AP. Hidden and consent mean something
  different in each application.

  Open it before the contract version that adds reference entities, before you estimate the size of
  a Profile service, or when you integrate a sixth application.
- **A browser in a container** (`2026-12-11-a-browser-in-a-container-signs-in.md`) — a Chromium in a
  container signs in to CitSciSort through the Broker, on a Linux runner and on Docker Desktop, with
  one issuer for the browser and the API. So we can deliver the Conformance Suite as a runner image.
  Use `network_mode: host`: then nothing changes on the application's side. On a bridge network,
  Chromium's `--host-resolver-rules` also work, and so does a forwarder, but only if the application
  listens on more than its loopback. A dev server bound to `127.0.0.1` fails with
  `ERR_EMPTY_RESPONSE`.

  Open it when you write the runner's compose file, or where host networking is not available.
- **Assertions per test** (`2026-12-14-assertions-per-test.md`) — every test of ours with more
  than five assertions checked more than one behaviour. In citscisort's own suite, 85% of the
  tests have five assertions or fewer. `scripts/check-test-assertions.py` holds the limit.

  Open it before you change the limit, or when the hook blocks a test that is worse when split.
- **Reaching production around the Cutover**
  (`2026-12-16-reaching-production-around-the-cutover.md`) — production runs each application's
  `main`, and the Cutover's switch existed only on `federation`, so the code that the Cutover needs
  could not be in production on that day. Nobody can force an installed mobile build to update or
  tell it to stop. Old OpenRed builds show the server's `detail` when a sign-in is refused. Old
  Geonity builds show text from the server only on registration, reset and the project list. The
  token that these builds store stays after an update. Broker sign-in is already built on both
  `federation` branches. Store review takes one to seven days. The real lead time is how long
  installed builds take to update, and only the store accounts measure that.

  Open it before you plan a production deploy, a mobile release, or what an installed build shows at
  the Cutover.
- **What the comments carry** (`2026-12-15-what-the-comments-in-this-repository-carry.md`) — a
  third of the lines in our code are comments, and that has been true since the first commit. About
  half of the sampled lines are worth keeping. The largest waste is a comment that restates an ADR,
  a note or another file: a fifth of the lines. A comment that restates its code is only 7%. Two
  decisions are written only in a comment, and the note names them.

  Open it before you change a figure in `scripts/comment-ratchet.json`, before you cut the comments
  of an area, or before you change the comment rule in `CODING_STANDARDS.md`.
- **A blind test of the Plain English rules**
  (`2026-12-17-a-blind-test-of-the-plain-english-rules.md`) — the current rules make a passage
  easier to read than the original. No change to the rules that we tested gave a gain that held on
  new passages: a narrower active-voice rule removed invented actors on the six passages that we
  tuned it on, and made more meaning changes on six others. With planted defects, the meaning check
  found 12 of 12. The total number of rereads did not change, so it is not a measure.

  Open it before you change the Plain English rules, or before you trust a number from
  `.claude/workflows/plain-english-eval.js`.
- **Maven's retries against Central** (`2026-12-21-maven-retries-against-central.md`) — Maven
  Resolver 2 reads the retry settings only under `aether.transport.http.`, and it ignores
  `aether.connector.http.` without a warning. Maven 3.10 brings Resolver 2, so from 7 December 2026
  the Broker's build waited the default 30 s for Central instead of 210 s. On Resolver 2,
  `intervalMax` caps each wait. The note also says why the count stays at six, and why
  `dependency:go-offline` and a cache mount did not help.

  Open it before you change `MAVEN_RETRY` in `broker/Dockerfile` or its Maven image, or when a
  build fails on a 429 from Central.
- **A Go example adopts the Conformance Suite** (`2026-12-27-a-go-example-adopts-the-conformance-suite.md`)
  — `Ibercivis/citsci-federation-example` is a Go server that signs in through go-oidc and x/oauth2.
  It passes the suite through `candidate-confidential`. The suite needed one fix: the Action now
  gives the `start` script the candidate's addresses. Four points are accepted: the `switch` input
  of an application with no switch, a descriptor that no `tsc` outside the runner can check, the
  host network on Docker Desktop, and no local recipe outside `action.yml`.

  Open it before you change what the Action gives an application, or when a second outside
  candidate meets one of the accepted points.
- **What an installed OpenRed build shows** (`2026-12-28-what-an-installed-openred-build-shows.md`)
  — versions 1.0.0+1 and 1.0.1+3 ran on an Android phone with a deleted token. With the switch
  closed, 1.0.1+3 asks the person to sign in, and 1.0.0+1 says "Server down". The update notice is
  readable in both. With the switch open, both say "Server down", and `Ibercivis/OpenRed` PR #37
  corrects this for 1.0.1+3 only. 1.0.1+3 and the code of the R6 release have no button to sync a
  track.

  Open it before you change what the API answers to a build older than R6, or when somebody reports
  "Server down" in the OpenRed app.
