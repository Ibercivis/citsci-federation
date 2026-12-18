# Verification tooling

This page lists the checks that run against this repository, and the checks that we would add next.
It has three layers: what checks the code today, where the checks run, and what we leave out on
purpose.

This page decides nothing. The reasons for each tool are in the config file of that tool, beside the
tool. This page is only an index of those files. If a rule is written in two places, the two copies
will one day disagree. `CODING_STANDARDS.md` contains the three rules that no tool enforces.

## Layer 0 — what checks the code

| Question | Tool | Command | Reasons are in |
|---|---|---|---|
| Is it formatted? | oxfmt | `pnpm format:check` | `.oxfmtrc.json` |
| Is it wrong? | oxlint, type-aware | `pnpm lint` | `.oxlintrc.json` |
| Does it type-check? | `tsc --noEmit` | `pnpm typecheck` | `tsconfig.json` |
| Does the `gh pr create` hook refuse what it must refuse, and nothing else? | the test cases of the hook | `pnpm require-issue-link:check` | `scripts/hooks/require-issue-link.sh` |
| Has the share of comment lines grown past the recorded figure? | the count of the ratchet script | `pnpm comment-ratchet:check` | `scripts/check-comment-ratchet.ts`, `CODING_STANDARDS.md` |
| Is the licence of every file declared? | `reuse lint`, run in a container | `pnpm reuse:lint` | `REUSE.toml`, ADR-0013 |
| Does a sign-in really work? | Vitest against a real Broker | `pnpm broker:up && pnpm test` | `compose.yaml`, ADR-0010 |
| Does a crossing between applications work? | Vitest drives Chromium through Playwright against the Brokered Composition, or uses `fetch` where a page needs no JavaScript | `pnpm apps:up && pnpm test:e2e` | `vitest.e2e.config.ts`, the `e2e-tests` job in `.github/workflows/ci.yaml`, ADR-0020 |

`pnpm check` runs the first six rows and the other checks that `package.json` lists. It is the only
definition of "checked". The licence check needs Docker running, so `pnpm check` needs Docker too.
ADR-0013 explains why the licence check is worth that cost. The test cases of the hook need `jq`,
and the hook itself has always needed `jq`. Every case in the test suite (`pnpm test`) uses the same
running Broker, instead of starting its own. The cases do not run in parallel, because several of
them sign the same Identity in and out.

The linter runs only the `correctness` and `suspicious` categories. `.oxlintrc.json` contains the
count of findings that decided this. Type-aware rules are on, and these rules need the
`oxlint-tsgolint` package. That package includes its own `typescript-go` binary, and it never reads
the `typescript` pin. So the two versions change independently. For this reason, the `7.0.x`
version of that package tells you nothing about our TypeScript version.

## Layer 1 — where it runs

| | Runs | How to skip it |
|---|---|---|
| the editor | oxlint, as you type, if you installed the extension that `.vscode/extensions.json` recommends | it is not a gate: it stops nothing, and it is not meant to |
| `pre-commit` | the format and lint checks, on staged files only, and `scripts/check-private.sh`; it **checks and never fixes** | `--no-verify` |
| `pre-push` | `pnpm check`, and also the test suite when a Broker is running | `--no-verify` |
| CI | `pnpm check`, `actionlint` and `shellcheck`; the test suite, against a Broker that CI starts itself; and `e2e-tests`, against the whole Brokered Composition | the developer cannot skip it |
| the merge button | the ruleset on `main` requires a pull request, one approving review, every review thread resolved, and green `check`, `tests`, `base` and `pr` | three named people can bypass it, and only on a pull request |

A developer can skip a hook, but nobody can skip CI in that way. Since 13 November 2026, **a red CI
stops the merge**. A ruleset on `main` requires a pull request, one approving review, every review
thread resolved, and four contexts green. A context is the name of a status check. The ruleset lists
the contexts that it requires. `agorer`, `frasanz` and `agualis` can bypass the ruleset to merge a
pull request, and GitHub records each bypass. Nobody can push to `main`. This page does not give the
merge method. The merge method is a repository setting, and ADR-0014 explains it with the rest of
these rules.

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

`actionlint` and `shellcheck` run only in CI. This is not an exception to the rule in
`CODING_STANDARDS.md`, because that rule is about the code. These two tools read the configuration
of CI itself: `.github/workflows/`, and every shell script that git tracks. Neither tool publishes a
GitHub Action. So CI runs each tool from the image of its author, pinned by digest.
`pnpm reuse:lint` already runs `reuse` in the same way. The two tools are steps of the `check` job,
not a separate job. The reason is that the ruleset names the contexts that it requires, and only an
administrator can add a context. `ci.yaml` gives the rest of the explanation.

