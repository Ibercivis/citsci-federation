#!/usr/bin/env bash
#
# What the staging deploy has to get right. `pnpm check` runs this. It renders
# the staging configuration and starts nothing.

set -euo pipefail

cd "$(dirname "$0")/.."
work=$(cd "$(mktemp -d)" && pwd -P)
trap 'rm -rf "$work"' EXIT

failed=0
problem() {
  echo "check-deploy: $1" >&2
  failed=1
}

# A complete env file: the example with every empty value filled in. Every env
# file built here is `chmod 600`, because deploy.sh refuses one others can read
# or write and otherwise each case below would be refused for that reason
# instead of its own.
good=$work/good.env
awk -F= '
  /^MAILPIT_PASSWORD_HASH=/ { print $1 "='\''$2a$14$abcdefghijklmnopqrstuv'\''"; next }
  /^STAGING_PROXY_PORT=/ { print $1 "=8099"; next }
  /^[A-Z_]+=$/ { print $1 "=generated-for-the-check-" NR "-0123456789"; next }
  { print }
' deploy/env.staging.example >"$good"
chmod 600 "$good"

# ------------------------------------------------- the rendered configuration

staging_config() {
  # A clean environment, because Compose prefers the shell's values to the
  # file's and this is about the file.
  env -i PATH="$PATH" HOME="$HOME" docker compose --env-file "$1" \
    -f compose.yaml -f compose.apps.yaml -f deploy/compose.staging.yaml \
    config --format json
}

env -i PATH="$PATH" HOME="$HOME" BROKER_MODE=demo docker compose \
  -f compose.yaml -f compose.apps.yaml config --format json >"$work/development.json"

if staging_config "$good" >"$work/staging.json"; then
  (
    set -a
    # shellcheck disable=SC1090
    . "$good"
    node scripts/check-deploy.mjs "$work/development.json" "$work/staging.json"
  ) || failed=1
else
  problem "the staging configuration does not render from the example env file"
fi

# The applications outside the composition (ADR-0026): deploy/'s overlay for
# each, on top of a stand-in for the compose file of its own repository. CI has
# no checkout of any, and one is private. The stand-in has what the real
# file has that the overlay must undo; deploy.sh reads the real one on the host
# and refuses it if it still publishes a port.
mkdir -p "$work/stand-in"
cat >"$work/stand-in/citscisort.yml" <<'YAML'
services:
  db: { image: stand-in, healthcheck: { test: ["CMD-SHELL", "pg_isready"] } }
  redis: { image: stand-in }
  mailpit: { image: stand-in, ports: ["8028:8025"] }
  api: { image: stand-in, ports: ["8030:8000"], extra_hosts: ["broker.localhost:host-gateway"] }
  worker: { image: stand-in, extra_hosts: ["broker.localhost:host-gateway"] }
  scheduler: { image: stand-in }
YAML
cat >"$work/stand-in/observatorio.yml" <<'YAML'
services:
  db: { image: stand-in, ports: ["5437:5432"], healthcheck: { test: ["CMD-SHELL", "pg_isready"] } }
  redis: { image: stand-in }
  mailpit: { image: stand-in, ports: ["8029:8025"] }
  web: { image: stand-in, ports: ["8040:8000"], extra_hosts: ["broker.localtest.me:host-gateway"] }
  worker: { image: stand-in, extra_hosts: ["broker.localtest.me:host-gateway"] }
YAML
cat >"$work/stand-in/openred.yml" <<'YAML'
services:
  db: { image: stand-in, ports: ["5436:5432"], healthcheck: { test: ["CMD-SHELL", "pg_isready -h 127.0.0.1"] } }
  mailpit: { image: stand-in, ports: ["8026:8025"] }
  redis: { image: stand-in }
  api: { image: stand-in, ports: ["8020:8000"] }
  worker-tracks: { image: stand-in }
  worker-weather: { image: stand-in }
  worker-emails: { image: stand-in }
  scheduler: { image: stand-in }
YAML

# outside_config ENV-FILE APP FOLDER, as deploy.sh renders it.
outside_config() {
  env -i PATH="$PATH" HOME="$HOME" docker compose --env-file "$1" \
    --project-directory "$PWD/apps/$3" -f "$work/stand-in/$2.yml" \
    -f "deploy/compose.$2.yaml" config --format json
}

