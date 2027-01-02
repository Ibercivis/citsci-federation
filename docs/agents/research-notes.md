# Research Notes

Each entry gives the verdict of one note, and then when to open it. Take the verdict from here. Open
a note only when one of its cases applies to your task. A hook refuses a command or tool that opens
a note, even for a few lines, so you open it on purpose:
`NOTE_ON_PURPOSE=1 cat docs/notes/<note>.md`. `grep` needs no marker.

In a new entry, write only the file name, the verdict and when to open the note. The evidence stays
in the note.

- **AUTHENIX** (`authenix-research.md`) — we rejected it as our Broker. It creates a separate
  subject identifier for each identity, and it has no Person, no local credential and no SLA.

  Open it for how to reach eduGAIN without eduGAIN membership, to design consent and the rights of
  data subjects, or to defend ADR-0002 and ADR-0003.
- **Cos4Cloud** (`cos4cloud-research.md`) — a closed H2020 project. We can adopt nothing from it,
  and its sign-on was AUTHENIX. What remains useful is STAplus, an adopted OGC standard (22-022r1).

  Open it for STAplus before the resource-discovery service gets a vocabulary, or for the real cost
  of EOSC onboarding.
- **Veridas** (`veridas-technical-questions.md`) — frozen: do not update it. We sent five questions
  on 10 Nov 2026, and we are waiting for a reply. The note contradicts the current identity model in
  places, and we keep these contradictions on purpose.
- **OpenRed's live branch** (`openred-live-branch.md`) — **its advice no longer applies.** On 12
  November 2026, OpenRed's `main` was moved to the deployed commit, and `federation` is created from
  it. Only the Observatorio creates `federation` from another branch: `spanish-platform`
  (`docs/agents/external-repos.md`, "Where `federation` is created from").

  Open the note for its measurements, not for its recommendations.
- **`oxlint --type-check`** (`2026-11-18-oxlint-type-check.md`) — with the versions we pin, it gives
  exactly the same result as `tsc --noEmit`. We did not adopt it because it gains too little, not
  because it is risky.

  Open it before you combine the two passes into one.
- **The account REST API** (`2026-11-18-account-rest-api-credential-operations.md`) — it reads
  credentials, Identities and sessions. It changes no password and no address: those changes are
  `kc_action` steps in the browser. A server cannot use it to replace the Account Console.

  Open it before you automate a Person's credential operations or build a profile screen.
- **Two compose files in one Dependabot entry**
  (`2026-11-19-dependabot-one-entry-two-compose-files.md`) — one entry makes one dependency for each
  image name, across every compose file in its directory. So one pull request updates `postgres` in
  both files, and `ignore` stops both. To separate them, use `exclude-paths`, which removes a whole
  file, or move one file to its own directory.

  Open it before you change `.github/dependabot.yml`, or when an expected version update never came.
- **Repeated prose** (`2026-11-20-repeated-prose.md`) — seven consecutive words in two places is the
  threshold. A shorter repeat is only the vocabulary of the domain.
  `scripts/check-repeated-prose.sh` is a reminder, not a gate.

  Open it before you change the threshold, or before you add the check to CI. The measurement is
  evidence against adding it to CI.
- **Conditional subflows and the brokered `email_verified`**
  (`conditional-subflow-and-brokered-email-verified.md`) — no condition that Keycloak ships can see
  what the Identity Source of a new Identity said about its address. For this reason,
  `broker/verified-email/` is our own code.

  Open it before you use `conditional-user-attribute`, or to estimate the cost of anything else that
  needs the brokered context inside a first broker login flow.
- **Withholding an address nobody affirmed** (`2026-11-20-withholding-an-unaffirmed-address.md`) —
  Keycloak does not create a Person without an address. So our code removes the address in the same
  request that created the Person, and also from the brokered context. A registration that nobody
  confirmed still keeps its address, until somebody who affirms that address arrives at the Broker.
  So do not assume that somebody affirmed a Person's address. ADR-0004 promises this only for an
  address on a token.

  Open it before you change the create path of the first broker login flow, or before you rely on a
  Person's address.
- **PostGIS 18 over an older cluster** (`2026-11-21-postgis-18-needs-a-wiped-volume.md`) — an 18
  image uses nothing that a 16 image left in the volume, however the volume is mounted. So a move to
  a new major version costs the data in the volume.

  Open it before you mount a database volume here, or to estimate the cost of a major version that
  Geonity itself asks for.
