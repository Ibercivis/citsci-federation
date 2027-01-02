# Citizen Science Federation

## Language

**Write every document in English**: ADRs, `GLOSSARY.md`, specs, agent docs, orientation docs,
issue and PR bodies, commit messages, and the gitignored notes under `docs/private/`. If the prompt
is in Spanish, still write the documents in English. Reply to the user in the user's language. The
reason is accountability: project partners, reviewers of the European funding, auditors and future
developers must all be able to read the record.

Write a text for somebody outside the project, for example an email to a supplier or a message to a
partner, in the language that the person reads. The repository keeps an English copy. If the
original was sent in another language, say so at the top of the copy.

**A GitHub comment is in the language of its author**: a comment in the thread of an issue or a pull
request, or a reply to a review. This team talks in Spanish, so write a GitHub comment in the user's
language, and translate nothing. When a thread decides something, write that decision in English in
the issue or pull request body, or in the ADR for that topic.

A source file of **this** repository is in English: the identifiers, the comments and the prose.
When you edit a document or a source file here, translate any Spanish you find in it, as part of the
same change. Do not translate anything in an external application repository: that choice belongs to
its maintainer (`docs/agents/external-repos.md`).

## What goes in a document

An agent reads a document in this repository before a person opens it. A line that changes no
decision still uses part of the agent's context in every future session. That line also becomes
out of date, and nobody notices.

Write only what a reader cannot learn by running the code. That is: a decision and what it
excludes, a constraint, the condition that would change our decision, or an approach that failed,
so that nobody tries it again. When the argument depends on a number, put the number in a dated
note under `docs/notes/`.

Leave out:

- **Measurements of the present.** Timings, test counts, pass rates, "all green". Running the
  command gives the answer faster.
- **A defence of something that works.** The reasoning is worth writing down only on the day that
  thing breaks.
- **Anything a config file already says.** If a rule is written in two places, the two copies will
  one day disagree.
- **A warning that a passage is out of date.** Correct the passage instead. If a session knows that
  a line is out of date, that session can write what is true. Also, a warning stays in the document
  after someone fixes the passage. This applies to ADRs and pull request bodies too.
- **The history of the edits to a document.** Do not write "this used to say", and do not write a
  changelog in prose. Record a past change only when a reader must know about it: a change that
  nobody can undo, or a change that costs a lot if someone repeats it by accident.

## Plain English

Write plain English for a reader whose first language is Spanish. This team reads English as a
second language, so a sentence that needs a second read has failed. Write in the spirit of
ASD-STE100 Simplified Technical English, held to these rules:

- **One word, one meaning: its most common one.** *Is registered*, not *holds*; *starts*, not
  *lands*. A word used as a figure of speech (*carry*, *arrive*, *say*, *door*) breaks this rule.
- **One name for each thing, kept to the end.** In this repository, the name is the term
  `GLOSSARY.md` defines, and its _Avoid_ list applies. In an application repository, the name is
  the word the user sees on screen, or else the name in the code. A button that says "Connect"
  makes the verb *connect*.
- **Active voice: say who does what.** "The site asks", "the user accepts".
- **Keep articles and verbs.** Write the noun after "this". Write "the version of the text the user
  saw", not "user text version".
- **Aim for under 25 words a sentence**, one point each, no preamble and no summing up. A
  condition and its result stay in one sentence.
- **One *which* or *whose* clause a sentence.** When a sentence needs a second one, split it.
- **Say what a term means where it first appears**, unless `GLOSSARY.md` defines it: "the install
  guard, which installs again unless its stamp file matches the lock", not "the guard".
- **Show a rule that depends on order with a short example**: who did what first, and what the
  code does then.
- **After a template heading, say in plain words what it means for this change.**

We do not use the ASD-STE100 dictionary of approved words. Technical terms stay as they are: field
names, class names, commands.

Before, in an application repository: "Somebody who signs in with Ibercivis for the first time, at
an address an account here already holds, can now be asked whether to connect that account."

After: "If someone signs in with Ibercivis for the first time with an email already registered
here, the site can now offer to connect the two accounts."

An agent copies the style of what it reads. When a passage you are editing is hard to read,
rewrite it in plain English as part of the change.

## Questions

Decide, say what you decided, and continue. Each question stops the work until somebody answers
it, and that costs somebody time.

