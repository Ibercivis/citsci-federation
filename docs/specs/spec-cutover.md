# Spec — The Cutover

How a Brokered App's existing accounts move onto the Broker. ADR-0027 holds the decision; this spec
holds the procedure. It is written without naming any application, so that the next one integrated
follows it unchanged. What is particular to one application lives in its `docs/migration/<app>.md`.

## Problem Statement

Every Brokered App holds accounts that predate the Broker, each with its own registration, sign-in,
password reset, provider buttons and tokens. ADR-0027 closes all of them on one date. Without a
procedure, each application decides on its own what "all of them" covers, in what order to close
them, and what to check first. The first application to take a step then writes one version, and the
next writes another.

## Solution

One date for every integrated application, on which the Broker opens to the public.

Weeks before it, both halves are in production:
- each application runs its integration with its switch open, and looks as it does today
  (ADR-0033);
- the Broker serves production for the team only (ADR-0027).

Each application passes a checklist or fails it, and the Cutover happens only when all of them
pass. On the day, the applications enter a maintenance window, close every way in of their own and
revoke what they issued, the Broker opens, and they come back with the Broker as the only door.
Every step of the day is configuration. Existing accounts link to a Person when that Person
arrives.

## Scope of the closure

An application's inventory names every item below that it has, and the closure covers all of them.

- **Registration**, on every client and at the API endpoint itself, not only the link to it.
- **Sign-in with a local password**, including the admin's sign-in.
- **Password reset and any mailed sign-in link**, which are sign-in by another name.
- **The application's own provider buttons** (Google and others), which bypass the Broker.
- **Sessions and tokens issued to a person**: web sessions, API tokens, OIDC or OAuth tokens the
  application issued itself, and pending reset links. All are revoked.
- **Credentials held by a machine**, such as a device's ingest token. These are revoked like the rest
  unless the application's record shows why that cannot work. This is still open; see Pending.

Two things survive:

- **One local emergency account per application**, for its staff, reachable from no public route.
  Where it lives and how to use it is in `docs/private/` and nowhere else.
- **An application's role as an identity provider to third parties**, if it has one, until a
  decision on it is taken. Its sign-in page becomes the Broker's. See Pending.

## What a Person sees

1. **At the Broker, once, when the Person is created:** the terms of the sign-in service and the
   information Art. 13 GDPR requires. Shown as terms, never as consent (ADR-0027).
2. **At each application, once, on first arrival:** one step. It shows the application's own terms
   and, where the application holds an account at the arriving address, says that this account is
   being linked. Accepting links the account and records the acceptance. The wording is a template
   kept in this spec once agreed, and each application writes it in its own vocabulary.
3. **Declining** writes nothing. The account stays blocked until it is erased under
   `docs/specs/spec-legal-basis.md`, and the page says how to ask for access, export or erasure
   without signing in.

Before step 2, the Broker's grant screen names the application and what it will receive, once per
application. Every client keeps it (ADR-0028).

## The Account Link

ADR-0018 holds the rule, as amended by ADR-0027.

- On arrival, one application at a time. Never in bulk, never by an operator.
- The arriving half is the Broker's `email_verified` claim. The local half is the application's own
  record of the address.
- An address the application never confirmed links too, once the production measurement in the
  checklist has been taken and has not reversed this.
- An address held by more than one account is resolved by a human before the Cutover.
- There is no detaching. An Account Link ends when the account is deactivated or deleted.

## The checklist

The Cutover date is set only when every item holds. A failed item in any application holds the date
for all of them.

### Shared, done once

- [ ] `docs/specs/spec-legal-basis.md` is complete: a basis for every purpose, a DPIA, review by a DPO
      or a lawyer, new privacy notices for the Broker and every application.
- [x] The Broker's terms screen exists and records acceptance.
- [ ] The text of the per-application step and of the announcement is agreed, as a template.
- [ ] The announcement has gone to every existing account, the period agreed ahead of the date.
- [ ] The Broker serves production for the team only, and refuses anybody else. Its operator and
      its backups, with one restore tested, are named.

### Per application

- [ ] **In production with the switch open** (ADR-0033). `federation` is merged into `main` and
      deployed. To the public the application looks as it does today, and only the team reaches the
      Broker through it.
- [ ] **Inventory.** Every client and every way in from the scope above, recorded in the application's
      record, with what closes each one.
- [ ] **The closure is a switch.** Every way in closes through configuration and reopens the same way,
      without touching stored password hashes. The switch is one setting with the same name in
      every application, so that the day is one change of one setting everywhere:
  - `IBERCIVIS_ACCOUNT_ONLY`, off by default. On, it closes every way in of the application's own,
    and it turns the Account Link on. No setting turns the link on alone: a link while the old
    ways in still work is the state ADR-0027 rules out.
  - A client that asks its server which ways in are open reads the field `ibercivis_account_only`.
    A route that the switch closes answers with the code `ibercivis_account_only`.