if outside_config "$good" citscisort citscisort >"$work/citscisort.json" &&
  outside_config "$good" observatorio refactored_platform >"$work/observatorio.json" &&
  outside_config "$good" openred openred >"$work/openred.json"; then
  (
    set -a
    # shellcheck disable=SC1090
    . "$good"
    node scripts/check-deploy-outside.mjs "$work/citscisort.json" \
      "$work/observatorio.json" "$work/openred.json"
  ) || failed=1
else
  problem "an application outside the composition does not render from the example env file"
fi

# The proxy turns each address into the one Caddy serves. Run its command with
# a `caddy` that prints what it was given.
if [ -s "$work/staging.json" ]; then
  mkdir -p "$work/caddy"
  printf '#!/bin/sh\nenv | grep _SITE= | sort\n' >"$work/caddy/caddy"
  chmod +x "$work/caddy/caddy"
  node -e '
    const { proxy } = JSON.parse(require("fs").readFileSync(process.argv[1])).services;
    console.log(proxy.command[0].replaceAll("$$", "$"));
  ' "$work/staging.json" >"$work/command"
  sites=$(
    set -a
    # shellcheck disable=SC1090
    . "$good"
    PATH="$work/caddy:$PATH" sh "$work/command"
  )
  [ "$sites" = "BROKER_SITE=http://broker.staging.example.org:8080
CITSCISORT_SITE=http://citscisort.staging.example.org:8080
GEONITY_ADMIN_SITE=http://geonity-admin.staging.example.org:8080
GEONITY_API_SITE=http://geonity-api.staging.example.org:8080
GEONITY_WEB_SITE=http://geonity.staging.example.org:8080
LOSTATNIGHT_SITE=http://lostatnight.staging.example.org:8080
MAIL_SITE=http://mail.staging.example.org:8080
OBSERVATORIO_SITE=http://observatorio.staging.example.org:8080
OPENRED_API_SITE=http://openred-api.staging.example.org:8080
OPENRED_WEB_SITE=http://openred.staging.example.org:8080" ] ||
    problem "the proxy serves other addresses: $sites"
fi

# ------------------------------------------------- the application list
#
# deploy.sh asks the script for it instead of reading its source, so the names
# come from the one place that iterates them. An argument it does not know is
# refused rather than ignored: that is what makes a lost `--list` stop the
# deploy instead of silently leaving every application unchecked.
[ -n "$(./scripts/checkout-apps.sh --list)" ] ||
  problem "checkout-apps.sh --list names no application"
[ -n "$(./scripts/checkout-apps.sh --list --from deploy/outside-apps)" ] ||
  problem "checkout-apps.sh --list --from deploy/outside-apps names no application"
if ./scripts/checkout-apps.sh --not-a-mode >/dev/null 2>&1; then
  problem "checkout-apps.sh accepts an unknown argument"
fi

# Every value the deploy needs is refused when it is missing. COMPOSE_PROFILES
# is read by Compose itself, and the port has a default.
while IFS='=' read -r name _; do
  case "$name" in
    COMPOSE_PROFILES | STAGING_PROXY_PORT | SEED_PASSWORD | MAILPIT_PASSWORD) continue ;;
  esac
  grep -v "^$name=" "$good" >"$work/missing.env"
  if staging_config "$work/missing.env" >/dev/null 2>&1 &&
    outside_config "$work/missing.env" citscisort citscisort >/dev/null 2>&1 &&
    outside_config "$work/missing.env" observatorio refactored_platform >/dev/null 2>&1 &&
    outside_config "$work/missing.env" openred openred >/dev/null 2>&1; then
    problem "the configuration renders without $name"
  fi
done < <(grep -E '^[A-Z_]+=' "$good")

# ----------------------------------------------------------- what is refused
#
# deploy.sh runs in a small repository of its own. `docker` is a stub that
# writes down each call, so a case can see that nothing was started or wiped.

# `pre-push` puts this checkout's own git variables in the environment.
unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_PREFIX GIT_COMMON_DIR \
  GIT_OBJECT_DIRECTORY GIT_ALTERNATE_OBJECT_DIRECTORIES
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_SYSTEM=/dev/null
export GIT_AUTHOR_NAME=check GIT_AUTHOR_EMAIL=check@example.invalid
export GIT_COMMITTER_NAME=check GIT_COMMITTER_EMAIL=check@example.invalid

