<!-- Research note, not a decision. Measured on 7 December 2026 against the citsci-apps composition
     running locally, with @tanstack/oracles 0.0.1 and fast-check 4.11.0. The spike's code is on
     the branch spike/issue-407 and nowhere else (issue #407). -->

# Oracle-testing ADR-0004's join against the stack

**Verdict.** Over the edges it modelled, the oracle found no ADR-0004 violation that
`tests/verified-email-join.test.ts` misses. Two edges it did not model: an address typed on the
review page, and a source that sends a different address when an Identity comes back. It found one behaviour no ADR decides. Recovery for a registration nobody confirmed does not reset
the password. Keycloak puts that registration's own email verification first and mails the address
a second time. That costs the Person a mail. It hands nobody an account, because only the mailbox's
owner can follow either link. A full run took 84 seconds. The suite's 26 cases take about 3. Adopt
neither the library nor the oracle file. Keep its calibrations as a practice: for each law, break
the code on purpose and confirm the law catches it.

**Read on only if** ADR-0004 or ADR-0005 changes what an arrival or a recovery does, a migration
brings existing accounts into the join, `@tanstack/oracles` reaches a stable release, or you are
about to write a model of the join again.

## What ran

- **Model.** `tests/oracles/join-model.ts` is a pure function written from ADR-0002, ADR-0004 and
  ADR-0005 alone. It imports nothing from `broker/`. It reads a history of steps and returns what
  each step should show: a Person label, a held page, a refusal, or the mails each address
  received.
- **Driver.** The existing helpers in `tests/brokered-app.ts`, `tests/registering.ts`,
  `tests/mailbox.ts` and `tests/mock-identity-source.ts`. Each history mints fresh newcomers, so
  Keycloak's 30-second limit on a second confirmation mail never applied.
- **Histories.** 24 constructed ones:
  - All six orders of A, B and the source affirming nothing, each with the held mail answered or
    left unanswered, then a re-arrival through each source.
  - An unaffirmed claim that gives an address, before and after a source affirms it.
  - A registration with a Local Credential, followed by a source affirming its address, before and
    after the registration is confirmed.
  - Recovery for a Person who arrived through a source, so holds no password, and three other
    recoveries.
- **Laws.** Eleven: join, create, held, once, move, answer, unique, recover, reveal (a held page
  shows nobody's Person Identifier), mail (one mail per held arrival), minted. Each has a
  calibration. Eleven corrupt one step of the observed trace. One swaps the untrusted source for
  an affirming one in the driver. All twelve made the check fail under the law they named.
- **Reach.** Every one of the eleven states the model declares was entered at least once. The
  determinism check re-ran eight histories and saw the same observations.

## What it found

No violation. The histories cover more orders than the suite does, and they count every address's
mails at every step. Nothing disagreed with ADR-0004.

Recovery at an address only an unconfirmed registration holds is the one case no test covered.
Following the reset link lands on the email-verification page, not on a new-password form. By then
the address holds three mails. The model records this as measured, not decided. Whether recovery
should also confirm the address is a question for ADR-0005.

The first run reported seven violations from four causes. All were mistakes in the model or the driver, not
in the Broker:

- The create path's answered mail lands on Keycloak's "successfully updated" page, not at the
  application. The driver had read it as a refusal.
- A registration's mail has to be answered in the browser that registered. In a fresh browser it
  looks refused.
- Keycloak's text for a taken address is "already associated with an existing account", not only
  "already exists".
- The recovery case above. The model had expected a password form.

Each took a probe against the running stack to tell apart. That is the method's real cost: the
model knows only the ADR's words, and the driver has to learn Keycloak's pages one at a time.

## What a run costs

- The 24 histories alone took 43 seconds. The full property took 84 seconds: the histories, twelve
  calibrations and the determinism re-run. That is about twenty-five times the suite.
- Two dev dependencies. `@tanstack/oracles` is at 0.0.1, and `fast-check` comes with it.
- A model of about 360 lines, and a test file of about 640 holding the histories, the driver and
  the calibrations. Neither shares code with the suite beyond its helpers.

## What it cannot reach

- No step types an address on the review page, and every re-arrival repeats its first claim. The
  `once` law therefore checks only that a returning Identity gets its Person again, not that a
  changed address is ignored. The suite covers both edges; adding them needs two step kinds, using
  `typesOnReview` in `tests/brokered-app.ts` and a relocating newcomer.
- `oracle-gaps` mutates JavaScript and TypeScript to find code no law checks. The join is Java in
  `broker/verified-email/`, so it was not run. Nothing here says which mutants of the
  authenticators the laws would kill.
- Generated histories were not tried. Every step is a browser round trip to Keycloak, about 1.5 to 2
  seconds a history. Shrinking a failure replays histories against the live stack. The constructed
  histories already reached every declared state.
