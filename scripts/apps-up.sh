#!/bin/sh
# Brings up the whole Brokered Composition (ADR-0009): the Broker, the proxy in
# front of it, the mail catcher, and every Brokered App that has been
# integrated — each built from its own `federation` branch.
#
# This is the one command. It checks the applications out, builds what has
# changed, waits for the composition to be reachable, migrates and seeds any
# application whose database is empty, then reads every address back through
# the proxy and says what answered.
#
# Run it as often as you like: it seeds only a database with no accounts in it,
# because after the first sign-in through the Broker an application holds
# accounts the seed command did not create — and both seed commands refuse to
# touch a database like that, which is the right refusal rather than a problem
# to work around.
#
# With no arguments it builds. Given any, they replace that default and are
# passed to `docker compose up` as they are, which is what makes the one worth
# knowing work: `apps-up.sh --no-build` skips the image check on a day nothing
# changed. `--build` cannot simply be hardcoded here and added to — compose
# refuses `--build --no-build` together, and refuses it before anything in this
# script has run.
#
# `--reset` first throws the composition's data away, which is `pnpm
# apps:reset`. It lives here rather than chained ahead of this script because
# every refusal below has to come first: chained, `down -v` had already wiped
# the volumes by the time a `production` stack was told it could not come up.

set -eu

root=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)
cd "$root"

reset=no
if [ "${1-}" = --reset ]; then
  reset=yes
  shift
fi

# APPS_EXTRA_COMPOSE_FILE names one more file to lay on top. CI sets it to
# `.github/compose.cache.yaml`, which keeps the image builds in GitHub's cache.
# Compose ignores COMPOSE_FILE once `-f` is given, so it cannot be that.
compose() {
  docker compose -f compose.yaml -f compose.apps.yaml \
    ${APPS_EXTRA_COMPOSE_FILE:+-f "$APPS_EXTRA_COMPOSE_FILE"} "$@"
}

# Every address the composition serves is declared in `.env` and read from
# there — by the proxy, by the realm, by each application, and here.
#
# The shell overrides any of them, as it does for compose itself. Sourcing a
# file is unconditional assignment, so sourcing alone would put `.env` back
# over what the shell said: `export -p` saves the shell's own exported values
# first, quoted so they survive the eval, and the eval below restores them. A
# name only `.env` declares is untouched by it.
#
# BROKER_MODE carries one consequence the restore cannot see: `.env` derives
# COMPOSE_PROFILES from it by interpolation, so a mode the shell overrode would
# be read with the file's profiles. They are dropped rather than restated —
# unset, COMPOSE_PROFILES is absent from compose's environment, and compose
# interpolates `COMPOSE_PROFILES=${BROKER_MODE}` in `.env` against the mode
# above. Which services a mode starts stays declared in one place.
shell_env=$(export -p)
shell_mode=${BROKER_MODE-}
set -a
# shellcheck disable=SC1091
. ./.env
eval "$shell_env"
[ -z "$shell_mode" ] || unset COMPOSE_PROFILES
set +a

# The mode is left to `.env` and the shell rather than chosen here, so the
# applications come up in `testing` or `demo`, whichever they say. In
# `production` they cannot: each sends its mail to the catcher, which that mode
# does not run, and compose would refuse with an error that names a dependency,
# not the mode.
if [ "$BROKER_MODE" = production ]; then
  echo "BROKER_MODE is production, which runs no mail catcher, and every" >&2
  echo "application of the composition sends its mail there." >&2
  echo "Bring them up in demo or testing instead; a change of mode needs a reset:" >&2
  echo "  BROKER_MODE=demo pnpm apps:reset" >&2
  exit 1
fi

# Nothing above this line destroys anything, which is the point of its being
# above: a mode that cannot come up is refused while the data is still there.
if [ "$reset" = yes ]; then
  echo "== the composition's data, thrown away"
  # Orphans too: a container started under this project's name from files
  # that are not these is what seam 2 sends a reset to clear.
  compose --profile '*' down -v --remove-orphans
fi

# The Broker-only stack and this one are one proxy and one port 8080 apart, so
# compose fails to bind rather than explaining itself. Said here instead.
if [ -n "$(docker compose -f compose.yaml ps --status running --quiet 2>/dev/null)" ]; then
  echo "The Broker-only stack is up, and it holds port 8080." >&2
  echo "Bring it down first: \`docker compose down\` keeps its data," >&2
  echo "\`pnpm broker:down\` throws it away." >&2
  exit 1
fi

echo "== the applications, at their federation branch"
./scripts/checkout-apps.sh

echo
echo "== the composition"
[ "$#" -gt 0 ] || set -- --build
# A service these files no longer declare would otherwise keep running, and
# keep answering to its name on the composition's network.
compose up -d --wait --remove-orphans "$@"

# What this run could not do, reported at the end rather than by stopping:
# the addresses below are what somebody came for, and a seed that could not be
# read is worth less than knowing whether the composition answers at all.
failed=0

# Where the shared steps get an address: straight through the proxy.
#
# `--cacert` because only the proxy's own authority (compose.yaml) vouches for
# the Broker's certificate. Every other address is plain HTTP, which ignores it.
fetch() {
  curl -sS --max-time 15 --cacert proxy/data/ca/root.crt -w '%{http_code}' "$1"
}

# shellcheck source=scripts/app-steps.sh
. ./scripts/app-steps.sh

echo
echo "== the data each application existed with before the Broker"
migrate_and_seed || failed=1

echo
echo "== every address, read back through the proxy"
check_addresses || failed=1

echo
echo "The Broker's admin console: ${BROKER_ISSUER%/realms/*}/admin/ (admin / admin)"
echo "A browser reaches it once it trusts proxy/data/ca/root.crt, which README.md says how to do."
echo "Every seeded account's password is printed by the seed above."
echo "Mail: $MAIL_BASE_URL — nothing in the composition can reach a real address."
echo
echo "Logs: pnpm apps:logs <service>.  Down, keeping the data: pnpm apps:down."

exit "$failed"