mkdir -p "$work/bin"
cat >"$work/bin/docker" <<'STUB'
#!/bin/sh
# One record per line, so a multi-line -c script stays greppable.
printf '%s\n' "$(printf '%s' "$*" | tr '\n' ' ')" >>"$DOCKER_LOG"
case "$*" in
  *" build"*) [ "${FAIL_BUILD-0}" = 0 ] || exit 1 ;;
  *" config"*) [ -z "${PUBLISHED-}" ] || printf '    ports:\n      - mode: ingress\n        target: 8000\n' ;;
  *"network inspect"*) exit 1 ;;
  *set_password*) cat >"$DOCKER_LOG.password-stdin" ;;
  *'call_command("seed_local"'*) cat >"$DOCKER_LOG.seed-stdin" ;;
  *openid-configuration*) [ "${FAIL_BROKER_EXEC-0}" = 0 ] || exit 1 ;;
  *"manage.py shell"*) echo "${ACCOUNTS-3}" ;;
esac
STUB
# Stands in for the host's proxy: every address gives every marker back.
cat >"$work/bin/curl" <<'STUB'
#!/bin/sh
if [ "${FAIL_CURL-0}" != 0 ]; then
  printf 'curl: (60) SSL certificate problem for %s\n' "$*" >&2
  printf 000
  exit 60
fi
case "$*" in
  *openid-connect/auth*) printf '%s' "${CALLBACK_CODE-200}" ;;
  *"-o /dev/null"*) printf 401 ;;
  *) printf '%s200' "$CURL_BODY" ;;
esac
STUB
chmod +x "$work/bin/docker" "$work/bin/curl"
export DOCKER_LOG=$work/docker-calls

git init -q --bare -b main "$work/origin.git"
git clone -q "$work/origin.git" "$work/host" 2>/dev/null
(
  cd "$work/host"
  git checkout -q -b main
  mkdir -p deploy scripts
  cp "$OLDPWD/deploy/deploy.sh" deploy/
  cp "$OLDPWD/scripts/app-steps.sh" scripts/
  mkdir -p broker/realm
  cp "$OLDPWD/broker/realm/base.json" broker/realm/
  # No application to check out: the stub names none. deploy.sh asks it for the
  # list rather than reading its source, so answering `--list` is the contract
  # a stub has to keep.
  #
  # `$1` is the stub's own, so it stays unexpanded here.
  # shellcheck disable=SC2016
  printf '#!/bin/sh\n[ "${1-}" = --list ] && exit 0\necho "stub"\n' \
    >scripts/checkout-apps.sh
  chmod +x scripts/checkout-apps.sh deploy/deploy.sh
  printf 'SOME_CLIENT_SECRET=a-development-secret-0123456789\n' >.env
  printf 'services: {}\n' >compose.yaml
  cp compose.yaml compose.apps.yaml
  printf '.env.staging\ndeploy/logs/\napps/\n' >.gitignore
  git add -A && git commit -q -m "before ssh-command"
  git rev-parse HEAD >"$work/before-ssh"
  cp "$OLDPWD/deploy/ssh-command.sh" deploy/
  chmod +x deploy/ssh-command.sh
  git add -A && git commit -q -m main && git push -q origin main
  git checkout -q -b side
  echo side >side.txt && git add -A && git commit -q -m side
  git push -q origin side
  git checkout -q main
)

# Runs deploy.sh and says what came back. Standard output is what a public
# workflow log would show.
deploy() {
  : >"$DOCKER_LOG"
  status=0
  PATH="$work/bin:$PATH" "$work/host/deploy/deploy.sh" "$@" \
    >"$work/out" 2>&1 || status=$?
}

# refused WHAT MESSAGE ARGS...: fails, says so, and touches nothing.
refused() {
  what=$1 message=$2
  shift 2
  deploy "$@"
  [ "$status" != 0 ] || problem "deploy.sh accepts $what"
  grep -q "$message" "$work/out" || problem "$what: the refusal does not say '$message'"
  [ ! -s "$DOCKER_LOG" ] || problem "$what: docker ran before the refusal"
}

# bad WHAT MESSAGE NAME VALUE: the good file with one value changed. --reset is
# there because that is when a late refusal would cost the data.
bad() {
  grep -v "^$3=" "$good" >"$work/bad.env"
  printf '%s=%s\n' "$3" "$4" >>"$work/bad.env"
  chmod 600 "$work/bad.env"
  refused "$1" "$2" --env-file "$work/bad.env" --reset
}

