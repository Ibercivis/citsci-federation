# External repositories: the `federation` branch

Scope: every repository that is **not this one** and whose code this project changes. Most of them
are the Ibercivis applications that become Brokered Apps. The section **Pins** also covers the
Brokered Composition. This file does not apply to `Ibercivis/citsci-federation-example`: that
repository is ours, and its pull requests target `main`.

In this file, `main` is the branch that production follows. Two repositories give it another name,
so use that name in every rule and command: `master` in `openred-react`, and `spanish-platform` in
`refactored_platform` (see **Where `federation` is created from**).

## The rule

**Never commit to `main`, and never commit to `federation` either.** Each repository has one branch
named exactly `federation`, and we treat it as our main branch there:

- **A change gets into `federation` only through a reviewed pull request.** Write the change on a
  topic branch created from `federation`, and open the pull request with `--base federation`.
- If `federation` exists, use it. Refresh it from the latest commit of `main` only as a deliberate
  step, and say so in the pull request. To refresh it, create a topic branch from `federation`,
  merge `origin/main` into that topic branch, and open the pull request with `--base federation`.
  The rule "Never merge `main` into it" in `AGENTS.md`, "Merging", is only for the branches of this
  repository.
- The composition deploys from `federation`. The application's own deployment follows `main`.
- The application's **container recipe** is on `federation` too: a Dockerfile and the environment
  that the container needs. The application's local environment and staging run it, and so does the
  Brokered Composition if it includes the application (ADR-0009). It gets into `main` together with
  the rest of `federation`.
- **A front end that builds to static files gets no container recipe.** Only our staging would read
  that Dockerfile. Staging builds these front ends with `deploy/static-front-end.Dockerfile`.
- We do not change the repository's default branch, and we do not ask anyone to change it.

## A pull request against `main`

**Production follows `main`. After we put a change on `main`, it is not our decision to take it
back.** Only two kinds of pull request target `main`.

**The first kind: `federation` itself, at the integration release** (ADR-0027):

- It is one pull request. We open it weeks before the Cutover, with the switch open.
- Its body says, in the application's words, what changes for the people who run production:
  nothing that a visitor sees, and what the switch does on the day of the Cutover.
- After it, each later change gets into `main` in the same way: as a pull request from
  `federation`.
- We do not propose to deploy production from `federation`, and we do not make a release branch
  without the container recipe. ADR-0027 says what would change this.
- We submit a mobile release to the stores only after this pull request is merged and deployed. The
  store reviewers must be able to try the Broker sign-in in production. The routes that the release
  reads (ADR-0034) go to `main` in this pull request, never earlier in one of their own.

**The second kind: a fix for a clear defect in `main` itself.** The application is broken by the
standard of the people who maintain it. It does not matter whether we ever changed that code. If we
are not sure that it is a defect, we wait.

- Our own work is not a defect, and neither is an improvement that we would like. Leave a
  convenience change out of the fix, even a small one.
- The body says what the defect is and gives the reasons for the change, in the application's words.

**A question in the body does not stop the merge.** `OpenRed#3` was merged with three questions
unanswered. If an answer matters, get it before the merge.

## Reversibility is the line

These applications are in production, and they are not ours. **A single revert must remove each
change completely.** Until the integration release, the whole integration is
`origin/main..federation`, and to withdraw it we delete that branch. These rules cover the actions
that could lose this:

- **Never force-push, rebase or reset a branch of theirs.** This includes `federation`, after
  anybody else has pulled it.
- **Never let a write destroy the only copy of something.** Before you commit a file that exists in
  only one place, copy it to another place and compare the checksums. The `git pull` of a deploy
  overwrites an *ignored* file without any warning, so a committed file with one wrong byte destroys
  the original.
- **A human merges**, in their repositories as in this one (`AGENTS.md`, "Merging").
- **The user authorises each write to a production database**, in the same turn and in explicit words
  (`AGENTS.md`, "Production databases"). Work in an application's repository gives no permission to
  touch its data.

**Do not wait for the maintainer to answer a question before you start.** Decide, and write the
decision and its reason in the pull request body. Then the person who merges can disagree.

## Pins

**We do not raise a version that an application pins.** A pin is an exact version in a file. This
rule covers the `federation` branches and the Brokered Composition. There are three kinds of pin,
and the kind says who may change it:

- **Theirs.** These are the application's requirements file, its lockfile, and the tag that its own
  compose file gives a datastore that we also declare. We use the same version, and we change it
  only after they change theirs. In `compose.apps.yaml`, each mirrored tag names the file it comes
  from. If the two files disagree, ours is wrong.
- **Ours, but the application limits it.** This is the `FROM` of a Dockerfile that we wrote on
  `federation`. The reason for the version is beside each `FROM`: read it first.
- **Ours.** These are the proxy, the mail catcher, the Broker's PostgreSQL, and any version that the
  application does not pin. We keep them current. If the application pins one later, it becomes
  theirs.

The kind depends on whose service it is, not on who else pins the same image. For example, the
applications pin `axllent/mailpit` too, but the mail catcher of the composition is ours.

**There is one exception: a pin that the integration needs to be correct.** LostAtNight's
`django-allauth` moved to 65.15.0, because from that version the library validates the ID token. The
exception applies only if the application still works after the change, so run its test suite on the
new version first. On OpenRed (`issue #30`), the same change stopped the confirmation mail of its
registration API, so the pin stayed and our code does the check. Give the reasons in the commit, in
the application's words. Write the version that production still runs in `docs/migration/<app>.md`.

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
words.** Our words (Broker, Brokered App, Person, Brokered Composition, ADR-0009) mean nothing to
the people who maintain it. This applies to the code, to the pull request body and to the replies to
review comments.

