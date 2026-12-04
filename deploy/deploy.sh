#!/bin/sh
# Deploys the composition on this host (deploy/README.md).
#
#     deploy/deploy.sh [--env-file PATH] [--ref BRANCH-OR-SHA] [--reset]
#
# --reset deletes every database first. Without it, data is kept.
#
# This repository is public and so are its workflow logs. What this script
# prints shows no password and no address. The full output goes to deploy/logs/,
# which only the user who runs it can read.

set -eu

usage() {
  echo "usage: deploy.sh [--env-file PATH] [--ref BRANCH-OR-SHA] [--reset]" >&2
  exit 2
}

env_file=
ref=main
reset=no
while [ "$#" -gt 0 ]; do
  case "$1" in
    --env-file) [ "$#" -ge 2 ] || usage; env_file=$2; shift 2 ;;
    --ref) [ "$#" -ge 2 ] || usage; ref=$2; shift 2 ;;
    --reset) reset=yes; shift ;;
    *) usage ;;
  esac
done

root=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)
case "$env_file" in
  '') env_file=$root/.env.staging ;;
  /*) ;;
  *) env_file=$(pwd)/$env_file ;;
esac
cd "$root"

# ------------------------------------------------------------- output

# The second run, after the checkout changed, keeps writing to the same log.
log=${DEPLOY_LOG:-deploy/logs/$(date -u +%Y%m%dT%H%M%SZ)-$$.log}
mkdir -p deploy/logs
chmod 700 deploy/logs
(umask 077 && : >>"$log")
exec 3>&1 >>"$log" 2>&1

say() {
  printf '%s\n' "$*"
  printf '%s\n' "$*" >&3
}

die() {
  say "deploy: $*"
  exit 1
}

# One deploy at a time. The second run below is the same process, so it
# already holds the lock.
lock=deploy/logs/lock
if [ -z "${DEPLOY_LOG-}" ]; then
  mkdir "$lock" 2>/dev/null ||
    die "another deploy is running. If none is, remove $lock"
fi
# Called by the trap below.
# shellcheck disable=SC2329
finish() {
  status=$?
  rmdir "$lock" 2>/dev/null || true
  [ "$status" = 0 ] || say "deploy: FAILED. The full output is in $log on the server"
}
trap finish EXIT
trap 'exit 1' HUP INT TERM

# --------------------------------------------- the env file, before anything

[ -f "$env_file" ] || die "no env file. deploy/README.md says how to make one"

# Every secret the composition has is in there, on a host that has other
# people's logins. Whoever can read it holds the Keycloak admin password and
# Mailpit's, and Mailpit's is every account (ADR-0023). Writing it is as good as
# reading it: the file is sourced below, so a line somebody appends runs as the
# deploy user, who is in the docker group. -L judges a symlinked env file by
# what it points at. The link's own mode is 0777 and chmod cannot change it, so
# without -L a symlink is refused however private its target is.
[ -z "$(find -L "$env_file" \( -perm -g+r -o -perm -g+w -o -perm -g+x \
  -o -perm -o+r -o -perm -o+w -o -perm -o+x \))" ] ||
  die "the env file is not private: chmod 600 it"

secrets="LOSTATNIGHT_CLIENT_SECRET GEONITY_CLIENT_SECRET OPENRED_CLIENT_SECRET
  CITSCISORT_CLIENT_SECRET OBSERVATORIO_CLIENT_SECRET
  KEYCLOAK_ADMIN_PASSWORD BROKER_DB_PASSWORD
  LOSTATNIGHT_DB_PASSWORD GEONITY_DB_PASSWORD OPENRED_DB_PASSWORD
  LOSTATNIGHT_SECRET_KEY GEONITY_SECRET_KEY OPENRED_SECRET_KEY
  SEED_PASSWORD MAILPIT_PASSWORD"
addresses="LOSTATNIGHT_BASE_URL GEONITY_API_BASE_URL GEONITY_WEB_BASE_URL
  GEONITY_ADMIN_BASE_URL OPENRED_API_BASE_URL OPENRED_WEB_BASE_URL
  MAIL_BASE_URL CITSCISORT_WEB_BASE_URL OBSERVATORIO_BASE_URL"
others="BROKER_MODE COMPOSE_PROFILES SMTP_HOST SMTP_PORT BROKER_ISSUER BROKER_HOST
  LOSTATNIGHT_CLIENT_ID GEONITY_CLIENT_ID OPENRED_CLIENT_ID CITSCISORT_CLIENT_ID
  OBSERVATORIO_CLIENT_ID
  MAILPIT_USER MAILPIT_PASSWORD_HASH
  GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET GITHUB_CLIENT_ID GITHUB_CLIENT_SECRET"

# Compose prefers the shell's values to the file's. Clearing them first, and
# exporting the file's, leaves the file as the only source.
unset COMPOSE_FILE COMPOSE_PROJECT_NAME COMPOSE_ENV_FILES STAGING_PROXY_PORT
for name in $secrets $addresses $others; do unset "$name"; done
set -a
# shellcheck disable=SC1090
. "$env_file"
set +a

value_of() {
  eval "printf '%s' \"\${$1-}\""
}

for name in $secrets $addresses $others; do
  [ -n "$(value_of "$name")" ] || die "$name is empty"
done

[ "$BROKER_MODE" = demo ] || die "BROKER_MODE has to be demo"
[ "$COMPOSE_PROFILES" = demo ] || die "COMPOSE_PROFILES has to be demo"

for name in $addresses; do
  case "$(value_of "$name")" in
    https://*/*) die "$name has a path or a slash at the end" ;;
    https://?*) ;;
    *) die "$name is not an https:// address" ;;
  esac
