# Every Brokered App closes its own ways in on one date, and an existing account links when its Person arrives

On one date, the Cutover, the Broker opens to the public and every Brokered App closes every way in
of its own. An application that keeps one also keeps its password store, and has accounts that the
Broker does not know. All close together, because a Person uses several applications. Registration
stays open until then, because the Broker first serves only the team. We can undo the closure until
we delete the password hashes.

Weeks before, each maintainer merges `federation` into `main` with the switch open, so on the day
only configuration changes. We would change this path if a maintainer prefers to deploy production
from `federation`, or if we cannot resolve a conflict between the branches in time.

After the Cutover, if a Person arrives with a Verified Email that an account already has, the
application asks them and links the account. Control of the mailbox is enough proof, because whoever
has it could already take the account with a password reset. No Account Link happens before the
Cutover: somebody could register with another person's address and wait. That person would then enter
an account whose password somebody else knows. After the Cutover that password opens nothing, so an
address that the application never confirmed links too, unless the production measurement advises
against it. `docs/specs/spec-cutover.md` gives the procedure.

## Considered Options

- **Each application closes on its own date, or after a period of voluntary linking.** Rejected: a
  Person would have a linked account in one application and need the old password in the next.
- **Link only from a session that the Person opened with the old password.** Rejected as the rule:
  the accounts that most need the link have no password, but an application may require it if its
  migration record gives the reason.
- **A second account at the same address, for a Person who declines.** Rejected: its mail would have
  no address, or the setting that allows it would also change the application's sign-up.
