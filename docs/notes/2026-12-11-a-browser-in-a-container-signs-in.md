<!-- Research note, not a decision. Measured 11 December 2026 for issue #482: on macOS with Docker
     Desktop (host networking turned on), and on GitHub's `ubuntu-latest` in run 48769413721. The
     Broker from this repository's `main`; CitSciSort's `federation` at e5d2b5e; Playwright 1.65.2
     in `mcr.microsoft.com/playwright:v1.65.2-noble`. The prototype is the branch `spike/issue-482`,
     never merged. -->

# A browser in a container signs in at CitSciSort through the Broker

**Verdict.** Yes. A Chromium in a container signs the `demo` Identity in at CitSciSort's local
environment through the Broker, with `https://broker.localtest.me:8443/realms/citsci` as the one
issuer for the browser and the API. It worked on a Linux runner and on Docker Desktop. The suite can
ship as a runner image. The runner on the CI host is not needed.

**Use the host's network: `network_mode: host`.** It is the one configuration that works with
nothing changed on the application's side, on Linux and on Docker Desktop alike. The container's
loopback is the host's, so the browser opens the same addresses it opens on the host, a dev server
bound to the loopback included. On Docker Desktop it needs host networking turned on in the
settings. It is off by default.

**Read on only if** host networking is unavailable where the suite must run, or you are writing the
runner's compose file and need the fallback. GitHub Actions refuses `--network` under a job's
`container:` and `services:`, so the runner starts from a step, with `docker run` or `docker
compose`, as the spike did.

## What counted as a sign-in

The driver opens `localhost:3020/login`, presses CitSciSort's button, and signs in at the Broker. It
accepts the consent screen when the Broker shows it. It passes only when CitSciSort's API redeems
the code and the token it answers with reads `demo@example.org`. The API checks the ID token's
`iss` against the issuer it was configured with, so a pass means the browser and the API used the
same issuer.

The browser opens two addresses, not three. CitSciSort's dev server proxies `/api` to the API, so
`localhost:8030` is never opened from the browser.

The Broker's certificate was not trusted, only ignored (`ignoreHTTPSErrors`). Trust was not the
question. The end-to-end tests' certificate pin needs two things in a container, under any
configuration. Node must reach the Broker: `brokerKeyPin()` computes the pin over its own TLS
connection, which `--host-resolver-rules` does not redirect, so under C the launch fails before
Chromium opens. And Node needs the Broker's authority mounted, because it verifies the certificate
before it pins the key.

## The four configurations

The dev server was measured twice on each machine: on the loopback, its default, and on every
address, with `--host`.

| | How the container reaches `localhost:3020` and the Broker | Linux, loopback | Linux, every address | Docker Desktop, loopback | Docker Desktop, every address |
|---|---|---|---|---|---|
| A | `--network host` | pass | pass | pass | pass |
| B | A TCP forwarder on the container's loopback, to `host-gateway`, for 3020 and 8443 | **fail** | pass | **fail** | pass |
| C | Chromium `--host-resolver-rules` mapping `localhost` and `broker.localtest.me` to `host-gateway`'s address | not run | pass | not run | pass |
| D | The Broker's proxy aliased as `broker.localtest.me` on the runner's network, plus B's forwarder for 3020 | not run | pass | not run | pass |

**B, C and D need the application to listen beyond its loopback.** On Linux, `host-gateway` is
the Docker bridge's address on the host, and a server bound to `127.0.0.1` does not answer there.
Docker Desktop fails the same way: its `host-gateway` does not reach a server bound to `[::1]`.
Vite binds to the loopback unless started with `--host`. The failure is `ERR_EMPTY_RESPONSE` on the
first page, and it names nothing. Published Docker ports bind every address, so the Broker answered
in every configuration. C and D were not run against a loopback-only dev server because they reach
it the same way B does.

**C is the fallback.** It needs no process beside the browser: one Chromium flag, built from the
address `host.docker.internal` resolves to inside the container. Chromium accepts a rule for
`localhost`. The page on `localhost:3020` stays a secure context, because that is decided by the
URL and not by the address, so PKCE's digest in the browser runs.

**D is no better than B.** An alias names a container, and a dev server on the host is not one, so
the application still needs the forwarder. D also attaches another compose project's container to a
network that project never declared. Its use is narrower: it shows the Broker can be found by name
on a Docker network with the issuer unchanged, because the proxy listens on 8443 inside its network
as well as outside.

## Dead ends

- **A step marked `continue-on-error` reports `success` when it fails.** The run's step list is all
  green either way, so the verdict here was read from each step's log.
- **The assumption that Chromium will not remap `localhost`.** ADR-0020 says a browser in a container
  resolves `*.localhost` to its own loopback. For plain `localhost`, that holds only until
  `--host-resolver-rules` says otherwise. The composition's `*.localhost` names were not tried, and
  under A they need no rule.
