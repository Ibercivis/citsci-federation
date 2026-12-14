# The end-to-end tests run from Vitest and tolerate a used composition

The end-to-end tests (ADR-0010, seam 3 in the spec) run on the host, from Vitest via `pnpm
test:e2e`, under `tests/e2e/` and their own Vitest config, against a running Brokered Composition.
`pnpm test` never reaches them.

`tests/e2e/` holds every test that needs the Brokered Apps up, not only the ones that need a
browser: a file that needs a browser drives a real Chromium through the `playwright` library, and a
file whose pages need no JavaScript drives them with `fetch` instead. What decides the folder is the
stack a test needs, not the tool.

They never reset the composition and never need it fresh. Every assertion holds on a composition
somebody has already signed into, by hand or by a previous run.

## How they run

- **The `playwright` library, not `@playwright/test`.** One runner and one assertion style for the
  whole repository. The runner's fixtures, retries and parallel workers buy nothing here: the cases
  share one composition and must not interleave.
- **On the host here; in a container on the host's network when released.** `pnpm test:e2e` runs
  on the host. The released runner (ADR-0031) shares the host's network, so its browser opens the
  same addresses, an application's loopback-only dev server included
  (`docs/notes/2026-12-11-a-browser-in-a-container-signs-in.md`). On a container's own network the
  loopback is not the host's, and nothing answers there.
- **Chromium only.** The claim is about the composition, not about browsers.
- **Apart from `pnpm test`.** The suite needs a Broker and nothing else, and CI's `tests` job starts
  only that. The end-to-end tests need every application up, and CI's `e2e-tests` job starts the
  whole composition for them. Mixing them would turn every Broker-only run into a run that skips or
  fails for an absent application.
- **Failing, never skipping, when an application is silent.** A skip is a green run that checked
  nothing, and in CI nobody reads the count.

## What they may rest on

The seed commands refuse a database holding an account they did not create, and the first sign-in
through the Broker writes one. So a composition can be seeded once, and these tests cannot own a
fresh one without `pnpm apps:reset` on every run. That costs minutes and destroys whatever somebody
is clicking through by hand.

They tolerate it instead:

- **The Person is named.** The `demo` Identity the testing realm declares, never "the only account
  there". Each pre-Broker account is a named seeded account.
- **Identifiers are compared with each other, never with a stored value.** The Conformance Suite
  compares the Person Identifier a candidate shows with the `sub` the Broker sends the suite's own
  client (ADR-0029). Which identifier it is does not matter.
- **Consent is optional.** The Broker asks once per Person and application, and an application may
  ask for its own terms on a first arrival. A run accepts either when asked and passes when it is not.
- **"Not asked to sign in again" means no password field.** A consent screen on the way into the
  second application is not a second sign-in. A password field on the Broker's host is one.
- **A fresh browser context per case.** The Broker's session lives in the browser, so the first
  sign-in of a case is always a real one.

The same rules make the tests pointable at a public address. Every address, the Person and each
seeded account are read from the environment, with the composition's values as defaults.

## Considered Options

- **Reset before every run.** Rejected for the reasons above. It would also hide a regression that
  shows only on a second arrival, which is the arrival a Person makes most often.
- **`@playwright/test` as a second runner.** Rejected: two configs, two report formats and two ways
  to skip a case, for fixtures this repository does not need.
- **The fetch-based harness of `tests/brokered-app.ts`.** It runs no JavaScript, and Geonity's and
  OpenRed's sign-in and registration pages exist only once JavaScript has run.

## What would change this

A claim that holds only on an empty composition. That claim needs a reset made part of `pnpm
test:e2e`, not a reset assumed by one case.