Ask when the answer changes the work and nothing in the repository decides it. That is: a choice
between designs with different consequences, or an action that only the user may authorise. A
conventional default is not a reason to ask. A preference that you can state now and change later
is not a reason to ask either.

## Agent skills

### Issue tracker

We track issues in GitHub Issues, in `Ibercivis/citsci-federation`, with the `gh` CLI. Before you
create, edit, claim or close an issue, or open a pull request for one, read
`docs/agents/issue-tracker.md`.

A commit subject starts with the issue that the commit is for:
`[#51] Rename Federated App to Brokered App`. If no issue asked for the commit, the subject has no
prefix.

**The prefix does not close the issue.** The body of the pull request closes it, when the pull
request is merged into `main`. A pull request that finishes an issue has the line `Closes #<n>` in
its body. A pull request that only moves an issue forward has `Part of #<n>`.

The prefix and these two lines are for this repository only. An application repository has its own
issues, and `docs/agents/external-repos.md` gives the lines to use there.

To claim an issue, assign it to yourself. On an `issue-<n>` branch, a hook assigns it for you.

**When you mention an issue or a pull request, name its kind**: `issue #62`, `PR #63`. GitHub
numbers both from one sequence, so `#62` alone is ambiguous. This rule applies to a reply to the
user as much as to a document. The commit prefix and the `Closes` and `Part of` lines keep the
number alone, because a machine reads them. If you do not know the kind, run `gh pr view <n>`: it
fails on an issue.

### Comments in the code

**Write the code without comments first.** Then add a comment only for what the code cannot show:
the behaviour of an external system, a constraint, a security reason, or what breaks if the line
moves. Before you add it, try a better name, a message in the assertion, or a helper. The reason for
a decision is written in its ADR, its note or its `GLOSSARY.md` entry, and the comment names that
file in one line. Aim for one or two lines.

### Pull request bodies

The template is in `mattpocock-skills:pr`: Summary, Evidence, Merge Danger. Keep the template as
it is, and add two things:

- **Near the top, two or three sentences that say what the pull request does.** Below them, give as
  much detail as the change needs. There is no limit on the total length.
- **A screenshot, if the pull request changes what a person sees**: a page, a screen, an email, an
  admin form. Show before and after when both exist. Take the screenshot in the local environment
  and attach it with `gh pr edit <n> --attach ./shot.png`. `gh pr edit --help` explains how the
  command rewrites a reference to the file in the body.

### Review replies

An agent never posts a reply to a review comment if the user has not read that reply. Write a
draft, show it to the user, and post only what the user approved in that same turn. This rule is
the same for `gh` and for the GitHub UI.

### Triage labels

Use the canonical triage labels, without changes: one category label and one state label for each
triaged issue. See `docs/agents/triage-labels.md`.

### Merging

An agent never merges a pull request: not with `gh`, not in the web UI, and not by asking for
auto-merge. Auto-merge is turned off for the repository, and an agent must not turn it back on. A
person does every merge: that person reads the diff, then presses the button. Passing checks are a
condition for a merge, but they never decide the merge. `docs/verification.md`, "The gate on `main`",
gives the rules of a merge and their reasons.

To update a branch, rebase it onto `main`. Never merge `main` into it. Then the only merge commit
in the history of the branch is the one that merges the branch into `main`. Stop rebasing a branch
after somebody else has pulled it: rewriting the history under that person is worse than the merge
commit that the rebase avoids.

### Domain docs

This repository has a single context: one `GLOSSARY.md` and one `docs/adr/`, both at the
repository root. Before you write or edit an ADR, read `docs/agents/domain.md`. It says when a
decision needs an ADR, what shape an ADR has, and where the other material goes.

### Orientation docs

`docs/orientation/` contains short explanations of the spec and the ADRs, for people who are new to
the project. These files decide nothing. If one of them disagrees with the spec, `GLOSSARY.md` or
`docs/adr/`, the explanation is wrong. Keep the files **short**: each one links to the source and
does not repeat it. When people understand what a file explains, somebody deletes it.

**Publish nothing as a Claude artifact.** A published page has no diff and no review, so nobody
notices when it stops agreeing with the ADRs. This happened to two pages. Commit a figure as ASCII
or as an SVG file. `.claude/settings.json` denies the `Artifact` tools, because the harness tells an
agent to publish, and this rule alone would compete with that instruction. Do not remove the denial.

### External repositories

