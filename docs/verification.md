# Verification tooling

This page lists the checks that run against this repository, and the checks that we would add next.
It has three layers: what checks the code today, where the checks run, and what we leave out on
purpose.

The reasons for each tool are in the config file of that tool, beside the tool, and this page is only
an index of those files. If a rule is written in two places, the two copies will one day disagree.
The gate on `main` is different: it is a set of GitHub settings, which no file here shows, so this
page records the settings and their reasons. `CODING_STANDARDS.md` contains the three rules that no
tool enforces.

## Layer 0 — what checks the code

| Question | Tool | Command | Reasons are in |
|---|---|---|---|
| Is it formatted? | oxfmt | `pnpm format:check` | `.oxfmtrc.json` |
| Is it wrong? | oxlint, type-aware | `pnpm lint` | `.oxlintrc.json` |
| Does it type-check? | `tsc --noEmit` | `pnpm typecheck` | `tsconfig.json` |
| Does the `gh pr create` hook refuse what it must refuse, and nothing else? | the test cases of the hook | `pnpm require-issue-link:check` | `scripts/hooks/require-issue-link.sh` |
| Has the share of comment lines grown past the recorded figure? | the count of the ratchet script | `pnpm comment-ratchet:check` | `scripts/check-comment-ratchet.ts`, `CODING_STANDARDS.md` |
| Is an ADR too long, or is there one more ADR than recorded? | the count of the ADR script | `pnpm adr-ratchet:check` | `scripts/check-adr-ratchet.ts`, `docs/agents/domain.md` |
| Does each pointer to an ADR, a quoted passage or a Markdown file lead to that text? | the pointer script | `pnpm doc-pointers:check` | `scripts/check-doc-pointers.ts`, `CODING_STANDARDS.md` |
| Is the licence of every file declared? | `reuse lint`, run in a container | `pnpm reuse:lint` | `REUSE.toml`, ADR-0013 |
| Does a sign-in really work? | Vitest against a real Broker | `pnpm broker:up && pnpm test` | `compose.yaml`; `docs/specs/spec-shared-identification.md`, "Testing Decisions" |
| Does a Broker that is open to a list refuse everybody else? | Vitest, which starts Keycloak again with another setting | `pnpm broker:up && pnpm test:open-to` | `vitest.open-to.config.ts`, `docs/broker/open-to.md` |
| Does a crossing between applications work? | Vitest drives Chromium through Playwright against the Brokered Composition, or uses `fetch` where a page needs no JavaScript | `pnpm apps:up && pnpm test:e2e` | `vitest.e2e.config.ts`, the `e2e-tests` job in `.github/workflows/ci.yaml`, ADR-0029, `tests/e2e/composition.ts` |

`pnpm check` runs the first eight rows and the other checks that `package.json` lists. It is the only
definition of "checked". The licence check needs Docker running, so `pnpm check` needs Docker too.
`reuse` is a Python tool, and the container saves us a Python toolchain beside Node. The test cases
of the hook need `jq`, and the hook itself has always needed `jq`. Every case in the test suite
(`pnpm test`) uses the same running Broker, instead of starting its own. The cases do not run in parallel, because several of
them sign the same Identity in and out.

The end-to-end tests run in Vitest too, and not in `@playwright/test`. That would be a second runner,
and its parallel workers are of no use on one shared composition.

The linter runs only the `correctness` and `suspicious` categories. Type-aware rules are on, and
oxlint runs them with `tsrs`, the Rust port of the TypeScript compiler. `.oxlintrc.json` gives the
reasons, and says which `tsrs` version goes with which `typescript` pin. `tsc --noEmit` stays as a
separate pass. It is the reference implementation, so it shows where
`tsrs` differs from TypeScript.

## Layer 1 — where it runs

| | Runs | How to skip it |
|---|---|---|
| the editor | oxlint, as you type, if you installed the extension that `.vscode/extensions.json` recommends | it is not a gate: it stops nothing, and it is not meant to |
| `pre-commit` | the format and lint checks, on staged files only, and `scripts/check-private.sh`; it **checks and never fixes** | `--no-verify` |
| `pre-push` | `pnpm check`, and also the test suite when a Broker is running | `--no-verify` |
| CI | `pnpm check`, `actionlint` and `shellcheck`; the test suite, against a Broker that CI starts itself; and `e2e-tests`, against the whole Brokered Composition | the developer cannot skip it |
| the merge button | the ruleset on `main` requires a pull request, one approving review, every review thread resolved, and green `check`, `tests`, `base` and `pr` | three named people can bypass it, and only on a pull request |

