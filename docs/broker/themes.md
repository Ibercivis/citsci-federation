# The texts and the themes

This file explains where the words and the look of the Broker's pages and mails come from. `realm/`
and `theme/` are in `broker/`.

## The texts of the pages and the mails

Each text that the realm gives Keycloak is a file: `realm/texts/<locale>/<key>.html` for HTML, and
`<key>.txt` for the rest. The key is the name of the Keycloak message that the text replaces, or of
a message that our theme or our extension shows. `realm/derive.ts` refuses a `localizationTexts` in
`base.json`: there, a mail would be one JSON string with every quote escaped, and nobody can review
a mail that way.

- **A newline in a file is part of the text**, except the last one. The text part of a mail shows
  each newline.
- **The texts are not in the theme's `messages_en.properties`.** The texts of the mails and of the
  sign-in pages would then be in two places.

## The login theme

The realm's `loginTheme` is `ibercivis`, in `theme/ibercivis/login/`. It gives the Broker's pages
the look of the Cuenta ibercivis design. The values that it uses are in the "Design values" section
of issue #551.

- **It replaces one template, `login.ftl`, and only restyles the others.** The theme inherits
  `keycloak.v2`, and `css/ibercivis.css` restyles its markup. Keycloak can change a template in any
  release, so somebody must compare a replaced template with the new one at every Keycloak upgrade.
  The tests also find fields and buttons by the ids and classes of `keycloak.v2`. So replace a
  template only when the design needs markup that CSS cannot add. Our `login.ftl` adds the name and
  logo of the Brokered App in the title, the line "Sign in with your ibercivis account", and the
  headline on the panel. The comment at the top of the file names the Keycloak version that it
  copies.
- **The fonts and images are in the theme.** No page of the Broker loads a font, a stylesheet or an
  image from a third party. `tests/theme.test.ts` checks the sign-in page.
- **There is no dark mode**, because the design has no dark version. Without `darkMode=false`,
  `keycloak.v2` turns dark when the system of the Person prefers dark.

A running stack shows a new theme only after a reset (`broker/README.md`, "The realm is applied from
the declaration"). `pnpm broker:reset` resets the Broker alone, and `pnpm apps:reset` the Brokered
Composition. To work on the CSS, mount `theme/ibercivis` into a Keycloak started with `start-dev`.
It caches no theme, so a reload shows each edit.

## The email theme

The realm's `emailTheme` is `ibercivis`, in `theme/ibercivis/email/`. It gives the Broker's mails
the look of the same design.

- **It replaces one template, `html/template.ftl`.** Keycloak renders every HTML mail of the `base`
  email theme inside the `emailLayout` macro of that file. The template of each mail stays
  Keycloak's, and its words are the texts of the realm. Compare this file with Keycloak's at every
  Keycloak upgrade. If the realm does not set the words of a mail, for example the mail that
  confirms a new address, the card surrounds Keycloak's words.
- **What the whole mail needs goes in the layout, not in the words.** The realm's HTML for a mail
  passes through `kcSanitize`, which keeps `class` and simple inline styles but removes `display`
  and `role`. So the layout contains the `<style>` block, the card and the preheader.
- **Each style is also inline**, because some mail programs remove the `<style>` block. For the same
  reason, the button is a table cell with its padding on the cell, not a link shown as a block.
- **The preheader is the message `preheader.<template>`**, for example
  `preheader.email-verification`. The preheader is the line that a mail program shows after the
  subject.
- **The logo is a PNG in `email/resources/img/`.** Gmail and Outlook do not show SVG. The mail links
  the PNG on the Broker's origin, through `url.resourcesUrl`, so the mail loads nothing from a third
  party. A mail program that blocks images shows the `alt` text.
- **The mails load no font.** Gmail and Outlook ignore `@font-face`, so a font that the Broker
  serves would reach only some readers. The others see Helvetica or Arial.

`tests/mail-theme.test.ts` reads the mails in the mail catcher.

### The mail sent when a password is set

`citsci-password-notice`, in `broker/password-notice/`, is an event listener that the realm declares
in `eventsListeners`. It sends a mail to the Person each time they set a password, except the first
password of a registration. Its words are the realm's `eventUpdateCredential*` texts.

- **It is ours, not Keycloak's `email` listener.** That listener sends two mails for each change,
  and one for the first password of a registration.
  `docs/notes/2026-12-21-a-notice-when-a-password-changes.md` gives the reasons and the other
  options.
- **It skips a Person who has the `UPDATE_PASSWORD` required action.** Three things put that action
  on the Person: the registration, a temporary password from an administrator, and an administrator
  who adds the action by hand. Keycloak removes the action only after it saves the password, so that
  Person gets no mail. This is on purpose for a change that an administrator forces, even when the
  new password replaces a real one. If the password policy had an expiry, it would add the action
  too, and the Person would get no mail.
- **A Person who signed in through an Identity Source and adds a password gets the mail.** For that
  Person the password is new, not changed. The mail states only that the account has a new password,
  so it fits both cases.
- **It sends only to a verified address**, and only after the transaction commits. So a change that
  fails sends nothing.

`tests/local-credential.test.ts` counts the mails. `tests/mail-theme.test.ts` compares the mail with
the design.
