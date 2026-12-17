# Triage Labels

The skills use five canonical triage roles. This file maps each role to the label string that the
issue tracker of this repository uses.

| Label in mattpocock/skills | Label in our tracker | Meaning                                              |
| -------------------------- | -------------------- | ---------------------------------------------------- |
| `needs-triage`             | `needs-triage`       | The maintainer needs to evaluate this issue          |
| `needs-info`               | `needs-info`         | We wait for more information from the reporter       |
| `ready-for-agent`          | `ready-for-agent`    | The issue is fully specified, ready for an AFK agent |
| `ready-for-human`          | `ready-for-human`    | A person must implement this issue                   |
| `wontfix`                  | `wontfix`            | Nobody will do the work in this issue                |

When a skill mentions a role (e.g. "apply the AFK-ready triage label"), use the corresponding label string from this table.

Edit the "Label in our tracker" column to match whatever vocabulary you actually use.

## A closed issue has no triage label

When an issue is closed, remove its triage label. The first four labels in the table show what an
issue needs next: an evaluation, more information, an agent, or a human. A closed issue needs none
of these.

People and agents filter issues by these labels to find what each issue needs next. A list with
`--label ready-for-agent` is useful only while it returns work that somebody can start. If closed
issues keep their labels, more of them match the filter over time, until the list returns finished
work instead. Drop this rule if somebody ever wants a triage label as a record of how an issue was
handled. In that case, accept that no filter then finds the work still to do.

`wontfix` is the exception: it stays, because it is the reason for closing the issue, not something
that the issue needs.

The kind labels also stay: `task`, `research`, `grilling`, `map`, `prototype`, and the Dependabot
labels below. Each one shows what kind of issue it is, and closing the issue does not change that.

## `conformance-test` goes first

`conformance-test` marks the work that builds the Conformance Suite and removes OpenRed from the
Brokered Composition. Before you start any other open issue, start an open issue that has this
label. The label stays when the issue is closed. It shows which effort the issue was part of, and
closing the issue does not change that.

## The labels Dependabot adds

Dependabot creates its own labels the first time it needs them: `dependencies`, and one label for
each ecosystem (`javascript`, `github_actions`, `docker_compose`, `docker`). These labels are not
triage roles, and no skill asks for them. They stay because, in triage, they mean "this is a bump,
not work from the script". `labels: []` on an ecosystem in `.github/dependabot.yml` stops
Dependabot from adding them to the pull requests for that ecosystem.
