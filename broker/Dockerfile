# The Broker's OpenID provider: Keycloak at a pinned version, plus the three
# extensions this repository adds to it — the Person Identifier mapper, the
# rules that keep an address nobody verified from reaching a Person, and the
# page that shows the sign-in service's terms — and the realm it imports.
#
# They are compiled here rather than committed: the repository carries no
# binaries, and building inside a Maven container means nobody needs Java on
# their machine to work on it.
#
# One stage each, because one jar each: any of them can be lifted out of this
# repository on its own.

# How long Maven waits when Maven Central refuses a request with a 429, the
# failure this build has most often. The wait before each retry is the
# interval times the attempt number. So six retries at 10 s wait
# 10+20+30+40+50+60 = 210 s. The default is three retries at 5 s, 30 s in
# total, and Central's refusals last longer than that.
#
# The resolver reads these settings only under the `aether.transport.http.`
# prefix. It ignores a property it does not know, and it reports nothing. A
# wrong prefix therefore leaves the 30 s default, and the build still passes.
# Before you change these flags or the Maven image, measure them as
# `docs/notes/2026-12-21-maven-retries-against-central.md` describes. The note
# also says why the count stays at six.
ARG MAVEN_RETRY="-Daether.transport.http.retryHandler.count=6 -Daether.transport.http.retryHandler.interval=10000"

# Where the jars come from: `maven` or `context`. The `extensions` stage
# below says what each one means.
ARG EXTENSIONS_FROM=maven

# Every Maven stage copies `maven-settings.xml` into the user settings, so that
# they resolve from Central alone. The file says why.

FROM maven:3.10.2-eclipse-temurin-27 AS mapper
ARG MAVEN_RETRY
# Both `mvn` lines below read it, so neither carries the flags itself.
ENV MAVEN_ARGS="${MAVEN_RETRY}"
WORKDIR /build
# The pom alone first, and `package` run on it before any source exists. That
# is the layer a Java-only edit reuses, and `package` is what warms it,
# because `package` is what follows: the same lifecycle resolves the same
# plugins and the same classpath. The second line then compiles against a
# repository that is already complete, which `PR #207` measures by running it
# with `--offline`.
#
# `dependency:go-offline` ran here until `issue #183` counted it, and it was
# over-inclusive and under-inclusive at once: it fetched a few hundred
# artifacts `package` never asks for, and still left `package` resolving from
# Central. The one thing it is named for, leaving the repository complete, is
# the thing it did not do. `PR #207` has the counts, for it and for
# `dependency:resolve`, which was measured at the same time and is no better.
#
# No `mvn` line here names a plugin by its `dependency:`-style prefix, and the
# next one added must not either: a prefix is resolved by two metadata requests
# to Central, and that lookup failed on its own twice in one day (`issue
# #114`). `go-offline` was the only goal that needed a plugin named at all, so
# its coordinate left with it.
#
# A cache mount shared by the two Maven stages was tried and reversed
# (`issue #116`). It saved one of the two downloads, and for that it took the
# dependencies out of the layer and serialised the stages on the lock that
# keeps two Maven processes out of one local repository. What it could not do
# is prevent the resolution failure it was aimed at, which lands on the first
# download into an empty cache — and in CI a mount starts empty on every
# fresh runner. That is all `issue #116` measured. A cache kept between runs
# is a different thing, and CI keeps these layers in one (`issue #366`): the
# `broker-extensions` job in `.github/workflows/ci.yaml` says how.
#
# The warm-up runs loud, so that a refusal from Central says which request it
# refused. `--quiet` keeps an HTTP status, which the `[ERROR]` summary carries
# either way, and drops the `Downloading from central:` line that names the
# request. The second line keeps `--quiet` and gives up nothing for it: it
# resolves from a complete repository, so it has no download to report.
COPY maven-settings.xml /root/.m2/settings.xml
COPY person-identifier/pom.xml .
RUN mvn --batch-mode package
COPY person-identifier/src ./src
RUN mvn --batch-mode --quiet package

FROM maven:3.10.2-eclipse-temurin-27 AS condition
ARG MAVEN_RETRY
ENV MAVEN_ARGS="${MAVEN_RETRY}"
WORKDIR /build
COPY maven-settings.xml /root/.m2/settings.xml
COPY verified-email/pom.xml .
RUN mvn --batch-mode package
COPY verified-email/src ./src
RUN mvn --batch-mode --quiet package

