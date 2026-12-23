# Every Brokered App closes its own ways in on one date, and an existing account links when its Person arrives

**The Cutover.** On one date, the Broker opens to the public, and every Brokered App closes every
way in of its own: registration, sign-in, password reset and its own provider buttons, on every
client. Each application also revokes every session and token that it issued to a person. After that,
the Broker is the only way in. An application that keeps a way in of its own also keeps its password
store, and the foundation would then have one store more than before, not fewer. Every application
closes on the same date, because a Person uses several of them. With different dates, the same Person
would have a linked account in one application and need the old password in the next. Registration
closes at the Cutover and not earlier: until then the Broker in production serves only the team, so
a newcomer would have no way in. The closure is configuration, and it does not touch the stored
password hashes. So an application can open its ways in again, until a later step deletes the hashes.

**Before the date, both halves are already in production.** Weeks before, the maintainer of each
application merges its `federation` branch into its `main`, with the switch open. The public sees the
application as it is today. If somebody arrives through the Broker at an address that an account
already has, the application refuses, and its page says so before the button. The Broker itself
refuses everybody outside the team, because a hidden button alone stops nobody. On the day, only
configuration changes: we deploy nothing and merge nothing. If we also deployed the code that day, a
failure would have two possible causes. Two things would change this path: a maintainer who prefers
to deploy production from `federation`, or a conflict between `federation` and `main` that we cannot
resolve before the date.

**The Account Link.** After the Cutover, a Person can arrive with a Verified Email that an account
of the application already has. The application asks them on a page that also shows its own terms.
If they accept, it stores the Person Identifier beside that account and changes nothing else in it.
The proof is control of the mailbox, and only an arrival shows it. We ask for nothing stronger,
because whoever controls the mailbox could already take the account with a password reset. No
application turns the Account Link on before the Cutover. While the old passwords work, somebody can
register with the address of another person, never confirm it, and wait. When that person arrives,
they enter an account whose password somebody else knows. After the Cutover that password opens
nothing, so an address that the application never confirmed links too. One thing remains: the Person
gets whatever somebody else wrote in the account. If the production measurement of an application
shows that this is worse than leaving those people without their account, those accounts stay out. A
human resolves an address that two accounts have. These checks are the local guard. The guard is
code in each application, because the Broker cannot see those accounts and stores nothing about an
Account Link. It is not protocol code, so the argument of ADR-0016 does not apply to it. Nobody can
detach an account, because no other way in remains. An Account Link ends when the account is
deactivated or deleted.

**The terms.** The Broker shows the terms of the sign-in service once, when it creates a Person, and
each application shows its own at the first arrival. We present both as terms and never as consent:
if there is no alternative to accepting, the consent is not free. `docs/specs/spec-cutover.md` gives
the procedure, and `docs/migration/<app>.md` gives what is different in each application.

## Considered Options

- **Each application keeps its own sign-in.** Rejected: the password stores never go away. Each
  application would also have two kinds of people, and the Broker would know only one of them.
- **Each application closes on its own date, or after a period in which linking is voluntary.**
  Rejected: during that time a Person is linked in some applications and not in others, and the
  order of integration decides which.
- **Create Persons or Account Links in bulk, before the date.** Rejected: only an arrival shows
  control of the mailbox. An operator can show it for nobody.
- **Link without asking.** Rejected: somebody may want a separate Person at that application. They
  would also not know that the application decided for them.
- **Link only from a session that the Person opened with the old password.** Rejected as the rule:
  the accounts that most need the link have no password. An application may require it, if its
  migration record gives the reason.
- **A second account at the same address, for a Person who declines.** Rejected. Where the address is
  unique, the second account has no address or an invented one, so password reset and mail break.
  Where it is not unique, as in CitSciSort, the setting that allows it is global in `django-allauth`,
  so it also changes the application's own sign-up. A Person who wants a separate account uses
  another address at the Broker, and that account starts empty.
- **Deploy production from `federation`, or from a release branch without the container recipe.**
  Rejected: the first changes how every application is deployed, and `main` no longer describes
  production. The second is one more branch to keep up to date.
