# The Conformance Suite's runner (ADR-0029), built from the repository root. It
# runs on the host's network
# (`docs/notes/2026-12-11-a-browser-in-a-container-signs-in.md`).
FROM mcr.microsoft.com/playwright:v1.66.1-noble@sha256:6e51ecafc37cbc4a35e851b5610767561f89e7f0de7d2e91032b74a24f854199

# Without it, `*.localhost` resolves only if the host's DNS server answers it, and
# on some GitHub runners it does not.
RUN apt-get update \
  && apt-get install -y --no-install-recommends libnss-myhostname \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /suite
# `--force`, because the image has Yarn, and corepack installs a `yarn` command too.
RUN npm install --global --force corepack@latest && corepack enable pnpm
COPY package.json pnpm-lock.yaml ./
# `prepare` installs git hooks, and there is no repository here.
RUN pnpm install --frozen-lockfile --ignore-scripts
COPY vitest.e2e.config.ts ./
COPY tests/ ./tests/

ARG SUITE_VERSION=""
ARG BROKER_COMMIT=""
ENV SUITE_VERSION=${SUITE_VERSION} BROKER_COMMIT=${BROKER_COMMIT}
LABEL org.opencontainers.image.source="https://github.com/Ibercivis/citsci-federation" \
  org.opencontainers.image.description="The Conformance Suite's runner" \
  org.opencontainers.image.licenses="EUPL-1.2" \
  org.opencontainers.image.version=${SUITE_VERSION} \
  org.opencontainers.image.revision=${BROKER_COMMIT}

# Inside the suite, so that the descriptor's `#conformance-suite` import resolves
# through package.json.
ENV CONFORMANCE_DESCRIPTOR=/suite/candidate/descriptor.ts

ENTRYPOINT ["pnpm", "exec", "vitest", "run", "--config", "vitest.e2e.config.ts", "tests/e2e/conformance.test.ts"]
