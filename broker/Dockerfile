# The extensions are compiled here, not committed: the repository holds no
# binaries, and nobody needs Java on their machine. One stage per jar, so
# each jar can leave this repository on its own.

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

ARG EXTENSIONS_FROM=maven

# Every Maven stage copies `maven-settings.xml` into the user settings, so that
# they resolve from Central alone. The file says why.

FROM maven:3.10.2-eclipse-temurin-27 AS mapper
ARG MAVEN_RETRY
ENV MAVEN_ARGS="${MAVEN_RETRY}"
WORKDIR /build
# The pom alone first, built with `package`: a Java-only edit reuses this
# layer, and only the same lifecycle resolves every plugin the second line
# needs, so the second line downloads nothing (PR #207).
# `dependency:go-offline` did not warm it: docs/notes/2026-12-21-maven-retries-against-central.md.
# Nor did a cache mount shared by the stages: the same note.
#
# Name no plugin by its prefix (`dependency:`): Maven resolves a prefix with
# two metadata requests to Central, and that lookup fails on its own (issue #114).
#
# The warm-up runs without `--quiet`: `--quiet` drops the `Downloading from
# central:` line that names the request Central refused. The second line
# downloads nothing, so `--quiet` hides nothing there.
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

FROM maven:3.10.2-eclipse-temurin-27 AS notice
ARG MAVEN_RETRY
ENV MAVEN_ARGS="${MAVEN_RETRY}"
WORKDIR /build
COPY maven-settings.xml /root/.m2/settings.xml
COPY password-notice/pom.xml .
RUN mvn --batch-mode package
COPY password-notice/src ./src
RUN mvn --batch-mode --quiet package

# EXTENSIONS_FROM picks the source of the jars. `maven`, the default: the
# stages above compile them. `context`: CI compiles them once per push into
# `extensions/` (issue #317), and BuildKit then skips the stages above.
FROM scratch AS extensions-maven
COPY --from=mapper /build/target/person-identifier.jar /
COPY --from=condition /build/target/verified-email.jar /
COPY --from=terms /build/target/sign-in-terms.jar /
COPY --from=notice /build/target/password-notice.jar /

FROM scratch AS extensions-context
COPY extensions/person-identifier.jar extensions/verified-email.jar extensions/sign-in-terms.jar \
  extensions/password-notice.jar /

FROM extensions-${EXTENSIONS_FROM} AS extensions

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
# This label links the GHCR package to the repository, which lets the
# release workflow's token push the next version (ADR-0031).
LABEL org.opencontainers.image.source="https://github.com/Ibercivis/citsci-federation" \
  org.opencontainers.image.description="The Broker: Keycloak with this repository's extensions and realm" \
  org.opencontainers.image.licenses="EUPL-1.2"
COPY --from=extensions /person-identifier.jar /verified-email.jar /sign-in-terms.jar \
  /password-notice.jar /opt/keycloak/providers/
# Where `--import-realm` looks. The realm is part of the image rather than
# mounted beside it, so the image is the whole Broker, declaration included.
COPY --from=realm /realm/realm-citsci.json /opt/keycloak/data/import/
# The themes the realm names in `loginTheme` and `emailTheme`. What each may
# change: `README.md`, "The login theme", and `README.md`, "The email theme".
COPY theme/ /opt/keycloak/themes/
# Fixes the build-time options into the image, so the providers are installed
# here and `start` does not have to rebuild on every boot.
#
# `update-email` is named although it is on by default: it makes a new address
# count only once confirmed, and a new default must not turn that off (ADR-0004).
RUN /opt/keycloak/bin/kc.sh build --db=postgres --health-enabled=true --features=update-email