- **Adding a Local Credential to a brokered Person**
  (`2026-11-23-adding-a-local-credential-to-a-brokered-person.md`) — "Forgot password?" sets a
  password for a Person who had none, and the Account Console offers the same. The Identity Link and
  the Person Identifier stay. Neither path works for a Person who has no address. ADR-0005 keeps
  both paths.

  Open it to estimate the cost of closing either path, or before you reopen ADR-0005's choice.
- **`trustEmail` and userinfo** (`2026-11-23-trust-email-and-userinfo.md`) — the reported advisory
  was real up to Keycloak 26.7.1. 26.8.0 fixes it, and our condition also needs 26.8.0. Userinfo can
  leave out `email_verified`. Since 26.8.3, Keycloak then uses the value of the ID token, if both
  give the same address. If the ID token has no value either, or gives another address, Keycloak
  would store the Person as verified. Only our condition stops that.

  Open it before you move the Keycloak pin, add an Identity Source, or read a Person's
  `emailVerified` to decide anything.
- **What agent-facing docs practice says** (`2026-11-23-what-agent-facing-docs-practice-says.md`) —
  nine projects adopted a blocking prose gate and then removed or disabled it, and we found none
  that kept one. Their reasons are about the tooling, almost never about the rules. A size budget is
  settled practice for a file that is loaded in every session. We found no budget for each change,
  and no tool in common use that finds a passage written twice across two files.

  Open it before you make `scripts/check-repeated-prose.sh` a gate, or when you decide which surface
  owns *why*. Do not cite it about length: the one paper on length found no correlation.
- **A withheld confirmation mail** (`2026-11-24-keycloak-withholds-a-second-confirmation-mail.md`) —
  Keycloak sends one Person at most one address confirmation mail every 30 seconds. It shows the
  limit on the form and never logs it. Three changes do not help: a higher `PATIENCE_MS`, a new
  address for each run, and a lower limit in `testing.json`. **This limit is the rarer reason for
  "no mail reached".** On a stack that has run for a long time, the reason is the mail catcher,
  which drops its oldest mail when it is full. For this reason, the tests read mail by identifier
  and not by count (`issue #319`).

  Open it before you change `PATIENCE_MS` in `tests/mailbox.ts`, or to estimate the cost of a
  cooldown for testing only.
- **The Broker tells the old address nothing**
  (`2026-12-17-the-broker-tells-the-old-address-nothing.md`) — when a Person changes their address,
  the Broker mails only the new address. The old address gets nothing, either when the change is
  asked or when it is confirmed.

  Open it before somebody adds a notice to the old address, or after a change to the Keycloak pin or
  to `eventsListeners`.
- **A mail when a password changes** (`2026-12-21-a-notice-when-a-password-changes.md`) — Keycloak's
  `email` listener also mails every new Person, and it mails twice for each change. Our own listener
  on `UPDATE_CREDENTIAL` can skip a registration. Nothing in this realm records whether a password
  existed before, so "only when a password replaces another" needs more than a listener.

  Open it before you change which events send a mail to a Person, or after a change to the Keycloak
  pin or to `eventsListeners`.
- **Signing out across the Brokered Apps** (`2026-11-24-signing-out-across-the-brokered-apps.md`) —
  no library version that the applications pin has either half of logout as a relying party, so
  every path is written by hand. No setting can store the ID token. The `sub` of the logout token is
  the bare Keycloak id, so the value that an application can match is `sid`. `PR #279` measured how
  to put the Person Identifier in that `sub`. It was closed unmerged until half 2 is built. ADR-0025
  has the decision. The note has the design of half 2.

  Open it before you build either half of sign-out in an application. Also open it before you set
  the realm's session lifetimes, because the credential that lives longest is an application's. Also
  open it before you reopen silent sign-in (`issue #157`, rejected on 30 November 2026).
- **What would turn off adding a Local Credential**
  (`2026-11-24-what-would-turn-off-adding-a-local-credential.md`) — no declared setting does it
  without another cost. CONDITIONAL on `reset-password` stops the password step but not the mail
  link (see the next entry). Only disabling `UPDATE_PASSWORD` for everybody removes the Account
  Console's button. `resetPasswordAllowed: false` removes what ADR-0005 promises. No condition that
  Keycloak ships can see whether a Person has a password or came in through an Identity Source.

  Open it before you declare a reset-credentials flow in `broker/realm/`, before you estimate the
  cost of a condition or required action of our own, or before you reopen ADR-0005's choice.
