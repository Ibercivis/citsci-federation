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

One date for every integrated application, on which the Broker opens to the public. If each
application had its own date, the order of integration would decide where a Person is linked and where
they still need the old password (ADR-0027).

Weeks before it, both halves are in production:
- each application runs its integration with its switch open, and looks as it does today
  (ADR-0027);
- the Broker serves production for the team only (ADR-0027).

Each application passes a checklist or fails it, and the Cutover happens only when all of them
pass. On the day, the applications enter a maintenance window, close every way in of their own and
revoke what they issued, the Broker opens, and they come back with the Broker as the only way in.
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
   information Art. 13 GDPR requires. The Broker shows them as terms and never as consent, and so
   does each application in step 2. If there is no alternative to accepting, the consent is not free.
   No application can show them instead, because a Person can be created at the Broker without
   passing through any application.
2. **At each application, once, on first arrival:** one step. It shows the application's own terms
   and, where the application holds an account at the arriving address, says that this account is
   being linked. Accepting links the account and records the acceptance. The wording is a template
   kept in this spec once agreed, and each application writes it in its own vocabulary.
3. **Declining** writes nothing. The account stays blocked until it is erased under
   `docs/specs/spec-legal-basis.md`, and the page says how to ask for access, export or erasure
   without signing in. The application does not create a second account at the same address. Where
   the address is unique, the second account would have no address or an invented one, so password
   reset and mail would break. Where it is not unique, the setting that allows two accounts is global
   in `django-allauth`, so it also changes the application's own sign-up. A Person who wants a
   separate account uses another address at the Broker, and that account starts empty.

Before step 2, the Broker's grant screen names the application and what it will receive, once per
application. Every client keeps it (`docs/specs/spec-shared-identification.md`, "Protocol").

## The Account Link

ADR-0027 gives the rule, and says why control of the mailbox is enough proof.

- An Account Link happens when the Person arrives, in one application at a time. It never happens
  in bulk, and an operator never makes one. Only an arrival shows control of the mailbox, and an
  operator can show it for nobody. For the same reason, nobody creates Persons in bulk before the
  date.
- The application always asks first. Somebody may want a separate Person at that application. If the
  application linked without asking, they would not know that it decided for them.
- If the Person accepts, the application stores the Person Identifier beside the account. The link
  changes nothing else in the account.
- **The local guard** is the set of checks that decide whether an account can link. It is code in
  each application, because the Broker cannot see those accounts and stores nothing about an Account
  Link.
- The arriving half is the Broker's `email_verified` claim. The local half is the application's own
  confirmation of the address.
- An address that the application never confirmed links too, unless the production measurement in
  the checklist keeps those accounts out. One risk remains: the Person gets whatever somebody else
  wrote in the account. If the measurement shows that this is worse than leaving those people without
  their account, those accounts stay out. The migration record of the application gives the result.
- A human resolves an address that more than one account has, before the Cutover.
- Nobody can detach an account, because no other way in remains. An Account Link ends when the
  account is deactivated or deleted.
- When an application refuses an Account Link, the team follows "When the application refuses the
  Account Link" below.

## The address after the Cutover

ADR-0005 gives the decision: after the Cutover, a Person changes their address only at the Broker.
In each application, `IBERCIVIS_ACCOUNT_ONLY` turns on four things.

- **Every local route that changes the address closes.** Examples are a profile form, an API
  endpoint and allauth's `/accounts/email/` page. The migration record of each application lists
  its routes. In the Django admin the address becomes read-only. Staff change an address only
  through the admin action of the protocol below.
- **The profile page shows the address as read-only**, with a link to the Broker's Account Console.
  There the Person changes it, and the Broker confirms the new address by mail before it changes
  anything (ADR-0005).
- **The application copies the `email` claim onto the account at each sign-in.** It compares
  addresses case-insensitively. If another account of the application already has that address,
  the application changes nothing and writes a log line. The protocol below has no row for this
  case, because it ends without the team. The Broker gives an address to one Person only, so the
  other account is one of two kinds. Either nobody linked it, and it goes when the accounts that
  nobody links are erased. Or its Person changed their Verified Email at the Broker and has not
  signed in here since: their next sign-in copies the new address and frees the old one. Until
  then, the account keeps its old address, and the application sends its mails there.
- **The application clears its stale confirmations.** A confirmation mark is the field that says
  that the address of an account is confirmed, such as `Profile.email_verified`. Some profile forms
  change the address and leave the mark on. A stale confirmation is a mark that is on for an
  address that nobody confirmed. An application with such a form also stores the address that it
  confirmed: the confirmed address. Its local guard compares the two.