FROM maven:3.10.2-eclipse-temurin-27 AS terms
ARG MAVEN_RETRY
ENV MAVEN_ARGS="${MAVEN_RETRY}"
WORKDIR /build
COPY maven-settings.xml /root/.m2/settings.xml
COPY sign-in-terms/pom.xml .
RUN mvn --batch-mode package
COPY sign-in-terms/src ./src
RUN mvn --batch-mode --quiet package

# The jars, and nothing else, for the image below to copy. They can come
# from two places, and EXTENSIONS_FROM picks one:
#
# - `maven`, the default: the stages above compile them. Every build does
#   this unless it is told otherwise.
# - `context`: they are taken ready-made from `extensions/` in the build
#   context, and the stages above never run. CI uses this. One job compiles
#   the jars once per run and hands them to every job that builds this image,
#   so a push asks Central for them once instead of three times (`issue #317`).
#
# BuildKit builds only the stages the target reaches, and the `FROM` below
# chooses which of the two it reaches.
FROM scratch AS extensions-maven
COPY --from=mapper /build/target/person-identifier.jar /
COPY --from=condition /build/target/verified-email.jar /
COPY --from=terms /build/target/sign-in-terms.jar /

FROM scratch AS extensions-context
COPY extensions/person-identifier.jar extensions/verified-email.jar extensions/sign-in-terms.jar /

FROM extensions-${EXTENSIONS_FROM} AS extensions

# The realm Keycloak imports, derived from the declaration in `realm/` for one
# mode: `testing`, `production` or `demo`, from BROKER_MODE in `.env`. There is no
# default, and `derive.ts` refuses anything else, so an image cannot be built
# without saying which Broker it is. The same Node as the Mock Identity
# Source's, which runs TypeScript by stripping the types.
# MOCK_IDENTITY_SOURCE_ISSUER is written into the testing layer here, and a
# testing build without it fails.
FROM node:26.15.1-alpine AS realm
ARG BROKER_MODE
ARG MOCK_IDENTITY_SOURCE_ISSUER
WORKDIR /realm
COPY realm/ ./
RUN node derive.ts "$BROKER_MODE" "$MOCK_IDENTITY_SOURCE_ISSUER" > realm-citsci.json

# The version is pinned and does not move on its own. Two reasons:
#
# 1. `verified-email/` reads the `email_verified` the identity provider sent,
#    and the note saying a Person was just registered, out of Keycloak fields
#    that no public API promises. A version that renamed or moved the first
#    leaves our rules finding nothing — "nobody verified this address", so the
#    Broker refuses sign-ins it ought to allow, which breaks safe and quietly.
#    The second breaks the other way: finding nothing there means no address is
#    taken off anybody. Its GitHub provider extends Keycloak's own and
#    overrides two of its methods, so it compiles against that class.
# 2. Whether an address counts as verified is decided by this version, and a
#    security property of the design rests on that answer (ADR-0004).
#
# An upgrade is therefore: change this line, rebuild, run `pnpm test`, and read
# what it says before trusting it. Every pom compiles against the same version,
# so they move with it or not at all.
#
# Downwards there is a floor: 26.8.0. Below it, Keycloak reads a brokered
# address and the verdict on it out of two different responses, so
# `verified-email/` finds no verdict for whichever address arrived. Everyone
# then counts as unaffirmed, and a Person their own source verified is asked
# for an address again. Measured on 26.7.1 in
# `docs/notes/2026-11-23-trust-email-and-userinfo.md`.
FROM quay.io/keycloak/keycloak:26.8.1
# The repository the image comes from, which links the package to it when a
# Conformance Suite release publishes this image to GHCR, so the release
# workflow's token may push the next version (ADR-0031).
LABEL org.opencontainers.image.source="https://github.com/Ibercivis/citsci-federation" \
  org.opencontainers.image.description="The Broker: Keycloak with this repository's extensions and realm" \
  org.opencontainers.image.licenses="EUPL-1.2"
COPY --from=extensions /person-identifier.jar /verified-email.jar /sign-in-terms.jar /opt/keycloak/providers/
# Where `--import-realm` looks. The realm is part of the image rather than
# mounted beside it, so the image is the whole Broker, declaration included.
COPY --from=realm /realm/realm-citsci.json /opt/keycloak/data/import/
# The login theme the realm names in `loginTheme`. "The login theme" in
# `README.md` says what it may change.
COPY theme/ /opt/keycloak/themes/
# Fixes the build-time options into the image, so the providers are installed
# here and `start` does not have to rebuild on every boot.
#
# `update-email` is on by default in this version and named anyway: it is
# what makes a new address count only once it is confirmed, and an upgrade
# that turned it off by default must not turn that off with it (ADR-0004).
RUN /opt/keycloak/bin/kc.sh build --db=postgres --health-enabled=true --features=update-email
