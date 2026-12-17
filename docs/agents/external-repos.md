# External repositories: the `federation` branch

Scope: every repository that is **not this one** — the Ibercivis application repositories that become
Brokered Apps, and anything else whose code this project has to change. Work inside
`citsci-federation` itself is unaffected.

## The rule

**Never commit to `main` or `master` in an external repository — and never commit to `federation`
either.** All of our work lives on a branch named exactly `federation` — no prefix, no suffix, one per
repository. `federation` is our main branch in that repository, and it is treated like one:

- It is created from the **latest commit of `main`**, and refreshed from there. One repository
  deviates; see **Where `federation` is cut from** below.
- **Nothing lands on it except through a reviewed pull request.** Changes are written on a topic
  branch cut from `federation` and reach `federation` by a PR with `--base federation`. A commit
  made directly on `federation` is a commit nobody read.
- Pull requests target `federation`. Two kinds go to `main`, both below: `federation` itself, once
  its integration is ready, and a defect in `main`.
- The composition deploys from `federation`. The application's own deployment keeps following
  `main`, which receives `federation` at the integration release (ADR-0033).
- The application's **container recipe** lives here too — a Dockerfile and the environment it
  needs. The Brokered Composition runs it (ADR-0009); outside the composition, the application's local
  environment and staging do (ADR-0026). It reaches `main` with the rest of `federation`.
- **A front end that builds to static files gets no container recipe here.** None of them runs in
  Docker on its own side, so a Dockerfile would be a file only our staging reads. Staging builds
  every one with `deploy/static-front-end.Dockerfile` (ADR-0026).
- The repository's default branch stays as it is. We don't change it, and we don't ask for it.

If `federation` already exists in a repository, use it rather than recreating it. Refreshing it from
`main` is a deliberate act: take `main`'s latest commit, and say in the pull request that you did it.

## A pull request against `main`

**`main` is what production follows, and a change we put on it is not ours to take back.** Two
kinds of pull request go there, and nothing else does.

**`federation` itself, at the integration release** (ADR-0033). The rules:
- It is one pull request, weeks before the Cutover, with the switch open.
- Its body says, in the application's words, what changes for whoever runs production: nothing a
  visitor sees, and what the switch does on the day.
- After it, a later change reaches `main` the same way, as a pull request from `federation`.
- The few routes a mobile release needs in production before it is published go ahead of it in a
  small pull request of their own (ADR-0034).

**A defect in `main` itself.** Otherwise the default is never, and it is there for safety.

What lifts it: **a clear defect in `main` itself** — the application broken on its own
terms, by the standard of whoever maintains it, whether or not we ever touched it. Not our own work
with a good reason behind it, and not an improvement we would like the application to have. A defect we are
unsure of waits.

The pull request **says what the defect is and argues for itself**, in the application's own words
(below). One that does not is the rule being broken rather than applied. Merging it is still a human
reading the diff (ADR-0014).