- **A CONDITIONAL `reset-password`**
  (`2026-11-25-a-conditional-reset-password-turns-recovery-into-a-mail-link-sign-in.md`) — we
  measured it. For a Person who has no password, recovery becomes a sign-in by mail link: it shows
  no page and writes nothing. Recovery for a Person who has a password does not change.
  `docs/broker/registration.md`, "`reset-password` on `CONDITIONAL`", rejects this.

  Open it for the declaration to copy, or before you reopen that choice.
- **Two factories under one provider id** (`2026-11-25-two-provider-factories-under-one-id.md`) —
  our GitHub factory, registered under Keycloak's id `github`, always wins: its `order()` is higher,
  and at equal order Keycloak prefers a factory that is not its own. Keycloak logs the collision
  only at debug level, so one case of `tests/github-source.test.ts` is the only guard.

  Open it when a factory of ours uses an id that Keycloak ships, or before you change `order()` on
  the GitHub provider.
- **Reading the Broker's pages** (`2026-11-26-reading-the-brokers-pages.md`) — regexes read the text
  of 64 of 370 real pages wrongly. happy-dom and parse5 read every page correctly. linkedom,
  node-html-parser and cheerio each have a trap. `tests/brokered-app.ts` uses happy-dom, and parse5
  is the lighter fallback.

  Open it before you reconsider happy-dom or choose another HTML parser.
- **What stops a session** (`2026-11-27-what-stops-a-session.md`) — two hooks and `AskUserQuestion`
  caused 581 of the 599 stops of one month. A wider allowlist could have affected only the other 18,
  because a hook's `ask` has priority over the rules. `/tmp` is a symlink, so a working directory
  written as `/tmp` does not cover the scratchpad under `/private/tmp`. `user_permanent` in a
  transcript is not a stop.

  Open it before you widen `permissions.allow` to reduce prompts, before you loosen or tighten
  either hook, or to repeat the count.
- **`include:` and a drift check**
  (`2026-11-29-include-drops-a-port-and-fuses-a-colliding-service.md`) — from Compose v5.0.0,
  `ports: !reset []` in the including file removes the published ports of an included service. When
  two included files declare the same service, Compose merges them without a warning: `db`, `redis`
  and `mailpit` collide. Only `extends:` can rename. `config --hash` ignores `build`.

  Open it before you reconsider `include:` for `compose.apps.yaml`, before you build the drift
  check, or before you move the Compose pin in `.github/workflows/ci.yaml`.
- **What a Brokered App receives about an address**
  (`2026-11-30-what-a-brokered-app-receives-about-an-address.md`) — no authentication flow emits
  `email_verified: false`. Only the **refresh grant** does, and `issue #255` closed that case by
  ending the session. So a check in the application at sign-in covers a case that no flow can
  produce. ADR-0004 states the rule.

  Open the note before anything reads `email_verified` on each request, or before you trust a write
  that bypasses Keycloak.
- **The Observatorio's branch and its two costs**
  (`2026-12-01-the-observatorio-runs-spanish-platform-and-commits-no-migrations.md`) — the deployed
  branch is **`spanish-platform`**, and `federation` is created from its tip. The application is
  also an OpenID provider, and R6 in `docs/migration/observatorio.md` removes that. `issue #243`
  settled two costs. First, the branch committed no migration files, so a clean checkout created no
  table. They are now committed there, copied from the deployed checkout. Second,
  `social-auth-core==4.5.4` sends no PKCE, and the realm requires it. A subclass over the mixin that
  `4.5.4` already ships adds it, and the pin does not change.

  Open it before you work on that integration, its `federation` branch or its migration files, or to
  estimate the cost of any `python-social-auth` application with this Broker.
- **The cache `openred-web`'s install deletes**
  (`2026-12-02-the-cache-openred-webs-install-deletes.md`) — only an `npm ci` that somebody runs by
  hand against a running container fails with `ENOTEMPTY`, and a restart always repairs it. The
  install at container start does not race the dev server. Moving the cache with `CACHE_DIR` makes
  the problem smaller and does not fix it, so `issue #267` decided against it.

  Open it before you run a create-react-app dev server in a container, before you move its cache, or
  before you measure this race again. The note names three mistakes that gave wrong results which
  looked correct.