done
case "$BROKER_ISSUER" in
  "https://$BROKER_HOST/realms/citsci") ;;
  *) die "BROKER_ISSUER is not https://BROKER_HOST/realms/citsci" ;;
esac

# A password used on a laptop is public: it is in this repository.
development=$(
  sed -n 's/^[A-Z_]*=//p' .env | tr -d "\"'"
)
for name in $secrets; do
  value=$(value_of "$name")
  case "$value" in
    *[!A-Za-z0-9_-]*) die "$name holds a character other than letters, digits, _ and -" ;;
    local-development* | django-insecure*) die "$name is a development secret" ;;
  esac
  if printf '%s\n' "$development" | grep -qxF -- "$value"; then
    die "$name is a development secret"
  fi
  [ "${#value}" -ge 16 ] || die "$name is too short: 16 characters or more"
done
[ "${#KEYCLOAK_ADMIN_PASSWORD}" -ge 24 ] ||
  die "KEYCLOAK_ADMIN_PASSWORD is too short: 24 characters or more"
case "$MAILPIT_PASSWORD_HASH" in
  \$2*) ;;
  *) die "MAILPIT_PASSWORD_HASH is not a hash made by caddy hash-password" ;;
esac

# ------------------------------------------------- the checkout, at that ref

[ -z "$(git status --porcelain)" ] ||
  die "this checkout has local changes, and only commits on main are deployed"

if [ -z "${DEPLOY_LOG-}" ]; then
  git fetch --quiet --prune origin '+refs/heads/*:refs/remotes/origin/*' ||
    die "git could not fetch from origin"
  commit=$(git rev-parse --verify --quiet "refs/remotes/origin/$ref^{commit}") ||
    commit=$(git rev-parse --verify --quiet "$ref^{commit}") ||
    die "no such commit: the ref given"
  git merge-base --is-ancestor "$commit" refs/remotes/origin/main ||
    die "the ref given is not on main"
  if ! git cat-file -e "$commit:deploy/deploy.sh" 2>/dev/null ||
    ! git cat-file -e "$commit:deploy/ssh-command.sh" 2>/dev/null; then
    die "the ref given is from before deploy/ was complete"
  fi
  git checkout --quiet --detach "$commit" || die "git could not check it out"

  # The checkout may have replaced this very file, so it starts again.
  set -- --env-file "$env_file" --ref "$commit"
  [ "$reset" = no ] || set -- "$@" --reset
  exec 1>&3 2>&1 3>&-
  DEPLOY_LOG=$log exec ./deploy/deploy.sh "$@"
fi
say "deploying $(git rev-parse --short HEAD)"

# ------------------------------------------------- the applications

# The Observatorio is not on staging yet (issue #374), and its repository is
# one this host cannot clone. deploy/compose.staging.yaml leaves its services
# out, and this leaves out the rest.
checkout_exclusions="--without refactored_platform"
# Read by app-steps.sh.
# shellcheck disable=SC2034
SKIP_SERVICES=observatorio

# shellcheck disable=SC2086
./scripts/checkout-apps.sh $checkout_exclusions || die "the applications could not be checked out"

