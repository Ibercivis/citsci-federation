# Each mobile Brokered App ships one release before the Cutover, and its server says which ways in it shows

Geonity and OpenRed each publish one release before the Cutover, and before the team leaves on
2027-01-15. At the sign-in screen, the app asks its server which ways in are open and shows only
those: today's ways in until the Cutover, and only the Broker after it. No store forces an installed
build to update (`docs/notes/2026-12-16-reaching-production-around-the-cutover.md`), so on the day we
can count only on the builds that people already have. The answer of the server is the only way to
change them, and with it the Cutover needs no store release. For the same reason the contract between
the release and its server only grows: after publication, we never remove or rename anything that the
release reads, and we never change its meaning. `docs/specs/spec-cutover.md`, "The mobile release",
gives the contract. The migration record of each application gives its routes, and what its server
shows to older builds.

Three things would change our mind. First, App Review can refuse a build whose Broker sign-in waits
for the server, or the hidden gesture with which the team signs in before the day. Apple's guideline
2.3.1 is reported to forbid "hidden, dormant, or undocumented features". Then iOS ships without them
and needs a second release, which also reopens ADR-0022. Second, Apple can ask for Sign in with Apple,
because the Broker offers Google (guideline 4.8, reported). Third, the stores can approve this release
only after the date.

## Considered Options

- **A release that signs in only through the Broker, published before the date.** Rejected: whoever
  installs it early has no way in until the Broker opens.
- **A release that always shows both kinds of sign-in.** Rejected: it needs a second release after the
  date, when the team is gone and the stores decide the timing.
- **Only a library that forces updates.** Rejected: it reaches only the builds that already include
  it. The minimum version in the contract is the same idea, and we control it.
