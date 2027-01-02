# Built from the repository root, for its package.json and lockfile.
FROM node:26.15.1-alpine
WORKDIR /mock-identity-source
# Node no longer ships Corepack, which reads pnpm's version from package.json.
RUN npm install --global corepack@latest && corepack enable
COPY package.json pnpm-lock.yaml ./
# `--ignore-scripts`: the root's `prepare` installs git hooks with a devDependency.
RUN pnpm install --prod --frozen-lockfile --ignore-scripts
COPY mock-identity-source/server.ts mock-identity-source/newcomers.ts \
  mock-identity-source/github.ts mock-identity-source/mock.json ./
USER node
CMD ["node", "server.ts"]