**The editor gets a recommendation and no settings.** The extension runs the oxlint in
`node_modules`, so the editor and `pre-commit` use the same version and the same rules. Do not add a
`.vscode/settings.json` with `editor.formatOnSave` or a default formatter. The repository decides
which tool we use, and each person decides when it runs on their text.

A developer can skip a hook, but nobody can skip CI in that way. Since 13 November 2026, **a red CI
stops the merge**. A ruleset on `main` requires a pull request, one approving review, every review
thread resolved, and four contexts green. A context is the name of a status check. The ruleset lists
the contexts that it requires. "The gate on `main`" below gives the reasons.

`pr` is the newest context. It checks the **title and body** of the pull request, for two reasons.
GitHub publishes those two strings as the subject and the message of the merge commit. And unlike a
commit message, they stay editable after the review. The check asks for a title that is short enough
for a subject line, and for a body that is not empty or almost empty. It also asks for an issue
reference in the title or the body, or for the words `No ticket`. The rules are in
`scripts/check-pr-metadata.sh`, and each rule is next to its reason. Two of these rules do not apply
to a pull request that `dependabot[bot]` opens: the issue reference and the length of the title. The
script gives a different reason for each of the two rules, next to the rule.

None of the tools in those rows raises the pinned versions that the checks run at. **Dependabot**
raises them, and its pull requests pass the same gate as the pull requests of anyone else.
`.github/dependabot.yml` contains what Dependabot groups, and what it must not change.

Two Dependabot switches are repository settings: **Dependabot alerts** and **Dependabot security
updates**. Both have been on since 16 November 2026. Like the ruleset above, these settings are not
visible in the files of this repository, so this page records them. `.github/dependabot.yml` can
only stop some of the pull requests that these two settings propose. One effect of this will look
like a defect. An `ignore` stops a *security* pull request as well as a scheduled one. So Dependabot
reports a Keycloak advisory as an alert, which somebody must read against ADR-0004. Dependabot never
opens a pull request that changes that pin by itself.

`actionlint` and `shellcheck` run only in CI (`issue #47`). This is not an exception to the rule in
`CODING_STANDARDS.md`, because that rule is about the code. These two tools read the configuration
of CI itself: `.github/workflows/`, and every shell script that git tracks. Neither tool publishes a
GitHub Action, and the documentation of actionlint installs it with `curl | bash` from a branch
that moves. So CI runs each tool from the image of its author, pinned by digest.
`pnpm reuse:lint` already runs `reuse` in the same way. The two tools are steps of the `check` job,
not a separate job. The reason is that the ruleset names the contexts that it requires, and only an
administrator can add a context. A new job would not be required, so its failure would stop no
merge.

A rule decides which row a new check joins, and that rule is not on this page.
`CODING_STANDARDS.md` contains it. That file also gives the reason why the test suite, the
end-to-end tests and `pr` stay out of `pnpm check`.

## The gate on `main`

**A pull request is merged with a merge commit, and in no other way.** Squash and rebase are off in
the repository settings. The ruleset allows every method, so that the method is set in one place. An
agent writes in each commit why it took that step, and squash deletes that record. Rebase keeps the
commits, but no single commit then represents the pull request, so a revert needs a range. The merge
commit takes the title and the body of the pull request, so `git log --first-parent --oneline` shows
one line for each pull request.

**One person other than the author approves.** An agent opens most pull requests here. A check can
say that a change is well formed, but only a person can say that we want it. We chose to keep an
approval after a later push. If each push removed it, each rebase onto `main` would need a new
review. We also do not require that somebody else approves the last push: when the reviewer pushes a
commit, the author cannot approve it, and nobody can merge.

**The branch must be up to date with `main`** (`strict_required_status_checks_policy`). Two pull
requests can each be green and break `main` together. For example, one changes the signature of a
function, and the other adds a call to it. This happened when somebody bypassed this rule:
`docs/notes/2026-12-03-a-semantic-conflict-past-green-checks.md`. CI tests the branch merged with
`main`, but it does not run again when `main` changes. GitHub then shows the check as "expected":
the green result was for an older `main`. Rebase the branch onto `main`, and CI runs again.

