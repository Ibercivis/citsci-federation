# check=skip=InvalidDefaultArgInFrom
#
# A front end that builds to static files, built once and served as files.
# Every staging overlay with one builds it from here, from its own checkout as
# the context, and names only what differs:
#
#   NODE_VERSION  the Node major the application already runs. ADR-0017: not
#                 ours to raise, so it has no default and BuildKit is told not
#                 to ask for one.
#   BUILD_DIR     the folder `npm run build` writes.
#   BUILD_ENV     KEY=value lines the build reads. They are written to
#                 .env.production.local, which Create React App and Vite both
#                 read, so this file names no variable of any application.
#                 A `$` in a value is expanded, as in any .env file.
#
# What it relies on is the application's public build contract: package.json,
# its lock file, and `npm run build`. Nothing of its folder layout.

ARG NODE_VERSION

FROM node:${NODE_VERSION}-bookworm-slim AS node
WORKDIR /app
# The dependencies first, so a change to the source reuses them. .npmrc is
# optional, and the install reads it when there is one.
COPY package.json package-lock.json .npmrc* ./
RUN npm ci --no-audit --no-fund
COPY . .
ARG BUILD_ENV
RUN printf '%s\n' "$BUILD_ENV" >.env.production.local && npm run build

FROM caddy:2.11-alpine
ARG BUILD_DIR
COPY --from=node /app/${BUILD_DIR} /srv
# Every path the app routes itself, the sign-in callback among them, is
# answered with index.html.
RUN printf ':80 {\n\troot * /srv\n\ttry_files {path} /index.html\n\tfile_server\n}\n' \
  >/etc/caddy/Caddyfile