After the Cutover, the address of an account without an Account Link cannot change any more,
because every local route is closed. So on the day of the Cutover, a command turns the mark off on
each account without an Account Link whose address is not its confirmed address. A migration cannot
do this. A migration runs at the deploy, weeks before the routes close, and an address that changes
after it keeps its mark. The application keeps the confirmed addresses until the accounts that
nobody links are erased, because the protocol below reads them. The migration record of each
application says whether it needs the command.

## When the application refuses the Account Link

Some Persons arrive at an address that an account of the application has, and the application
refuses the Account Link. The refusal tells them to write to the team through the contact page.
**The team never creates an Account Link by hand.** First the Person gives a proof. Then the team
corrects the data that the local guard reads, and the Person accepts on the usual page. So the
application records the acceptance and the version of the text, as in every other case.

| Case | What the account shows | Proof | What the team corrects |
|---|---|---|---|
| The address changed in a profile form before the Cutover | the confirmed address is not the present one | a code sent to the confirmed address | the confirmed address becomes the present one, and the mark turns on |
| The address was never confirmed, and the measurement keeps these accounts out | the mark is off. The account is active, or inactive because nobody activated it | none is possible: the team judges from the activity of the account | if the activity matches, the mark turns on, and an account that nobody activated becomes active |
| Two accounts have one address, in different letter case | two rows | a code sent to the address, and a question about which account is theirs | the team deactivates the other account, with the consent of its owner if that is another person |
| An administrator deactivated the account | `is_active` is false | none | the person who deactivated it decides. The protocol does not reactivate it |
| The Person changed their Verified Email at the Broker before their first arrival | no account has that Verified Email | a code sent to the address of the account here | the Person sets the old address at the Broker for one sign-in, or the team sets the Verified Email on the account here |

If the Person cannot receive the code, the team judges as in the second row. Each application needs
an admin action that makes these corrections and records who made each one and why. Without that
action, the team would have to write to the production database by hand.

## The mobile release

ADR-0034 gives the decision: each mobile app publishes one release before the Cutover. This is the
contract between that release and its server. The migration record of each application gives the
routes.

- **Every request names the app and its version**, in the header
  `X-Citsci-App: <app>/<version>+<build>`. An example is `X-Citsci-App: geonity/1.4.0+15`. The app
  takes both values from its `pubspec.yaml`. The header has the same name in every mobile app, so
  each server reads it the same way. A server may use the presence of the header as the sign that a
  phone sends the request, and not check the value. Whoever forges the header is only treated as a
  phone.
- **At launch, the app asks for the minimum version.** Below it, the app shows a message to update,
  and stops. It compares the build number, because that is the only part that only grows.
- **At the sign-in screen, the app asks which ways in are open** and shows only those. It reads the
  field `ibercivis_account_only`.
- **The app works with a server that does not have these routes yet.** Then it behaves as the app
  does today.
- **A hidden gesture lets the team sign in before the day.** It makes the app ask the server for the
  Broker sign-in. If somebody else finds the gesture, the Broker refuses them ("Before the day").
- **The review notes for each store name the gesture**, and say that the Broker sign-in waits for the
  server. They give the reviewers an account that the Broker lets in ("Before the day").
- **After publication, the contract only grows.** The server can add to it, but it never removes or
  renames anything that the release reads, and never changes its meaning. Nobody can withdraw an
  installed build, so a server change that breaks the contract breaks phones that we cannot reach.
- **A test in the API of each application sends the requests of this release** and checks the
  answers. It uses the words of that application. It runs in CI on `federation`, and then on `main`.

## The checklist

The checklist, the date and the announcement go in this order:

1. **Every item below holds**, the agreed text of the announcement included. A failed item in any
   application holds the date for all of them.
2. **Ibercivis sets the date**, far enough ahead to send the announcement and then wait the agreed
   period. `docs/specs/spec-legal-basis.md` decides how long that period is.
3. **The announcement goes to every existing account**, at least that period before the date. If it
   goes out late, Ibercivis moves the date, so that the whole period still passes.

Sending the announcement is a condition for performing the day, not for setting the date. It is not
an item below, because the announcement cannot go out before the date is set.

### Shared, done once

- [ ] `docs/specs/spec-legal-basis.md` is complete: a basis for every purpose, a DPIA, review by a DPO
      or a lawyer, new privacy notices for the Broker and every application.
