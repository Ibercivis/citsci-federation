<!-- Research note, not a decision. Measured on this machine on 2 December 2026, against
     Geonity's `federation` branch at 49ec2a8, a Pixel 9a on Android 17 (API 37), Android SDK
     platform 36 with build-tools 36.0.0, and Temurin 17.0.18. -->

# A Flutter lockfile names the SDK that wrote it

**Verdict.** Geonity's mobile client builds with **Flutter 3.38.x** — 3.38.10 and Dart 3.10.9 here.
Nothing in that repository says so in words, and `flutter` on `PATH` is whatever Homebrew installed
last. The lockfile is what says it: six packages the Flutter SDK pins to exact versions are written
into `pubspec.lock` by every `pub get`, so the six name the SDK that ran. Use any other, and the
build either fails or silently rewrites those six — a diff that announces the project's SDK moved,
which ADR-0017 reserves to the application.

**Read on only if** you are about to run `pub get` or build a Flutter Brokered App, you are reading
a `pubspec.lock` diff you did not intend, or you want the three failures that bracket the version.

## Reading the version off the lock

`packages/flutter/pubspec.yaml` pins `characters`, `material_color_utilities`, `meta` and
`vector_math`; `packages/flutter_test/pubspec.yaml` pins `matcher` and `test_api`. Geonity's
committed lock holds `1.4.0`, `0.11.1`, `1.17.0`, `2.2.0`, `0.12.17`, `0.7.7` — the set every
3.38.x release pins, and no other release line. The three neighbouring lines differ:

| | characters | mcu | meta | vector_math | matcher | test_api |
|---|---|---|---|---|---|---|
| 3.35.x | 1.4.0 | 0.11.1 | 1.16.0 | 2.2.0 | 0.12.17 | 0.7.6 |
| **3.38.x** | **1.4.0** | **0.11.1** | **1.17.0** | **2.2.0** | **0.12.17** | **0.7.7** |
| 3.41.9 | 1.4.1 | 0.13.0 | 1.17.0 | 2.2.0 | 0.12.19 | 0.7.10 |
| 3.50.1 | 1.4.1 | 0.13.0 | 1.19.0 | 2.4.4 | 0.12.20 | 0.7.12 |

Checking a candidate costs one command and no download:

```sh
git -C <flutter-clone> show <tag>:packages/flutter/pubspec.yaml | grep -E '^  (characters|meta):'
```

## What the wrong SDK does

- **3.50.1**, Homebrew's cask today. `assembleDebug` refuses the Gradle wrapper: minimum AGP 9.1.1
  since `ce6e766ad1c` (6 Oct 2026), and Geonity pins AGP 8.11.1 with Gradle 8.14.
  `--android-skip-build-dependency-validation` skips only the check — the build then dies inside
  Flutter's own Gradle plugin on `ApplicationExtension.getDefaultConfig()`.
- **3.47.9 and 3.44.x.** `flutter_quill` 11.5.0 does not implement `TextInputClient.onFocusReceived`,
  which the framework added in 3.44.0 (`79218a376c4`). A plugin the application pins, failing
  against a framework it never saw.
- **Any of them.** `pub get` rewrites the six. On 3.41.9 that was four moved pins beside the one
  real addition, and the real one is invisible in the noise.

The two bounds are independent, and they meet: AGP rules out 3.44 upward from one side, the Quill
plugin rules out 3.44 upward from the other, and `sdk: ^3.10.4` rules out everything below 3.38.

## Two defects this turned up

- `lib/config/secrets.example.dart` does not declare `observationsApiKey`, which
  `lib/config/app_config.dart` reads. Copying the example to `secrets.dart`, as that file's own
  comment instructs, does not compile. Geonity's, and older than this integration.
- `pubspec.yaml` on `federation` declares `flutter_appauth: ^12.1.0` and the committed
  `pubspec.lock` has no entry for it, nor does macOS's `GeneratedPluginRegistrant.swift`. Ours:
  Geonity `PR #34` added the dependency with no Flutter SDK anywhere to regenerate them.

## What was not reached

The Ibercivis sign-in itself. The app runs on the device, and the flow needs the phone to resolve
the composition's addresses and to trust the proxy's certificate authority — `flutter_appauth`
fetches discovery over the app's own stack, which ignores a user-installed CA on `targetSdk` 24 and
above.