- **What the alternatives to the duplicated compose file cost**
  (`2026-12-02-neither-alternative-needs-an-upstream-pull-request.md`) — to include the
  applications' own compose files, we need **no** pull request in a repository that we do not own.
  `include[].path` takes a list of files that override the first, and `services.<name>: !reset null`
  deletes a service. `include:` cannot rename, and no namespace feature is coming. `extends:` costs
  about six lines for each service, and it fails on a required `${X:?}` anywhere in the referenced
  file. No maintained diff tool exists for a drift check.

  Open it before you choose between `include:`, `extends:` and the duplication for
  `compose.apps.yaml`, or before you edit the candidate list of `issue #98`.
- **What the end-to-end tests cost a CI run** (`2026-12-01-what-the-e2e-tests-cost-a-ci-run.md`) — a
  hosted `ubuntu-latest` runner has enough memory and disk for the whole composition, so a run on
  every pull request costs only wall time. The next note replaces its timings.

  Open it before you make `e2e-tests` required or add a Brokered App.
- **What the end-to-end tests cost with a cache**
  (`2026-12-14-what-the-e2e-tests-cost-with-a-cache.md`) — a run takes about 3 minutes when the
  image builds are in GitHub's cache, and 4¼ to 5½ minutes without the cache. The first run of a
  pull request reads `main`'s cache and writes no image layers.

  Open it before you change what `e2e-tests` builds or caches, or when a run takes longer or the
  cache grows.
- **`resetFlow()` onto a freed address**
  (`2026-12-02-resetflow-restarts-the-first-broker-login-flow-onto-a-freed-address.md`) — from the
  join path, `context.resetFlow()` restarts the **same** first broker login flow in the same
  request, and the restarted run no longer sees the freed address. But it clears every auth note and
  the brokered context, so the plain call ends on an error page that does not show the real cause.
  Use `resetFlow(Runnable)`, and save the serialized context again in that listener. Nobody gets a
  mail. `broker/verified-email/FreeAnUnaffirmedAddress.java` does this.

  Open it before you change that file, or before anything else inside a first broker login flow
  restarts it.
- **A Flutter lock names its SDK** (`2026-12-02-a-flutter-lock-names-its-sdk.md`) — Geonity's mobile
  client builds with **Flutter 3.38.x**, and only the lockfile shows this. Any other SDK fails to
  build or rewrites the six packages that the SDK pins. That change belongs to the application
  (`docs/agents/external-repos.md`, "Pins").

  Open it before you run `pub get` or build a Flutter Brokered App, or when a `pubspec.lock` diff is
  larger than your change.
- **A phone reaching the composition** (`2026-12-03-the-composition-from-a-physical-phone.md`) — the
  phone needs an API address under `localtest.me`, because Android resolves nothing under
  `.localhost`. It also needs `adb reverse` for 8080 and 8443, and the proxy's certificate authority
  installed *and* accepted by the application. What blocked the sign-in was in the application:
  `android:taskAffinity=""`, the default of Flutter's template, makes AppAuth drop the authorization
  code. In a mobile integration, most of the time goes to the client's manifest.

  Open it before you put a mobile Brokered App on a device, or when a shell override of a declared
  address seems to have no effect.
- **A semantic conflict past green checks** (`2026-12-03-a-semantic-conflict-past-green-checks.md`)
  — `main` went red although every required check was green, because the conflict existed only in
  the merge of two pull requests. `strict_required_status_checks_policy` detects it, and that merge
  bypassed it. A local `typecheck` hook or a required `e2e-tests` does not: both are green on both
  branches. `docs/verification.md`, "The gate on `main`", has the decision.

  Open it before you add a hook or a check to catch something that CI already runs.
- **Compiling the Broker's extensions once per push**
  (`2026-12-04-compiling-the-broker-extensions-once-per-push.md`) — `ci.yaml` compiles the
  extensions once, and `tests`, `base` and `e2e-tests` use the same jars, which do not depend on
  `BROKER_MODE`. With the Maven layers in GitHub's cache, unchanged poms make no request to Central.
  To check each dependency against Central is useless, because every version is pinned. The three
  jobs run on `!cancelled()`, because a job that is skipped for a failed `needs:` satisfies a
  required check.

  Open it before you change how the image gets its jars, before you change that cache, or before you
  keep `~/.m2` between runs.
- **Keycloak builds on every start** (`2026-12-04-keycloak-builds-on-every-start.md`) — without
  `--optimized`, `kc.sh start` builds again in every new container, although the image is already
  built. That took almost 3 minutes on the staging host.

  Open it when Keycloak is slow to start, or before you change its start command or a build-time
  option.
