# Each Brokered App reaches production through its own `main`, weeks before the Cutover

**What we do.** Each Brokered App's `federation` branch is merged into its `main` once, at the
integration release:
- by a pull request its maintainer reviews and merges (ADR-0014);
- deployed to production the way that application deploys today;
- everything on `federation` goes in, container recipe and CI workflows included.

It ships with the switch open, and to the public the application looks and behaves as it does
today: no Broker button, every way in of its own still working. Only the team reaches the Broker
through it (ADR-0027). After the merge we keep working on `federation`, and later changes reach
`main` through the same kind of pull request.

**Why.** Production follows `main`, and the Cutover needs the switch, the revocation step and the
Broker sign-in running there. Shipping that code on the day stacks a code deploy on the closure, and
a failure then has two suspects. Merging weeks earlier proves the large change in production while
nothing depends on it, and leaves the day as configuration only. The mobile releases need the
server's half of their contract in production before they are published (ADR-0034). Those few
routes reach `main` earlier, by small pull requests of their own.

**What it rules out.** It ends the rule that `main` is never touched (ADR-0009). It also rules out
two other paths:
- deploying production from `federation`, which re-points every application's deploy;
- a release branch with the container recipe stripped out, a second branch to keep in step for
  files production never reads.

**What would change our mind:**
- a maintainer who would rather deploy production from `federation`;
- a conflict between `federation` and `main`'s own development that cannot be resolved before the
  date.

## Considered Options

- **Merge on the day of the Cutover.** Rejected: it ships the largest change of the integration in
  the same window as the closure, with no time to see it run.
- **Deploy from `federation` permanently.** Rejected: every application's deploy has to change, and
  `main` stops describing production, which is the one thing a maintainer reads it for.
