# Security Findings

How to record a weakness found in a Brokered App while integrating it with the Broker.

**This file is tracked in a public repository. No finding goes in it** — not as an example, not
paraphrased. The findings live in `docs/private/security-findings.md`, which is gitignored. This
file holds only the procedure.

## When this applies

Reading a Brokered App's code for an integration turns up defects that are not the integration's
work: a secret committed to the repository, an endpoint with no permission class, a shell command
built by string concatenation. They belong to that application, not to this one.

Record each one **in the turn you find it**, before writing the integration issue, the ADR or
anything else. A finding that exists only in a reply is gone when the conversation ends.

## Verify before you record

A grep is a reason to go read the code, not a finding. Establish that the thing is actually
reachable — is there a project-wide default that closes it? does the validation layer actually see
that value? — and write the reasoning into the entry so the next reader can check it rather than
take it on trust.

A wrong entry costs more than a missing one: it spends the owner's credit, and the owner is the
person who has to act on everything else in the file.

## The entry

The register's own header defines the fields and the severity scale. Follow the entries already
there. Two fields decide whether the file stays trustworthy:

**`Verified`** — how far you actually took the claim:

| | |
|---|---|
| `source` | Read in the code, not executed |
| `local` | Reproduced against the application on a laptop |
| `live` | Reproduced against the running service |

**Never `live` without the user's explicit authorisation for that specific service**, and record
that authorisation in the entry. Read-only access to a server is not authorisation to exploit
something on it. When a reproduction would help, run the application locally and say so.

**`Reported`** — the date the owner was told, and by whom. A finding that is only in the register
has not been reported. Ask the user who receives it; don't pick a recipient.

The hand-over need not be a written notice: a meeting counts, recorded with its date and who was
there. What does not count is an intention to raise it. Fixing these is not in the committed
scope, so when a finding is deliberately held for a conversation, write that decision and its date
into the entry — otherwise the next reader cannot tell a held finding from a forgotten one.

## Keep the boundary

A published surface — an issue, a PR, a commit message, an orientation doc — may say that an
integration is blocked on a security fix in that repository, reported privately. It may not say
which weakness, where, or how. That holds until the owner has fixed it or has said it is public.

The register is gitignored here, and `docs/private/` is its own private git repository cloned
at that path: that repository is the canonical copy, and it is where the register's history and
its backup live. Commit there, never here — the `pre-commit` guard refuses a commit that stages
anything under `docs/private/`, and the session hooks in `.claude/settings.json` pull and push
that repository for you.

## When we write the fix

A fix we write travels in a draft repository security advisory on the application's repository,
never in a public branch. Its pull requests live in the advisory's temporary private fork and target
`federation`.

**One advisory per repository for everything below Critical, and one more for each Critical.** A
temporary fork belongs to one advisory and only that advisory's collaborators see it, so fixes share
a fork only by sharing an advisory. The next finding below Critical joins the repository's existing
advisory as another pull request in its fork. A Critical goes alone: an advisory carries one severity
and one CWE, so a mixed one misstates either; a CVE is requested per advisory; and a Critical in a
list gets lost in it.

**Nothing is merged before the deployment that ships it.** Merging publishes the commits. On the day,
the repository's reviewed branches are stacked into one, each rebased onto the latest `federation`,
and that branch reaches `federation` through one ordinary pull request that a human merges. The
advisory's own merge button is not used: GitHub documents it only for `main` and does not say where
it lands.

**Commit messages, branch names and pull request titles in the fork stay neutral**: no finding id,
nothing that names the weakness. They become public at the merge.

An owner invited to an advisory has been told of every finding it describes, and that date is the
entry's `Reported`. Who is invited is still the user's call.

## Absent is not clean

An application missing from the register has **not been looked at**. Keep its "Still to review"
list in step with the integration issues, so that the difference between reviewed and unreviewed
stays visible.
