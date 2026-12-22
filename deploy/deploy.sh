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
  CITSCISORT_DB_PASSWORD OBSERVATORIO_DB_PASSWORD
  LOSTATNIGHT_SECRET_KEY GEONITY_SECRET_KEY OPENRED_SECRET_KEY
  CITSCISORT_SECRET_KEY OBSERVATORIO_SECRET_KEY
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
unset COMPOSE_FILE COMPOSE_PROJECT_NAME COMPOSE_ENV_FILES STAGING_PROXY_PORT \
  IBERCIVIS_ACCOUNT_ONLY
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

# The applications outside the composition are deployed beside it, each from
# its own compose file (ADR-0026). deploy/outside-apps names their checkouts.
./scripts/checkout-apps.sh || die "the applications could not be checked out"
./scripts/checkout-apps.sh --from deploy/outside-apps ||
  die "the applications could not be checked out"

# checkout-apps.sh leaves a changed checkout alone and succeeds, so each one is
# looked at here. It names its own folders: read any other way, this list goes
# empty on a reformatting of that script and the loop below then checks nothing.
folders=$(./scripts/checkout-apps.sh --list) ||
  die "the application list could not be read"
outside_folders=$(./scripts/checkout-apps.sh --list --from deploy/outside-apps) ||
  die "the application list could not be read"
folders="$folders $outside_folders"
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

# Each application outside the composition, from its own compose file with
# deploy/'s overlay on top. Paths in the overlay are read from the checkout.
citscisort() {
  docker compose --env-file "$env_file" --project-directory apps/citscisort \
    -f apps/citscisort/docker-compose.local.yml \
    -f deploy/compose.citscisort.yaml "$@"
}
observatorio() {
  docker compose --env-file "$env_file" --project-directory apps/refactored_platform \
    -f apps/refactored_platform/docker-compose.local.yml \
    -f deploy/compose.observatorio.yaml "$@"
}
openred() {
  docker compose --env-file "$env_file" --project-directory apps/openred \
    -f apps/openred/compose.yaml \
    -f deploy/compose.openred.yaml "$@"
}
outside="citscisort observatorio openred"

compose config --quiet || die "the configuration does not render"
# Their compose files are theirs to change, so what they publish is read here,
# on every deploy, after the overlay has removed what it knows of. A port with
# no host side renders without `published:` and still opens a random one on
# every interface, so any `ports:` left is refused.
for run in $outside; do
  rendered=$("$run" config) || die "the configuration of $run does not render"
  case "$rendered" in
    *ports:*) die "$run publishes a port. Only the staging proxy may" ;;
  esac
done

# Build before stopping or wiping anything so a failed build leaves the
# previous composition running.
say "building"
compose build || die "the images could not be built"
for run in $outside; do
  "$run" build || die "the images of $run could not be built"
done

# The proxy reaches the applications outside the composition over this one
# network. It outlives every project, so a reset leaves it.
edge=citsci-staging-edge
docker network inspect "$edge" >/dev/null 2>&1 ||
  docker network create "$edge" >/dev/null ||
  die "the network $edge could not be made"

if [ "$reset" = yes ]; then
  say "reset: deleting every database"
  for run in $outside; do
    "$run" down -v --remove-orphans || die "the reset of $run failed"
  done
  compose --profile '*' down -v --remove-orphans || die "the reset failed"
else
  # These bind-mount files from the checkout (Caddyfile, app code, or staging
  # Django settings), so a running container keeps old files unless recreated.
  compose rm --stop --force proxy lostatnight lostatnight-worker \
    geonity-api geonity-worker geonity-web geonity-admin ||
    die "the old containers could not be removed"
  citscisort rm --stop --force api worker scheduler ||
    die "the old containers could not be removed"
  observatorio rm --stop --force web worker ||
    die "the old containers could not be removed"
  openred rm --stop --force api worker-tracks worker-weather worker-emails \
    scheduler web ||
    die "the old containers could not be removed"
fi

say "starting"
# A service these files no longer declare would otherwise keep running, and
# keep answering to its name on the proxy's network.
compose up -d --no-build --wait --remove-orphans ||
  die "the composition did not start"
for run in $outside; do
  "$run" up -d --no-build --wait || die "$run did not start"
done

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

