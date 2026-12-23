# The steps `apps-up.sh` and `deploy/deploy.sh` share: migrate, seed, and read
# every address back. Sourced, never run: it needs the caller's `.env` values
# and two functions of the caller's.
#
#   compose ARGS...  runs docker compose against the caller's files
#   fetch URL        prints the body, then the three-digit status code
#
# Two optional variables:
#
#   SEED_PASSWORD  the seeded accounts' password. When it is set, the seed's
#                  output is thrown away, because the seed prints it.
#   LABELS_ONLY    `yes` prints names instead of addresses and markers, for
#                  output that is public.
# shellcheck shell=sh

APP_SERVICES="lostatnight geonity-api"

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
      # A seed on a database whose migration failed would fail for a reason that
      # says nothing.
      echo "$service: migration failed, not seeding"
      steps_failed=1
    fi
  done
  return "$steps_failed"
}

# Fetches an address the way a browser does: by hostname, through the proxy. A
# 502 means the application is not up. A 400 usually means it refused the
# hostname.
#
# The verdict depends on a marker, not on the status code. A proxy left with
# an earlier branch's Caddyfile once sent every hostname to the Broker, which
# answered each one with a 302, and a check of the code alone passed. So each
# address has a string that only its own application puts in the answer, read
# off the running composition (`issue #201`), never off a template. No
# redirect is followed: following that 302 would have fetched the Broker's
# page.
#
# The code is always three digits, so the tail of the answer is the code. The
# fallback covers a curl that could not run at all.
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

  # The realm announces the issuer it was configured with (ADR-0002), so no
  # other Keycloak can answer with it.
  check broker "$BROKER_ISSUER/.well-known/openid-configuration" "\"issuer\":\"$BROKER_ISSUER\""

  check lostatnight "$LOSTATNIGHT_BASE_URL/" '<title>Lost At Night</title>'

  # Not `/admin/login/`: Django's login page is the same in every application
  # that has not customised its admin. The schema carries the title that this
  # application set, and building it imports every serializer and URLconf.
  check geonity-api "$GEONITY_API_BASE_URL/api/schema/" 'title: citsci-api'

  # The two Geonity front ends are one template used twice, and differ only in
  # the icon. So the icon is the marker: a change of favicon fails this check,
  # and the fix is the line below.
  check geonity-web "$GEONITY_WEB_BASE_URL/" 'href="/favicon.webp"'
  check geonity-admin "$GEONITY_ADMIN_BASE_URL/" 'href="/favicon.png"'

  check mail "$MAIL_BASE_URL/" '<title>Mailpit</title>'

  return "$addresses_failed"
}
