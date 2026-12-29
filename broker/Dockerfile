# The extensions are compiled here, so nobody needs Java and the repository has
# no binaries. One stage per jar, so one jar can move out without the others.

# Central can refuse requests with a 429 for longer than Maven's default retry.
# Maven ignores a property it does not know, and reports nothing. Before you
# change these flags or the Maven image, measure them as
# `docs/notes/2026-12-21-maven-retries-against-central.md` describes.
ARG MAVEN_RETRY="-Daether.transport.http.retryHandler.count=6 -Daether.transport.http.retryHandler.interval=10000"

ARG EXTENSIONS_FROM=maven

FROM maven:3.10.2-eclipse-temurin-27 AS mapper
ARG MAVEN_RETRY
ENV MAVEN_ARGS="${MAVEN_RETRY}"
WORKDIR /build
# The pom alone first, so a Java-only edit downloads nothing. Only `package`
# resolves every plugin the second line needs: the note above.
#
# Name no plugin by its prefix (`dependency:`): Maven then asks Central for
# metadata, and that request can fail on its own (issue #114).
#
# The first `package` has no `--quiet`, which hides the request Central refused.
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

FROM maven:3.10.2-eclipse-temurin-27 AS open-to
ARG MAVEN_RETRY
ENV MAVEN_ARGS="${MAVEN_RETRY}"
WORKDIR /build
COPY maven-settings.xml /root/.m2/settings.xml
COPY open-to/pom.xml .
RUN mvn --batch-mode package
COPY open-to/src ./src
RUN mvn --batch-mode --quiet package

# EXTENSIONS_FROM: `maven`, the default, compiles the jars above. `context`
# takes them from `extensions/`, where CI puts them (issue #317).
FROM scratch AS extensions-maven
COPY --from=mapper /build/target/person-identifier.jar /
COPY --from=condition /build/target/verified-email.jar /
COPY --from=terms /build/target/sign-in-terms.jar /
COPY --from=notice /build/target/password-notice.jar /
COPY --from=open-to /build/target/open-to.jar /

FROM scratch AS extensions-context
COPY extensions/person-identifier.jar extensions/verified-email.jar extensions/sign-in-terms.jar \
  extensions/password-notice.jar extensions/open-to.jar /

FROM extensions-${EXTENSIONS_FROM} AS extensions

FROM node:26.15.1-alpine AS realm
ARG BROKER_MODE
ARG MOCK_IDENTITY_SOURCE_ISSUER
WORKDIR /realm
COPY realm/ ./
RUN node derive.ts "$BROKER_MODE" "$MOCK_IDENTITY_SOURCE_ISSUER" > realm-citsci.json

# Change this version only by hand (ADR-0004), together with `keycloak.version`
# in every `*/pom.xml`. Then run `pnpm test`: `../README.md`, "Nothing reports an
# error if an upgrade moves one of these three Keycloak fields".
#
# Never go below 26.8.0. An older Keycloak does not give `verified-email/` the
# `email_verified` of an OpenID Connect source, so every address from that source
# counts as unverified (`docs/notes/2026-11-23-trust-email-and-userinfo.md`).
FROM quay.io/keycloak/keycloak:26.8.1
# This label links the GHCR package to the repository, which lets the
# release workflow's token push the next version (ADR-0029).
LABEL org.opencontainers.image.source="https://github.com/Ibercivis/citsci-federation" \
  org.opencontainers.image.description="The Broker: Keycloak with this repository's extensions and realm" \
  org.opencontainers.image.licenses="EUPL-1.2"
COPY --from=extensions /person-identifier.jar /verified-email.jar /sign-in-terms.jar \
  /password-notice.jar /open-to.jar /opt/keycloak/providers/
# `open-to` reads it: with no BROKER_OPEN_TO, `production` does not start.
ARG BROKER_MODE
ENV BROKER_MODE=${BROKER_MODE}
# `--import-realm` reads this folder.
COPY --from=realm /realm/realm-citsci.json /opt/keycloak/data/import/
# `loginTheme` and `emailTheme` of the realm: `docs/broker/themes.md`.
COPY theme/ /opt/keycloak/themes/
# `start --optimized` uses this build. `update-email` is on by default, and is
# named so that a new default cannot turn it off: a new address counts only
# once confirmed (ADR-0004).
RUN /opt/keycloak/bin/kc.sh build --db=postgres --health-enabled=true --features=update-email
