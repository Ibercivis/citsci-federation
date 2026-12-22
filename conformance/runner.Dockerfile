# The Conformance Suite's runner: the suite and a Chromium, published beside
# the Broker for a Brokered App's own CI (ADR-0029). Built from the repository
# root, the context `runner.Dockerfile.dockerignore` narrows to the suite.
#
# It runs on the host's network (`compose.yaml` here), so the browser opens
# the addresses it would open on the host, an application's dev server bound
# to the loopback included
# (`docs/notes/2026-12-11-a-browser-in-a-container-signs-in.md`).
#
# Playwright's own image, at the version `package.json` pins, carries the
# browser that version drives. Moving one moves the other.
FROM mcr.microsoft.com/playwright:v1.66.1-noble@sha256:6e51ecafc37cbc4a35e851b5610767561f89e7f0de7d2e91032b74a24f854199

WORKDIR /suite
# `--force` because the image ships Yarn's shims, which corepack replaces.
# Only pnpm is enabled, at the version `packageManager` names.
RUN npm install --global --force corepack@latest && corepack enable pnpm
COPY package.json pnpm-lock.yaml ./
# Every dependency, development ones included: the suite runs under Vitest.
# No scripts: `prepare` installs git hooks, and there is no repository here.
RUN pnpm install --frozen-lockfile --ignore-scripts
COPY vitest.e2e.config.ts ./
COPY tests/ ./tests/

# Which release this is and which Broker it was built with, printed when a
# run fails (`tests/e2e/release-reporter.ts`). The release workflow sets both.
ARG SUITE_VERSION=""
ARG BROKER_COMMIT=""
ENV SUITE_VERSION=${SUITE_VERSION} BROKER_COMMIT=${BROKER_COMMIT}
LABEL org.opencontainers.image.source="https://github.com/Ibercivis/citsci-federation" \
  org.opencontainers.image.description="The Conformance Suite's runner" \
  org.opencontainers.image.licenses="EUPL-1.2" \
  org.opencontainers.image.version=${SUITE_VERSION} \
  org.opencontainers.image.revision=${BROKER_COMMIT}

# Where the compose file mounts the Candidate's descriptor. It sits inside the
# suite so that its `#conformance-suite` import resolves through package.json.
ENV CONFORMANCE_DESCRIPTOR=/suite/candidate/descriptor.ts

# The crossing and the parts, and nothing else of the end-to-end tests.
ENTRYPOINT ["pnpm", "exec", "vitest", "run", "--config", "vitest.e2e.config.ts", "tests/e2e/conformance.test.ts"]
