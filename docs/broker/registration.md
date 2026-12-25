# Registration and the Local Credential

## The sign-in service's terms, once per version

The Broker shows a Person the terms of the sign-in service, and the information
Art. 13 GDPR requires, once, when it creates them
(`docs/specs/spec-cutover.md`, "What a Person sees"). Keycloak's own
`TERMS_AND_CONDITIONS` records when they were accepted but not which terms, and
never asks again. So the action is ours, `citsci-sign-in-terms` in
`sign-in-terms/`. It asks every Person who holds no acceptance of the version
the realm declares, which is every Person on their first sign-in, whichever way
they were created.

- **The version is in `realm/base.json`**, as the action's `config.version`,
  **and the wording is in the `signInTerms*` files of `realm/texts/`**.
  **Changing the wording means changing the version**, or Persons who accepted
  the old wording are recorded as accepting the new one. Changing the version
  asks every Person again at their next sign-in.
- **Accepting records** `signInTermsVersion` and `signInTermsAcceptedAt` on the
  Person. The user profile declares both readable by an administrator and
  editable by nobody, so the Person never sees them and no form can change
  them.
- **Terms, never consent.** Nothing on the page or in the record is named
  consent. The grant screen that follows is Keycloak's consent, and a separate
  thing ("Consent required on every client", above).
- **Declining** records no acceptance, and the application receives
  `access_denied`. The Person already exists by then: Keycloak creates them
  before any required action runs. The action stays pending, so the next
  sign-in asks again.
- **Its priority is after the address and the password.** A registration
  confirms its address and chooses its password first, so the mail goes out
  at the same point it always did.
- **Its accept button is `accept-terms`, not `accept`.** `accept` belongs to the
  grant screen, and the test drivers tell the two pages apart by that name.

`tests/sign-in-terms.test.ts` holds all of it.

## `VERIFY_PROFILE` disabled

Keycloak will not let a Person finish signing in until their first and last
name are filled, because it assumes it owns their Profile. It does not, so the
required action is disabled rather than the Identity being given a name.

## Names are optional

Keycloak's default user profile requires a first and a last name, and stops a
Person arriving through an Identity Source for the first time on a page asking
for them. A name is **Profile**, so the user profile is declared with both
attributes optional. They are kept rather than removed: whether the Broker
should hold a name a source sends at all is a question for the first source
that sends one (#28).

It is declared in `realm/user-profile.json`, not in `realm/base.json`. The
realm format has no field of its own for a user profile, only a `components`
entry whose value is the whole profile as one escaped JSON string, which nobody
can review. So the profile is kept readable in a file of its own, and
`realm/derive.ts` makes the `components` entry from it. If the profile ever
stops being applied, the cases in `tests/mock-identity-source.test.ts` notice:
they stop on "Update Account Information".

## The Local Credential

An email address and a password the Broker holds itself (ADR-0005). The address
is the username, and it counts for nothing until it is confirmed by mail. All
of it is base: a deployment ships it.

**Every required action the realm uses is named in it.** Importing a
`requiredActions` list replaces Keycloak's defaults, so an action left out does
not exist. Without `VERIFY_EMAIL`, an unconfirmed registration signed straight
in — measured.

**The password is chosen after the address is confirmed.** With `verifyEmail`
on, this version's registration form asks for the address and an optional name,
and the link in the mail leads to `UPDATE_PASSWORD`. So until the mailbox
answers, there is no credential at all. `VERIFY_EMAIL` has the lower priority so
that it comes first. The registration step's `always_set_password_on_register_form` would
put the password back on the form; leave it off, or an unconfirmed
registration holds a password.

**The policy is `length(12)` and nothing else.** No composition rules, no
expiry. The import validates the realm's own users against it, which is why
`demo`'s password is long.

**Recovery at an address nobody confirmed asks for the confirmation first.** A
registration that nobody confirmed still has its address, so a Person can ask to
recover a password that they never set. The recovery link does not confirm the
address. Keycloak mails the address again, and only the link in that mail leads
to the password form. So the Person gets three mails: registration, recovery and
confirmation. We refused to confirm the address on the recovery link. That link
proves the same mailbox, but it needs a step of our own in Keycloak's recovery
flow, which we would have to maintain at each upgrade, to save one mail. We would
look at this again if the extra mail causes real support work, or if Keycloak
starts to confirm the address on that link.

**A Person who arrived through an Identity Source adds a password with "Forgot
password?".** They type the address that the Broker has for them, follow the link
in the mail and choose a password. If they are signed in, they can use "Set up
password" in the Account Console, which asks for their session and not for their
mailbox. Their Person Identifier and their Identities stay the same. Registration
refuses them, because their address is already a username. A Person with no
address can use neither path: their source is their only way in until they
confirm an address. The texts of the recovery pages and of the mail fit a first
password as well as a changed one.

ADR-0005 accepts that a mailbox is enough for this. We refused three ways to
prevent it:

- **`reset-password` on `CONDITIONAL`.** The mail link then signs in a Person who
  has no password, with no page, and writes nothing. The same mailbox is still
  enough. Also, the Admin Console cannot show that requirement, so saving the
  flow there would lose it.
- **`resetPasswordAllowed: false`.** It applies to the whole realm, so the Persons
  who have a Local Credential would lose recovery too.
- **A condition or a required action of our own.** It is Java and a copy of the
  recovery flow to maintain at each upgrade, and a mailbox could still do the
  same.

We would look at this again if Keycloak starts to treat a first password
differently from a changed one. The measurements are in
`docs/notes/2026-11-23-adding-a-local-credential-to-a-brokered-person.md`,
`docs/notes/2026-11-24-what-would-turn-off-adding-a-local-credential.md` and
`docs/notes/2026-11-25-a-conditional-reset-password-turns-recovery-into-a-mail-link-sign-in.md`.

**An address changes only once the new one is confirmed.** That is the
`update-email` feature, which `Dockerfile` turns on and says why, with its
`UPDATE_EMAIL` action. The console's button sends the
Person to `kc_action=UPDATE_EMAIL`, and without the feature there is no such
page. Writing `email` straight into the account API is refused for another
reason: the address is the username, and `editUsernameAllowed` is off. Leave it
off. What else that API can and cannot do is in
`docs/notes/2026-11-18-account-rest-api-credential-operations.md`.

The base names its mail server as `${SMTP_HOST}` and `${SMTP_PORT}`. In
`testing` and `demo` they point at the mail catcher `compose.yaml` runs, whose
inbox is at `MAIL_BASE_URL` in `.env`.
