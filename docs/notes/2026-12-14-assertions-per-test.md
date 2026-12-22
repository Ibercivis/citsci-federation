<!-- Research note, not a decision. Measured 14 December 2026 on Ibercivis/citscisort. -->

# Five assertions per test is where a test starts checking two things

**Verdict.** At more than five assertions, a test we wrote was checking more than one behaviour,
every time. The application's own suite stays at five or fewer in 85% of its tests, so the limit
asks nothing of us that its maintainer does not already do. `scripts/check-test-assertions.py`
holds the number.

**Read on only if** the hook blocks a test that reads worse split, or the limit is being moved.

## What was counted

An `assert` statement, or a call whose name starts with `assert`, inside a function whose name
starts with `test`. Counted in the source, so an assertion inside a loop counts once.

`origin/main` of citscisort, 55 tests:

| assertions | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 9 | 13 |
| ---------- | - | - | - | - | - | - | - | - | -- |
| tests      | 18 | 14 | 8 | 5 | 2 | 5 | 1 | 1 | 1 |

Pull request 8 as first pushed: four tests over five, at 13, 7, 7 and 6. Each split by behaviour
without losing a check: eleven tests, none over four. The 13 was four behaviours, the 7s were one
"nothing changed" fact spread over seven fields and two behaviours, the 6 had an `or` in its name.

## What would move it

A table-driven test that has to assert many independent rows. `subTest` in a loop counts once and
needs no exception. If a real one cannot be written that way, raise the limit rather than add an
escape hatch per test.
