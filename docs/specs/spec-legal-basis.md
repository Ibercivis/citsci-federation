# Spec — The legal basis for the Broker and the Cutover

What has to be settled in law before the Cutover date is set (ADR-0027). The evidence is
`docs/notes/2026-12-10-what-the-law-asks-of-a-strict-sign-in-cutover.md`. This spec records what is
decided from it. A DPO or a lawyer confirms each decision before it holds.

## Problem Statement

The Cutover makes the Broker's terms the only way into an application a person already uses. It
links their existing account to a Person that every application recognises. Nobody has written down
the legal basis for either, who the controller is in each application, what a person who refuses is
owed, or what the notice before the change must say. The Cutover cannot be dated until they are.

## What must be decided

Each item becomes a decision in this spec, with its source and who confirmed it.

- **The basis for each purpose.** Signing in and the Account Link: the contract, Art. 6(1)(b).
  Knowing the same Person across applications: a separate purpose, which cannot be a condition of
  access. Which basis it has, and how a person objects or refuses.
- **The controller of each application**, and an Art. 26 arrangement wherever it is not only the
  foundation.
- **An application whose accounts rest on consent today**, and how it moves to another basis without
  doing so silently.
- **The Broker's terms**, worded as terms and never as consent, and the Art. 13 information shown
  beside them.
- **The notice before the Cutover** (Art. 13(3)): its content, how long before, and that it is a mail
  of its own with no sign-in link and nothing promotional.
- **Each application's privacy notice**, rewritten.
- **People who refuse:** how they exercise access, export and erasure without signing in, and the
  term after which their account is erased and their contributions kept anonymous.
- **Minors.** Who may accept below 14, and what happens to accounts a guardian registered.
- **The DPIA**, done before production.
- **The Art. 30 register**, with the Broker in it.
- **Whether consumer law and the DSA apply**, and what notice period or export they add if they do.
- **Whether the team may read a production database for the measurements of the Cutover**, and under
  which conditions. The measurements are the accounts with an address that nobody confirmed, and the
  addresses that more than one account has. The item "Measured in production" of each record in
  `docs/migration/` waits for this answer.

## Acceptance

- [ ] Every item above is a decision in this spec, confirmed by a DPO or a lawyer.
- [ ] The DPIA is complete.
- [ ] The Broker's terms and every application's privacy notice are published in their new wording.
- [ ] The announcement's text is agreed.

## Out of Scope

- Transfers through Google, GitHub or other Identity Sources outside the EU. They are not examined in
  the note and belong to the DPIA.
