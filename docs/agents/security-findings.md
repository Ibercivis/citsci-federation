# Security Findings

This file says how to record a weakness that you find in a Brokered App while you integrate that
app with the Broker.

**Git tracks this file in a public repository. Never write a finding in it**: not as an example,
and not in other words. The findings are in the register, `docs/private/security-findings.md`,
which is gitignored. This file contains only the procedure.

## When this applies

When you read the code of a Brokered App for an integration, you find defects that are outside the
integration work. For example: a secret committed to the repository, an endpoint with no permission
class, a shell command built by string concatenation. Fixing these defects is the work of the owner
of that application, not of this repository.

Record each defect **in the same turn in which you find it**, before you write the integration
issue, the ADR or anything else. If a finding is only in a reply, it is lost when the conversation
ends.

## Verify before you record

A grep result is not a finding. It is a reason to go and read the code. Make sure that the weakness
is actually reachable. For example: does a default for the whole project make it unreachable? Does
the validation layer actually receive that value? Write your reasoning in the entry for the finding.
Then the next reader can check the reasoning, and does not have to trust it.

A wrong entry costs more than a missing entry. A wrong entry makes the owner of the application
trust our findings less. The owner is the person who must act on every other entry in the file.

## The entry

The header of the register defines the fields and the severity scale. Follow the format of the
entries that are already in the register. Two fields decide whether people can continue to trust
the file:

**`Verified`** — how far you actually checked the claim:

| | |
|---|---|
| `source` | Read in the code, not executed |
| `local` | Reproduced against the application on a laptop |
| `live` | Reproduced against the running service |

**Never reproduce a claim `live` without the user's explicit authorisation for that specific
service**, and record that authorisation in the entry. Read-only access to a server is not
authorisation to exploit something on it. When a reproduction would help, run the application
locally and say that you did.

**`Reported`** — the date when somebody told the owner, and who told the owner. A finding that is
only in the register is not reported. Ask the user who must receive the finding. Do not choose a
recipient yourself.

The report to the owner does not have to be a written notice. A meeting counts, if the entry
records its date and who was there. An intention to tell the owner does not count. Fixing these
findings is not in the scope that we committed to. Sometimes we decide to tell the owner about a
finding later, in a meeting. Then write that decision and its date in the entry. Without them, the
next reader cannot tell a finding that waits for a meeting from a forgotten one.

## Keep the boundary

A published text, such as an issue, a PR, a commit message or an orientation doc, may say this:
an integration waits for a security fix in the repository of the application, and somebody
reported the weakness privately. That text must not say which weakness, where it is, or how it
works. This rule applies until the owner has fixed the weakness or has said that it is public.

Git ignores the register in this repository. `docs/private/` is a separate private git repository,
cloned at that path. That repository is the canonical copy, and it keeps the history and the backup
of the register. It is in an organisation of its own, `ibercivis-federation`, so that only the three
people who need it have access, and not every owner of `Ibercivis`. Commit there, never here. The
`pre-commit` guard, a check that runs before each commit, refuses a commit that stages anything
under `docs/private/`. The session hooks in `.claude/settings.json` pull and push that repository
for you.

## When we write the fix

When we write a fix, we put it in a draft repository security advisory on the repository of the
application. We never put it in a public branch. A draft repository security advisory is a private
draft on GitHub of the public notice about a weakness. Only the maintainers of the repository and
the collaborators that they invite can see the draft. GitHub can create a temporary private fork
for it. The pull
requests of the fix are in the temporary private fork of the advisory, and they target
`federation`.

**Use one advisory for each repository for every finding below Critical, and one more advisory for
each Critical finding.** A temporary fork is part of one advisory, and only the collaborators of
that advisory can see the fork. So two fixes can be in the same fork only if they are in the same
advisory. The fix for the next finding below Critical goes into the existing advisory of the
repository, as another pull request in the fork of that advisory. A Critical finding gets an
advisory of its own, for three reasons. An advisory has one severity and one CWE, so an advisory
with mixed findings states one of them wrongly. GitHub gives a CVE for each advisory, on request.
And a Critical finding in a list is easy to miss.

**Nobody merges a fix before the deployment that releases it.** A merge makes the commits public.
On the day of the deployment, we take the reviewed branches from the advisory forks of that
repository. We rebase the first branch onto the latest `federation`. Then we rebase each next
branch onto the branch before it. For example, with branches A and B, we rebase A onto
`federation`, then B onto A. The result is one branch. That branch goes into `federation` through
one ordinary pull request, and a person merges that pull request.

**Never use the merge button on either of these two pages**, not even on that day:

- **A pull request in the fork.** Its base is the `federation` branch of the **public** repository,
  not the branch with the same name in the fork. A merge there makes the commits public immediately.
- **The advisory.** GitHub documents that button only for `main`, and does not say which branch it
  merges into.

**Keep commit messages, branch names and pull request titles in the fork neutral**: no finding id,
and nothing that names the weakness. They become public when the branch is merged.

When we invite an owner to an advisory, that owner learns about every finding that the advisory
describes. The date of the invitation is the `Reported` date of each of these entries. The user
still decides whom we invite.

## Absent is not clean

If an application is not in the register, **nobody has reviewed it**. Keep the "Still to review"
list of the register consistent with the integration issues. Then everybody can see which
applications are reviewed and which are not.