refused "a missing env file" "no env file" --env-file "$work/none.env"
cp "$good" "$work/readable.env"
chmod 640 "$work/readable.env"
refused "an env file others can read" "not private" \
  --env-file "$work/readable.env"
# Writable but not readable. The file is sourced, so this is a line of shell
# anyone in the group can have the deploy user run.
cp "$good" "$work/writable.env"
chmod 620 "$work/writable.env"
refused "an env file others can write" "not private" \
  --env-file "$work/writable.env"
# A symlink has to be judged by its target: its own mode is 0777, so a guard
# that does not follow it refuses every deploy. This one is refused for the
# value it carries, which is only reached once the mode has passed.
grep -v '^BROKER_MODE=' "$good" >"$work/linked-target.env"
printf 'BROKER_MODE=production\n' >>"$work/linked-target.env"
chmod 600 "$work/linked-target.env"
ln -sf "$work/linked-target.env" "$work/linked.env"
refused "a symlinked env file" BROKER_MODE --env-file "$work/linked.env"
refused "an unknown option" "usage" --wat
bad "production" BROKER_MODE BROKER_MODE production
bad "another profile" COMPOSE_PROFILES COMPOSE_PROFILES testing
bad "an http address" OPENRED_WEB_BASE_URL OPENRED_WEB_BASE_URL http://openred.example.org
bad "two Broker hosts" BROKER_HOST BROKER_HOST other.example.org
bad "a development secret" GEONITY_CLIENT_SECRET GEONITY_CLIENT_SECRET a-development-secret-0123456789
bad "a development key" OPENRED_SECRET_KEY OPENRED_SECRET_KEY local-development-only-not-a-secret
bad "the default admin password" KEYCLOAK_ADMIN_PASSWORD KEYCLOAK_ADMIN_PASSWORD admin
bad "a short admin password" KEYCLOAK_ADMIN_PASSWORD KEYCLOAK_ADMIN_PASSWORD only-20-characters-x
bad "a short secret" SEED_PASSWORD SEED_PASSWORD short
bad "a hash that is not one" MAILPIT_PASSWORD_HASH MAILPIT_PASSWORD_HASH plain-text-password-0123
while IFS='=' read -r name _; do
  case "$name" in STAGING_PROXY_PORT) continue ;; esac
  bad "an empty $name" "$name" "$name" ""
done < <(grep -E '^[A-Z_]+=' "$good")

refused "a branch off main" "not on main" --env-file "$good" --ref side --reset
refused "its commit" "not on main" --env-file "$good" --reset \
  --ref "$(git -C "$work/host" rev-parse side)"
refused "an unknown ref" "no such commit" --env-file "$good" --ref nowhere
refused "a commit without ssh-command.sh" "before deploy/" --env-file "$good" \
  --ref "$(cat "$work/before-ssh")"

echo "left behind" >"$work/host/edited.txt"
refused "a changed checkout" "local changes" --env-file "$good"
rm "$work/host/edited.txt"

# ---------------------------------------------------------- what is accepted

# shellcheck disable=SC1090,SC2089
CURL_BODY=$(. "$good" && printf '%s' "\"issuer\":\"$BROKER_ISSUER\"")
CURL_BODY+='<title>Lost At Night</title>title: citsci-apititle: OpenRed API'
# shellcheck disable=SC2089
CURL_BODY+='href="/favicon.webp"href="/favicon.png"<title>Open-red</title><title>Mailpit</title>'
# shellcheck disable=SC2089
CURL_BODY+='<title>CitSci Sorttitle: CitSciSort API'
# shellcheck disable=SC2089
CURL_BODY+='<meta property="og:site_name" content="Observatorio de la Ciencia Ciudadana en España">'
# shellcheck disable=SC2090
export CURL_BODY

# Their compose files are not ours, so what they publish is read on the host.
PUBLISHED=1 deploy --env-file "$good"
[ "$status" != 0 ] || problem "deploy.sh starts an application that publishes a port"
grep -q "publishes a port" "$work/out" ||
  problem "a published port is refused without saying so"
! grep -qE ' (build|rm|up)( |$)' "$DOCKER_LOG" ||
  problem "a published port is refused only after building or starting"