Write the everyday word for what our term means in that place: *the person signing in*, not *the
Person*; *a confirmed email*, not *a Verified Email*. A relative clause written to avoid the term is
still jargon.

The default names below cover almost every case:

- for the local environment and its files: `local`, `local_dev/`, `LOCAL-DEV.md`
- for something that exists only because of the Broker: `federation`

Sometimes a reader needs our context, usually to know *why a file exists at all*. Write it **once**,
in `LOCAL-DEV.md` or in the pull request body, with a link to the document that defines the term.
Never put it in a filename. A reader who does not follow the link must still understand what the
file does.

Before you open a pull request in an external repository, or rewrite its body, give the body to a
fresh subagent with this prompt: "You are a Spanish developer with intermediate English. Mark every
sentence you had to read twice, and say why." Rewrite what the subagent marks.

**One exception: the switch for the Cutover.** Its setting has the same name in every
application, because the operator changes it in every application on the same day. The name is
in `docs/specs/spec-cutover.md`, under "The closure is a switch". Do not rename it into an
application's words, and do not add a second setting beside it.

## Comments keep the language they were written in

**A comment or a printed string that is already in the file stays as it is**, even a Spanish one. A
translation makes the maintainer review a diff that changes nothing, and the maintainer of OpenRed
objected to one. If a maintainer asks for English in their own files, this rule no longer
applies there.

A comment that **we** add is in English. A string that the application shows to a person is in the
language that the application uses with that person.

## One behaviour per test

**A test we write asserts at most five times.** A test with more assertions checks several
behaviours at once. It stops at the first failed assertion and reports nothing about the others.

- Split the test by behaviour: one test for each behaviour, named for what it shows. If a test name
  contains `or`, write two tests.
- When several fields make one fact, assert on them once: compare a dict or a tuple. Then the
  failure shows every field.
- When the same assertions always appear together, put them in a helper such as
  `assert_refused()`. A call to the helper counts as one assertion.

After each edit, a hook runs `scripts/check-test-assertions.py` on the edited file. The script reads
only Python, and only the tests that the branch changes. The reason for the number five is in
`docs/notes/2026-12-14-assertions-per-test.md`.

## Our issues close by hand

When a pull request in an application repository serves one of our issues, its body has one of these
lines:

    Closes Ibercivis/citsci-federation#62     the pull request finishes the issue
    Part of Ibercivis/citsci-federation#62    it advances the issue, which stays open

An integration issue covers more than one pull request in the application repository, so `Part of` is
usually the correct line. The acceptance criteria of the issue say which one is true.

**In a pull request into `federation`, neither line closes the issue.** GitHub reads `Closes` only
when the pull request targets the default branch. Do not change the target to make it work. The line
only adds a reference to the timeline of the issue. **The person who merges the pull request closes the issue.** If this ever needs automation,
use a scheduled job in this repository. Do not store a token for our issue tracker in an
application's repository.

## Where `federation` is created from

We create `federation` from the latest commit of the branch that production follows. In every
repository but one, that is the default branch.

**The Observatorio is the exception.** `Ibercivis/refactored_platform` serves ciencia-ciudadana.es
from **`spanish-platform`**. The branch named `main` there is a second live deployment (EU/ECSA) with
a different migration history. So we create and refresh `federation` from `spanish-platform`, and we
never point that other branch at another commit.

People commit to `spanish-platform` **on the server** and push later. Before you create or refresh
`federation`, compare `HEAD` on the server with the tip of the branch on GitHub. If they differ,
pushing the missing commits is the maintainer's job, not ours. The evidence is in
`docs/notes/2026-12-01-the-observatorio-runs-spanish-platform-and-commits-no-migrations.md`.

## CI runs on `federation` only if somebody puts it there

The CI workflow of an application runs only for its own default branch, so a pull request into
`federation` shows **no checks at all**. The first time we change a repository that has a workflow,
we add `federation` to both branch filters: `on.push.branches` and `on.pull_request.branches`. The
filter already works on the pull request that adds it, because GitHub reads the workflow from the
merge of head and base.

**If the workflow already fails for causes that are not ours, repair it in the same pull request.**
This is common in a workflow that has not run for a long time. The repair can raise the version of an
action that GitHub shut down: that is not a pin of the application. Plan for many runs, because each
run shows only the next problem. Nobody reads a check that always fails, and that is
worse than no check. In that application's `LOCAL-DEV.md`, say what the test suite needs that a
laptop was giving it.

## Commands

```bash
git fetch origin
production=main   # `master` in openred-react, `spanish-platform` in refactored_platform

# First time in a repository
git switch -c federation "origin/$production"
git push -u origin federation

# Every change after that
git switch federation && git pull --ff-only
git switch -c <topic>            # topic branches start from federation
# ... commit on <topic> ...
git push -u origin <topic>
gh pr create --base federation
```

## Before you open the pull request

- `git branch --show-current` prints the name of a **topic branch**.
- `git log --oneline "origin/$production..<topic>"`, with `production` as in **Commands**, shows only
  our work.
- Each of these scripts of this repository, run in the external clone, prints nothing. Or you have
  read every line it printed and decided to keep it:
  - `scripts/check-foreign-vocabulary.sh`. Give it the pull request body too.
  - `scripts/check-repeated-prose.sh`, for context that we wrote more than once. It reads only the
    diff unless you give it more; `--help` explains how.
  - `scripts/check-test-assertions.py`. The hook does not run under Codex, and it does not see a
    test written before the hook existed.
- No hunk in the diff translates a comment that was already in the file.
- If the application has a CI workflow, it names `federation` in both branch filters.
- The body has the `Closes` or `Part of` line, when the change serves one of our issues.
