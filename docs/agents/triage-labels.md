# Triage Labels

The skills use seven canonical triage roles: two category roles and five state roles. This file maps
each role to the label string that the issue tracker of this repository uses. The `triage` skill
gives each issue that it triages one category label and one state label.

## Category: what the issue is

| Label in mattpocock/skills | Label in our tracker | Meaning                                        |
| -------------------------- | -------------------- | ---------------------------------------------- |
| `bug`                      | `bug`                | Something is broken                            |
| `enhancement`              | `enhancement`        | A new feature, or an improvement to an old one |

A category label does not replace a kind label (`task`, `research`, `grilling`, `map`, `prototype`).
The kind label shows what sort of work the issue asks for, so one issue can have both `bug` and
`task`.

The skill `setup-matt-pocock-skills` writes only the state table. If you run it again, put this
section back.

## State: what the issue needs next

| Label in mattpocock/skills | Label in our tracker | Meaning                                              |
| -------------------------- | -------------------- | ---------------------------------------------------- |
| `needs-triage`             | `needs-triage`       | The maintainer needs to evaluate this issue          |
| `needs-info`               | `needs-info`         | We wait for more information from the reporter       |
| `ready-for-agent`          | `ready-for-agent`    | The issue is fully specified, ready for an AFK agent |
| `ready-for-human`          | `ready-for-human`    | A person must implement this issue                   |
| `wontfix`                  | `wontfix`            | Nobody will do the work in this issue                |

When a skill mentions a role (e.g. "apply the AFK-ready triage label"), use the corresponding label
string from these tables.

Edit the "Label in our tracker" column to match whatever vocabulary you actually use.

## A closed issue has no state label

When an issue is closed, remove its state label. The first four labels in the state table show what
an issue needs next: an evaluation, more information, an agent, or a human. A closed issue needs
none of these.

People and agents filter issues by these labels to find what each issue needs next. A list with
`--label ready-for-agent` is useful only while it returns work that somebody can start. If closed
issues keep their labels, more of them match the filter over time, until the list returns finished
work instead. Drop this rule if somebody ever wants a state label as a record of how an issue was
handled. In that case, accept that no filter then finds the work still to do.

`wontfix` is the exception: it stays, because it is the reason for closing the issue, not something
that the issue needs.

The category labels, the kind labels and the Dependabot labels below also stay. Each one shows what
the issue is, and closing the issue does not change that.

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