# What migrate_and_seed does, for one application outside the composition.
# Not every seed_local takes a password: CitSciSort's sets a constant of its
# own, in its public repository. So every account a seed made is given
# SEED_PASSWORD on standard input, in the transaction that made it.
#
#     outside_steps RUN SERVICE [COMMAND...]
#
# COMMAND is a management command run after every migration, before the seed.
outside_steps() {
  run=$1 service=$2
  shift 2
  echo "$run: migrating"
  if ! "$run" exec -T "$service" python manage.py migrate --noinput >/dev/null; then
    echo "$run: migration failed, not seeding"
    return 1
  fi
  if [ "$#" -gt 0 ]; then
    "$run" exec -T "$service" python manage.py "$@" </dev/null >/dev/null || return 1
  fi

  accounts=$(
    "$run" exec -T "$service" python manage.py shell -c \
      'from django.contrib.auth import get_user_model; print(get_user_model().objects.count())' |
      tr -d '\r' | tail -n 1
  )
  case "$accounts" in
    '' | *[!0-9]*)
      echo "$run: could not read the account count ('$accounts'), not seeding"
      return 1
      ;;
    0) ;;
    *)
      echo "$run: $accounts accounts already, not seeding"
      return 0
      ;;
  esac

  echo "$run: seeding"
  # In one transaction, so a failed password change leaves no account, and the
  # next deploy seeds again rather than finding accounts and skipping them.
  # The seed prints its password.
  printf '%s' "$SEED_PASSWORD" |
    "$run" exec -T "$service" python manage.py shell -c '
import sys
from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.db import transaction
password = sys.stdin.read()
with transaction.atomic():
    call_command("seed_local")
    for user in get_user_model().objects.all():
        user.set_password(password)
        user.save(update_fields=["password"])
' >/dev/null
}

# The addresses of the applications outside the composition, read back as
# check_addresses reads the others: each by a marker only it could answer.
check_outside() {
  addresses_failed=0
  check citscisort "$CITSCISORT_WEB_BASE_URL/" '<title>CitSci Sort'
  check citscisort-api "$CITSCISORT_WEB_BASE_URL/api/schema/" 'title: CitSciSort API'
  # The name its compose file gives it as PLATFORM_NAME, which its pages carry
  # in this tag.
  check observatorio "$OBSERVATORIO_BASE_URL/" \
    '<meta property="og:site_name" content="Observatorio de la Ciencia Ciudadana en España">'
  check openred-api "$OPENRED_API_BASE_URL/api/schema/" 'title: OpenRed API'
  check openred-web "$OPENRED_WEB_BASE_URL/" '<title>Open-red</title>'
  return "$addresses_failed"
}

steps_ok=yes
migrate_and_seed || steps_ok=no
outside_steps citscisort api || steps_ok=no
# Three placeholder images every card without a picture asks for. It skips
# the ones the media volume has already.
outside_steps observatorio web local_media_placeholders || steps_ok=no
outside_steps openred api || steps_ok=no
if [ "$steps_ok" = yes ]; then
  say "migrations and seeds: ok"
else
  say "migrations and seeds: FAILED"
  failed=1
fi

# Kept in two steps: each check runs in a subshell, and its status is what
# says whether every address answered.
if results=$(check_addresses); then :; else failed=1; fi
say "$results"
if results=$(check_outside); then :; else failed=1; fi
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

# Keycloak imports broker/realm/base.json only on its first start. A mobile
# callback added to that file later is missing on this host until --reset, and
# the address checks above cannot see it. So this check asks for each
# custom-scheme redirect URI as its mobile app does. The challenge is the
# example from RFC 7636: Keycloak refuses a challenge of the wrong length, and
# nothing uses this one later.
#
# expect_callback LABEL CLIENT_ID REDIRECT_URI: the Broker shows its sign-in page.
expect_callback() {
  code=$(curl -sS --max-time 30 -o /dev/null -w '%{http_code}' \
    --resolve "$BROKER_HOST:443:127.0.0.1" --get \
    --data-urlencode "client_id=$2" \
    --data-urlencode response_type=code \
    --data-urlencode scope=openid \
    --data-urlencode "redirect_uri=$3" \
    --data-urlencode code_challenge=E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM \
    --data-urlencode code_challenge_method=S256 \
    "$BROKER_ISSUER/protocol/openid-connect/auth") || true
  if [ "$code" = 200 ]; then
    say "ok      200  $1"
  else
    say "FAILED  $code  $1"
    failed=1
  fi
}

# One line per callback: the prefix, the URI and the name of the application,
# separated by tabs. A URI that starts with ${ is an address from the env file.
tab=$(printf '\t')
if callbacks=$(python3 -c '
import json, re, sys
for app in json.load(open(sys.argv[1]))["brokeredApps"]:
    for uri in app["redirectUris"]:
        if re.match(r"[a-z][a-z0-9+.-]*:", uri) and not re.match(r"https?:", uri):
            print(app["prefix"], uri, app["name"], sep="\t")
' broker/realm/base.json); then
  while IFS=$tab read -r prefix uri name; do
    [ -n "$prefix" ] || continue
    expect_callback "broker, the mobile callback of $name" \
      "$(value_of "${prefix}_CLIENT_ID")" "$uri"
  done <<EOF
$callbacks
EOF
else
  say "FAILED       broker, the mobile callbacks: base.json could not be read"
  failed=1
fi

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
