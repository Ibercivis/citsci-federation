# The steps `apps-up.sh` and `deploy/deploy.sh` share: migrate, seed, and read
# every address back. Sourced, never run: it needs the caller's `.env` values
# and two functions of the caller's.
#
#   compose ARGS...  runs docker compose against the caller's files
#   fetch URL        prints the body, then the three-digit status code
#
# Three optional variables:
#
#   SEED_PASSWORD  the seeded accounts' password. When it is set, the seed's
#                  output is thrown away, because the seed prints it.
#   LABELS_ONLY    `yes` prints names instead of addresses and markers, for
#                  output that is public.
#   SKIP_SERVICES  services of APP_SERVICES the caller does not run, separated
#                  by spaces. Each is neither migrated, nor seeded, nor read
#                  back.
# shellcheck shell=sh

APP_SERVICES="lostatnight geonity-api openred-api observatorio"

# Whether the caller runs this service.
runs() {
  case " ${SKIP_SERVICES-} " in
    *" $1 "*) return 1 ;;
  esac
}

# The migration and the seed of one application. `migrate` runs every time and
# does nothing when there is nothing to apply; the seed runs only when the
# application holds no accounts at all.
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

# Every application, one after another. Carries on past a failure and reports
# it in the status.
migrate_and_seed() {
  steps_failed=0
  for service in $APP_SERVICES; do
    runs "$service" || continue
    if migrate "$service"; then
      seed "$service" || steps_failed=1
    else
      # Seeding a database the migration could not finish would fail for a
      # reason that says nothing, so it is skipped and this is what is reported.
      echo "$service: migration failed, not seeding"
      steps_failed=1
    fi
  done
  return "$steps_failed"
}

# What a browser would get, asked for the way a browser asks: by hostname,
# through the proxy. A 502 means that application is not up; a 400 usually
# means it refused the hostname, which is the one failure this composition's
# shape exists to surface early.
#
# The verdict rests on the marker rather than on the status code. A
# proxy left serving a previous branch's Caddyfile routed every hostname to the
# Broker, which answered each one with a 302 to its admin console — and a check
# that read the code alone reported a composition where every address answered.
# Nothing was wrong with those codes. They were just not the applications'.
#
# So each address carries a string only its own application could have put in
# the answer. Each was read off the running composition (`issue #201`),
# not off a template: a marker nobody has seen in a response is the same bet
# this check exists to stop taking.
#
# No redirect is followed. The case that made this check necessary was a 302:
# following it would have fetched the Broker's own page.
#
# The code is three digits always, so the tail of the answer is the code and
# the rest is the body. The fallback covers curl failing to run at all.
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

  # The realm announces the issuer it was configured with (ADR-0001), so the
  # configured value is the marker. No other realm can claim it, and a Keycloak
  # answering from somewhere else would announce its own.
  check broker "$BROKER_ISSUER/.well-known/openid-configuration" "\"issuer\":\"$BROKER_ISSUER\""

  check lostatnight "$LOSTATNIGHT_BASE_URL/" '<title>Lost At Night</title>'

  # `/api/schema/` rather than `/admin/login/`, for both Django applications:
  # neither has customised the admin, so those two login pages are the same page
  # and a marker read off one would pass for the other. Each schema carries the
  # title that application set in its own settings, and generating one imports
  # every serializer and URLconf it has — a better answer to "is it up" than a
  # login form, which needs nothing but Django.
  check geonity-api "$GEONITY_API_BASE_URL/api/schema/" 'title: citsci-api'
  check openred-api "$OPENRED_API_BASE_URL/api/schema/" 'title: OpenRed API'

  # The two Geonity front-ends are one template used twice: same title, same
  # `/src/main.tsx`, 610 and 632 bytes of difference-free HTML but for the icon.
  # That line is therefore the marker, and these two are the weakest of the
  # addresses here — a change of favicon fails this check rather than passing
  # it, and the fix is the line below.
  check geonity-web "$GEONITY_WEB_BASE_URL/" 'href="/favicon.webp"'
  check geonity-admin "$GEONITY_ADMIN_BASE_URL/" 'href="/favicon.png"'

  check openred-web "$OPENRED_WEB_BASE_URL/" '<title>Open-red</title>'

  # The name compose.apps.yaml gives it as PLATFORM_NAME, which its pages carry
  # in this tag: no other application here could answer with it. Skipped where
  # the Observatorio is (deploy.sh, `issue #374`).
  if runs observatorio; then
    check observatorio "$OBSERVATORIO_BASE_URL/" \
      '<meta property="og:site_name" content="Observatorio de la Ciencia Ciudadana en España">'
  fi

  check mail "$MAIL_BASE_URL/" '<title>Mailpit</title>'

  return "$addresses_failed"
}