A rule decides which row a new check joins, and that rule is not on this page.
`CODING_STANDARDS.md` contains it. That file also gives the reason why the test suite, the
end-to-end tests and `pr` stay out of `pnpm check`.

## Layer 2 — what we do not have, and what would buy it

Each row gives what the candidate would cost, and its trigger: the one condition that would make us
adopt it. A pass is one run of a tool over the whole code. A row marked *Fired* is decided but not
built yet, and it has an issue.

| Gap | Candidate | Real cost | Trigger |
|---|---|---|---|
| **Module boundaries**: features must not import each other ([issue #43](https://github.com/Ibercivis/citsci-federation/issues/43)) | dependency-cruiser 18.7.2, the only maintained option that does not need ESLint | A second pass, not written in Rust. It would run on `pre-push` and in CI only | A `src/` that contains more than one feature |
| ↳ or, at no cost ([issue #45](https://github.com/Ibercivis/citsci-federation/issues/45) watches it) | oxlint `import/no-restricted-paths` | Five lines of `.oxlintrc.json` | [oxc#13789](https://github.com/oxc-project/oxc/issues/13789). Watch only that issue: this option waits for nothing else |
| **Dead code**: unused files and exports | knip 6.45 | A third pass, but dead code is what really accumulates in a `src/` organised by feature | When nobody would notice an unused file or export |
| **Mutation testing** | StrykerJS 10.1.1 + `@stryker-mutator/vitest-runner` | The runner forces `threads: true` and one worker, and ignores `coverageAnalysis`. `incremental: true` controls the cost, **not** `--since`, which does not exist in StrykerJS | One module of pure logic that is important enough to trust fully. Never on `pre-commit`, never on every pull request |
| **Faster hooks** | hk 2.12.0: it locks each file for reading or writing, so fixers can run at the same time. It includes `ox-lint` and `oxfmt` builtins | The config is in Pkl, and hk is not on npm. The only published benchmark is from the vendor: about 1.2× faster than lefthook on a small commit | When `pre-commit` no longer feels instant |
| **Three passes, where two are enough** | `oxlint --type-check`: one TypeScript program lints and also reports compiler errors. The oxc documentation states that it replaces a separate `tsc --noEmit` in CI | Nothing technical: on this tree and at our pins, it already gives exactly the same results as `tsc`. The cost is that we lose the cross-check. `tsc` is the reference implementation. When the checker of oxlint is the only checker, nobody can see where it differs from `tsc` | When `pnpm check` spends its time waiting for the type passes. Today the licence container takes much longer than they do. `docs/notes/2026-11-18-oxlint-type-check.md` has the measurement |
| ↳ and a faster checker for it to use | `tsrs`: the Rust port of the TypeScript compiler. Since oxlint 1.92.0, it can directly replace `oxlint-tsgolint` | A `0.x` checker, pinned to a TypeScript 7.1 beta, in the pass that decides whether a commit is accepted. If someone installs it beside `oxlint-tsgolint`, oxlint uses it instead and shows no message, so we cannot run the two side by side | [issue #83](https://github.com/Ibercivis/citsci-federation/issues/83) watches it. A `tsrs` release with no prerelease suffix, for a stable TypeScript |
| **Coverage** | `@vitest/coverage-v8` | — | A coverage number that would make us act. We do not have one yet |
| **The Maven pins of the extensions**: nothing watches `broker/*/pom.xml` | The `maven` ecosystem of Dependabot, on the two extension directories | It would propose `keycloak.version`. Both poms contain that version. That version changes only when the runtime image changes. So its pull requests would need the `ignore` that the image already has | When an extension gets a dependency that is not Keycloak |

We also considered three other tools, and rejected them. **Vite+** makes too many decisions for us,
and its `vp hooks` competes with lefthook for `core.hooksPath`. **eslint-plugin-boundaries**
requires ESLint. **steiger** is in beta, and its rules are the rules of Feature-Sliced Design,
whatever its description claims.

There is no Rust-based mutation tester for JS/TS, and no Vitest-native one.

_We checked the versions and claims on 13 November 2026, the TypeScript rows on 18 November 2026,
and the Maven row on 24 November 2026._
