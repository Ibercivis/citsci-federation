<!-- Research note, not a decision. Measured on this machine on 3 December 2026, against a Pixel 9a
     on Android 17 (API 37) over wireless adb, Geonity's `federation` branch at 386bcf3, the
     composition in `testing` mode, and Flutter 3.38.10. -->

# What a phone needs before it can reach the Brokered Composition

**Verdict.** Three things, and only the first is this repository's. The composition has to serve
the application's API at a name under `localtest.me`; the two ports have to be forwarded onto the
phone's loopback with `adb reverse`; and the proxy's certificate authority has to be installed on
the phone *and* opted into by the application. None of it needs root, and the first is a shell
override of one address rather than a change anybody else sees.

**Read on only if** you are putting a mobile Brokered App on a device — `issue #245` is OpenRed's
— or you are about to override an address `.env` declares and want to know whether it takes.

## `.localhost` is where it stops

Android resolves nothing under `.localhost`: `ping geonity-api.localhost` answers `unknown host`.
`localtest.me` is public DNS pointing at `127.0.0.1`, which is why the Broker already reaches a
phone and the Brokered Apps do not. `adb reverse tcp:8080` and `tcp:8443` then put the Mac's
proxy on the loopback those names resolve to; a request through it comes back with
`Server: WSGIServer`, so the whole chain is phone → tunnel → Caddy → application.

Django needed nothing: the composition sets `ALLOWED_HOSTS: "*"`. Caddy needed nothing either —
its site block is `{$GEONITY_API_BASE_URL}`, read from its own environment.

## The override was being discarded

`scripts/apps-up.sh` sourced `.env` with `set -a` and restored only `BROKER_MODE` afterwards, so
`GEONITY_API_BASE_URL=... pnpm apps:up` reached compose with the file's value and no error. Compose
itself gives the shell precedence; the script was overruling it. `export -p` before the source and
an `eval` after it is the general form of the carve-out that was already there for the mode.

## A user-installed authority is not enough on its own

`flutter_appauth` fetches the discovery document itself, over the platform's HTTP stack, which
ignores a user-installed authority from `targetSdk` 24 up. Chrome trusts one without being asked,
so the sign-in page loads either way and the failure looks like it is not about certificates. The
opt-in is a `network-security-config` naming `<certificates src="user"/>`, which for a debug source
set costs the application eight lines and no protocol code — the measurement ADR-0016 asks for.
Note that such a file also takes over `android:usesCleartextTraffic`, which is ignored once it is
present.

Installing the authority is a person's step: Settings asks for the screen lock's PIN, and there is
no adb path to it on an unrooted phone.

## The fourth thing, which was Geonity's

The authorization code came back and AppAuth dropped it — `No stored state - unable to handle
response` — because `android:taskAffinity=""` on `MainActivity` keeps AppAuth's activities out of
its task. It is Flutter's own template default. Giving AppAuth's activities the same empty affinity
does **not** fix it, which was tried: an empty affinity is the absence of one rather than a name
two activities can share. Upstream says the same
([flutter_appauth#503](https://github.com/MaikuB/flutter_appauth/issues/503)).

Budget for a mobile integration accordingly: the reachable-address work is this repository's and
small, and the application's own manifest is where the time goes.

## Two things that cost an hour and are not defects

The Broker ends an authorization attempt after a few minutes, so a slow run gets `expired_code`
and the page says the login timed out. And once it has signed somebody in it keeps the session in
the browser, so the next attempt returns a code in about 130 ms without rendering a page —
`already_logged_in` in the Broker's events, with `redirected_to_client="true"`. Both read as
failures while driving the phone by hand.
