# External repositories: the `federation` branch

Scope: this file applies to every repository that is **not this one**. That means the Ibercivis
application repositories that become Brokered Apps, and any other repository whose code this
project has to change. It does not apply to work inside `citsci-federation` itself, except the
section **Pins**, which also covers the Brokered Composition. It does not apply to
`Ibercivis/citsci-federation-example` either: that repository is ours, and its pull requests
target `main`.

## The rule

**Never commit to `main` or `master` in an external repository, and never commit to `federation`
either.** All of our work goes on a branch named exactly `federation`, with no prefix and no suffix.
Each repository has one `federation` branch. `federation` is our main branch in that repository,
and we treat it as a main branch:

- We create it from the **latest commit of `main`**, and we refresh it from the same place. One
  repository is different: see **Where `federation` is created from** below.
- **A change gets into `federation` only through a reviewed pull request.** Write each change on a
  topic branch created from `federation`. Then open a PR with `--base federation` to bring it into
  `federation`. A commit made directly on `federation` is a commit that nobody reviewed.
- Pull requests target `federation`. Two kinds of pull request target `main`, and the next section
  describes both: `federation` itself, when its integration is ready, and a fix for a defect in
  `main`.
- The composition deploys from `federation`. The application's own deployment continues to deploy
  from `main`. At the integration release, `federation` is merged into `main` (ADR-0027).
- The application's **container recipe** is on `federation` too: a Dockerfile and the environment
  that the container needs. The Brokered Composition runs the container recipe (ADR-0009). Outside
  the composition, the application's local environment and staging run it (ADR-0009). The container
  recipe gets into `main` together with the rest of `federation`.
- **A front end that builds to static files gets no container recipe on `federation`.** No such
  front end runs in Docker anywhere on the application's side, so only our staging would read that
  Dockerfile. Staging builds every such front end with `deploy/static-front-end.Dockerfile`, which
  names no application.
- We do not change the repository's default branch, and we do not ask anyone to change it.

If `federation` already exists in a repository, use it. Do not create it again. Refresh it from
`main` only as a deliberate step: take `main`'s latest commit, and say in the pull request that you
did it.

## A pull request against `main`

**Production follows `main`. After we put a change on `main`, it is not our decision to take it
back.** Only two kinds of pull request target `main`. No other pull request does.

**The first kind: `federation` itself, at the integration release** (ADR-0027). The rules:
- It is one pull request. We open it weeks before the Cutover, with the switch open.
- Its body says, in the application's words, what changes for the people who run production:
  nothing that a visitor sees, and what the switch does on the day of the Cutover.
- After this pull request, each later change gets into `main` in the same way: as a pull request
  from `federation`.
- We do not propose to deploy production from `federation`. That changes how every application is
  deployed, and `main` no longer describes production. We also do not make a release branch without
  the container recipe, because it is one more branch to keep up to date. ADR-0027 says what would
  change this.
- We submit a mobile release to the stores only after this pull request is merged and deployed. The
  store reviewers must be able to try the Broker sign-in in production, and `main` has none before
  it. So the routes that the release reads (ADR-0034) go to `main` in this pull request, and never
  earlier in one of their own.

**The second kind: a fix for a defect in `main` itself.** For any other pull request against
`main`, the default answer is never. This default exists for safety.

Only one thing removes the default: **a clear defect in `main` itself**. That means the application
is broken by its own standard, the standard of the people who maintain it. It does not matter
whether we ever changed that code. Our own work does not count, even with a good reason for it. An
improvement that we would like the application to have does not count either. If we are not sure
about a defect, we wait.

The pull request **says what the defect is and gives the reasons for the change**, in the
application's own words (see the Vocabulary section below). A pull request against `main` that does
not do this breaks the rule. A human still reads the diff and merges the pull request.

