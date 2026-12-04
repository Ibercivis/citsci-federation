<!-- Research note, not a decision. Measured on 4 December 2026 with Docker 29.8.2 and Compose
     5.5.0 on macOS, against `broker/Dockerfile` as `issue #317` left it, and on GitHub Actions
     run 47316695313 (PR #367, first attempt) against run 47317092151 and 47317092133 of the same
     morning, which still built three times. The cache: run 47316925963 (PR #369), attempts 1
     and 2. -->

# Compiling the Broker's extensions once per push

**Verdict.** The two Maven stages of `broker/Dockerfile` are the only part of the Broker's image
build that asks Maven Central for anything, and their output is two jars of 22 kB in total. Those
jars are identical whatever `BROKER_MODE` is. A build given them ready-made in its context never
resolves the Maven image, and it puts byte-identical jars into the image. So one CI job can compile
them and hand them to the three that build the image. A push then asks Central for about **1,520**
artifacts instead of about **4,560**, and the retry for Central lives in one job instead of three.
On a runner the three jobs end about when they did before: waiting for the jars costs what not
compiling them saves. With the Maven layers kept in GitHub's cache, a run whose poms have not
changed asks Central for **nothing**: 0 artifacts, in 21 s.

**Read on only if** you are changing how the Broker's image gets its jars, moving the
`broker-extensions` job, or touching its cache.

## What was measured

| Build | What it did |
| --- | --- |
| `--target extensions-maven --output type=local` | Wrote `person-identifier.jar` (4,613 bytes) and `verified-email.jar` (17,574 bytes), and nothing else |
| Whole image, `EXTENSIONS_FROM=context`, jars in `broker/extensions/` | Loaded metadata for `node` and `keycloak` only. No line of the log names Maven, and no `mapper` or `condition` step ran |
| Whole image, no `EXTENSIONS_FROM` | The same stage graph as before the change: both Maven stages, then `extensions-maven` |
| Both images, `sha256sum` of `/opt/keycloak/providers/*.jar` | Identical, jar for jar |
| `EXTENSIONS_FROM=context` with `broker/extensions/` absent | Failed at once: `"/extensions/verified-email.jar": not found` |

`docker compose config` with `EXTENSIONS_FROM` unset renders no such build argument, so the
Dockerfile's default applies and a local build's configuration and its config hash are unchanged.
Set, it renders `EXTENSIONS_FROM: context`.

## Why it has to be one workflow

An artifact reaches only the jobs of the run that uploaded it. `e2e-tests` was a workflow of its
own, so it could not read the jars. It is now a job of `ci.yaml`, and a job-level `if:` keeps it to
pull requests.

## The trap in `needs:`

`tests` and `base` are required by name. A job skipped because the job it needs failed counts as
passed for a required check. So a pull request that broke the Java would have shown `tests` and
`base` as satisfied. The three jobs run with `if: ${{ !cancelled() }}`, and the download fails when
there is nothing to download.

## On a runner

`broker-extensions` asked Central for **1,536** artifacts, counted as `Downloading from central`
lines, and took 38 s. `tests`, `base` and `e2e-tests` logged none of those lines and ran no `mvn`
step.

Time from the start of the run to the end of each job, one run on each side:

| Job | Three builds | One compile, handed over |
| --- | --- | --- |
| `tests` | 2:36 | 2:40 |
| `base` | 2:16 | 2:17 |
| `e2e-tests` | 9:17 | 8:03 |

`e2e-tests` varies by minutes with Ubuntu's mirror
(`2026-12-01-what-the-e2e-tests-cost-a-ci-run.md`), so its gap is noise, not a gain.

## The cache kept between runs

`broker-extensions` builds on a `docker-container` builder with `--cache-from` and `--cache-to
type=gha,mode=max` (`issue #366`). Same commit, same pull request, two attempts:

| Attempt | Cache | Requests to Central | Maven steps | Exporting the cache | Job |
| --- | --- | --- | --- | --- | --- |
| 1 | empty | 1,536 | run | 86.5 s | 2:21 |
| 2 | written by 1 | **0** | all `CACHED` | 1.4 s | 0:21 |

The first export writes every layer of both Maven stages, base image included. It takes most of the
cold job and is paid once per new key: a pom change, a moved `maven:3.9-eclipse-temurin-26`, or an
entry GitHub evicted after seven days unused. Later runs find the layers already there.

In attempt 2 the three consumers downloaded the artifact that attempt uploaded and passed. A re-run
of a consumer alone, which reads an artifact from an earlier attempt, was not exercised.
