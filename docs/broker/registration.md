# Registration and the Local Credential

This file explains what the Broker asks a new Person for: the terms, the names, and the password of
a Local Credential. `realm/` and `sign-in-terms/` are in `broker/`.

## The sign-in service's terms, once per version

The Broker shows each new Person the terms of the sign-in service, and the information that Art. 13
GDPR requires (`docs/specs/spec-cutover.md`, "What a Person sees"). Keycloak's own
`TERMS_AND_CONDITIONS` records when somebody accepted, but not which terms, and it never asks again.
So the required action is ours: `citsci-sign-in-terms`, in `sign-in-terms/`. It asks every Person
who has not accepted the version that the realm declares.

- **The version is `config.version` of the action, in `realm/base.json`. The words are the
  `signInTerms*` files in `realm/texts/`.** **If you change the words, change the version too.**
  Otherwise the Broker records that the Persons who accepted the old words accepted the new ones. A
  new version asks every Person again at their next sign-in.
- **When a Person accepts, the Broker records** `signInTermsVersion` and `signInTermsAcceptedAt` on
  the Person. Only an administrator can read them, and no form can change them.
- **They are terms, never consent.** Nothing on the page or in the record uses the word consent. The
  grant screen that follows is Keycloak's consent, and it is a separate thing
  (`docs/broker/clients.md`, "Consent required on every client").
- **When a Person declines**, the Broker records nothing, and the application receives
  `access_denied`. The Person already exists, because Keycloak creates them before it runs a
  required action. The next sign-in asks again.
- **The terms come after the address and the password.** So a registration sends its mail before it
  shows the terms.
- **The button that accepts is `accept-terms`, not `accept`.** The grant screen uses `accept`, and
  the tests tell the two pages apart by that name.



## Names are optional

Keycloak's default user profile requires a first and a last name. A Person who arrives through an
Identity Source for the first time then stops at a page that asks for them. A name is **Profile**,
which the Broker does not own, so in our user profile both are optional. For the same reason, the
realm disables `VERIFY_PROFILE`, a required action that stops a sign-in until the Person has both
names. We did not remove the two attributes. When we add the first source that sends a name, we
decide whether the Broker stores it (issue #28).

The user profile is in `realm/user-profile.json` and not in `realm/base.json`. The realm format
accepts it only as one escaped JSON string, which nobody can review. `realm/derive.ts` makes that
string from the file. If the profile stops being applied, the cases in
`tests/mock-identity-source.test.ts` stop at "Update Account Information".

## The Local Credential

A Local Credential is an email address and a password that the Broker stores (ADR-0005). The address
is the username, and it has no value until the Person confirms it by mail.

**The realm names every required action that it uses.** A `requiredActions` list replaces the
defaults of Keycloak, so an action that is not in the list does not exist. Without `VERIFY_EMAIL`, a
registration that nobody confirmed can sign in.

**The password is chosen after the address is confirmed.** The registration form asks for the
address and an optional name, and the link in the mail leads to `UPDATE_PASSWORD`. So there is no
credential until somebody answers the mail. `VERIFY_EMAIL` has the lower priority number, so it
comes first. Leave `always_set_password_on_register_form` off in the realm's `citsci registration
form` flow. It puts the password back on the form, and then a registration that nobody confirmed has
a password.

**The policy is `length(12)` and nothing else.** It has no rules about types of character, and no
expiry. The import applies it to the users of the realm file too, so the password of `demo` is long.

**Recovery at an address nobody confirmed asks for the confirmation first.** A registration that
nobody confirmed still has its address, so a Person can ask to recover a password that they never
set. The recovery link does not confirm the address. Keycloak mails the address again, and only the
link in that mail leads to the password form. So the Person gets three mails: registration, recovery
and confirmation. We refused to confirm the address on the recovery link. That link proves the same
mailbox, but it needs a step of our own in Keycloak's recovery flow. We would have to maintain that
step at each upgrade, to save one mail. We would reopen this if the extra mail causes real support
work, or if Keycloak starts to confirm the address on that link.

**A Person who arrived through an Identity Source adds a password with "Forgot password?".** They
type the address that the Broker has for them, follow the link in the mail and choose a password. If
they are signed in, they can use "Set up password" in the Account Console, which asks for their
session and not for their mailbox. Their Person Identifier and their Identities stay the same. They
cannot register, because their address is already a username. A Person with no address can use
neither path: their source is their only way in until they confirm an address. The texts of the
recovery pages and of the mail fit a first password and a changed one.

ADR-0005 accepts that a mailbox is enough for this. We refused three ways to prevent it:

- **`reset-password` on `CONDITIONAL`.** The mail link then signs in a Person who has no password,
  with no page, and writes nothing. The same mailbox is still enough. Also, the Admin Console cannot
  show that requirement, so saving the flow there would lose it.
- **`resetPasswordAllowed: false`.** It applies to the whole realm, so the Persons who have a Local
  Credential would lose recovery too.
- **A condition or a required action of our own.** It is Java and a copy of the recovery flow to
  maintain at each upgrade, and a mailbox could still do the same.

We would reopen this if Keycloak starts to treat a first password differently from a changed one.
The measurements are in `docs/notes/2026-11-23-adding-a-local-credential-to-a-brokered-person.md`,
`docs/notes/2026-11-24-what-would-turn-off-adding-a-local-credential.md` and
`docs/notes/2026-11-25-a-conditional-reset-password-turns-recovery-into-a-mail-link-sign-in.md`.

**An address changes only after the Person confirms the new one.** The `update-email` feature does
this, with its `UPDATE_EMAIL` action. `broker/Dockerfile` turns the feature on. The button in the
Account Console sends the Person to `kc_action=UPDATE_EMAIL`, and that page does not exist without
the feature. The account API refuses to write `email` directly, because the address is the username
and `editUsernameAllowed` is off. Leave it off. The verdict of
`docs/notes/2026-11-18-account-rest-api-credential-operations.md` says what else that API can do.

The base names its mail server as `${SMTP_HOST}` and `${SMTP_PORT}`. `.env` gives the values, and
the address of the inbox of the mail catcher, `MAIL_BASE_URL`.
