<!-- Research note, not a decision. Measured 21 December 2026 on `maven:3.10.2-eclipse-temurin-27`
     (Maven 3.10.2, Maven Resolver 2.0.26), against a local server that answers 429 to every request. -->

# Maven's retries against Central's refusals

**Verdict.** Maven Resolver 2 reads the retry settings only under the `aether.transport.http.`
prefix. It ignores the `aether.connector.http.` prefix and reports nothing. Dependabot moved the
Maven image of `broker/Dockerfile` from 3.9 to 3.10 on 7 December 2026, in commit `c69c0c4`. Maven
3.10 brings Resolver 2. From that commit until the prefix was corrected, the build waited the
default 30 s for Central, not the 210 s that `MAVEN_RETRY` asked for. On Resolver 2, `intervalMax`
caps each wait, and the retries continue.

**Read on only if** you change `MAVEN_RETRY` in `broker/Dockerfile`, you move its Maven image to
another major version of the resolver, or a build fails on a 429 from Central.

## What each prefix does

The server answered 429 to every request. Maven tried to resolve one plugin and failed.

| Flags | Requests | Time to the failure |
|---|---|---|
| `aether.connector.http.retryHandler.count=1`, `interval=100` | 4 | 32 s |
| none | 4 | 31 s |
| `aether.transport.http.retryHandler.count=1`, `interval=100` | 2 | 2 s |
| `aether.transport.http.retryHandler.count=6`, `interval=10000` | 7 | 212 s |

The first two rows are the same: the resolver dropped the flags. The defaults are three retries at
5 s, and the requests came at +5 s, +10 s and +15 s after the one before.

## How the wait grows

The wait before retry *n* is the interval times *n*. With `count=3` and `interval=1000`, the
requests came at +0, +1, +3 and +6 s. So six retries at 10 s wait 10+20+30+40+50+60 = 210 s. The
measured requests came at +0, +10, +30, +60, +100, +150 and +210 s, with no cap from a default.

With `intervalMax=1500` added, the requests came at +0, +1, +2.5 and +4 s. The second and third waits
were capped at 1.5 s, and all three retries happened. `MAVEN_RETRY` does not set `intervalMax`.

## Why the count stays at six

Central refused for longer than 210 s twice after the count went to six (issue #317). A higher
count adds patience in a straight line. The length of a refusal depends on everyone who shares the
runner's address, not on us. Each raise also needs a higher `timeout-minutes` on the CI job. What
helps is fewer requests to Central: `2026-12-04-compiling-the-broker-extensions-once-per-push.md`.

## Two approaches that did not help

These come from issue #183, issue #116 and PR #207, not from this measurement.

- **`dependency:go-offline` before the build.** It fetched a few hundred artifacts that `package`
  never asks for. `package` then still resolved from Central. `dependency:resolve` was no better.
  The build warms its layer with `package` on the pom alone.
- **A cache mount shared by the Maven stages.** It saved one of the two downloads. It also took the
  dependencies out of the image layer, and it made the stages wait for each other on Maven's lock. It
  did not prevent the failure it was for: that failure happens on the first download into an empty
  cache, and in CI every fresh runner starts with an empty mount.

## How to measure it again

1. Run a server that answers 429 to every request, for example a Python `BaseHTTPRequestHandler`
   that logs the time of each GET.
2. Point a `settings.xml` mirror with `<mirrorOf>*</mirrorOf>` at it.
3. In the Maven image of `broker/Dockerfile`, run
   `mvn -B -s settings.xml <flags> org.apache.maven.plugins:maven-help-plugin:3.5.1:help`.
4. Count the requests and the time between them. If the flags take effect, the count is the
   retry count plus one.