deploy --env-file "$good"
[ "$status" = 0 ] || problem "deploy.sh refuses the good env file: $(cat "$work/out")"
grep -q ' build$' "$DOCKER_LOG" || problem "a deploy builds nothing"
grep -q 'compose\.staging\.yaml up -d --no-build --wait --remove-orphans$' "$DOCKER_LOG" ||
  problem "a deploy leaves running what the composition no longer declares"
grep -q 'openid-configuration' "$DOCKER_LOG" ||
  problem "deploy.sh does not check the Broker from inside a backend container"
grep -q 'ok      200  broker, the mobile callback of OpenRed$' "$work/out" ||
  problem "deploy.sh does not check the mobile callbacks in broker/realm/base.json"
! grep -q ' down ' "$DOCKER_LOG" || problem "a deploy without --reset wipes the data"
! grep -q 'seed_local' "$DOCKER_LOG" || problem "an application with accounts is seeded"
build_line=$(grep -n ' build$' "$DOCKER_LOG" | head -n 1 | cut -d: -f1)
rm_line=$(grep -n ' rm --stop --force ' "$DOCKER_LOG" | head -n 1 | cut -d: -f1)
[ -n "$build_line" ] && [ -n "$rm_line" ] && [ "$build_line" -lt "$rm_line" ] ||
  problem "deploy.sh stops containers before building"
for svc in proxy lostatnight lostatnight-worker geonity-api geonity-worker \
  geonity-web geonity-admin; do
  grep -qE " rm --stop --force (.* )?${svc}( |$)" "$DOCKER_LOG" ||
    problem "deploy.sh does not recreate $svc"
done
grep -qE 'compose\.citscisort\.yaml rm --stop --force api worker scheduler$' "$DOCKER_LOG" ||
  problem "deploy.sh does not recreate CitSciSort's API, worker and scheduler"
grep -qE 'compose\.observatorio\.yaml rm --stop --force web worker$' "$DOCKER_LOG" ||
  problem "deploy.sh does not recreate the Observatorio's site and worker"
grep -qE 'compose\.openred\.yaml rm --stop --force api worker-tracks worker-weather worker-emails scheduler web$' "$DOCKER_LOG" ||
  problem "deploy.sh does not recreate OpenRed's API, workers, scheduler and front end"
for run in citscisort observatorio openred; do
  grep -q "compose\.$run\.yaml build$" "$DOCKER_LOG" || problem "a deploy does not build $run"
  grep -q "compose\.$run\.yaml up -d --no-build --wait$" "$DOCKER_LOG" ||
    problem "a deploy does not start $run"
done
network_line=$(grep -n 'network create citsci-staging-edge$' "$DOCKER_LOG" | cut -d: -f1)
up_line=$(grep -n ' up -d --no-build --wait' "$DOCKER_LOG" | head -n 1 | cut -d: -f1)
[ -n "$network_line" ] && [ -n "$up_line" ] && [ "$network_line" -lt "$up_line" ] ||
  problem "deploy.sh starts the proxy before the network it joins exists"

# The output is public: no address and no value from the env file in it.
while IFS='=' read -r name value; do
  case "$name" in *_CLIENT_ID | BROKER_MODE | COMPOSE_PROFILES | SMTP_* | MAILPIT_USER) continue ;; esac
  ! grep -qF -- "$value" "$work/out" || problem "the output shows $name"
done < <(grep -E '^[A-Z_]+=' "$good")
! grep -q "$work" "$work/out" || problem "the output shows a path on the server"

ACCOUNTS=0 deploy --env-file "$good" --reset
[ "$status" = 0 ] || problem "deploy.sh --reset fails: $(cat "$work/out")"
grep -q -- "--profile \* down -v" "$DOCKER_LOG" || problem "--reset wipes nothing"
for run in citscisort observatorio openred; do
  grep -q "compose\.$run\.yaml down -v" "$DOCKER_LOG" || problem "--reset leaves $run's data"
  grep -q "compose\.$run\.yaml exec -T .*transaction\.atomic().*call_command(\"seed_local\").*set_password" "$DOCKER_LOG" ||
    problem "$run's seed and its password change are not one transaction"