- **Oracle-testing ADR-0004's join** (`2026-12-07-oracle-testing-adr-0004s-join.md`) — the oracle
  found no violation that the suite misses, and we did not adopt it. Its code is on
  `spike/issue-407-faster-driver`. One behaviour is undecided: recovery for an unconfirmed
  registration mails a second verification and does not offer a password.

  Open it before you model the join again, or when ADR-0004 or ADR-0005 changes what an arrival or a
  recovery does.
- **Tooling for the staging deploy** (`2026-12-08-deploy-tooling.md`) — the staging deploy uses
  neither Ansible nor Terraform. The host already exists, so Terraform would provision nothing.
  Ansible would give the CI key more access than its forced command allows, and it can print secrets
  into a public log. The note proposes to port `deploy.sh` to TypeScript, with one list of
  applications. `issue #421` rejected that, because each application will deploy itself.

  Open it before you propose a deploy tool, or when somebody designs a production deploy.
- **Post-quantum readiness** (`2026-12-09-post-quantum-readiness.md`) — nothing has to change now in
  the Broker or the applications. Key exchange is the only part exposed to
  harvest-now-decrypt-later. The staging proxy already negotiates `X25519MLKEM768`. Production's TLS
  terminator must negotiate it too, and from 5.0, certbot's Apache options prevent it. No Keycloak
  release signs with ML-DSA, and all five Brokered Apps verify only RS256, so they decide the
  realm's algorithm. The Broker does not need JDK 27, because JDK 25.0.5 and 21.0.14 have the hybrid
  key exchange too. The note corrects six details of `issue #372`.

  Open it before you design production TLS, move the Keycloak pin or its JDK, or change or add a
  realm signing key.
- **Contribution data models** (`2026-12-10-contribution-data-models.md`) — the Catalogue can hold
  records at a level below a Measure, but the core that every contribution shares is small. The rest
  of each application's data stays in that application, behind a link. No application has a licence
  or consent that covers publishing contributions under an identifier shared across applications, so
  that consent text comes before any contract version for this level. No id is a stable external id,
  and a deletion leaves no record. STAplus fits OpenRed and the attribution rule, not the core.

  Open it before you write that contract version, or when the contributions of a sixth application
  would join the Catalogue.
- **What the law asks of a strict sign-in cutover**
  (`2026-12-10-what-the-law-asks-of-a-strict-sign-in-cutover.md`) — this is not legal advice. The
  legal basis of the Broker's terms is a contract, GDPR Art. 6(1)(b), never consent. To recognise
  one person across projects is a separate purpose: it needs its own legal basis and cannot be a
  condition of access. The most likely breach is to keep the account of a person who refuses
  unreachable forever. So such accounts get an end date, and until then their owners keep access,
  export and erasure without signing in. The Cutover also needs a dedicated Art. 13(3) notice in
  advance, almost certainly a DPIA, and an Art. 26 arrangement wherever an application has another
  controller. Geonity's notice names consent as the legal basis of the account, and Geonity has to
  change that openly. The announcement mail is not commercial if it promotes nothing. Only a lawyer
  can answer whether consumer law applies.

  Open it before you write the Cutover announcement, the Broker's terms or a privacy notice, before
  you decide what happens to accounts that are never linked, or when you define the scope of the
  DPIA.
- **Dropping the grant screen** (`2026-12-10-dropping-the-grant-screen-for-first-party-apps.md`) —
  without the screen, a client whose redirect URIs are all `https` pages of the application exposes
  nothing new. If a client registers a custom scheme, an app that impersonates it gets a token
  silently. The spec keeps the screen on every client, and ADR-0022 accepts the impersonation gap.
  Only Keycloak's default Trusted Hosts policy refuses anonymous client registration, and nothing
  declares that policy: `tests/client-registration.test.ts` tests that it stays in place.

  Open it before you exempt a client from the screen, before you add a redirect URI, a public client
  or `offline_access`, or before you open client registration.
- **Where the applications keep roles** (`2026-11-12-where-the-applications-keep-roles.md`) — every
  scope is an object inside one application, and no scope covers two. The staff flag is the only
  role that the five applications share, and it opens different things in each one. No application
  builds its roles on Django groups or model permissions.

  Open it before you add a role or membership claim to the Broker, or when somebody says that a
  scope covers several applications.
- **Statistics and administration panels** (`2026-12-09-statistics-and-administration-panels.md`) —
  a panel for the whole foundation is worth building first in its aggregate shape. Its cost is a
  contract, not computation: no two applications count `participants` the same way. `stats.json` is
  evidence of that, not the shape of the contract. The Person shape waits for the Cutover and for
  the legal basis for the join. A monthly mail is the only third shape worth building. The Broker
  duplicates nearly every identity action in the applications.

  Open it before you write the Catalogue's contract or the ADR that decides where a shared panel
  goes, before you build a view of one Person across applications, or before you close an
  application's identity routes.
