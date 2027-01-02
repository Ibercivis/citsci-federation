# Sourced by `apps-up.sh` and `deploy/deploy.sh`, after they read `.env` and define:
#   compose ARGS...  runs docker compose against the caller's files
#   fetch URL        prints the body, then the three-digit status code
# They may also set:
#   SEED_PASSWORD    the seed prints it, so the output of the seed is then discarded
#   LABELS_ONLY      `yes` for public output: names instead of addresses and markers
# shellcheck shell=sh

APP_SERVICES="lostatnight geonity-api"

# Without `--remove-orphans`, a service that the files no longer declare keeps
# running, and answers to its name on the composition's network.
start_composition() {
  compose up -d --wait --remove-orphans "$@"
}

# Only with no accounts: a second seed resets the passwords of the seeded ones.
seed() {
  app=$1
  accounts=$(
    compose exec -T "$app" python manage.py shell -c \
      'from django.contrib.auth import get_user_model; print(get_user_model().objects.count())' |
      tr -d '\r' | tail -n 1
  )

  case "$accounts" in
    '' | *[!0-9]*)
      echo "$app: could not read the account count ('$accounts'), not seeding"
      return 1
      ;;
    0)
      echo "$app: seeding"
      if [ -n "${SEED_PASSWORD-}" ]; then
        printf '%s' "$SEED_PASSWORD" |
          compose exec -T "$app" python manage.py shell -c \
            'import sys; from django.core.management import call_command; call_command("seed_local", password=sys.stdin.read())' \
            >/dev/null
      else
        compose exec -T "$app" python manage.py seed_local
      fi
      ;;
    *)
      echo "$app: $accounts accounts already, not seeding"
      ;;
  esac
}

migrate() {
  echo "$1: migrating"
  compose exec -T "$1" python manage.py migrate --noinput >/dev/null
}

migrate_and_seed() {
  steps_failed=0
  for service in $APP_SERVICES; do
    if migrate "$service"; then
      seed "$service" || steps_failed=1
    else
      echo "$service: migration failed, not seeding"
      steps_failed=1
    fi
  done
  return "$steps_failed"
}

# A proxy with a stale Caddyfile sends every hostname to the Broker, which answers
# 302 (`issue #201`). So each address needs a marker that only its application
# returns, and `fetch` follows no redirect. Read the marker off the running
# composition, never off a template.
check() {
  label=$1
  url=$2
  marker=$3

  answer=$(fetch "$url") || answer=${answer:-000}
  code=${answer#"${answer%???}"}
  body=${answer%???}

  case "$body" in
    *"$marker"*) verdict="ok" ;;
    *) addresses_failed=1; verdict="FAILED" ;;
  esac

  if [ "${LABELS_ONLY-}" = yes ]; then
    printf '%-7s %s  %s\n' "$verdict" "$code" "$label"
  else
    printf '%-7s %s  %s\n' "$verdict" "$code" "$url"
    [ "$verdict" = ok ] || printf '             nothing in that answer said: %s\n' "$marker"
  fi
}

check_addresses() {
  addresses_failed=0

  check broker "$BROKER_ISSUER/.well-known/openid-configuration" "\"issuer\":\"$BROKER_ISSUER\""

  check lostatnight "$LOSTATNIGHT_BASE_URL/" '<title>Lost At Night</title>'

  # Not `/admin/login/`: that page of Django is the same in every application.
  check geonity-api "$GEONITY_API_BASE_URL/api/schema/" 'title: citsci-api'

  # The two Geonity front ends differ only in the icon.
  check geonity-web "$GEONITY_WEB_BASE_URL/" 'href="/favicon.webp"'
  check geonity-admin "$GEONITY_ADMIN_BASE_URL/" 'href="/favicon.png"'

  check mail "$MAIL_BASE_URL/" '<title>Mailpit</title>'

  return "$addresses_failed"
}
