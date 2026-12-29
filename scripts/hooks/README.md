# The agent hooks

The harness is what runs these, on the events `.claude/settings.json` wires each one to. Nothing in
`package.json` or `lefthook.yml` calls them; the only other thing that does is a `check-*` script
driving one through its cases.

## The contract

A hook reads **a JSON payload on stdin** — the tool call, its input, the session's directory —
and answers on two channels.

**The exit status**, the blunter of the two ways to refuse:

| exit | what the harness does |
| --- | --- |
| `0` | lets the call through |
| `2` | **refuses it**, and hands stderr back to the agent as the reason |
| anything else | **lets the call through**, and shows stderr to the person only |

The third row is why this directory exists. A gate in `scripts/` reads argv and exits 1 to fail;
write a hook that way and it does not fail — it does not block. The tool call proceeds and the
agent never learns why. Nothing in the payload or the exit status makes that mistake visible, so
the directory has to.

Only a `PreToolUse` hook has a call left to refuse. On the other events `2` means something else or
nothing at all, and the hooks wired to them return 0 whatever happens: a sync or a claim that goes
wrong says so and carries on, because a hook that interrupts a session over its own bad day is a
hook somebody switches off.

**JSON on stdout**, which is how a hook says anything richer than yes or no.
`hookSpecificOutput.permissionDecision` answers `"ask"`, which forces a permission prompt instead of
deciding for the person, or `"deny"`, which refuses the call; `systemMessage` tells them something
without touching the call at all. Exit 0 alongside it: the status is not the answer here, the
payload is.

`"deny"` and exit `2` both refuse, and both hand the agent the reason, so the choice between them is
how it reads: a decision the project made, or a hook that fell over.
`require-note-on-purpose.sh` takes the first. `"ask"` and `systemMessage` have no exit status at
all — `claim-issue.sh` needs the second.

After the call, a hook can answer `decision: "block"` with a `reason`. The edit stays, and the
agent gets the reason and goes on working on the file. `cap-test-assertions.sh` uses this answer.

## The note hook refuses, it does not ask

`require-note-on-purpose.sh` answers `"deny"`, and the refusal names the way past:
`NOTE_ON_PURPOSE=1` before the reader. A note read by mistake is a small failure. A session that
stops is a larger one. An `"ask"` stops an unattended session until a person comes back, and most
of the prompts it caused opened no note (`docs/notes/2026-11-27-what-stops-a-session.md`). Go back
to `"ask"` if a person always watches the sessions, or if reading a note by mistake becomes cheap.

## Writing a new one

- Take the whole payload from stdin, and get out before spawning `jq` when the call is obviously
  not yours. A hook on Bash runs on every command.
- Add it to `.claude/settings.json` and open a fresh session: the harness reads that file once, at
  the start. A hook whose path is not there does not announce itself — the call just goes through.
- Its cases, if it earns some, drive this seam from outside: what the harness gives it in, a status
  or a JSON answer out, nothing reaching inside the script. For a hook `<name>.sh`, the cases are in
  `scripts/check-<name>.sh`, which sources `scripts/case-harness.sh`, and `pnpm check` runs them.
  A hook that reaches the network gets a stub on `PATH` rather than a mock inside it, which is the
  same rule: the seam is the process.
  `CODING_STANDARDS.md` says why those cases live in `scripts/` rather than here.

## Codex runs them too

From `.codex/hooks.json`, which `pnpm codex:hooks` rewrites out of the `hooks` block in
`.claude/settings.json`. That file stays the one place a hook is wired, and `pnpm check` refuses a
`.codex/hooks.json` that has drifted from it. The contract above holds unchanged: same payload on
stdin, same exit statuses, same JSON on stdout.

Three things do not carry over.

- **Codex names its own tools.** A `matcher` of `Read`, `Grep` or `Glob` matches nothing there, so
  `require-note-on-purpose.sh` sees commands under Codex and not reads, and
  `cap-test-assertions.sh`, wired on `Edit|Write|MultiEdit`, sees nothing. `Bash` and `apply_patch`
  do match.
- **Codex sets no project-directory variable**, and starts from whatever directory it was opened in.
  That is why the generated commands resolve the git root themselves rather than reading one out of
  the environment.
- **A hook Codex has not seen is skipped until somebody trusts it** in `/hooks`, and editing a
  script puts it back in that queue. Until then the call goes through and nothing says why — the
  third row of the table above, reached by a different road.

The permission allowlist in `.claude/settings.json` has no Codex counterpart: there, a project is
trusted or it is not, and the sandbox decides the rest.