- **What else the applications hold** (`2026-12-10-what-else-the-applications-hold.md`) — apart from
  contributions and panels, almost everything stays in its own application. Presence, likes, debates
  and participation are Measures; profile fields belong to a Profile service. The new group is
  shared reference entities. No two applications have the same set, so the Catalogue needs one
  generic record, not one for each type. Hidden and consent mean something different in each
  application.

  Open it before the contract version that adds reference entities, before you estimate the size of
  a Profile service, or when you integrate a sixth application.
- **A browser in a container** (`2026-12-11-a-browser-in-a-container-signs-in.md`) — a Chromium in a
  container signs in to CitSciSort through the Broker, on a Linux runner and on Docker Desktop. So
  we can deliver the Conformance Suite as a runner image. Use `network_mode: host`: then nothing
  changes on the application's side. On a bridge network, a dev server bound to `127.0.0.1` fails
  with `ERR_EMPTY_RESPONSE`.

  Open it when you write the runner's compose file, or for the alternatives where host networking is
  not available.
- **Assertions per test** (`2026-12-14-assertions-per-test.md`) — every test of ours with more than
  five assertions checked more than one behaviour. `scripts/check-test-assertions.py` holds the
  limit.

  Open it before you change the limit, or when the hook blocks a test that is worse when split.
- **Reaching production around the Cutover**
  (`2026-12-16-reaching-production-around-the-cutover.md`) — production runs each application's
  `main`, so the code that the Cutover needs must get there before that day (ADR-0027, ADR-0034).
  Nobody can force an installed mobile build to update or tell it to stop, and its stored token
  stays after an update. Store review takes one to seven days. The real lead time is how long
  installed builds take to update, and only the store accounts measure that.

  Open it before you plan a production deploy, a mobile release, or what an installed build shows at
  the Cutover.
- **What the comments carry** (`2026-12-15-what-the-comments-in-this-repository-carry.md`) — a third
  of the lines in our code were comments, and about half of the sampled lines were worth keeping.
  The largest waste is a comment that restates an ADR, a note or another file, not a comment that
  restates its code.

  Open it before you change a figure in `scripts/comment-ratchet.json`, before you change the
  comment rule in `AGENTS.md`, or before you cut the comments of an area: the note names two
  decisions that were written only in a comment.
- **A blind test of the Plain English rules**
  (`2026-12-17-a-blind-test-of-the-plain-english-rules.md`) — the current rules make a passage
  easier to read than the original. No change to the rules that we tested gave a gain that held on
  new passages. The meaning check of the eval is reliable. Its total number of rereads is not a
  measure.

  Open it before you change the Plain English rules, or before you trust a number from
  `.claude/workflows/plain-english-eval.js`.
- **Maven's retries against Central** (`2026-12-21-maven-retries-against-central.md`) — Maven 3.10
  brings Resolver 2, which reads the retry settings only under `aether.transport.http.` and ignores
  `aether.connector.http.` without a warning. `dependency:go-offline`, a shared cache mount and a
  higher retry count do not help.

  Open it before you change `MAVEN_RETRY` in `broker/Dockerfile` or its Maven image, or when a build
  fails on a 429 from Central.
- **A Go example adopts the Conformance Suite**
  (`2026-12-27-a-go-example-adopts-the-conformance-suite.md`) —
  `Ibercivis/citsci-federation-example`, a Go server, passes the suite through
  `candidate-confidential`. We accepted four points of friction, and the note says what would reopen
  each one.

  Open it before you change what the Action gives an application, or when a second outside candidate
  meets a problem with the switch, the descriptor, the host network or the local recipe.
- **What an installed OpenRed build shows** (`2026-12-28-what-an-installed-openred-build-shows.md`)
  — this is for a build whose token the server refuses. With the switch closed, 1.0.1+3 asks the
  person to sign in, and 1.0.0+1 says "Server down". 1.0.0+1 shows the update notice only when the
  person syncs a track or signs in. With the switch open, both say "Server down", and
  `Ibercivis/OpenRed` PR #37 corrects this for 1.0.1+3 only. 1.0.1+3 and the code of the R6 release
  have no button to sync a track.

  Open it before you change what the API answers to a build older than R6, or when somebody reports
  "Server down" in the OpenRed app.