- [ ] **The per-application step exists:** terms, the link, and the record of the acceptance.
- [ ] **The local guard exists.** A link happens only to an account whose address matches, and not to
      an address held by two accounts.
- [ ] **Measured in production:** the accounts with an address the application never confirmed, and
      the addresses held by more than one account, compared case-insensitively. Measured under
      CLAUDE.md's rule on production databases. The count goes in `docs/private/`, the conclusion in
      the record.
- [ ] **Duplicates resolved.** None remain. Any write this needs is authorised explicitly when it is
      taken.
- [ ] **Revocation is ready**: a step that ends every session and token in the scope above.
- [ ] **Staff reviewed.** How the application recognises its staff today, how staff arrive through
      the Broker, and the emergency account.
- [ ] **Mobile, if any.** ADR-0034's release is in the stores, and the test of its contract runs in
      the application's CI. The application's record says what its server shows builds older than it.
- [ ] **Machine credentials, if any**, inventoried and their treatment agreed.
- [ ] **Third-party clients, if the application is an identity provider**, inventoried with its
      maintainer, or the role retired.
- [ ] **Verified**, as below, against the application with its switch closed.

## The day

In this order. Each step names what goes wrong if it moves.

1. **Every application enters maintenance.** Ingest and every other write answers 503. A device that
   ingests during the closure writes under credentials that are about to be revoked.
2. **Close every way in, open the Account Link, then revoke.** Revoking first leaves a moment in
   which a person signs in locally and gets a fresh token that survives. An application whose link
   is still off when step 3 opens the Broker refuses every existing account, and one with no
   password has no other way in.
3. **The Broker opens to the public.** Before step 2, a Person could be created while the old sign-in
   still works, and the two ways in would coexist on the day ADR-0027 says they stop.
4. **Verify, then leave maintenance.** Leaving first means the first real arrivals are the test.

## What is verified

What must be shown, not how. ADR-0010 and ADR-0019 decide which suite shows it for each application.

- Every way in of the application's own is refused, on every client it has.
- An arrival at an address the application holds and confirmed reaches that account, through the
  per-application step, with nothing re-keyed.
- The same Person then reaches their account in a second application.

## After the Cutover

- **Deleting the password hashes.** A later step, irreversible, taken once nobody expects to reverse.
  An issue with a date is opened on the day of the Cutover, so the step is not forgotten. Until it is
  taken, whoever reaches an application's database holds every password it ever stored.
- **Tokens that never expire.** An application whose API tokens never expire keeps issuing them after
  the Cutover. Giving them an expiry is its own issue and does not hold the date.
- **Accounts nobody links** are erased on the term `docs/specs/spec-legal-basis.md` sets, with their
  contributions kept as Anonymous Contributions.

## Who acts

Ibercivis sets the date and performs the day. The integration team prepares every step before it
leaves on 2027-01-15, and helps on the day and afterwards with work that is small and low in risk.
The one distinction this spec keeps is access to a production database. Measuring there is read-only and needs no authorisation. Writing there, which resolving
duplicates may need, is authorised explicitly when it is taken (CLAUDE.md).

## Pending with the maintainers

| Question | What decides it |
|---|---|
| What declining means beyond "nothing is written", and how the page puts it | The maintainers, with `spec-legal-basis.md` |
| How, when and by what channel existing accounts are told | The maintainers, who know how each application talks to its people |
| What the server shows mobile builds older than ADR-0034's release | Each application's record, with its maintainer |
| The store accounts, who builds and publishes each release, which iOS builds exist, and the dates | The maintainer who holds the store accounts |
| Who operates the Broker in production: hosting, backups, upgrades, secrets | The maintainers (`issue #536`) |
| Whether machine credentials are revoked and reissued, or survive | The maintainers of the applications that have them |
| Whether an application's role as an identity provider to third parties stays or goes | Its maintainer, who knows every deployment of the code; one deployment's database cannot show a client registered on another |
| Whether an address the application never confirmed links, and how duplicates are resolved | The production measurement |
| Whether a reversal is per application or for all of them, and when the hashes are deleted | Not yet discussed |

## Out of Scope

- **Accounts under an address no Identity of that Person carries.** They stay unreachable. Moving an
  old account to a new Person may be designed later.
- **Merging two accounts inside one application.** Duplicates are resolved by a human, not merged.
- **Uses of the Person across applications** beyond signing in and linking. Their legal basis is in
  `spec-legal-basis.md`, and they are not part of the Cutover.
- **Moving third-party clients onto the Broker**, if an application's provider role is kept.
