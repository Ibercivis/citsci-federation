# Every Brokered App closes its own ways in on one date, and an existing account links when its Person arrives

On one date, the Cutover, the Broker stops serving only the team and opens to the public, and every
Brokered App closes all its own ways in, registration included. An application that keeps one also
keeps its password store, and has accounts that the Broker does not know. We can undo the closure
until we delete the password hashes.

Weeks before, each maintainer merges `federation` into `main` with the switch open, so on the day
only configuration changes. We would change that path if a maintainer prefers to deploy from
`federation`, or if a conflict cannot be resolved in time.

After the Cutover, if a Person arrives with a Verified Email that an account already has, the
application asks them and links the account. Control of the mailbox is enough proof: it was already
enough to reset the password. No Account Link happens before the Cutover, because somebody could
register with another person's address and wait. That person would then enter an account whose
password somebody else knows. After the Cutover that password opens nothing, so an address that the
application never confirmed links too, unless the production measurement advises against it.
`docs/specs/spec-cutover.md` gives the procedure.

## Considered Options

- **A different date for each application, or a period of voluntary linking.** A Person would need
  the old password in some and not in others.
- **Link only from a session opened with the old password.** The accounts that most need the link
  have no password. An application may require it if its migration record gives the reason.
- **A second account at the same address, for a Person who declines.** Its mail would have no
  address.