- [x] The Broker's terms screen exists and records acceptance.
- [ ] The text of the per-application step and of the announcement is agreed, as a template.
- [ ] The Broker serves production for the team only, and refuses anybody else. Its operator and
      its backups, with one restore tested, are named.

### Per application

- [ ] **In production with the switch open** (ADR-0027). `federation` is merged into `main` and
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
- [ ] **The address changes only at the Broker** (ADR-0005). The migration record lists every local
      route that changes the address, and the switch closes each one. The profile page links to the
      Account Console, and each sign-in copies the `email` claim.
- [ ] **The stale confirmations are cleared**, where the migration record says that the application
      has them. The command exists, and step 2 of the day runs it.
- [ ] **The admin action of the protocol exists.** It makes the corrections in "When the
      application refuses the Account Link", and it records who made each one and why.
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

## Before the day

Weeks before the date, each application and the Broker are in production (ADR-0027).

- **The public sees each application as it is today.** The maintainer merges its `federation` branch
  into its `main` with the switch open. `docs/agents/external-repos.md`, "A pull request against
  `main`", gives the rules of that merge.
- **An arrival through the Broker at an address that an account already has is refused.** The
  application refuses it, and its page says so before the button.
- **The Broker itself refuses everybody outside the team.** A hidden button alone stops nobody. The
  one exception is the account that the store reviewers use. The Broker lets it in from the submission
  of a mobile release until both stores approve it. `BROKER_OPEN_TO` is the list of addresses that
  the Broker lets in (`docs/broker/open-to.md`).
- **We leave no deploy and no merge for the day.** If we also deployed the code that day, a failure
  would have two possible causes.

## The day

In this order. Each step names what goes wrong if it moves.

1. **Every application enters maintenance.** Ingest and every other write answers 503. A device that
   ingests during the closure writes under credentials that are about to be revoked.
2. **Close every way in, open the Account Link, revoke, then clear the stale confirmations.**
   Revoking first leaves a moment in which a person signs in locally and gets a fresh token that
   survives. An application whose link is still off when step 3 opens the Broker refuses every
   existing account, and an account with no password has no other way in. Clearing the stale
   confirmations before the closure lets a person change an address after the command, and that
   address keeps its mark.
3. **The Broker opens to the public**, with one setting: `docs/broker/open-to.md`, "Change the list, or
   open the Broker". Before step 2, a Person could be created while the old sign-in
   still works, and the two ways in would coexist on the day ADR-0027 says they stop.
4. **Verify, then leave maintenance.** Leaving first means the first real arrivals are the test.

## What is verified

What must be shown, not how. ADR-0029 decides which suite shows it for each application.

- Every way in of the application's own is refused, on every client it has.
- An arrival at an address the application holds and confirmed reaches that account, through the
  per-application step, with nothing re-keyed.
- The same Person then reaches their account in a second application.
- Where the application has machine credentials, the machine process still works with the switch
  closed. If revocation clears them, the application refuses the old credential, issues a new one,
  and accepts the new one.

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
| By what channel existing accounts are told | The maintainers, who know how each application talks to its people |
| What the server shows mobile builds older than ADR-0034's release | Each application's record, with its maintainer |
| The store accounts, who builds and publishes each release, which iOS builds exist, and the dates | The maintainer who holds the store accounts |
| Who operates the Broker in production: hosting, backups, upgrades, secrets | The maintainers (`issue #536`) |
| Whether machine credentials are revoked and reissued, or survive | The maintainers of the applications that have them |
| Whether an application's role as an identity provider to third parties stays or goes | Its maintainer, who knows every deployment of the code; one deployment's database cannot show a client registered on another |
| Whether an address the application never confirmed links, and how duplicates are resolved | The production measurement |
| Whether the Broker tells the old address that the address changed. Today it sends nothing (`docs/notes/2026-12-17-the-broker-tells-the-old-address-nothing.md`) | The maintainers |
| Whether a reversal is per application or for all of them, and when the hashes are deleted | Not yet discussed |

## Out of Scope

- **Accounts under an address no Identity of that Person carries.** They stay unreachable. Moving an
  old account to a new Person may be designed later.
- **Merging two accounts inside one application.** Duplicates are resolved by a human, not merged.
- **Uses of the Person across applications** beyond signing in and linking. Their legal basis is in
  `spec-legal-basis.md`, and they are not part of the Cutover.
- **Moving third-party clients onto the Broker**, if an application's provider role is kept.
