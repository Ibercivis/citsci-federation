# The Conformance Suite is released, and every Brokered App runs it in its own CI

The Conformance Suite is what the Broker asks of every Brokered App. It runs in two places, against
the Broker alone (ADR-0029):

- **here**, for the composition's applications, LostAtNight and Geonity (ADR-0009);
- **in each outside application's own CI**, on its `federation` branch, from a published release.

A release is `conformance-vX.Y.Z`. It is two public images, a Broker built from the base and testing
realm layers and a runner holding the suite and a Chromium, and one compose file that pins both by
tag and digest. That file is the contract. `conformance/action.yml` is a composite GitHub Action that
fetches and runs it. An application's workflow checks out, starts the application, and uses the
Action with its descriptor.

A release is published only when the composition passes the suite at the tagged commit, run by the
images about to be published. A job then consumes the published release as an application would,
for LostAtNight, before anybody else uses it. `.github/workflows/conformance-release.yaml` does both.

## What a release tests

**Both states, before and after the Cutover** (ADR-0027). An application's CI runs the suite twice.

- **With the switch open**, an account from before the Broker signs in with its email and password
  in the application's own form, and the application still offers its own registration: the
  existing-accounts part. This is how we know that the `federation` branch reaches production with
  the old sign-in and registration still working. The part is removed after the Cutover, together
  with the form it tests.
- **With the switch closed**, every way in of the application's own is refused, and an account from
  before the Broker is reached through the Broker as the same Person: the closed-state part.

`conformance-v0.2.0` adds the closed-state part (issue #530), and CitSciSort, whose switch exists,
runs it first. An application without a switch declares that part absent until it has one.
Reopening the switch in production, if the day goes wrong, is a step of the rehearsal, checked by
hand (issue #475).

## Pins and the signal before a merge

- **An application pins an exact release.** It receives one rolling bump pull request per release
  into its `federation` branch (`issue #487`). Its CI runs on that pull request, so it learns of the
  change in its own repository, private ones included.
- **No matrix of outside applications runs here.** The signal before a merge here is the
  composition's two shapes: LostAtNight's server-rendered confidential client, and Geonity's browser
  front end with a mobile app in the split flow.

## Adding a representative before the merge

A representative is an application whose shape runs here before a merge, outside the composition.

1. **Necessary:** it differs on an axis the Broker sees: client type, where identity is checked (the
   ID token in the browser, or `userinfo` over the back channel), the OpenID Connect library, the
   flow, the sign-out mechanism. Language, framework and database do not count.
2. **Sufficient:** a breakage on record, in a dated note. That means a bump pull request turned red
   by a Broker change the composition did not catch.
3. **Preferred representative:** a public example repository of ours with that shape, over the real
   application.
4. It runs as a row before the merge, outside the composition.
5. It enters and leaves by changing this ADR.

No representative is listed today.

## What the images carry

Development constants only, from `.env`. The Broker is the testing one, never the demo one. No
Identity Source's credentials: they live in `.env.local`, which no release reads. The Mock Identity
Source is not published. The testing layer names it, so its hostname is an alias that resolves while
the Broker imports, and nothing signs in through it.

## Considered Options

- **A runner on the CI host instead of an image.** Rejected by the spike
  (`docs/notes/2026-12-11-a-browser-in-a-container-signs-in.md`): a Chromium in a container on the
  host's network signs in through one issuer, with nothing changed on the application's side.
- **Images referenced by tag.** Rejected: a tag on GHCR can be pushed again, and a pinned release
  would then run something else. The digest is only known after the push, so the compose file is a
  release asset rendered then, not a tracked file.
- **A scheduled job here running every outside application's suite.** Rejected: it needs each
  application checked out and started here, the cost ADR-0009 refused, and it cannot reach a private
  repository's results.

## What would change our mind

- An application-specific breakage that reaches production. The suite then misses something a
  Brokered App's own CI should have caught.
- A shape the composition does not cover breaking more than once. The criterion above then admits a
  representative.
