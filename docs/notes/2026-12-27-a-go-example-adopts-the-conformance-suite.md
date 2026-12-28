<!-- Research note, not a decision. Measured 27 December 2026 with `Ibercivis/citsci-federation-example`
     (Go 1.27.5, go-oidc 3.22.0, x/oauth2 0.38.0), against the runner and Broker built from the branch of
     issue #491, run as the Action runs a release. -->

# A Go example adopts the Conformance Suite

**Verdict.** An application in a stack that no Ibercivis application uses passes the suite through
the generic client `candidate-confidential`. That application is a Go server that signs in through
go-oidc and x/oauth2. The suite needed one fix: the Action did not give the application's `start`
script the candidate's addresses. Four other points of friction are accepted, each one with the
condition that would reopen it. The descriptor took no change to the suite.

Read on only if you change what the Action gives an application, or the way an outside application
runs the suite, or when a second outside candidate meets one of the points below.

## What passed

The descriptor gives the crossing and anonymous use, and it declares the existing accounts, the
closed state and the mobile split flow absent. With `switch` `open`, the run reported 8 cases. The
4 cases of the crossing and the case of anonymous use passed. The 3 absent parts were reported as
absent.

To check that the suite reads this stack, the example's sign-out sent no `id_token_hint`. The case
"ends its own session and the Broker's" then failed: the Broker stayed on its confirmation page.
With the hint back, the case passed.

## Fixed

- **The `start` script did not get the addresses.** The Action gave `candidate-base-url` and
  `candidate-redirect-uri` to the Broker and to the runner, and not to `start`. So a workflow
  wrote each address twice. The start step now exports both, only when they are given
  (`tests/conformance-action.test.ts`).
- **The hardening tests did not send the redemption of x/oauth2.** x/oauth2 sends the secret in the
  `Authorization` header, and then it leaves `client_id` out of the form. The Broker accepted it,
  but no case showed this. `tests/hardening.test.ts` sends it now, as
  `docs/agents/brokered-app-integration.md` asks for each new library.

## Accepted

- **The Action requires `switch` from an application that has no switch.** The example runs once,
  with `open`. `docs/agents/brokered-app-integration.md` now says that an application with no
  switch runs once. Reopen this if a second application without a switch finds the
  input confusing.
- **A descriptor cannot be type-checked outside the runner.** `#conformance-suite` resolves only
  inside the runner's container, so no editor and no `tsc` in the application's repository reads
  its types. A wrong name fails only when the suite runs. Publishing the types is a second artefact
  to release and to keep in step with the runner. Reopen this if an outside candidate loses a CI
  run to a type error in its descriptor.
- **On Docker Desktop, the runner cannot reach an application started on the computer itself.**
  The runner is on Docker's host network, and on Docker Desktop that network is not the
  computer's. The example's README runs the example in a container on the host network instead.
  CI on a Linux runner is not affected. `2026-12-11-a-browser-in-a-container-signs-in.md` says
  why the runner uses the host network.
- **An outside application learns how to run a release locally only from `action.yml`.** The
  example's README writes the commands out. The Action is the supported way to run a release, so
  this repository does not write them a second time.

## Not friction in the suite

Go on macOS ignores `SSL_CERT_FILE`, so the example reads the Broker's `bundle.crt` itself, as
`EXAMPLE_CA_FILE`. A Go application on Linux could use `SSL_CERT_FILE`.

go-oidc does not compare the nonce. The example compares it itself, and a unit test fails if the
comparison is removed.

The example can receive bump pull requests only after its `main` has the workflow. Before that, the
bump job for the example would fail on each release. So `scripts/conformance-apps.ts` lists it in
a later pull request.
