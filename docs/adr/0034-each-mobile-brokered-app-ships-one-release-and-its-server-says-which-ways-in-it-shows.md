# Each mobile Brokered App ships one release before the Cutover, and its server says which ways in it shows

Geonity and OpenRed each publish one release before the Cutover, and before the team leaves on
2027-01-15. At the sign-in screen, the app asks its server which ways in are open, and shows only
those: today's ways in until the Cutover, and only the Broker after it. No store forces an installed
build to update, so the answer of the server is the only way to change the builds that people have,
and the Cutover needs no store release.

For the same reason, the contract between the release and its server only grows
(`docs/specs/spec-cutover.md`, "The mobile release").

We would reopen this if App Review refuses the button that waits for the server, or the team's
hidden gesture (guideline 2.3.1, reported). Then iOS ships without them and needs a second release,
which also reopens ADR-0022. We would also reopen it if Apple asks for Sign in with Apple, because
the Broker offers Google (guideline 4.8, reported), or if the stores approve the release only after
the date.

## Considered Options

- **A release that signs in only through the Broker.** Whoever installs it early has no way in until
  the Cutover.
- **A release that always shows both kinds of sign-in.** It needs a second release after the date,
  when the team is gone.
- **Only a library that forces updates.** It reaches only the builds that include it.