Two have gone through. [OpenRed#3](https://github.com/Ibercivis/OpenRed/pull/3) fixed a CI workflow
that failed on Python versions the runners no longer offer, and two dependencies missing from
`requirements.txt` without which a fresh clone does not start — both states of `main` that were not
our doing, though re-pointing `main` is what made the first one visible.
[OpenRed#4](https://github.com/Ibercivis/OpenRed/pull/4) added a compose file for running the suite
locally, which is **no defect at all** and would not have opened the door by itself. Convenience
travels well beside a real fix; that is the thing to watch for.

**A question in the body is not a gate.** `OpenRed#3` put three judgement calls to the owner and
merged with no reply, so all three stand as it proposed them. A pull request against `main` is
merged like any other. An answer that matters is obtained before the merge — the body is where it
gets recorded, not where it gets asked.

## Reversibility is the line

These applications are in production and are not ours. Every change we make to one is held to a
single standard: **it is one revert away from gone.** That is what the `federation` branch buys, and
these are the acts that spend it.

- **Never force-push, rebase or reset a branch of theirs.** `federation` included, once anybody else
  has pulled it. Their history is not ours to rewrite, and a rewrite is the one thing a revert
  cannot undo.
- **Never let a write end the only copy of something.** Before committing something that exists in
  one place, copy it out and verify the copy. `issue #243`'s 373 migration files were taken off the
  server and checked by sha256, all 373, before one of them was committed — because a deploy pull
  overwrites an *ignored* file silently, so a commit that differed by a byte would have destroyed
  the only record of the history that production's `django_migrations` holds.
- **A human merges**, there as here (ADR-0014). Green checks are the precondition, never the
  verdict.
- **A write to a production database stays under CLAUDE.md's rule**: the user authorises each one,
  in the turn, in so many words. Nothing about working in an application's repository reaches its
  data.
- **A pull request against the branch production follows argues for itself**: it is the integration
  release, or it fixes a defect, per the section above.

The maintainer of these applications has given this project standing trust with their repositories.
What that trust asks of us is not a smaller change set but a better record: the pull request body
says what we did and why, in time for whoever merges to disagree with it. A question they have to
answer before we can start is a worse way to use the same trust — `OpenRed#3` merged with three
judgement calls unanswered, and recording them was what made that safe.

## Vocabulary: the application's words, never ours

**Everything we add to an external repository is named and explained in that application's own
terms.** The words this project runs on — Broker, Brokered App, Person, Brokered Composition,
ADR-0009 — are
defined in `citsci-federation` and resolve nowhere else. To the people who maintain the application
they name nothing, and a name that explains nothing misleads instead: `requirements-pilot.txt` was
the local container's dependency list, so it was jargon *and* wrong about what the file was. That
is what [OpenRed#1](https://github.com/Ibercivis/OpenRed/pull/1#discussion_r4548674206) was asked
to change, and the reviewer was right on both counts.

Where one of our terms would go, write the everyday word for what it means there: *the person
signing in*, not *the Person*; *a confirmed email*, not *a Verified Email*. A relative clause built
to avoid the term is still jargon. The plain-English rule in `CLAUDE.md` covers the rest.

The defaults cover almost everything:

- the local environment and its files — `local`, `local_dev/`, `LOCAL-DEV.md`
- what exists only because of the Broker — `federation`

Where our context is genuinely needed — usually *why a file exists at all* — it goes **once**, in
prose, in `LOCAL-DEV.md` or in the pull request body, with a link to the document that defines the
term. Never in a filename, never repeated comment by comment. Someone who does not follow that link
still has to understand what the file does.

This binds the pull request body and the replies to review comments exactly as it binds the code.

Before you open a pull request here or rewrite its body, give the body to a fresh subagent with this
prompt: "You are a Spanish developer with intermediate English. Mark every sentence you had to read
twice, and say why." Rewrite what it marks. The agent that wrote the text cannot judge it, because it
already knows what each sentence means.

## Comments keep the language they were written in

**A comment already in the file stays as it is**, Spanish included, and so does a string the
application prints. This repository translates the Spanish it finds in a file it is already editing
(ADR-0008); that rule stops at this repository's edge. A comment **we** add is English, like the
rest of an integration — but a string the application will show somebody is in the language the
application speaks to them in, which is not a comment and not ours to choose.

Translating costs the maintainer a review of a diff that changes nothing a reader of the code can
act on, and that cost is the third criterion in
[`brokered-app-integration.md`](brokered-app-integration.md). On
[OpenRed#6](https://github.com/Ibercivis/OpenRed/pull/6) it reached the comments of four modules
the branch had to touch anyway. The maintainer raised it twice — the churn, and separately the two
`print()` strings it rewrote — and the translations were
[reverted](https://github.com/Ibercivis/OpenRed/pull/6#issuecomment-7308861360).

A maintainer asking for English in their own files lifts this. It is their call, in their
repository.

## Our issues close by hand

A pull request in an application repository says what becomes of the issue of ours it serves, in
GitHub's cross-repository spelling, in its body:

    Closes Ibercivis/citsci-federation#62     the pull request finishes the issue
    Part of Ibercivis/citsci-federation#62    it advances the issue, which stays open

An integration ticket here is wider than one pull request there — `Part of` is the usual answer, and
the acceptance criteria say which it is. Pick the true one, as in this repository.

**Neither line closes anything, `Closes` included.** A closing keyword is read only when the pull
request targets its own repository's default branch, and ours target `federation`: the keyword is
ignored, no link is made, and the merge leaves the issue open. The branch is what disqualifies it,
and the branch is not for trading — `main` is what production follows.

The line earns its place as a mention. The bare `Ibercivis/citsci-federation#62` registers a
cross-reference on that issue's timeline, so the issue shows which external pull request answers it
without anybody linking them by hand. **Whoever merges closes the issue**, in the pass they already
read the diff in (ADR-0014).

Two things would automate it: a token with write access to this tracker, held in a repository that
is not ours, or a scheduled job here that closes an issue once a cross-referenced pull request has
merged. The second, if the volume ever argues for it.

## Where `federation` is cut from

`main`'s latest commit, in every repository but one. OpenRed had the other exception until
12 November 2026, and the paragraph below is why that one went away rather than being granted.

### The Observatorio is cut from `spanish-platform`

`Ibercivis/refactored_platform` serves ciencia-ciudadana.es from **`spanish-platform`**, and its
`main` is not a stale trunk that could be re-pointed the way OpenRed's was: `main` is a **second
live deployment** (EU/ECSA) with 409 commits of its own. Re-pointing it would relabel a running
service as something it is not. So `federation` is cut from `spanish-platform`, and the two
deployments stay on their own lines — including their migration histories, which differ, and their
`.gitignore`, which differs because of it.

The evidence is in
[`docs/notes/2026-12-01-the-observatorio-runs-spanish-platform-and-commits-no-migrations.md`](../notes/2026-12-01-the-observatorio-runs-spanish-platform-and-commits-no-migrations.md):
five independent sources for the branch, the cleanest being an OpenAPI document the live site serves
whose title exists nowhere on `main`.

Cutting from a branch written **on the server** needs one reading the other repositories do not.
That checkout commits locally and pushes afterwards, so its tip can lag what runs: on 1 December
2026 the deployed `HEAD` was a commit GitHub answered `422` for. Compare `HEAD` with the branch tip
before cutting, and if they differ, the gap is the maintainer's to push — not ours to close.

### OpenRed's `main` was re-pointed, once

Until 12 November 2026 `Ibercivis/OpenRed` deployed the branch `feature/weather-cache-and-stats`,
while `main` had stood still since July 2025 — it predated a model rewrite, holding neither the data
model nor the sign-in path the integration changes, so a `federation` cut from it would have
described a different application with nothing to integrate. We moved `main` to that deployed
commit, so the default branch, the CI workflow and the documented update procedure now all describe
the application that actually runs, and `federation` is cut from `main`'s latest commit like
everywhere else. The deployed tree did not change by a byte; `main` was relabelled, not rebuilt.

This was a one-off on the application's own line of development, **not** a commit of our work onto
`main`, and it is not a precedent. Nor is it the exception above: that one is a pull request, and
this was not. The two commits the old `main` carried are preserved on
`legacy-main-user-groups-heatmap` and left to the application owner to accept or close in
[OpenRed#2](https://github.com/Ibercivis/OpenRed/pull/2).

The measurements that argued for the move are in
[`docs/notes/openred-live-branch.md`](../notes/openred-live-branch.md), which was written **before**
it and whose verdict the move overtook. Read it for the evidence, not for the recommendation.

## CI runs on `federation` only if somebody puts it there

An application's workflow is filtered to its own default branch, so a pull request into
`federation` reports **no checks at all** and the suite runs only where somebody runs it by hand.
`federation` goes in both filters — `on.push.branches` and `on.pull_request.branches` — the first
time we touch a repository that has one. `Ibercivis/OpenRed#6` merged without it: the branch added
a dependency to the list the workflow installs from, and nothing but a laptop ever installed it.

**The filter takes effect on the pull request that adds it.** For a `pull_request` event GitHub
reads the workflow from the merge of head and base, and matches `branches:` against the base, so
there is no lead-in pull request to spend. Measured on
[OpenRed#7](https://github.com/Ibercivis/OpenRed/pull/7); it could as easily have been read from
the base branch alone, which is why it was measured rather than assumed.

**A workflow that has never run is a bigger job than the filter**, and the filter on its own makes
that repository worse: every pull request of ours turns red on a cause that is not ours.
`gdalface`'s died in "Set up job" on an `actions/cache` version GitHub has closed down, and getting
to green took six repairs to the workflow and one to the application, each found by the run before
it ([gdalface#43](https://github.com/Ibercivis/gdalface/pull/43)) — so budget the iterations, not
the fix. Finish it in the same pull request, and say in that application's `LOCAL-DEV.md` what the
suite needs that a laptop was giving it for free. A check nobody expects to be green is a check
nobody reads, which is worse than the silence it replaced.

## Commands

```bash
git fetch origin

# First time in a repository
git switch -c federation origin/main
git push -u origin federation

# Every change after that
git switch federation && git pull --ff-only
git switch -c <topic>            # topic branches come off federation
# ... commit on <topic> ...
git push -u origin <topic>
gh pr create --base federation   # never --base main
```

## Transition: a `federation` that was committed to directly

Until 11 November 2026 we committed straight onto `federation`. Moving such a repository to
the reviewed shape loses nothing, because the commits are on the topic branch before `federation`
moves anywhere:

```bash
git fetch origin
git status --porcelain           # must be empty before going further
git branch <topic> federation    # the work, kept
git switch federation
git reset --hard origin/main     # federation becomes main's latest commit
git rebase federation <topic>    # only if main moved on; stop and report conflicts, don't force them
```

Then push both and open the pull request, whose body says that `federation` was refreshed from
`main`'s latest commit as part of the move.

`git reset --hard` is only safe here because `<topic>` already points at the commits and the working
tree is clean. Check both, and check that **no other session is working in that clone** — a reset
moves `HEAD` out from under anyone who is on `federation`.

## Before the first commit

- `git branch --show-current` prints a **topic branch** — never `federation`, never `main`.
- `gh pr create` carries `--base federation`.
- The body carries `Closes Ibercivis/citsci-federation#<n>`, or `Part of` it, when an issue of ours
  is served by this change. Nothing acts on it; see **Our issues close by hand**.
- `scripts/check-foreign-vocabulary.sh`, from this repository, run in the external clone, prints
  nothing — or every line it printed has been read and kept deliberately. Give it the pull request
  body as well, before `gh pr create` writes it.
- `scripts/check-repeated-prose.sh`, the same way, for the **Vocabulary** rule above: our context
  goes once, and this prints the paragraphs that went twice. Same contract — nothing, or every pair
  read and kept. It reads the diff alone unless given more; `--help` says how.
  `docs/notes/2026-11-20-repeated-prose.md` says what it can and cannot see.
- No hunk in the diff translates a comment that was already in the file. See **Comments keep the
  language they were written in**.
- The application's CI workflow, where it has one, names `federation` in both branch filters. See
  **CI runs on `federation` only if somebody puts it there**.
- `git log --oneline origin/main..<topic>` shows only our work, so the branch is still a
  descendant of `main` and nothing unrelated rode in.

## Why

The applications are in production and are not ours. A branch that is ours by convention keeps the
integration reviewable and reversible: the change set for each application is exactly
`origin/main..federation`, a deploy is a branch name, and withdrawing the integration costs deleting
a branch rather than reverting commits in someone else's main line. Review before `federation`
rather than after keeps that change set something we have each read.
