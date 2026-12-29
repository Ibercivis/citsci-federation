# check=skip=InvalidDefaultArgInFrom
#
# A front end built once and served as static files. Each staging overlay with
# one builds it from here, with its own checkout as the context:
#
#   NODE_VERSION  no default: `docs/agents/external-repos.md`, "Pins", says who
#                 chooses it.
#   BUILD_DIR     the folder `npm run build` writes.
#   BUILD_ENV     KEY=value lines for .env.production.local. A `$` in a value is
#                 expanded, as in any .env file.

ARG NODE_VERSION

FROM node:${NODE_VERSION}-bookworm-slim AS node
WORKDIR /app
# `.npmrc*` copies an .npmrc if there is one, and nothing if there is none.
COPY package.json package-lock.json .npmrc* ./
RUN npm ci --no-audit --no-fund
COPY . .
ARG BUILD_ENV
RUN printf '%s\n' "$BUILD_ENV" >.env.production.local && npm run build

FROM caddy:2.11-alpine
ARG BUILD_DIR
COPY --from=node /app/${BUILD_DIR} /srv
# index.html answers every path the app routes itself, the sign-in callback too.
RUN printf ':80 {\n\troot * /srv\n\ttry_files {path} /index.html\n\tfile_server\n}\n' \
  >/etc/caddy/Caddyfile