done
build_line=$(grep -n ' build$' "$DOCKER_LOG" | tail -n 1 | cut -d: -f1)
down_line=$(grep -n ' down -v' "$DOCKER_LOG" | head -n 1 | cut -d: -f1)
[ -n "$build_line" ] && [ -n "$down_line" ] && [ "$build_line" -lt "$down_line" ] ||
  problem "--reset wipes databases before building"
grep -q 'call_command("seed_local"' "$DOCKER_LOG" || problem "an empty application is not seeded"
# shellcheck disable=SC1090
seed_pw=$(. "$good" && printf '%s' "$SEED_PASSWORD")
! grep -qF -- "$seed_pw" "$DOCKER_LOG" || problem "SEED_PASSWORD appears on docker's command line"
[ "$(cat "$DOCKER_LOG.seed-stdin")" = "$seed_pw" ] ||
  problem "SEED_PASSWORD did not arrive on stdin"
# The seeds outside the composition set a password of their own, and the
# deploy replaces it.
[ "$(cat "$DOCKER_LOG.password-stdin" 2>/dev/null)" = "$seed_pw" ] ||
  problem "the accounts seeded outside the composition keep their seed's password"

FAIL_BUILD=1 deploy --env-file "$good" --reset
[ "$status" != 0 ] || problem "deploy.sh accepts a failed build"
! grep -qE ' (down|rm|up) ' "$DOCKER_LOG" ||
  problem "a failed build still stops or wipes containers"

FAIL_CURL=1 deploy --env-file "$good"
[ "$status" != 0 ] || problem "deploy.sh accepts a failed curl check"
! grep -q 'SSL certificate problem' "$work/out" ||
  problem "curl stderr leaks to public stdout"
grep -q 'SSL certificate problem' "$work/host/deploy/logs"/*.log ||
  problem "curl stderr is missing from the private deploy log"

# What the Broker answers a redirect URI it does not have.
CALLBACK_CODE=400 deploy --env-file "$good"
[ "$status" != 0 ] || problem "deploy.sh accepts a mobile callback the Broker refuses"
grep -q 'FAILED  400  broker, the mobile callback of' "$work/out" ||
  problem "a mobile callback the Broker refuses is not reported"

FAIL_BROKER_EXEC=1 deploy --env-file "$good"
[ "$status" != 0 ] || problem "deploy.sh accepts an unreachable Broker from inside a container"
grep -q 'FAILED.*broker, from inside a backend container' "$work/out" ||
  problem "an unreachable Broker from inside a container is not reported"

# An application that is not at its branch stops the deploy.
git clone -q "$work/origin.git" "$work/host/apps/openred" 2>/dev/null
git -C "$work/host/apps/openred" push -q origin main:federation
git -C "$work/host/apps/openred" fetch -q
echo edited >"$work/host/apps/openred/.env"
# `$1` is the stub's own, so it stays unexpanded here.
# shellcheck disable=SC2016
printf '#!/bin/sh\n[ "${1-}" = --list ] && echo openred\nexit 0\n' \
  >"$work/host/scripts/checkout-apps.sh"
git -C "$work/host" checkout -q main
git -C "$work/host" commit -qam "one application" && git -C "$work/host" push -q origin main
refused "an application with local changes" "openred is not at" --env-file "$good" --reset

# ------------------------------------------------- what CI's key may ask for

# A stub deploy.sh that says what it was given.
mkdir -p "$work/key/deploy"
cp deploy/ssh-command.sh "$work/key/deploy/"
printf '#!/bin/sh\necho "ran: $*"\n' >"$work/key/deploy/deploy.sh"
chmod +x "$work/key/deploy/deploy.sh"

asked() {
  SSH_ORIGINAL_COMMAND=$1 "$work/key/deploy/ssh-command.sh" 2>/dev/null || true
}

[ "$(asked 'deploy main')" = "ran: --ref main" ] || problem "CI cannot deploy"
[ "$(asked 'deploy main reset')" = "ran: --ref main --reset" ] ||
  problem "CI cannot reset"
# shellcheck disable=SC2016
for command in '' 'sh' 'deploy' 'deploy main; id' 'deploy $(id)' 'deploy --reset' \
  'deploy main reset more' 'deploy main wipe' 'deploy *' 'deploy ../x' \
  'deploy main --env-file' $'deploy main\nid'; do
  [ -z "$(asked "$command")" ] || problem "CI's key may run: $command"
done

[ "$failed" = 0 ] || exit 1
echo "check-deploy: the staging configuration and the deploy are right"
