<!-- Research note, not a decision. Read off GitHub on 3 December 2026: ruleset 27199820 as the
     API returns it, the check runs of 4316297, fc73e19, b1fccb6 and 49dc07b, and the commit
     graph of this repository. -->

# A semantic conflict merges past checks that are all green

**Verdict.** `main` went red at b1fccb6 with every required check green on every head that built
it. Two pull requests open at once each held one half of the same call — PR #321 changed
`linkMailedTo`'s second parameter from a count to a list of message ids, PR #318 added two call
sites passing a count — and neither branch ever contained the other's commit. Nothing on either
branch could see it: the conflict exists only in the merge. The gate for exactly this is the one
`main`'s ruleset already declares, `strict_required_status_checks_policy: true`, which asks a
branch to be up to date before merging. Three users hold a `pull_request` bypass on that ruleset,
and the merge used it. So what let it through is a decision about who may merge, not a missing
hook and not a missing check.

**Read on only if** you are about to add a hook or a check to catch something CI already runs, you
are deciding whether the bypass actors stay, or `main` is red while every pull request that built
it was green.

## The two halves, timed

| | commit | merged | `check` | `tests` |
|---|---|---|---|---|
| PR #321 (`issue #319`) | fc73e19 | 10:19:36Z as 0c70dde | green | green |
| PR #318 (`issue #316`) | 4316297 | 11:05:43Z as b1fccb6 | green | green |
| `main` after both | b1fccb6 | — | **failure** | **failure** |
| `main` repaired | 49dc07b | — | green | green |

b1fccb6's parents are 28d283e and 4316297. `git merge-base --is-ancestor fc73e19 4316297` answers
no: #318 never held the signature it was calling, and no update commit sits between them. The 46
minutes between the two merges are not the point — a branch that is never refreshed is as stale
after a minute as after a day.

Both failures on b1fccb6 are the same break seen twice. `check` runs `tsc --noEmit`, which reads
`1` against `readonly string[]`. `tests` runs the suite against a real Broker, where
`mailsAlreadyThere.includes(ID)` on a number is a `TypeError` at the first iteration of the wait
loop. CI did catch it — minutes after the merge, on `main`, which is the one place a catch is worth
nothing.

## The ruleset, as declared

Required contexts: `check`, `tests`, `base`, `pr`. `strict_required_status_checks_policy: true`.
Pull requests require one approving review and thread resolution. Bypass: three `User` actors, each
`bypass_mode: pull_request`.

`e2e-tests` is not a required context, and its trigger is `pull_request` only — which is why it
appears on 4316297 and on no commit of `main`. It is not involved here: it was green on #318 too.

With the strict policy enforced, #318 would have had to carry 28d283e before merging, `check` would
have run `tsc --noEmit` over fc73e19 and its own two call sites together, and the merge button would
have stayed shut.

## Dead ends

- **`typecheck` in `pre-commit`.** It ran, on both branches, and was green on both. A local hook
  sees one branch, which is the one place this conflict is invisible. `issue #335` opened asking for
  this and the answer is no.
- **Making `e2e-tests` required.** Green on 4316297 as well.
- **Reading the clock.** Any rule phrased on how recently a branch was refreshed restates the
  strict policy worse than GitHub states it.

The only instrument that sees a semantic conflict between two open pull requests is running the
checks on the merge, before it lands. GitHub's name for that is the strict policy, it is already
declared here, and a bypass is the only reason it did not apply.
