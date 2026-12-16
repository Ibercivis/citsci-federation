<!-- Research note, not a decision. Read 16 December 2026 from this repository at commit 7c7f8c2;
     from Ibercivis/Geonity's flutter/ at a56caca (main) and b5e38b0 (federation); from
     Ibercivis/openred-flutter at c57c117 (main) and df69529 (federation); from Ibercivis/OpenRed
     at 6e88367 (federation); and from the Apple and Google pages cited below, read the same day.
     What the stores currently ship is assumed to be built from each application's main. -->

# Reaching production around the Cutover

**Verdict.** Until this note, the repository had no path to production. The Cutover needs an
application's switch, its revocation and its Broker sign-in to run in production. Production
follows each application's `main`, and ADR-0009 and `docs/agents/external-repos.md` said `main` is
never touched. So the code the day depends on could not get there.

Mobile adds a second gap:
- A release that signs in only through the Broker cannot be live in the stores before the date
  without locking out whoever installs it early.
- Nothing in an installed build can be made to update, warn or stop. No current build carries any
  such mechanism.

ADR-0033 takes the first gap, ADR-0034 the second, and ADR-0027 and `docs/specs/spec-cutover.md`
now describe the stages between. Four things stay open for the maintainers:
- the Broker's production operations (question 1 of `issue #457`);
- what PRE has to be (question 5);
- the store accounts and dates;
- whether either app has an iOS build in the App Store.

**Read on only if** you plan the production deploy of an application or the Broker, a mobile
release, or the message an installed build shows at the Cutover.

## 1. What the repository said, and where it disagreed

- **`main` is never touched.** It said so in six documents:
  - `AGENTS.md`, line 137;
  - ADR-0009, lines 12 and 42-43;
  - ADR-0019, line 93;
  - `docs/specs/spec-shared-identification.md`, line 203;
  - `docs/orientation/architecture.md`, line 69;
  - `docs/agents/external-repos.md`, lines 18-24 and 35.

  `external-repos.md` also said the composition deploys from `federation` while production keeps
  following `main`.
- **The Cutover needs the closure in production.** ADR-0027 closes every way in "on the day the
  Broker starts serving production". `spec-cutover.md` requires the closure to be a switch and
  verifies the application with it closed. The switch exists only on `federation`:
  - CitSciSort and OpenRed have it;
  - Geonity, the Observatorio and LostAtNight do not (issues #464, #467 and #468).
- **Nothing said which commit production would run.** Several places assumed production deploys
  from `federation`, `docs/migration/openred.md` assumed `main`, and nothing decided either.
- **Mobile pulled two ways.**
  - Issues #469 and #470 asked for a release that "signs in only through the Broker" and is live
    in both stores before the date.
  - Question 4 of issue #457 asked how such a release signs in while the Broker is not yet in
    production.
  - Before the date the two requirements contradict each other.

## 2. What installed mobile builds can do today

| | Geonity (`main`) | OpenRed (`main`) |
|---|---|---|
| Update or force-update library (in_app_update, upgrader, Remote Config) | none | none |
| Push notifications | none | none |
| Version sent to the server | none: `package_info_plus` only displays it | none |
| Password sign-in failure | a fixed message: `login_screen.dart` shows "Error al iniciar sesión. Verifica tus credenciales." | the server's `non_field_errors[0]` or `detail` (`api_service.dart:240-243`) |
| Own Google sign-in failure | a fixed message | the server's text |
| Registration failure | the server's text | the server's field errors or `non_field_errors`, never `detail` |
| Password reset failure | the server's text | not in the app |
| Track sync failure | — | the server's text, as "Sync failed: …"; the track stays on the phone |
| A 401 | clears the stored token and returns to sign-in | retries with the other auth scheme and keeps the token |

The consequences:

- **Neither build can be forced to update or told to stop.** Google Play's immediate in-app update
  is a flow the app itself starts, with a library it ships
  ([in-app updates](https://developer.android.com/guide/playcore/in-app-updates)). A build without
  the library never shows it.
- **The server can still reach some old builds with text.**
  - **OpenRed:** an old build shows the server's text on a refused sign-in and on a failed track
    sync. OpenRed's `IbercivisAccountOnlyMiddleware` already answers 403 with a `detail`. Its text
    tells the reader to sign in with their Ibercivis account, which an old build has no button for.
    `docs/migration/openred.md` holds what its server shows them.
  - **Geonity:** an old build shows server text only on registration and reset, and in the
    signed-in project list. PR #529 builds its proposal on that.
- **The token in `shared_preferences` survives an app update.** A measure aimed at old builds that
  keys on the token alone also reaches new builds. It has to key on something only a new build
  sends.

## 3. What is already built for the new release

Broker sign-in exists on both `federation` branches and on neither `main`:
- **Geonity:** `flutter_appauth`, the custom scheme of ADR-0022, `ibercivis_account.dart` and the
  login screen.
- **OpenRed:** the same, plus the Account Link dialog (`ibercivis_account_link_dialog.dart`).

So a release that includes the Broker button, hidden until the server says to show it, mostly
puts code that already exists behind the server's answer.

## 4. The stores

- **Apple.** App Review "typically review[s] at least 50% of submissions in less than 24 hours and
  90% in less than 48 hours"
  ([App Review](https://developer.apple.com/distribute/app-review/)).
  - A phased release reaches users with automatic updates over 7 days.
  - Anyone can still download the update by hand at any time.
- **Google Play.** Updates are "processed and published as soon as possible". Some apps get
  "extended reviews, which may result in review times of up to 7 days or longer in exceptional
  cases" ([Publish your app](https://support.google.com/googleplay/android-developer/answer/9859751)).
  - A staged rollout is a percentage the developer raises by hand. It is available for updates
    only, never for a first publication
    ([staged rollouts](https://support.google.com/googleplay/android-developer/answer/6346149)).
- **The lead time to plan around is not the review.** Review takes days. What decides the date is
  how long installed builds take to update once the release is live, and no store can force that.
  The measure is each store's version distribution after the release. Only the store accounts
  show it.

A Geonity iOS build exists on `federation`. It offers a password and the Broker, and no Google
(`docs/migration/geonity.md`). Whether any iOS build of Geonity or OpenRed is in the App Store, and
under whose account, is not visible from the repositories. The same holds for whether any Android
build is distributed outside Google Play.

## 5. Not answered here

- **The Broker in production:** where Keycloak and its database run, who operates it, backups with
  a tested restore, upgrades, and secrets (question 1 of `issue #457`). Nothing in this repository
  plans it. PR #428's unmerged note is the starting point.
- **PRE** (question 5). The rehearsal (`issue #475`) needs something close to production. The
  staging of ADR-0026 is the nearest thing that exists.
- **Rollback per application** on the day (question 3). ADR-0027 leaves "per application or for all
  five" undecided.
