# Each mobile Brokered App ships one release before the Cutover, and its server says which ways in it shows

**What it carries.** Geonity and OpenRed each publish one release before the Cutover, as early as
it can be built and approved, and before the team leaves on 2027-01-15. It does three things:
- It sends a header naming the app and its version on every request. At launch it asks the server
  for a minimum version, and below it shows a message to update and stops.
  - The header is `X-Citsci-App: <app>/<version>+<build>`, the app's `pubspec.yaml` name and version
    as they stand: `X-Citsci-App: geonity/1.4.0+15`. One name for every mobile app, so each server
    reads it the same way.
  - The minimum version compares the build number, the one part that only grows.
  - A server may treat the header's presence as "a phone" without checking its value. A forged
    header earns its sender nothing but treatment as a phone.
- At the sign-in screen it asks the server which ways in are open and shows only those: today's
  until the Cutover, the Broker alone after it. Broker sign-in ships in the release, unused until
  the server reports it.
- It tolerates a server without these routes: the app then behaves as it does today.

The Cutover then needs no store release, because flipping the switch reaches every installed copy
of it. Builds older than it get what the application's record decides (`docs/migration/<app>.md`).

**Why.** Each alternative fails on one of three facts:
- A release that signs in only through the Broker cannot be live before the date without locking
  out whoever installs it early.
- A release that carries both ways in needs a second release after the date, published when the
  team is gone, on store timings nobody here controls.
- No store forces an installed build to update
  (`docs/notes/2026-12-16-reaching-production-around-the-cutover.md`), so whatever is in the build
  people already have is all the day can count on.

The server's answer is the only way the switch reaches an app that is already installed.

**The contract is append-only.** Each application's record writes it down once: the requests this
release sends and the responses it reads.
- After publication, nothing it reads is removed, renamed or given another meaning. Additions are
  free.
- A test in each application's API sends this release's requests and checks the responses, named in
  that application's words. It runs in CI on `federation`, then on `main`.
- An installed build cannot be withdrawn. A server change that breaks it breaks a phone nobody here
  can reach.

**The team signs in before the day** through a hidden gesture that makes the app ask the server for
the Broker. Anybody who finds the gesture meets the Broker's own barrier (ADR-0027).

**What would change our mind:**
- App Review refusing a build whose Broker sign-in waits for the server, or the hidden gesture
  (Apple's guideline 2.3.1 is reported to forbid "hidden, dormant, or undocumented features").
  Both go in the review notes. If refused, iOS ships without them and needs a second release.
- Apple asking for Sign in with Apple because the Broker offers Google (guideline 4.8, reported).
- A store timeline that puts this release after the date anyway.

## Considered Options

- **A release that signs in only through the Broker, published before the date** (issues #469 and
  #470 as first written). Rejected: it locks out early installers until the Broker opens.
- **A forced-update library alone.** Rejected as the answer: it reaches only builds that already
  carry it. The minimum-version check above is the same idea, under the application's control.