**`agorer`, `frasanz` and `agualis` can bypass the ruleset, but only for an absent reviewer.** They
can do it only to merge a pull request, and GitHub records each bypass. They wait for the checks
like everybody else: a rebase fixes an "expected" check in minutes. Our one ruleset contains both
the review and the checks, so a bypass skips both, and this limit depends on cooperation. The
ruleset names three people and not the admin role, because most admins work on other projects.
Nobody can push to `main`, force-push to it or delete it.

**Auto-merge is off**, because the checks are a condition for a merge and never its cause.

We rejected or postponed these options:

- **`strict` off.** We tried it (`issue #80`), because the "Update branch" button of GitHub merges
  `main` into the branch by default. We turned `strict` on again: without it, two green pull requests
  can break `main` together. We removed the button instead.
- **A merge queue.** It tests pull requests together, so nobody has to rebase. But our workflows do
  not run on `merge_group`, the event that a queue sends, and `pr` reads a title and a body that a
  merge group does not have. Decide again when two pull requests a day conflict in `main`.
- **Conventional Commits.** A title here is a sentence. A prefix such as `feat:` serves a changelog
  that we do not have.
- **Signed commits.** Postponed: every checkout would need a signing key before its first commit.

## Layer 2 — what we do not have, and what would buy it

Each row gives what the candidate would cost, and its trigger: the one condition that would make us
adopt it. A pass is one run of a tool over the whole code. A row marked *Fired* is decided but not
built yet, and it has an issue.

| Gap | Candidate | Real cost | Trigger |
|---|---|---|---|
| **Module boundaries**: features must not import each other | dependency-cruiser 18.7.2, the only maintained option that does not need ESLint | A second pass, not written in Rust. It would run on `pre-push` and in CI only | A `src/` that contains more than one feature |
| ↳ or, at no cost | oxlint `import/no-restricted-paths` | Five lines of `.oxlintrc.json` | [oxc#13789](https://github.com/oxc-project/oxc/issues/13789). Watch only that issue: this option waits for nothing else |
| **Dead code**: unused files and exports | knip 6.45 | A third pass, but dead code is what really accumulates in a `src/` organised by feature | When nobody would notice an unused file or export |
| **Mutation testing** | StrykerJS 10.1.1 + `@stryker-mutator/vitest-runner` | The runner forces `threads: true` and one worker, and ignores `coverageAnalysis`. `incremental: true` controls the cost, **not** `--since`, which does not exist in StrykerJS | One module of pure logic that is important enough to trust fully. Never on `pre-commit`, never on every pull request |
| **Faster hooks** | hk 2.12.0: it locks each file for reading or writing, so fixers can run at the same time. It includes `ox-lint` and `oxfmt` builtins | The config is in Pkl, and hk is not on npm. The only published benchmark is from the vendor: about 1.2× faster than lefthook on a small commit | When `pre-commit` no longer feels instant |
| **Three passes, where two are enough** | `oxlint --type-check`: one TypeScript program lints and also reports compiler errors. The oxc documentation states that it replaces a separate `tsc --noEmit` in CI | Nothing technical: on this tree and at our pins, it already gives exactly the same results as `tsc`. The cost is that we lose the cross-check. `tsc` is the reference implementation. When the checker of oxlint is the only checker, nobody can see where it differs from `tsc` | When `pnpm check` spends its time waiting for the type passes. Today the licence container takes much longer than they do. `docs/notes/2026-11-18-oxlint-type-check.md` has the measurement |
| **Coverage** | `@vitest/coverage-v8` | — | A coverage number that would make us act. We do not have one yet |
| **The Maven pins of the extensions**: nothing watches `broker/*/pom.xml` | The `maven` ecosystem of Dependabot, on the two extension directories | It would propose `keycloak.version`. Both poms contain that version. That version changes only when the runtime image changes. So its pull requests would need the `ignore` that the image already has | When an extension gets a dependency that is not Keycloak |

We also considered three other tools, and rejected them. **Vite+** makes too many decisions for us,
and its `vp hooks` competes with lefthook for `core.hooksPath`. **eslint-plugin-boundaries**
requires ESLint. **steiger** is in beta, and its rules are the rules of Feature-Sliced Design,
whatever its description claims.

There is no Rust-based mutation tester for JS/TS, and no Vitest-native one.

_We checked the versions and claims on 13 November 2026, the TypeScript rows on 18 November 2026,
and the Maven row on 24 November 2026._
