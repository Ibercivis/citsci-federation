# The texts and the themes

## The texts of the pages and the mails

Each text the realm gives Keycloak is a file of its own,
`realm/texts/<locale>/<key>.html` for HTML and `<key>.txt` for the rest. The
key is the name of the Keycloak message that the text replaces, or of a message
that our theme or our extension shows. `realm/derive.ts` refuses a
`localizationTexts` in `base.json`: there, a mail would be one JSON string with
every quote escaped, and nobody can review a mail that way.

- **A newline in a file is part of the text**, except the last one. The text
  part of a mail shows each newline.
- **The texts are not in the theme's `messages_en.properties`.** The texts of
  the mails and of the sign-in pages would then be in two places.

## The login theme

The realm's `loginTheme` is `ibercivis`, in `theme/ibercivis/login/`. It gives
the Broker's pages the look of the Cuenta ibercivis design. The values it uses
are in the "Design values" section of issue #551.

- **It replaces one template, `login.ftl`, and only restyles the others.**
  The theme inherits `keycloak.v2`, and `css/ibercivis.css` restyles the
  markup of that theme. Keycloak can change a template in any release, so a
  replaced template must be compared with the new one at every Keycloak
  upgrade. The tests also find fields and buttons by the ids and classes of
  `keycloak.v2`. So replace a template only when the design needs markup that
  CSS cannot add. `login.ftl` is replaced for the sign-in page: the name and
  logo of the Brokered App in the title, the line "Sign in with your ibercivis
  account", and the headline on the panel. The comment at the top of the file
  names the Keycloak version that it copies.
- **The fonts and images are in the theme.** No page of the Broker loads a
  font, a stylesheet or an image from a third party. `tests/theme.test.ts`
  fails when a stylesheet or an image of the sign-in page comes from another
  origin.
- **There is no dark mode**, because the design has no dark version. Without
  `darkMode=false`, `keycloak.v2` turns dark when the system of the Person
  prefers dark.

A running stack shows the theme only after a reset, because Keycloak imports
the realm that names the theme only into an empty database. Each stack has its
own database. Reset the Broker alone with `pnpm broker:reset`, and the Brokered
Composition with `pnpm apps:reset`. A reset deletes all the data of its stack.
To work on the CSS, mount `theme/ibercivis` into a Keycloak started with
`start-dev`, which caches no theme, so a reload shows each edit.

## The email theme

The realm's `emailTheme` is `ibercivis`, in `theme/ibercivis/email/`. It gives
the Broker's mails the look of the Cuenta ibercivis design.

- **It replaces one template, `html/template.ftl`.** Keycloak renders every
  HTML mail of the `base` email theme inside the `emailLayout` macro of that
  file. The template of each mail stays Keycloak's, and its words are the
  realm's `localizationTexts`. Compare this file with Keycloak's at every
  Keycloak upgrade. A mail whose words the realm does not set, for example
  the mail that confirms a new address, gets the card around Keycloak's words.
- **What the whole mail needs goes in the layout, not in the words.** The
  realm's HTML for a mail passes through `kcSanitize`, which keeps `class`
  and simple inline styles but drops `display` and `role`. So the layout
  contains the `<style>` block, the card and the preheader.
- **Each style is also inline.** Some mail programs drop the `<style>` block.
  So the button is a table cell with its padding on the cell, not a link
  shown as a block.
- **The preheader is the message `preheader.<template>`**, for example
  `preheader.email-verification`. The preheader is the line a mail program
  shows after the subject.
- **The logo is a PNG in `email/resources/img/`.** Gmail and Outlook do not
  show SVG. The mail links the PNG on the Broker's origin, through
  `url.resourcesUrl`, so the mail loads nothing from a third party. A mail
  program that blocks images shows the `alt` text.
- **The mails load no font.** Gmail and Outlook ignore `@font-face`, so a
  font that the Broker serves would reach only some readers. The others see
  Helvetica or Arial.

`tests/mail-theme.test.ts` reads the mails in the mail catcher.

### The mail sent when a password is set

`citsci-password-notice`, in `password-notice/`, is an event listener. It
sends a mail to the Person each time they set a password, except the first
password of a registration. The realm declares it in `eventsListeners`, as it
declares `citsci-end-sessions-of-an-unaffirmed-address`. Its words are the
realm's `eventUpdateCredential*` texts.

- **It is ours, not Keycloak's `email` listener.** That listener sends two
  mails for each change, and one for the first password of a registration.
  `docs/notes/2026-12-21-a-notice-when-a-password-changes.md` gives the
  reasons and the other options.
- **It skips a Person who has the `UPDATE_PASSWORD` required action.** The
  registration, an administrator's temporary password, and an administrator
  who adds the action by hand put that action on the Person. Keycloak removes
  the action only after it saves the password. So a Person who has the action
  gets no mail. This is on purpose for a change that an administrator forces,
  even when the new password replaces a real one. A password expiry in the
  policy would add the action too, and then send no mail.
- **A Person who signed in through an Identity Source and adds a password
  gets the mail.** For that Person the password is new, not changed. The mail
  states only that the account has a new password, so it fits both cases.
- **It sends only to a verified address.** It sends after the transaction
  commits, as Keycloak's own listener does, so a change that fails sends
  nothing.

`tests/local-credential.test.ts` counts the mails. `tests/mail-theme.test.ts`
compares the mail with the design.
