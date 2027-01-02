# Issue tracker: GitHub

This repository keeps its issues and specs as GitHub issues. Use the `gh` CLI for all operations.

## Conventions

- **Create an issue**: `gh issue create --title "..." --body "..."`. For a body of more than one
  line, use a heredoc.
- **Read an issue**: `gh issue view <number> --json number,title,body,labels,comments`.
- **List issues**: `gh issue list --state open --json number,title,body,labels,comments --jq '[.[] | {number, title, body, labels: [.labels[].name], comments: [.comments[].body]}]'`.
  Add the `--label` and `--state` filters that the task needs.
- **Make an issue a sub-issue of a parent**: `gh issue create --parent <parent> ...`, or later
  `gh issue edit <parent> --add-sub-issue <child>` (`gh` 2.94+). Older `gh`:
  `gh api --method POST repos/<owner>/<repo>/issues/<parent>/sub_issues -F sub_issue_id=<child-db-id>`.
  Here `<child-db-id>` is the database id of the child, as in **Blocking** below. If sub-issues are not
  available, put `Part of #<parent>` at the top of the body of the child.
- **Blocking**: we record blocking as GitHub's **native issue dependencies**. This is the
  canonical representation, and the GitHub UI shows it. To record a blocker, use
  `gh issue create --blocked-by <n>,<n> ...` or `gh issue edit <child> --add-blocked-by <blocker>`
  (`gh` 2.94+). Older `gh`:
  `gh api --method POST repos/<owner>/<repo>/issues/<child>/dependencies/blocked_by -F issue_id=<blocker-db-id>`.
  Here `<blocker-db-id>` is the numeric **database id** of the blocker. Get it with
  `gh api repos/<owner>/<repo>/issues/<n> --jq .id`. It is _not_ the `#number`, and it is _not_
  the `node_id`. If dependencies are not available, put a `Blocked by: #<n>, #<n>` line at the top
  of the body of the child instead. An issue is unblocked when all its blockers are closed.
- **Count open blockers**: `gh api repos/<owner>/<repo>/issues/<n> --jq .issue_dependencies_summary.blocked_by`.
  This command counts only open blockers, and 0 means that work on the issue can start.
  `gh issue view <n> --json blockedBy` lists closed blockers too, so filter its output:
  `--jq '[.blockedBy.nodes[] | select(.state == "OPEN")] | length'`.
- **An issue about a decision**: its acceptance criterion is "The decision is recorded in the place
  that `docs/agents/domain.md` gives". Do not write "An ADR records the decision": when somebody
  writes the issue, nobody knows yet if the decision needs an ADR.
- **Comment on an issue**: `gh issue comment <number> --body "..."`
- **Apply / remove labels**: `gh issue edit <number> --add-label "..."` / `--remove-label "..."`
- **Close**: first post the explanation with `gh issue comment <number> --body "..."`, then run
  `gh issue close <number>`. If the issue is already closed, `gh issue close --comment` does not
  post the comment, and it still exits 0.
- **Claim**: `gh issue edit <n> --add-assignee @me`. Sessions treat an open issue with no assignee
  as available, so the assignee is what stops two sessions from starting work on the same issue.
  On a branch
  whose name begins with `issue-<n>`, a hook makes the claim for you. See **Hooks** below.
- **Link a pull request to its issue**: if the pull request finishes the issue, put `Closes #<n>`
  in the PR **body**. If the pull request does only part of the work of the issue, put `Part of #<n>`.
  A commit for an issue has `[#<n>]` at the start of its subject, in this repository only: an
  application repository has its own issues, and `scripts/hooks/private-sync.sh` writes the commits
  of `docs/private/`. That prefix is for traceability, and it closes nothing. GitHub closes the issue
  because of the keyword in the body, and only when the pull request is merged into the default
  branch.

Infer the repository from `git remote -v`. When you run `gh` inside a clone, `gh` does this
automatically.

Create issues only in the user's own repository. Never create an issue in `mattpocock/skills`, the
repository that these skills come from, unless the user owns it. In a fork, `gh` can use the
upstream parent as its default target. So before the first `gh issue create` of a session, check
the target with `gh repo view --json nameWithOwner`. If the target is not the user's repository,
confirm the target with the user.

## Hooks

Two scripts enforce two of the conventions above, one script for each convention, so that nobody
has to remember them. Both conventions were forgotten once: PR #55 was merged and left issue #52
open. Neither hook acts on a pull request that someone opens in a browser. The hooks run only in an
agent session (Claude Code or Codex), not on GitHub.

