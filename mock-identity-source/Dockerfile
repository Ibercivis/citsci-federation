# Built from the repository root: its one dependency is pinned in the root
# package.json and lockfile.
FROM node:26.15.1-alpine
WORKDIR /mock-identity-source
# Node no longer ships Corepack. Corepack reads pnpm's version from
# `packageManager` in package.json, so the version is written only there.
RUN npm install --global corepack@latest && corepack enable
COPY package.json pnpm-lock.yaml ./
# `--ignore-scripts`: the root's `prepare` installs git hooks with a devDependency.
RUN pnpm install --prod --frozen-lockfile --ignore-scripts
COPY mock-identity-source/server.ts mock-identity-source/newcomers.ts \
  mock-identity-source/github.ts mock-identity-source/mock.json ./
USER node
# Node runs TypeScript itself by stripping the types: nothing to compile.
CMD ["node", "server.ts"]
