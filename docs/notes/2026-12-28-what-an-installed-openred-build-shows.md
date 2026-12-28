<!-- Research note, not a decision. Run on 28 December 2026 on a Pixel 9a with Android 17, in Spanish. The three builds are debug builds that we compiled from `Ibercivis/openred-flutter` with Flutter 3.38.10: 1.0.1+3 at `c57c117`, 1.0.0+1 at `5915adf`, and the other 1.0.0+1 at `f29dd08`. They are not the published binaries. The API was `Ibercivis/OpenRed` at `3c66ffc` (`federation`), in its local environment. -->

# What an installed OpenRed build shows when the server refuses its token

**Verdict.** The two older versions behave differently, and the update notice does not reach every
user. With the switch closed, 1.0.1+3 asks the person to sign in, and the sign-in shows the notice.
1.0.0+1 says "Server down" on the track list whatever the API answers, and it shows the notice only
when the person syncs a track or signs in. **1.0.1+3 has no button to sync a track**, and neither
has the code of the R6 release. With the switch open, both versions say "Server down" and neither
one leads the person to the sign-in form. `Ibercivis/OpenRed` PR #37 corrects this for 1.0.1+3 only.

Read on only if you change what the API answers to a build older than R6, or if somebody reports
"Server down" in the OpenRed app.

## What each screen showed

The person signed in with a password while the switch was open. Then we deleted the token in the
API's database, as its expiry after 30 days without use does.

| Screen | Switch | 1.0.0+1 | 1.0.1+3 |
|---|---|---|---|
| Track list | open | "Server down" for a few seconds. The tracks on the phone stay in the list. | The same. |
| Track list | closed | The same as with the switch open. | "Necesitas iniciar sesión para ver tus tracks." and a button that opens the sign-in form. The list also hides the tracks on the phone. |
| Track sync | open | "Sync failed: Token no válido." The track stays on the phone. | No button. |
| Track sync | closed | "Sync failed: " and the whole update notice. The track stays on the phone. | No button. |
| Password sign-in | closed | The whole update notice. | The whole update notice. |
| Launch | both | The main screen, with no message about the token. | The same. |
| Profile, after a new launch | both | The sign-in form. | The sign-in form. |

- **The notice fits on the screen** in both languages, with the font size of the phone at 1.3.
  `APP_DOWNLOAD_URL` was empty, so a longer notice, with the address of the page, was not seen.
- **With the switch open, signing in again repairs 1.0.0+1.** The person opens the profile and signs
  in, and the same track then syncs.
- **With `Ibercivis/OpenRed` PR #37 and the switch open, 1.0.1+3 asks the person to sign in.** We
  ran it the same day, at the commit of that pull request. We started the app with the deleted token.
  The button opened the sign-in form, the password was accepted, and the list loaded again.
- **The button opens the form only if the app started with the refused token.** The profile page
  checks the token once, at launch. When we deleted the token while the app was open, the button
  opened the profile as if the person were signed in. A token that ends after 30 days without use is
  usually refused at a launch.
- **`f29dd08`, the other 1.0.0+1 build, shows the text of the server.** We ran it with the code of
  `Ibercivis/OpenRed` PR #37. With the switch open or closed, "Network error: Exception: Invalid
  token." replaces the track list. After a new sign-in, the tracks come back only when the person
  presses "Reintentar". The other screens are the same as in the table.
- **At the Cutover, 1.0.1+3 shows the notice after a sign-out.** We ran `end_every_sign_in` with the
  app open. The button opened the profile, and the sign-in form appeared after we signed out.
- **The mission and campaign lists load without a valid token**, so the sync dialog opens as usual
  and the refusal comes only at the upload.

## Why the two versions differ

- **Only 1.0.1+3 looks for "invalid token".** In 1.0.0+1, every refused track list becomes a
  "Network error", and the screen shows that as "Server down". So the English answer that
  `Ibercivis/OpenRed` PR #30 added has no effect there.
- **`c57c117` redesigned the track card and removed its sync button.** The function
  `_syncLocalTrack` is still in `lib/features/tracks/tracks_page.dart`, and nothing calls it. This is
  true on every branch of the repository on the day of this note, `federation` included.

## What was not run

- **The published binaries.** The address of the API is compiled into the app, so a published build
  cannot use a local API.
- **A recording.** It needs a measuring device. We wrote the file of the track into the folder of
  the app, in the format that the app saves.
- **Google, registration and iOS.**