| Script | When | What it does |
| --- | --- | --- |
| `scripts/hooks/require-issue-link.sh` | `PreToolUse` on Bash | Refuses to open a pull request for an issue if the body has neither `Closes #<n>` nor `Part of #<n>`. The hook finds the issue in this order: the `--head` branch, then the `[#<n>]` in the title, then the branch of this checkout. `pnpm require-issue-link:check` runs the test cases. |
| `scripts/hooks/claim-issue.sh` | `PostToolUse` on Bash, and `SessionStart` | On a branch whose name begins with `issue-<n>`, assigns that issue if the issue is open and has no assignee. `pnpm claim-issue:check` runs the test cases. |

**Which branch names count.** Both hooks read the number between `issue-` and the first `-` after
it. For example, `issue-205` and `issue-205-hooks-read-the-slug` both refer to issue #205, and
`issue-205abc` refers to no issue. The slug is for the person who reads `git branch`, and neither
hook reads the slug. A branch refers to one issue only, so `issue-205-and-206` claims only
issue #205.

The hook tries the claim **once per issue per checkout**. A clone and each of its worktrees are
separate checkouts. The hook records the attempt in the git directory of the checkout, which is
never committed. The record is the issue number, not the branch name. So if you create a second
branch for the same issue in the same checkout, the hook does not try the claim again. The limit is
one attempt, not one success, because a hook that retries a failing network call on every command
is a hook that somebody turns off. If the attempt fails, the hook reports the failure. It does not
fail silently.

`Part of #<n>` is a real answer to the refusal, not a way to avoid it. Use it only when it is true.
If a pull request finishes an issue but its body has `Part of #<n>`, the issue stays open. That open issue is the problem that
the hook exists to fix.

## Pull requests as a triage surface

**PRs as a request surface: no.** _(Set to `yes` if this repo treats external PRs as feature requests; `/triage` reads this flag.)_

When the flag is `yes`, pull requests get the same labels and states as issues. Use the `gh pr`
commands that match the `gh issue` commands:

- **Read a PR**: `gh pr view <number>`, then `gh pr view <number> --comments`. When the output is
  not a TTY, `--comments` prints only the comments, not the body. Use `gh pr diff <number>` for the
  diff.
- **List external PRs for triage**: `gh api --paginate 'repos/{owner}/{repo}/pulls?state=open' --jq '.[] | select(.author_association | IN("OWNER","MEMBER","COLLABORATOR") | not) | {number, title, author: .user.login, author_association, labels: [.labels[].name]}'`.
- **Comment / label / close**: `gh pr comment`, `gh pr edit --add-label`/`--remove-label`,
  `gh pr close`.

GitHub gives issues and pull requests numbers from one sequence, so a bare `#42` can be either
kind. To find out which, run `gh pr view 42`. If that fails, run `gh issue view 42`. Do not start
with `gh issue view`: it works for both kinds, so it does not tell you the kind. In the same way, the
address `/issues/42` redirects to `/pull/42` if the number is a pull request.

## When a skill says "publish to the issue tracker"

Create a GitHub issue.

## When a skill says "fetch the relevant ticket"

Read it as in **Read an issue** above.

## Wayfinding operations

`/wayfinder` uses these operations. The **map** is a single issue, and its **child** issues are the
tickets.

- **Map**: a single issue with the label `map`. Its body has the Notes / Decisions-so-far / Fog
  parts. Create it with `gh issue create --label map`.
- **Child ticket**: an issue that is a GitHub sub-issue of the map (see **Make an issue a sub-issue
  of a parent**). If sub-issues are not enabled, add the child to a task list in the body of the
  map, and put `Part of #<map>` at the top of the body of the child. Labels: `research`,
  `prototype`, `grilling` or `task`. These are labels that this repository already has, without a
  prefix. A session claims a ticket by assigning it to the developer who drives the map.
- **Blocking**: see **Blocking** under Conventions.
- **Frontier query**: list the open children of the map with `gh issue list --state open`, limited
  to the sub-issues or the task list of the map. Leave out each child that has an open blocker or an
  assignee. To find an open blocker, see **Count open blockers**, or look for an open issue in the
  `Blocked by` line. The session takes the first remaining child in map order.
- **Claim**: see **Claim** under Conventions. On a branch whose name begins with `issue-<n>`, the
  hook has already made the claim.
- **Resolve**: run `gh issue comment <n> --body "<answer>"`, then `gh issue close <n>`. Then add a
  context pointer (a one-line summary of the answer, and a link) to the end of Decisions-so-far in
  the map.