In each Ibercivis application repository, our work goes on a branch named `federation`. We create
that branch from the latest commit of the branch that production follows. That is `main`, except in
two repositories: `master` in `openred-react`, and `spanish-platform` in `refactored_platform`, the
repository of the Observatorio. We commit nothing to `main`, `master` or `spanish-platform`.

Our pull requests target `federation`, and the Brokered Composition deploys from it. Only two kinds
of pull request target the production branch: `federation` itself, from the integration release on
(ADR-0027), and a fix for a clear defect that is already there. The maintainer of the application
merges them. A fix for a security weakness starts in a private advisory, never in a public branch:
read `docs/agents/security-findings.md`.

**Name what we add there with the words of that application, never with our words.** Before you
change anything in one of these repositories, or open a pull request there, read
`docs/agents/external-repos.md`.

### Brokered App integrations

Before you write an integration, or change the Broker because of an application, read
`docs/agents/brokered-app-integration.md`. It gives the criteria, and the questions that the pull
request of each integration answers. We weigh the criteria in this order: security, extensibility,
and the cost to the application that we integrate. We never give up security to gain anything else.
ADR-0022 is the only exception. If each application can meet one of our rules only by writing
protocol code by hand, that is evidence against the rule (ADR-0016).

### Local environments

**Every Brokered App gets a local environment, built while we integrate the application**, and **no
local environment takes data from production**. Before you build, start or repair one, read
`docs/local-development.md`. It gives the two things that must work, and says what is not a defect:
for example, a map that is blank because it needs a Mapbox token.

### Dependency pins

**We do not raise a version that an application pins**: not in the Brokered Composition, and not on
a `federation` branch. `docs/agents/external-repos.md`, "Pins", gives the one exception, and says who
may change each kind of pin.

### Research notes

`docs/notes/` contains dated evidence, never decisions. Its index is
`docs/agents/research-notes.md`. For each note, the index gives the conclusion, and the condition
under which the note is worth opening. **Read the index before you research anything or estimate a
cost.** The index already answers questions about identity, Keycloak, the build, prose volume and
the integrated applications. When a finding changes a decision, move the finding into the ADR or
spec for that decision. The note stays as the source to cite, but the ADR or spec is the
authority.

### Internal notes

`docs/private/` contains operational material that git ignores: the server inventory, access notes,
and the register of security findings. This repository is **public**. Never quote the contents of
`docs/private/` (IPs, SSH users, software versions, database users, known weaknesses) in issues,
pull requests, commit messages, orientation docs or any other published place. Read it to do the
work, and describe your conclusions without those details. Never `git add -f` anything under it.

`docs/private/` is **its own private repository**, and nobody runs git by hand in it: the hooks in
`.claude/settings.json` pull it, and commit and push it to its `main`. It has no pull requests. In
a new checkout, clone it once, into an empty `docs/private/`:

    git clone https://github.com/ibercivis-federation/citsci-federation-private.git docs/private

### Security findings

When a weakness in the code of a Brokered App is found in a session, record it in
`docs/private/security-findings.md` in that same turn. Do not put it in anything public: the
Internal notes rule above applies to it. Before you record a weakness, or report one to its owner,
read `docs/agents/security-findings.md`.

### Migration requirements

Each integrated Brokered App has existing accounts, and these accounts need certain things at the
Cutover (ADR-0027). Record these needs for each application in `docs/migration/<app>.md`. That file
is the half of `docs/specs/spec-cutover.md` for that application. The requirements are public.
Measurements taken from a production database are not public. See
`docs/agents/migration-requirements.md`.

### Production databases

Do not modify a production database. No `INSERT`, `UPDATE`, `DELETE`, `TRUNCATE`, `ALTER`, `DROP`,
no `manage.py migrate`, no write from a Django or `psql` shell on a production host. The only
exception: the user asks for that specific change, in that turn, in explicit words. Having access
is not permission. A write that looks like the obvious next step is not permission either.
Read-only diagnosis needs no permission. When a write looks necessary, stop, say exactly what you
would run, and let the user decide.

Nothing technical enforces this rule: for now, we chose cooperation instead of a real
technical boundary. The reasons are in
`docs/notes/deferred/preventing-agent-writes-to-production-databases.md`.

### Deferred notes

`docs/notes/deferred/` contains research that is finished, that we made a decision about, and that
we then put aside. Do not read it unless your current task is about that topic. The header of each
note says what we decided and when.