# checkout-apps.sh leaves a changed checkout alone and succeeds, so each one is
# looked at here. It names its own folders: read any other way, this list goes
# empty on a reformatting of that script and the loop below then checks nothing.
# shellcheck disable=SC2086
folders=$(./scripts/checkout-apps.sh --list $checkout_exclusions) ||
  die "the application list could not be read"
for folder in $folders; do
  head=$(git -C "apps/$folder" rev-parse HEAD) || die "$folder is not checked out"
  federation=$(git -C "apps/$folder" rev-parse origin/federation) ||
    die "$folder has no federation branch"
  if [ "$head" != "$federation" ] || [ -n "$(git -C "apps/$folder" status --porcelain)" ]; then
    die "$folder is not at origin/federation, or has local changes"
  fi
done

# ------------------------------------------------- the composition

compose() {
  docker compose --env-file "$env_file" -f compose.yaml -f compose.apps.yaml \
    -f deploy/compose.staging.yaml "$@"
}

compose config --quiet || die "the configuration does not render"

# Build before stopping or wiping anything so a failed build leaves the
# previous composition running.
say "building"
compose build || die "the images could not be built"

if [ "$reset" = yes ]; then
  say "reset: deleting every database"
  compose --profile '*' down -v --remove-orphans || die "the reset failed"
else
  # These bind-mount files from the checkout (Caddyfile, app code, or staging
  # Django settings), so a running container keeps old files unless recreated.
  compose rm --stop --force proxy lostatnight lostatnight-worker \
    geonity-api geonity-worker geonity-web geonity-admin \
    openred-api openred-worker openred-web ||
    die "the old containers could not be removed"
fi

say "starting"
compose up -d --no-build --wait || die "the composition did not start"

# The checks go to the host's own proxy, which does not depend on public DNS.
# The password travels on standard input, not on the command line.
# Called by app-steps.sh.
# shellcheck disable=SC2329
fetch() {
  host=${1#https://}
  host=${host%%/*}
  credentials=
  case "$1" in
    "$MAIL_BASE_URL"*) credentials="user = \"$MAILPIT_USER:$MAILPIT_PASSWORD\"" ;;
  esac
  printf '%s\n' "$credentials" |
    curl -sS --max-time 30 --config - --resolve "$host:443:127.0.0.1" -w '%{http_code}' "$1"
}

# Read by app-steps.sh.
# shellcheck disable=SC2034
LABELS_ONLY=yes
# shellcheck source=scripts/app-steps.sh
. ./scripts/app-steps.sh

failed=0

if migrate_and_seed; then
  say "migrations and seeds: ok"
else
  say "migrations and seeds: FAILED"
  failed=1
fi

# Kept in two steps: `check_addresses` runs in a subshell, and its status is
# what says whether every address answered.
if results=$(check_addresses); then :; else failed=1; fi
say "$results"

# expect_401 LABEL URL: refused without credentials.
expect_401() {
  host=${2#https://}
  host=${host%%/*}
  code=$(curl -sS --max-time 30 -o /dev/null -w '%{http_code}' \
    --resolve "$host:443:127.0.0.1" "$2") || true
  if [ "$code" = 401 ]; then
    say "ok      401  $1"
  else
    say "FAILED  $code  $1"
    failed=1
  fi
}
expect_401 "mail, without the password" "$MAIL_BASE_URL/"
expect_401 "Keycloak's Admin API, without a token" \
  "https://$BROKER_HOST/admin/realms/citsci"

# Containers reach the Broker through the host's proxy over public HTTPS.
# Checking from inside a backend catches firewall rules or certificate failures
# that the host-side checks above cannot see.
if compose exec -T lostatnight python -c '
import json, os, sys, urllib.request
issuer = os.environ["IBERCIVIS_ACCOUNT_ISSUER"]
with urllib.request.urlopen(issuer + "/.well-known/openid-configuration", timeout=15) as r:
    data = json.load(r)
sys.exit(0 if data.get("issuer") == issuer else 1)
'; then
  say "ok      200  broker, from inside a backend container"
else
  say "FAILED       broker, from inside a backend container"
  failed=1
fi

say "deployed: federation $(git rev-parse --short HEAD)"
for folder in $folders; do
  say "deployed: $folder $(git -C "apps/$folder" rev-parse --short HEAD)"
done

exit "$failed"