Two such pull requests have been merged. [OpenRed#3](https://github.com/Ibercivis/OpenRed/pull/3)
fixed two problems. First, a CI workflow failed on Python versions that the runners no longer
offer. Second, `requirements.txt` was missing two dependencies, and without them a fresh clone did
not start. We did not cause either problem in `main`. But the first problem became visible only
because we re-pointed `main`. [OpenRed#4](https://github.com/Ibercivis/OpenRed/pull/4) added a
compose file to run the test suite locally. That is **no defect at all**, and on its own it would
not have been a reason for a pull request against `main`. A convenience change is easy to add next
to a real fix. Watch for that.

**A question in the pull request body does not stop the merge.** `OpenRed#3` asked the owner three
questions that needed the owner's judgement. The pull request was merged with no reply, so all three
decisions stay as the pull request proposed them. A pull request against `main` is merged like any
other pull request. If an answer matters, get it before the merge. The body records the answer. It
is not the place to ask the question.

## Reversibility is the line

These applications are in production, and they are not ours. Every change that we make to one of
them must meet one standard: **a single revert removes it completely.** The `federation` branch
gives us that. The rules below cover the actions that could lose it.

- **Never force-push, rebase or reset a branch of theirs.** This includes `federation`, after
  anybody else has pulled it. It is not our right to rewrite their history, and a rewrite is the one
  change that a revert cannot undo.
- **Never let a write destroy the only copy of something.** Before you commit something that exists
  in only one place, copy it to another place and check the copy. In `issue #243`, we copied 373
  migration files from the server. We checked all 373 by sha256 before we committed any of them.
  The reason: the `git pull` of a deploy overwrites an *ignored* file without any warning. So a
  committed file that differed by one byte would have destroyed the only record of the history that
  production's `django_migrations` table holds.
- **A human merges**, in their repositories as in this one (`AGENTS.md`, "Merging"). Green checks are
  required before a merge, but they never decide the merge.
- **A write to a production database still follows the rule in CLAUDE.md**: the user authorises
  each write, in the same turn, in explicit words. Work in an application's repository gives no
  permission to touch its data.
- **A pull request against the branch that production follows gives its reasons**: it is the
  integration release, or it fixes a defect, as the section above says.

The maintainer of these applications has given this project ongoing trust in their repositories.
That trust does not ask us for a smaller set of changes. It asks us for a better record: the pull
request body says what we did and why, early enough that the person who merges can disagree. A
question that the maintainer must answer before we can start is a worse way to use the same trust.
`OpenRed#3` was merged with three judgement calls unanswered, and that was safe because the body
recorded them.

## Pins

**We do not raise a version that an application pins.** A pin is an exact version in a file. This
rule covers the `federation` branches and the Brokered Composition. There are three kinds of pin,
and the kind says who may change it:

- **Theirs.** These are the application's requirements file, its lockfile, and the tag that its own
  compose file gives a datastore that we also declare. We mirror these pins: we use the same version,
  and we change it only after they change theirs. In `compose.apps.yaml`, each mirrored tag names the
  file it comes from. If the two files disagree, ours is wrong.
- **Ours, but the application limits it.** This is the `FROM` of a Dockerfile that we wrote on
  `federation`. The reason for the version is beside each `FROM`: read it first. For example,
  Geonity's API needs a Python version that has a wheel for every pin in its requirements.
- **Ours.** These are the proxy, the mail catcher, the Broker's PostgreSQL, and any version that the
  application does not pin. We keep them current. If the application pins one later, it becomes
  theirs.

The kind depends on whose service it is, not on who else pins the same image. For example, the
applications pin `axllent/mailpit` too, but the mail catcher of the composition is ours.

**There is one exception: a pin that the integration needs to be correct.** LostAtNight's
`django-allauth` moved to 65.15.0, because from that version the library validates the ID token. The
exception applies only if the application still works after the change. Run its test suite on the new
version before you propose it. On OpenRed (`issue #30`), the same change stopped the confirmation
mail of its registration API, so the pin stayed and our code does the check. Give the reasons in the
commit, in the application's words. Write the version that production still runs in
`docs/migration/<app>.md`.

- **A warning from a scanner or a bot about a mirrored pin is not fixed here.** If it shows a real
  weakness in the application, follow `docs/agents/security-findings.md`.
- **A new major version of a mirrored datastore needs an empty volume**, so run `pnpm apps:reset` with
  it. `docs/notes/2026-11-21-postgis-18-needs-a-wiped-volume.md` has the evidence.
- **Geonity's two Vite dev servers do not install its lockfile.** `compose.apps.yaml` gives the
  reason beside them.

We do not raise every pin just because the composition runs on laptops: the composition would then
test versions that no application runs. If the composition ever runs in production, decide this rule
again, because production also needs current versions.

## Vocabulary: the application's words, never ours

**We name and explain everything we add to an external repository in that application's own
words.** This project uses its own words: Broker, Brokered App, Person, Brokered Composition,
ADR-0009. They are defined in `citsci-federation`, and they mean nothing anywhere else. To the
people who maintain the application, these words name nothing. A name that explains nothing also
misleads. For example, `requirements-pilot.txt` was the dependency list of the local container. So
the name was jargon, *and* it was wrong about what the file was. The reviewer of
[OpenRed#1](https://github.com/Ibercivis/OpenRed/pull/1#discussion_r4548674206) asked us to change
it, and the reviewer was right on both points.

Where you would use one of our terms, write the everyday word for what it means in that place:
*the person signing in*, not *the Person*; *a confirmed email*, not *a Verified Email*. A relative
clause written to avoid the term is still jargon. The plain-English rule in `CLAUDE.md` covers
everything else.

The default names below cover almost every case:

- for the local environment and its files: `local`, `local_dev/`, `LOCAL-DEV.md`
- for something that exists only because of the Broker: `federation`

Sometimes a reader really needs our context, usually to know *why a file exists at all*. Then write
that context **once**, in prose, in `LOCAL-DEV.md` or in the pull request body, with a link to the
document that defines the term. Never put it in a filename, and never repeat it in comment after
comment. A reader who does not follow that link must still be able to understand what the file does.

This rule applies to the pull request body and to the replies to review comments exactly as it
applies to the code.

Before you open a pull request in an external repository, or rewrite its body, give the body to a
fresh subagent with this prompt: "You are a Spanish developer with intermediate English. Mark every
sentence you had to read twice, and say why." Rewrite what the subagent marks. The agent that wrote
the text cannot judge it, because that agent already knows what each sentence means.

**One exception: the switch for the Cutover.** Its setting has the same name in every
application, because the operator changes it in every application on the same day. The name is
in `docs/specs/spec-cutover.md`, under "The closure is a switch". Do not invent another name for
it, do not rename it into an application's words, and do not add a second setting beside it.

## Comments keep the language they were written in

**A comment already in the file stays as it is**, even a Spanish one. A string that the application
prints also stays as it is. In this repository, we translate the Spanish that we find in a file we
are already editing (`AGENTS.md`, "Language"). That rule applies only inside this repository. A
comment that **we** add is in English, like the rest of an integration. But a string that the application will show to
a person is in the language that the application uses with that person. That string is not a
comment, and its language is not ours to choose.

A translation makes the maintainer review a diff that changes nothing a reader of the code can act
on. That cost is the third criterion in
[`brokered-app-integration.md`](brokered-app-integration.md). On
[OpenRed#6](https://github.com/Ibercivis/OpenRed/pull/6), we translated the comments of four modules
that the branch had to change anyway. The maintainer objected twice: once to the number of changed
lines, and once to the two `print()` strings that the translation rewrote. The translations were
[reverted](https://github.com/Ibercivis/OpenRed/pull/6#issuecomment-7308861360).

If a maintainer asks for English in their own files, this rule no longer applies. That is their
decision, in their repository.

## One behaviour per test

**A test we write asserts at most five times.** A test with more assertions checks several
behaviours at once. It stops at the first failed assertion and reports nothing about the others,
and its name has to describe all of them. A reviewer found a test of ours with thirteen assertions
in [citscisort#8](https://github.com/Ibercivis/citscisort/pull/8#discussion_r4910735746).

- Split the test by behaviour: one test for each behaviour, named for what it shows. If a test name
  contains `or`, write two tests.
- When several fields make one fact, assert on them once: compare a dict or a tuple. Then the
  failure shows every field.
- When the same assertions always appear together, put them in a helper such as
  `assert_refused()`. A call to the helper counts as one assertion.

After each edit, the hook `scripts/hooks/cap-test-assertions.sh` runs
`scripts/check-test-assertions.py` on the edited file. The script counts only the tests that the
branch changes, so it ignores the long tests of the application. It reads only Python. The reason
for the number five is in `docs/notes/2026-12-14-assertions-per-test.md`.

## Our issues close by hand

When a pull request in an application repository serves one of our issues, its body says what
happens to that issue. The body uses GitHub's cross-repository format:

    Closes Ibercivis/citsci-federation#62     the pull request finishes the issue
    Part of Ibercivis/citsci-federation#62    it advances the issue, which stays open

An integration issue in this repository covers more than one pull request in the application
repository, so `Part of` is usually the correct line. The acceptance criteria of the issue tell you
which line is correct. Choose the true one, as you do in this repository.

**Neither line closes the issue, not even `Closes`.** GitHub reads a closing keyword only when the
pull request targets the default branch of its own repository. Our pull requests target
`federation`, so GitHub ignores the keyword and makes no closing link. The issue stays open after
the merge. The target branch is the reason, and we do not change the target branch to fix this:
production follows `main`.

The line is still useful as a mention. The reference `Ibercivis/citsci-federation#62` on its own
adds a cross-reference to the timeline of that issue. So the issue shows which external pull request
answers it, and nobody has to link them by hand. **The person who merges the pull request closes the
issue**, in the same pass in which they read the diff.

Two things could automate this. One is a token with write access to this issue tracker, stored in a
repository that is not ours. The other is a scheduled job in this repository that closes an issue
after a cross-referenced pull request is merged. If the number of issues ever makes automation worth
it, choose the second.

## Where `federation` is created from

In every repository but one, we create `federation` from `main`'s latest commit. OpenRed was also
an exception until 12 November 2026. The OpenRed section below explains why that exception ended
instead of being granted.

### The Observatorio's `federation` is created from `spanish-platform`

`Ibercivis/refactored_platform` serves ciencia-ciudadana.es from the branch **`spanish-platform`**.
Its `main` is not an old, unused branch that we could re-point as we did with OpenRed's `main`.
`main` is a **second live deployment** (EU/ECSA), with 409 commits of its own. If we re-pointed it,
a running service would get a label that is wrong. So we create `federation` from
`spanish-platform`, and the two deployments stay on separate branches. Their migration histories
stay separate too, because they differ, and so do their `.gitignore` files, which differ because of
the migration histories.

The evidence is in
[`docs/notes/2026-12-01-the-observatorio-runs-spanish-platform-and-commits-no-migrations.md`](../notes/2026-12-01-the-observatorio-runs-spanish-platform-and-commits-no-migrations.md).
It gives five independent sources that show which branch runs. The clearest source is an OpenAPI
document that the live site serves: its title does not exist anywhere on `main`.

People commit to `spanish-platform` **on the server**. To create `federation` from a branch like
this, you must do one check that the other repositories do not need. The checkout on the server
commits locally and pushes later, so the branch tip on GitHub can be behind the code that runs. On 1
December 2026, the deployed `HEAD` was a commit for which GitHub answered `422`. Before you create
`federation`, compare `HEAD` on the server with the branch tip. If they differ, pushing the missing
commits is the maintainer's job, not ours.

### OpenRed's `main` was re-pointed, once

Until 12 November 2026, `Ibercivis/OpenRed` deployed the branch `feature/weather-cache-and-stats`.
Nobody had changed `main` since July 2025. `main` was older than a rewrite of the models. It had
neither the data model nor the sign-in path that the integration changes. So a `federation` created
from it would have described a different application, with nothing to integrate. We moved `main` to
the deployed commit. Now the default branch, the CI workflow and the documented update procedure
all describe the application that actually runs. And we create `federation` from `main`'s latest
commit, as in every other repository. The deployed files did not change by one byte: we changed the
commit that the name `main` points to, and we did not rebuild anything.

This was a one-time change on the application's own line of development. It was **not** a commit of
our work onto `main`, and it is not a precedent. It is also not the defect exception in **A pull
request against `main`**: that exception is a pull request, and this move was not. The old `main`
had two commits. They are kept on the branch `legacy-main-user-groups-heatmap`. The application
owner decides whether to accept them or close them in
[OpenRed#2](https://github.com/Ibercivis/OpenRed/pull/2).

The measurements that supported the move are in
[`docs/notes/openred-live-branch.md`](../notes/openred-live-branch.md). That note was written
**before** the move, and the move made its verdict obsolete. Read it for the evidence, not for the
recommendation.

## CI runs on `federation` only if somebody puts it there

An application's CI workflow runs only for its own default branch. So a pull request into
`federation` shows **no checks at all**, and the test suite runs only when somebody runs it by hand.
The first time we change a repository that has a workflow, we add `federation` to both branch
filters: `on.push.branches` and `on.pull_request.branches`. `Ibercivis/OpenRed#6` was merged
without this change. That branch added a dependency to the list that the workflow installs from,
and only a laptop ever installed it.

**The filter already works on the pull request that adds it.** For a `pull_request` event, GitHub
reads the workflow from the merge of head and base, and it compares `branches:` with the base. So
you do not need an earlier pull request only to add the filter. We tested this on
[OpenRed#7](https://github.com/Ibercivis/OpenRed/pull/7). Before the test, it was
just as likely that GitHub reads the workflow from the base branch alone. That is why we tested it
and did not assume it.

**A workflow that has never run is more work than the filter.** If you add only the filter, that
repository becomes worse: every pull request of ours fails, for a cause that is not ours. The
workflow of `gdalface` failed in "Set up job", because it used an `actions/cache` version that
GitHub has shut down. To make it pass, we needed six repairs to the workflow and one to the
application. Each run showed the problem that the next repair fixed
([gdalface#43](https://github.com/Ibercivis/gdalface/pull/43)). So plan for many runs, not for one
fix. Finish the workflow in the same pull request. In that application's `LOCAL-DEV.md`, say what
the test suite needs that a laptop was giving it for free. Nobody reads a check that nobody expects
to pass. That is worse than the silence it replaced.

## Commands

```bash
git fetch origin

# First time in a repository
git switch -c federation origin/main
git push -u origin federation

# Every change after that
git switch federation && git pull --ff-only
git switch -c <topic>            # topic branches start from federation
# ... commit on <topic> ...
git push -u origin <topic>
gh pr create --base federation   # never --base main
```

## Transition: a `federation` that was committed to directly

Until 11 November 2026, we committed directly onto `federation`. You can move such a repository to
the reviewed workflow without losing anything, because the commits are on the topic branch before
`federation` moves:

```bash
git fetch origin
git status --porcelain           # must be empty before you continue
git branch <topic> federation    # keeps the work on <topic>
git switch federation
git reset --hard origin/main     # federation now points at main's latest commit
git rebase federation <topic>    # only if main moved on; stop and report conflicts, don't force them
```

Then push both branches and open the pull request. Its body says that `federation` was refreshed
from `main`'s latest commit as part of the move.

`git reset --hard` is safe here only because `<topic>` already points at the commits and the
working tree is clean. Check both of these. Also check that **no other session is working in that
clone**: a reset moves `HEAD` without warning for anyone who is on `federation`.

## Before the first commit

- `git branch --show-current` prints the name of a **topic branch**, never `federation` and never
  `main`.
- `gh pr create` includes `--base federation`.
- When this change serves one of our issues, the body includes
  `Closes Ibercivis/citsci-federation#<n>` or `Part of Ibercivis/citsci-federation#<n>`. Nothing
  acts on this line; see **Our issues close by hand**.
- `scripts/check-foreign-vocabulary.sh`, from this repository, run in the external clone, prints
  nothing. Or you have read every line it printed and decided to keep it. Give it the pull request
  body too, before `gh pr create` publishes the body.
- `scripts/check-repeated-prose.sh`, run in the same way, checks the **Vocabulary** rule above. Our
  context goes in once, and this script prints the paragraphs that appear twice. The same condition
  applies: it prints nothing, or you have read every pair it printed and decided to keep it. It
  reads only the diff unless you give it more; `--help` explains how.
  `docs/notes/2026-11-20-repeated-prose.md` explains what the script can detect and what it cannot.
- `scripts/check-test-assertions.py`, run in the external clone, prints nothing. The hook runs this
  script after each edit. Run it by hand too: it finds a test written before the hook existed, or
  written under Codex, where the hook does not run. See **One behaviour per test**.
- No hunk in the diff translates a comment that was already in the file. See **Comments keep the
  language they were written in**.
- If the application has a CI workflow, the workflow names `federation` in both branch filters. See
  **CI runs on `federation` only if somebody puts it there**.
- `git log --oneline origin/main..<topic>` shows only our work. This shows that the branch still
  descends from `main` and that no unrelated commit came in with it.

## Why

The applications are in production, and they are not ours. One branch in each repository is ours by
convention, and that branch keeps the integration reviewable and reversible. The set of changes for
each application is exactly `origin/main..federation`. A deploy is a branch name. To withdraw the
integration, we delete a branch, and we do not revert commits in another person's main line. We
review each change before it gets into `federation`, not after. So each of us has read every change
in that set.