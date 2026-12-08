<!-- Research note, not a decision. Measured on 7 December 2026 against the citsci-apps composition
     running locally, with @tanstack/oracles 0.0.1 and fast-check 4.11.0; its run time measured
     again on 8 December. The spike's code is on the branch spike/issue-407-faster-driver and
     nowhere else (issue #407). It holds all of spike/issue-407 plus the faster driver, so resume
     from it. -->

# Oracle-testing ADR-0004's join against the stack

**Verdict.** The oracle found no ADR-0004 violation that `tests/verified-email-join.test.ts` misses,
including on an address typed on the review page and on a source that sends a different address
when an Identity comes back. It found one behaviour no ADR decides. Recovery for a registration
nobody confirmed does not reset the password. Keycloak puts that registration's own email
verification first and mails the address a second time. That costs the Person a mail. It hands
nobody an account, because only the mailbox's owner can follow either link. A full run takes about
10 seconds. The suite's 26 cases take about 3. Adopt neither the library nor the oracle file. Keep
its calibrations as a practice: for each law, break the code on purpose and confirm the law catches
it.

**Read on only if** ADR-0004 or ADR-0005 changes what an arrival or a recovery does, a migration
brings existing accounts into the join, `@tanstack/oracles` reaches a stable release, or you are
about to write a model of the join again.

## What ran

- **Model.** `tests/oracles/join-model.ts` is a pure function written from ADR-0002, ADR-0004 and
  ADR-0005 alone. It imports nothing from `broker/`. It reads a history of steps and returns what
  each step should show: a Person label, a held page, a refusal, or the mails each address
  received.
- **Driver.** The existing helpers in `tests/brokered-app.ts`, `tests/registering.ts`,
  `tests/mailbox.ts` and `tests/mock-identity-source.ts`. Each history mints fresh newcomers
  (ADR-0020). No history asks one Person to confirm an address twice, so Keycloak's 30-second limit
  on that mail never applied. The second mail recovery sends is the registration's own
  verification, which that limit does not cover.
- **Histories.** 32 constructed ones:
  - All six orders of A, B and the source affirming nothing, each with the held mail answered or
    left unanswered, then a re-arrival through each source.
  - An unaffirmed claim that gives an address, before and after a source affirms it.
  - A registration with a Local Credential, followed by a source affirming its address, before and
    after the registration is confirmed.
  - Recovery for a Person who arrived through a source, so holds no password, and three other
    recoveries.
  - An address typed on the review page, through a trusted source that sent one that will not
    validate or sent none: at an address a Person holds, at one nobody holds, and at an
    unconfirmed registration's, each answered and each overtaken by a source affirming the address.
  - One Identity whose source gives another address on its next arrival: an address another Person
    holds, and one nobody holds.
- **Laws.** Eleven: join, create, held, once, move, answer, unique, recover, reveal (a held page
  shows nobody's Person Identifier), mail (one mail per held arrival), minted. Each has a
  calibration, `held` three and `once` two. Thirteen corrupt one step of the observed trace. One
  swaps the untrusted source for an affirming one in the driver. All fourteen made the check fail
  under the law they named.
- **Reach.** Every one of the thirteen states the model declares was entered at least once. The
  determinism check re-ran eight histories and saw the same observations.

## What it found

No violation. The histories cover more orders than the suite does, and they count every address's
mails at every step. Nothing disagreed with ADR-0004. A model told to trust a typed address failed
all six typed histories, so those reach the review page and are held there.

Recovery at an address only an unconfirmed registration holds is the one case no test covered.
Following the reset link lands on the email-verification page, not on a new-password form. By then
the address holds three mails. The model records this as measured, not decided. Whether recovery
should also confirm the address is a question for ADR-0005.

The first run reported seven violations from four causes. All were mistakes in the model or the
driver, not in the Broker:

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

- The full property takes about 10 seconds: 32 histories, fourteen calibrations and the
  determinism re-run. That is about three times the suite.
- Two dev dependencies. `@tanstack/oracles` is at 0.0.1, and `fast-check` is its peer dependency,
  added by hand.
- A model of about 400 lines, and a test file of about 770 holding the histories, the driver and
  the calibrations. Neither shares code with the suite beyond its helpers.
- The driver reads the mail catcher once after each step. Keycloak sends a mail inside the
  request that caused it, and the catcher stores it before acknowledging it. Reading until two
  reads agreed, 250 ms apart, made the run 101 seconds and found no late mail in 307 reads. Do not
  wait for the catcher to settle.
- Running the tests concurrently takes about 5.5 seconds, and every history and calibration
  passes. The library's reach test fails: it counts a history still running as having entered
  nothing.

## What it cannot reach

- A Person holding no address whose source then changes it. The Broker asks that re-arrival for an
  address, and what it gives cannot be told apart from what its source sent, so the history would
  check nothing `once` says.
- `oracle-gaps` mutates JavaScript and TypeScript to find code no law checks. The join is Java in
  `broker/verified-email/`, so it was not run. Nothing here says which mutants of the
  authenticators the laws would kill.
- Generated histories were not tried. A history takes 0.1 to 0.3 seconds, a few up to 0.5, almost
  all of it HTTP requests to Keycloak. Shrinking a failure replays histories against the live
  stack. The constructed histories already reached every declared state.
